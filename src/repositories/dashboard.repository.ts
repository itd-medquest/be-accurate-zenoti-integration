import { and, eq, notInArray, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { accurateDeliveries, accurateInvoiceChecks, importBatches, importRows, invoices } from '../db/schema/index.js';
import type { DashboardInvoiceRow } from '../types/dashboard.types.js';
import type { DbExecutor } from './unit-of-work.repository.js';

/** Active uploads are the source of truth; unrelated demo/seed invoices are not upload documents. */
export function invoiceRows(branchId?: string, context: DbExecutor = db): Promise<DashboardInvoiceRow[]> {
  return context.select({
    rowId: importRows.id,
    branchId: importBatches.branchId,
    batchStatus: importBatches.status,
    uploadedAt: importBatches.createdAt,
    rowStatus: importRows.status,
    candidate: importRows.candidate,
    invoice: invoices,
    delivery: accurateDeliveries,
    check: accurateInvoiceChecks,
  })
    .from(importRows)
    .innerJoin(importBatches, eq(importBatches.id, importRows.batchId))
    .leftJoin(invoices, eq(invoices.id, sql`coalesce(${importRows.invoiceId}, ${importRows.duplicateInvoiceId})`))
    .leftJoin(accurateDeliveries, eq(accurateDeliveries.invoiceId, invoices.id))
    .leftJoin(accurateInvoiceChecks, eq(accurateInvoiceChecks.invoiceId, invoices.id))
    .where(and(
      notInArray(importBatches.status, ['DELETED', 'ARCHIVED']),
      notInArray(importRows.status, ['DELETED']),
      branchId ? eq(importBatches.branchId, branchId) : undefined,
    ));
}
