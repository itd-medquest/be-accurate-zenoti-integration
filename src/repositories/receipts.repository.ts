import { and, desc, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  accurateDeliveries,
  accurateReceipts,
  invoices,
  importRows,
  receiptAccountMappings,
  invoiceSyncs,
  simulatedDrafts,
} from '../db/schema/index.js';
import type { DbExecutor } from './unit-of-work.repository.js';
import { isDuplicateEntry } from './mysql-errors.js';
import { simulationReceiptDatabase } from '../utils/receipt-mode.js';
import { visibleReceipt, visibleSimulationSource } from './simulation-deletion.repository.js';

export function sourceCandidates(invoiceId: string, context: DbExecutor = db) {
  return context
    .select({ candidate: importRows.candidate })
    .from(importRows)
    .where(
      and(eq(importRows.invoiceId, invoiceId), inArray(importRows.status, ['QUEUED', 'SAVED'])),
    );
}

export async function sources(context: DbExecutor = db) {
  const live = await context
    .select({
      invoiceId: invoices.id,
      branchId: invoices.branchId,
      invoiceNumber: invoices.number,
      customer: invoices.customer,
      customerId: invoices.customerId,
      date: invoices.date,
      total: invoices.total,
      sourceId: invoices.sourceId,
      payments: invoices.payments,
      sourceVersion: invoices.version,
      databaseId: accurateDeliveries.databaseId,
      targetId: accurateDeliveries.targetId,
      targetNumber: accurateDeliveries.targetNumber,
      targetBranchId: accurateDeliveries.targetBranchId,
      invoicePayload: accurateDeliveries.payload,
      deliveredVersion: accurateDeliveries.sourceVersion,
      expectedTotal: accurateDeliveries.expectedTotal,
      exception: invoices.exception,
      businessStatus: invoices.businessStatus,
    })
    .from(accurateDeliveries)
    .innerJoin(invoices, eq(invoices.id, accurateDeliveries.invoiceId))
    .where(eq(accurateDeliveries.status, 'SUCCEEDED'))
    .orderBy(desc(invoices.date));
  const simulated = await context
    .select({
      invoiceId: invoices.id,
      branchId: invoices.branchId,
      invoiceNumber: invoices.number,
      customer: invoices.customer,
      customerId: invoices.customerId,
      date: invoices.date,
      total: invoices.total,
      sourceId: invoices.sourceId,
      payments: invoices.payments,
      sourceVersion: invoices.version,
      targetId: simulatedDrafts.id,
      targetNumber: simulatedDrafts.number,
      deliveredVersion: invoiceSyncs.version,
      expectedTotal: simulatedDrafts.total,
      exception: invoices.exception,
      businessStatus: invoices.businessStatus,
    })
    .from(invoiceSyncs)
    .innerJoin(invoices, eq(invoices.id, invoiceSyncs.invoiceId))
    .innerJoin(
      simulatedDrafts,
      and(
        eq(simulatedDrafts.id, invoiceSyncs.targetId),
        eq(simulatedDrafts.reference, invoices.sourceId),
        eq(simulatedDrafts.databaseId, invoiceSyncs.databaseId),
        eq(simulatedDrafts.version, invoiceSyncs.version),
      ),
    )
    .leftJoin(accurateDeliveries, eq(accurateDeliveries.invoiceId, invoices.id))
    .where(
      and(
        isNull(accurateDeliveries.invoiceId),
        eq(invoices.syncStatus, 'SYNCED'),
        visibleSimulationSource,
      ),
    )
    .orderBy(desc(invoices.date));
  return [
    ...live.map((row) => ({ ...row, mode: 'live' as const })),
    ...simulated.map((row) => {
      const invoicePayload: Record<string, string> = { customerNo: row.customerId };
      return {
        ...row,
        mode: 'simulation' as const,
        databaseId: simulationReceiptDatabase(row.branchId),
        targetBranchId: '1',
        invoicePayload,
      };
    }),
  ];
}
export function insertSimulationMapping(
  data: typeof receiptAccountMappings.$inferInsert,
  context: DbExecutor,
) {
  return context
    .insert(receiptAccountMappings)
    .values(data)
    .onDuplicateKeyUpdate({ set: { id: sql`${receiptAccountMappings.id}` } });
}
export function pending(context: DbExecutor = db) {
  return context
    .select()
    .from(accurateReceipts)
    .where(eq(accurateReceipts.status, 'QUEUED'))
    .orderBy(accurateReceipts.queuedAt)
    .limit(20);
}
export function lockInvoice(id: string, context: DbExecutor, skipLocked = false) {
  return context
    .select({ id: invoices.id })
    .from(invoices)
    .where(eq(invoices.id, id))
    .for('update', skipLocked ? { skipLocked: true } : undefined);
}
export function unresolved(invoiceId: string, exceptId: string, context: DbExecutor) {
  return context
    .select({ id: accurateReceipts.id })
    .from(accurateReceipts)
    .where(
      and(
        eq(accurateReceipts.invoiceId, invoiceId),
        ne(accurateReceipts.id, exceptId),
        or(
          inArray(accurateReceipts.status, ['QUEUED', 'SENDING']),
          and(eq(accurateReceipts.status, 'NEEDS_REVIEW'), isNotNull(accurateReceipts.attemptedAt)),
        ),
      ),
    )
    .limit(1);
}
export function stale(context: DbExecutor = db) {
  return context
    .select()
    .from(accurateReceipts)
    .where(
      and(
        eq(accurateReceipts.status, 'SENDING'),
        lt(accurateReceipts.updatedAt, new Date(Date.now() - 5 * 60000)),
      ),
    );
}
export const mappings = (context: DbExecutor = db) => context.select().from(receiptAccountMappings);
export const mapping = (id: string, context: DbExecutor = db) =>
  context.query.receiptAccountMappings.findFirst({ where: eq(receiptAccountMappings.id, id) });
