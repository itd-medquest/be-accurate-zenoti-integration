import { z } from 'zod';

export const invoiceSyncCheckInput = z.object({ version: z.number().int().positive() }).strict();
export const invoiceSyncResolveInput = invoiceSyncCheckInput
  .extend({
    syncVersion: z.number().int().positive(),
    action: z.enum(['relink', 'resubmit']),
    confirmed: z.literal(true),
  })
  .strict();
