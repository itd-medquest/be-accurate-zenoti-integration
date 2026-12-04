import { createHash } from 'node:crypto';
import type { accurateDeliveries } from '../db/schema/accurate.schema.js';
import type { Invoice } from '../db/schema/index.js';

export function canCheckInvoiceDelivery(
  invoice: Pick<Invoice, 'version' | 'syncStatus'> | undefined,
  delivery: typeof accurateDeliveries.$inferSelect | undefined,
) {
  return (
    !!invoice &&
    !!delivery &&
    invoice.version === delivery.sourceVersion &&
    ((invoice.syncStatus === 'SYNCED' && delivery.status === 'SUCCEEDED' && !!delivery.targetId) ||
      (['FAILED', 'NEEDS_REVIEW'].includes(invoice.syncStatus) &&
        ['FAILED', 'NEEDS_REVIEW'].includes(delivery.status)))
  );
}

export const deliveryFingerprint = (delivery: typeof accurateDeliveries.$inferSelect) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        delivery.databaseId,
        delivery.targetBranchId,
        delivery.sourceVersion,
        delivery.requestedNumber,
        delivery.payload,
        delivery.expectedTotal,
        delivery.status,
        delivery.targetId,
        delivery.targetNumber,
        delivery.attemptedAt,
      ]),
    )
    .digest('hex');

export const invoiceAttemptFingerprint = (delivery: typeof accurateDeliveries.$inferSelect) =>
  deliveryFingerprint({ ...delivery, status: 'SENDING' });
