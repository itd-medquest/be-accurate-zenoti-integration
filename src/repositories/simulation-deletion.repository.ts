import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  accurateDeliveries,
  accurateDeliveryArchives,
  accurateInvoiceChecks,
  accurateReceipts,
  auditLogs,
  invoices,
  invoiceSyncs,
  jobs,
  simulatedDrafts,
} from '../db/schema/index.js';
import type { DbExecutor } from './unit-of-work.repository.js';

// Logical deletion preserves source documents, receipt stages, and audit history.
export const visibleSimulationSource = sql`not exists (
  select 1 from ${auditLogs} where ${auditLogs.entityId} = ${invoices.id}
  and ${auditLogs.action} = 'receipt.simulation.delete'
)`;
export const visibleReceipt = sql`not (
  ${accurateReceipts.databaseId} regexp '^SIMULATION:[a-f0-9]{64}$'
  and exists (select 1 from ${auditLogs} where ${auditLogs.entityId} = ${accurateReceipts.invoiceId}
  and ${auditLogs.action} = 'receipt.simulation.delete')
)`;

export async function snapshot(invoiceId: string, context: DbExecutor = db) {
  const [invoice, deliveries, archives, checks, targets, receipts, activeJobs] = await Promise.all([
    context.query.invoices.findFirst({ where: eq(invoices.id, invoiceId) }),
    context
      .select({ id: accurateDeliveries.invoiceId })
      .from(accurateDeliveries)
      .where(eq(accurateDeliveries.invoiceId, invoiceId)),
    context
      .select({ id: accurateDeliveryArchives.id })
      .from(accurateDeliveryArchives)
      .where(eq(accurateDeliveryArchives.invoiceId, invoiceId)),
    context
      .select({ id: accurateInvoiceChecks.invoiceId })
      .from(accurateInvoiceChecks)
      .where(eq(accurateInvoiceChecks.invoiceId, invoiceId)),
    context
      .select({ sync: invoiceSyncs, simulated: simulatedDrafts })
      .from(invoiceSyncs)
      .leftJoin(
        simulatedDrafts,
        and(
          eq(simulatedDrafts.id, invoiceSyncs.targetId),
          eq(simulatedDrafts.databaseId, invoiceSyncs.databaseId),
        ),
      )
      .where(eq(invoiceSyncs.invoiceId, invoiceId)),
    context.select().from(accurateReceipts).where(eq(accurateReceipts.invoiceId, invoiceId)),
    context
      .select({ id: jobs.id, status: jobs.status })
      .from(jobs)
      .where(and(eq(jobs.invoiceId, invoiceId), inArray(jobs.status, ['QUEUED', 'RUNNING']))),
  ]);
  return { invoice, deliveries, archives, checks, targets, receipts, activeJobs };
}
