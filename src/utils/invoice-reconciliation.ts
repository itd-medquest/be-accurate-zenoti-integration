import { createHash } from 'node:crypto';
import type { accurateDeliveries } from '../db/schema/accurate.schema.js';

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