export const list = (context: DbExecutor = db) =>
  context
    .select({
      draft: accurateReceipts,
      invoiceNumber: invoices.number,
      customer: invoices.customer,
      total: invoices.total,
    })
    .from(accurateReceipts)
    .innerJoin(invoices, eq(invoices.id, accurateReceipts.invoiceId))
    .where(visibleReceipt)
    .orderBy(desc(accurateReceipts.createdAt));
export async function find(id: string, context: DbExecutor = db) {
  const [row] = await context
    .select()
    .from(accurateReceipts)
    .where(and(eq(accurateReceipts.id, id), visibleReceipt))
    .limit(1);
  return row;
}
export function forInvoice(invoiceId: string, context: DbExecutor = db) {
  return context
    .select()
    .from(accurateReceipts)
    .where(eq(accurateReceipts.invoiceId, invoiceId))
    .orderBy(accurateReceipts.receiptSequence, accurateReceipts.createdAt);
}
export function lock(id: string, context: DbExecutor) {
  return context.select().from(accurateReceipts).where(eq(accurateReceipts.id, id)).for('update');
}
export function sourceDraft(invoiceId: string, sourceKey: string, context: DbExecutor = db) {
  return context.query.accurateReceipts.findFirst({
    where: and(
      eq(accurateReceipts.invoiceId, invoiceId),
      eq(accurateReceipts.sourceKey, sourceKey),
    ),
  });
}
export async function insert(data: typeof accurateReceipts.$inferInsert, context: DbExecutor) {
  try {
    await context.insert(accurateReceipts).values(data);
  } catch (error) {
    if (isDuplicateEntry(error)) return [];
    throw error;
  }
  return context.select().from(accurateReceipts).where(eq(accurateReceipts.id, data.id));
}
export function findByNumber(databaseId: string, number: string, context: DbExecutor = db) {
  return context.query.accurateReceipts.findFirst({
    where: and(eq(accurateReceipts.databaseId, databaseId), eq(accurateReceipts.number, number)),
  });
}
export async function update(
  id: string,
  data: Partial<typeof accurateReceipts.$inferInsert>,
  context: DbExecutor = db,
) {
  await context
    .update(accurateReceipts)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(accurateReceipts.id, id));
  return context.select().from(accurateReceipts).where(eq(accurateReceipts.id, id));
}
export async function saveMapping(
  data: typeof receiptAccountMappings.$inferInsert,
  context: DbExecutor,
) {
  await context
    .insert(receiptAccountMappings)
    .values(data)
    .onDuplicateKeyUpdate({
      set: {
        accountId: data.accountId,
        accountNo: data.accountNo,
        accountName: data.accountName,
        feeAccountId: data.feeAccountId,
        feeAccountNo: data.feeAccountNo,
        feeAccountName: data.feeAccountName,
        rateBps: data.rateBps,
        version: data.version,
        updatedAt: new Date(),
      },
    });
  return context
    .select()
    .from(receiptAccountMappings)
    .where(
      and(
        eq(receiptAccountMappings.branchId, data.branchId),
        eq(receiptAccountMappings.databaseId, data.databaseId),
        eq(receiptAccountMappings.bank, data.bank),
        eq(receiptAccountMappings.method, data.method),
      ),
    );
}
