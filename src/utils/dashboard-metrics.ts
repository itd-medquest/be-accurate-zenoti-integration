import type { DashboardDocument, DashboardInvoiceRow, DashboardState } from '../types/dashboard.types.js';
import { candidateErrors } from './import-validation.js';
import { deliveryFingerprint } from './invoice-reconciliation.js';

export const dashboardDay = (value: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(value);

export function dashboardPeriod(days: number, now = new Date()) {
  const to = dashboardDay(now);
  const from = dashboardDay(new Date(new Date(`${to}T00:00:00+07:00`).getTime() - (days - 1) * 86400000));
  return { from, to };
}

/** Merge aliases before counting: a reupload or retry is never an extra invoice. */
export function groupDashboardInvoices(rows: DashboardInvoiceRow[]) {
  const parent = rows.map((_, index) => index);
  const root = (index: number): number => {
    if (parent[index] !== index) parent[index] = root(parent[index]);
    return parent[index];
  };
  const owners = new Map<string, number>();
  rows.forEach((row, index) => {
    const aliases = [
      row.invoice ? `id:${row.invoice.id}` : '',
      ...[row.invoice?.sourceId, row.candidate.sourceId].map((value) => value ? `source:${value}` : ''),
      ...[row.invoice?.number, row.candidate.sourceInvoiceNumber || row.candidate.number]
        .map((value) => value?.trim() ? `number:${value.trim()}` : ''),
    ].filter(Boolean);
    for (const alias of aliases) {
      const key = JSON.stringify([row.branchId, alias]);
      const owner = owners.get(key);
      if (owner !== undefined) parent[root(index)] = root(owner);
      else owners.set(key, index);
    }
  });
  const groups = new Map<number, DashboardInvoiceRow[]>();
  rows.forEach((row, index) => {
    const key = root(index);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  });
  return [...groups.values()];
}

export function invoiceDocument(group: DashboardInvoiceRow[], period: { from: string; to: string }): DashboardDocument | null {
  const dates = group.map((row) => dashboardDay(row.uploadedAt))
    .filter((date) => date >= period.from && date <= period.to).sort();
  if (!dates.length) return null;
  const row = group.toSorted((a, b) =>
    Number(!!b.delivery) - Number(!!a.delivery) ||
    Number(!!b.invoice) - Number(!!a.invoice) ||
    b.uploadedAt.getTime() - a.uploadedAt.getTime(),
  )[0];
  const invoice = row.invoice;
  const delivery = row.delivery;
  const check = delivery && row.check?.fingerprint === deliveryFingerprint(delivery) ? row.check : null;
  let state: DashboardState = 'pending';
  let message: string | null = null;
  if (new Set(group.flatMap((entry) => entry.invoice ? [entry.invoice.id] : [])).size > 1) {
    state = 'failed';
    message = 'Nomor faktur memiliki beberapa identitas tersimpan. Periksa riwayat upload.';
  } else if (invoice?.syncStatus.startsWith('LOCAL_ONLY')) state = 'local';
  else if (invoice && !delivery) state = 'simulation';
  else if (invoice?.syncStatus === 'RECOVERY_DRAFT') state = 'pending';
  else if (check && check.status !== 'MATCHED') {
    state = 'failed';
    message = check.message;
  } else if (invoice && ['FAILED', 'NEEDS_REVIEW'].includes(invoice.syncStatus)) {
    state = 'failed';
    message = invoice.error || 'Pengiriman faktur memerlukan pemeriksaan.';
  } else if (delivery?.status === 'SUCCEEDED' && delivery.targetId && delivery.targetNumber && invoice?.syncStatus === 'SYNCED') state = 'synced';
  else if (invoice?.syncStatus === 'PROCESSING' || delivery?.status === 'SENDING') state = 'processing';
  else if (delivery && ['FAILED', 'NEEDS_REVIEW'].includes(delivery.status)) {
    state = 'failed';
    message = invoice?.error || 'Pengiriman faktur memerlukan pemeriksaan.';
  } else if (!invoice) {
    const errors = candidateErrors(row.candidate);
    if (errors.length || ['CONFLICT', 'INVALID'].includes(row.rowStatus)) {
      state = 'failed';
      message = errors[0] || 'Data faktur bertentangan dengan transaksi tersimpan.';
    }
  } else if (invoice.syncStatus === 'SYNCED') {
    state = 'failed';
    message = 'Referensi hasil pengiriman aktual belum lengkap.';
  }
  return {
    id: `invoice:${invoice?.id ?? row.rowId}`,
    kind: 'invoice', state, branchId: row.branchId, date: dates.at(-1)!,
    active: !!invoice && ['PENDING', 'PROCESSING'].includes(invoice.syncStatus),
    attempted: !!delivery && (!!delivery.attemptedAt || ['SUCCEEDED', 'FAILED', 'NEEDS_REVIEW'].includes(delivery.status)),
    partial: false, message, invoice,
  };
}

export function summarizeDashboard(documents: DashboardDocument[]) {
  const counts = () => ({ total: 0, synced: 0, pending: 0, processing: 0, failed: 0, local: 0, simulation: 0 });
  const breakdown = { invoice: counts(), receipt: counts() };
  const summary = {
    total: documents.length, synced: 0, processing: 0, failed: 0, pending: 0,
    local: 0, simulation: 0, invoices: 0, receipts: 0, partial: 0,
    closed: 0, open: 0, outstanding: 0,
  };
  const trend = new Map<string, { date: string; total: number; synced: number; failed: number }>();
  const errors = new Map<string, number>();
  let failedDeliveries = 0;
  for (const document of documents) {
    breakdown[document.kind].total++;
    breakdown[document.kind][document.state]++;
    summary[document.state]++;
    summary[document.kind === 'invoice' ? 'invoices' : 'receipts']++;
    if (document.partial) summary.partial++;
    if (document.kind === 'invoice') {
      const invoice = document.invoice;
      if (invoice?.businessStatus === 'OPEN') summary.open++;
      else if (invoice?.businessStatus === 'CLOSED') summary.closed++;
      summary.outstanding += invoice?.outstanding ?? 0;
    }
    if (document.state === 'failed' && document.attempted) failedDeliveries++;
    if (document.state === 'failed' && document.message)
      errors.set(document.message, (errors.get(document.message) ?? 0) + 1);
    const point = trend.get(document.date) ?? { date: document.date, total: 0, synced: 0, failed: 0 };
    point.total++;
    if (document.state === 'synced') point.synced++;
    if (document.state === 'failed') point.failed++;
    trend.set(document.date, point);
  }
  const completed = summary.synced + failedDeliveries;
  return {
    summary,
    breakdown,
    rate: completed ? Math.round(summary.synced / completed * 1000) / 10 : 0,
    health: { completed, synced: summary.synced, failed: failedDeliveries, excluded: summary.total - completed },
    hasActiveWork: documents.some((document) => document.active),
    trend: [...trend.values()].sort((a, b) => a.date.localeCompare(b.date)),
    errors: [...errors].map(([message, count]) => ({ message, count })),
  };
}
