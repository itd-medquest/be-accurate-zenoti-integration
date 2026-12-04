import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { invoiceRecoveryDrafts } from '../db/schema/index.js';
import type { DbExecutor } from './unit-of-work.repository.js';

export const forBatch = (batchId: string, context: DbExecutor = db) =>
  context.query.invoiceRecoveryDrafts.findFirst({
    where: eq(invoiceRecoveryDrafts.batchId, batchId),
  });
export const activeForInvoice = (invoiceId: string, context: DbExecutor = db) =>
  context.query.invoiceRecoveryDrafts.findFirst({
    where: and(
      eq(invoiceRecoveryDrafts.invoiceId, invoiceId),
      eq(invoiceRecoveryDrafts.status, 'DRAFT'),
    ),
  });
export function create(data: typeof invoiceRecoveryDrafts.$inferInsert, context: DbExecutor) {
  return context.insert(invoiceRecoveryDrafts).values(data);
}
export function markSubmitted(id: string, context: DbExecutor) {
  return context
    .update(invoiceRecoveryDrafts)
    .set({ status: 'SUBMITTED' })
    .where(eq(invoiceRecoveryDrafts.id, id));
}
export function markCancelled(id: string, context: DbExecutor) {
  return context
    .update(invoiceRecoveryDrafts)
    .set({ status: 'CANCELLED' })
    .where(eq(invoiceRecoveryDrafts.id, id));
}
