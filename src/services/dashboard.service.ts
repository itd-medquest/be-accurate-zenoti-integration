import * as dashboard from '../repositories/dashboard.repository.js';
import { findById } from '../repositories/branches.repository.js';
import { withTransaction } from '../repositories/unit-of-work.repository.js';
import type { InvoiceFilters } from '../validations/invoices.validation.js';
import type { DashboardDocument, DashboardState } from '../types/dashboard.types.js';
import { dashboardDay, dashboardPeriod, groupDashboardInvoices, invoiceDocument, summarizeDashboard } from '../utils/dashboard-metrics.js';
import { accurateConnection } from './accurate-connection.service.js';
import { receiptOverviewRows } from './receipts.service.js';

export async function getDashboard(filters: InvoiceFilters, asOf = new Date()) {
  return withTransaction(async (tx) => {
    const [rows, receiptRows, branch] = await Promise.all([
      dashboard.invoiceRows(filters.branch, tx), receiptOverviewRows(tx),
      filters.branch ? findById(filters.branch, tx) : undefined,
    ]);
    const period = dashboardPeriod(filters.days, asOf);
    const groups = groupDashboardInvoices(rows);
    const visibleInvoiceIds = new Set(rows.flatMap((row) => row.invoice ? [row.invoice.id] : []));
    const documents = groups.flatMap((group) => {
      const document = invoiceDocument(group, period);
      return document ? [document] : [];
    });
    const receiptDocuments = new Map<string, DashboardDocument>();
    const priority: Record<DashboardState, number> = { failed: 6, processing: 5, pending: 4, synced: 3, local: 2, simulation: 1 };
    for (const row of receiptRows) {
      if (!visibleInvoiceIds.has(row.invoiceId) || (filters.branch && row.branchId !== filters.branch)) continue;
      const date = row.draft?.paymentDate || dashboardDay(new Date(row.paidAt));
      if (date < period.from || date > period.to) continue;
      let state: DashboardState;
      if (row.mode === 'simulation') state = 'simulation';
      else if (row.error || ['FAILED', 'NEEDS_REVIEW'].includes(row.status)) state = 'failed';
      else if (row.status === 'SENDING') state = 'processing';
      else if (row.status === 'SUCCEEDED') state = row.draft?.targetId && row.draft.targetNumber ? 'synced' : 'failed';
      else state = 'pending';
      const document: DashboardDocument = {
        id: `receipt:${row.invoiceId}:${row.mode}`, kind: 'receipt', state, branchId: row.branchId, date,
        active: ['QUEUED', 'SENDING'].includes(row.status),
        attempted: !!row.draft?.attemptedAt || row.status === 'SUCCEEDED',
        partial: row.status === 'PARTIAL', message: state === 'failed' ? row.error || 'Penerimaan memerlukan pemeriksaan.' : null,
        invoice: null,
      };
      const previous = receiptDocuments.get(document.id);
      if (!previous || priority[state] > priority[previous.state]) receiptDocuments.set(document.id, document);
    }
    documents.push(...receiptDocuments.values());
    const filterState: Record<string, DashboardState> = {
      SYNCED: 'synced', PENDING: 'pending', PROCESSING: 'processing', FAILED: 'failed', NEEDS_REVIEW: 'failed', LOCAL_ONLY: 'local', LOCAL_ONLY_CONSULTATION: 'local',
    };
    const search = filters.search?.toLocaleLowerCase('id');
    const selected = documents.filter((document) => {
      if (filters.status && document.state !== filterState[filters.status]) return false;
      if (!search) return true;
      const group = rows.find((row) => row.invoice?.id === document.id.split(':')[1] || `invoice:${row.rowId}` === document.id);
      return [group?.invoice?.number, group?.candidate.number, group?.candidate.customer]
        .some((value) => value?.toLocaleLowerCase('id').includes(search));
    });
    return {
      integrationMode: (await accurateConnection(tx, branch?.id)).mode,
      ...summarizeDashboard(selected),
      period: { ...period, invoiceBasis: 'upload', receiptBasis: 'payment', timeZone: 'Asia/Jakarta' },
      recent: selected.flatMap((document) => document.kind === 'invoice' && document.invoice ? [{ ...document.invoice, dashboardStatus: document.state }] : [])
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 6),
    };
  });
}
