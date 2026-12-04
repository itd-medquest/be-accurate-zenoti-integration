import { and, desc, eq, inArray, notInArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  accurateInvoiceChecks,
  accurateDeliveryArchives,
  jobs,
  importRows,
  importBatches,
} from '../db/schema/index.js';
import type { DbExecutor } from './unit-of-work.repository.js';

export const find = (invoiceId: string, context: DbExecutor = db) =>
  context.query.accurateInvoiceChecks.findFirst({
    where: eq(accurateInvoiceChecks.invoiceId, invoiceId),
  });

export function save(data: typeof accurateInvoiceChecks.$inferInsert, context: DbExecutor) {
  return context.insert(accurateInvoiceChecks).values(data).onDuplicateKeyUpdate({ set: data });
}

export function archive(data: typeof accurateDeliveryArchives.$inferInsert, context: DbExecutor) {
  return context.insert(accurateDeliveryArchives).values(data);
}

export const archiveForGeneration = (invoiceId: string, generation: number, context: DbExecutor) =>
  context.query.accurateDeliveryArchives.findFirst({
    where: and(
      eq(accurateDeliveryArchives.invoiceId, invoiceId),
      eq(accurateDeliveryArchives.generation, generation),
    ),
  });

export function activeJobs(invoiceId: string, context: DbExecutor = db) {
  return context
    .select()
    .from(jobs)
    .where(and(eq(jobs.invoiceId, invoiceId), inArray(jobs.status, ['QUEUED', 'RUNNING'])));
}

export function invoiceRow(invoiceId: string, context: DbExecutor = db) {
  return context
    .select({ batchId: importRows.batchId, rowId: importRows.id })
    .from(importRows)
    .innerJoin(importBatches, eq(importBatches.id, importRows.batchId))
    .where(
      and(
        eq(importRows.invoiceId, invoiceId),
        inArray(importRows.status, ['QUEUED', 'SAVED']),
        notInArray(importBatches.status, ['DELETED', 'ARCHIVED']),
      ),
    )
    .orderBy(desc(importBatches.createdAt))
    .limit(1);
}
