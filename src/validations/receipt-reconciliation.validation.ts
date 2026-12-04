import { z } from 'zod';
export const receiptSyncCheckInput = z.object({ version: z.number().int().positive() }).strict();
export const receiptSyncResolveInput = receiptSyncCheckInput
  .extend({
    syncVersion: z.number().int().positive(),
    action: z.enum(['relink', 'edit']),
    confirmed: z.literal(true),
  })
  .strict();
