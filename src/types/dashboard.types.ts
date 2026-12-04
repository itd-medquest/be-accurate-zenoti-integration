import type { accurateDeliveries, accurateInvoiceChecks, invoices } from '../db/schema/index.js';
import type { ImportCandidate } from './import.types.js';

export type DashboardState = 'synced' | 'pending' | 'processing' | 'failed' | 'local' | 'simulation';
export type DashboardInvoiceRow = {
  rowId: string;
  branchId: string;
  batchStatus: string;
  uploadedAt: Date;
  rowStatus: string;
  candidate: ImportCandidate;
  invoice: typeof invoices.$inferSelect | null;
  delivery: typeof accurateDeliveries.$inferSelect | null;
  check: typeof accurateInvoiceChecks.$inferSelect | null;
};
export type DashboardDocument = {
  id: string;
  kind: 'invoice' | 'receipt';
  state: DashboardState;
  branchId: string;
  date: string;
  active: boolean;
  attempted: boolean;
  partial: boolean;
  message: string | null;
  invoice: typeof invoices.$inferSelect | null;
};
