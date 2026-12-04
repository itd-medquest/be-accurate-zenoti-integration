import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  accurateReceiptChecks,
  accurateReceiptArchives,
  accurateReceipts,
} from '../db/schema/index.js';
import type { DbExecutor } from './unit-of-work.repository.js';

export const find = (receiptId: string, context: DbExecutor = db) =>
  context.query.accurateReceiptChecks.findFirst({
    where: eq(accurateReceiptChecks.receiptId, receiptId),
  });
export const list = (context: DbExecutor = db) => context.select().from(accurateReceiptChecks);
export function forInvoice(invoiceId: string, context: DbExecutor = db) {
  return context
    .select({ check: accurateReceiptChecks })
    .from(accurateReceiptChecks)
    .innerJoin(accurateReceipts, eq(accurateReceipts.id, accurateReceiptChecks.receiptId))
    .where(eq(accurateReceipts.invoiceId, invoiceId))
    .then((rows) => rows.map((row) => row.check));
}
export function save(data: typeof accurateReceiptChecks.$inferInsert, context: DbExecutor) {
  return context.insert(accurateReceiptChecks).values(data).onDuplicateKeyUpdate({ set: data });
}
export function archive(data: typeof accurateReceiptArchives.$inferInsert, context: DbExecutor) {
  return context.insert(accurateReceiptArchives).values(data);
}
