import type { AccurateInvoiceResult } from './accurate.types.js';

export const invoiceSyncStates = [
  'MATCHED',
  'MISSING',
  'RELINK_REQUIRED',
  'DIFFERENT',
  'HELD',
  'ERROR',
] as const;
export type InvoiceSyncState = (typeof invoiceSyncStates)[number];
export type InvoiceSyncObservation = {
  status: InvoiceSyncState;
  message: string;
  target: AccurateInvoiceResult | null;
};
