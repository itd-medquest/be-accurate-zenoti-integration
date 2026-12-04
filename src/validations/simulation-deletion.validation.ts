import { z } from 'zod';

export const simulationInvoiceParams = z.object({ invoiceId: z.string().min(1).max(100) }).strict();
export const simulationDeleteInput = z
  .object({ token: z.string().regex(/^[a-f0-9]{64}$/) })
  .strict();
export const importSimulationDeleteInput = simulationDeleteInput.extend({
  version: z.number().int().positive(),
});
