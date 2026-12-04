import * as accurate from '../repositories/accurate.repository.js';
import * as receipts from '../repositories/receipts.repository.js';
import * as connections from '../repositories/integration-configs.repository.js';
import type { DbExecutor } from '../repositories/unit-of-work.repository.js';
import { accurateConnection, connectedAccurate } from './accurate-connection.service.js';
import { verifyInvoiceDelivery } from './accurate-delivery.service.js';
import { confirmedMissingReceipts } from './receipt-reconciliation.service.js';
import { HttpError } from '../utils/http-error.js';
import { AccurateRequestRejected } from './integrations/accurate-client.js';
import { isSimulationReceipt } from '../utils/receipt-mode.js';
import type { InvoiceSyncObservation } from '../types/invoice-reconciliation.types.js';
import * as attempts from '../repositories/sync-attempts.repository.js';
import { invoiceAttemptFingerprint } from '../utils/invoice-reconciliation.js';
import { z } from 'zod';
type Delivery = NonNullable<Awaited<ReturnType<typeof accurate.delivery>>>;

async function confirmedRejectedWrite(delivery: Delivery) {
  const fingerprint = invoiceAttemptFingerprint(delivery);
  const proof = z.object({
    kind: z.literal('accurate.invoice.write-rejected'),
    fingerprint: z.literal(fingerprint),
  });
  return (await attempts.listForInvoice(delivery.invoiceId)).some(
    (attempt) => proof.safeParse(attempt.response).success,
  );
}

// The original ID must be explicitly absent as well as the exact-number lookup empty.
// Authentication, network, parsing and other vendor errors never prove absence.
const missingInvoice = (error: unknown) =>
  error instanceof AccurateRequestRejected &&
  error.vendorStatus === 200 &&
  error.status === 422 &&
  /^(Faktur Penjualan tidak tepat|Faktur Penjualan tidak ditemukan)[.!]?$/i.test(
    error.message.trim(),
  );

export async function observeInvoice(delivery: Delivery) {
  const prepared = await connectedAccurate(true, delivery.branchId);
  if (prepared.profile.id !== delivery.databaseId)
    throw new HttpError(409, 'Database koneksi berbeda dari tujuan faktur.');
  const destination = await accurate.destination(delivery.branchId);
  if (
    !destination ||
    destination.databaseId !== delivery.databaseId ||
    destination.targetBranchId !== delivery.targetBranchId
  )
    throw new HttpError(409, 'Tujuan perusahaan berubah. Periksa konfigurasi sebelum Sync.');
  const { client, profile } = prepared;
  const candidate = await client.findInvoice(profile, delivery.requestedNumber);
  let original;
  if (delivery.targetId) {
    try {
      original = await client.invoiceDetail(profile, delivery.targetId);
    } catch (error) {
      if (!missingInvoice(error)) throw error;
    }
  }
  let observation: InvoiceSyncObservation;
  if (original) {
    try {
      verifyInvoiceDelivery(delivery, original);
      if (!candidate || candidate.id !== original.id)
        throw new HttpError(
          422,
          'Hasil pencarian nomor dan ID faktur tidak konsisten. Periksa Accurate.',
        );
      observation = {
        status: delivery.status === 'SUCCEEDED' ? 'MATCHED' : 'RELINK_REQUIRED',
        target: original,
        message:
          delivery.status === 'SUCCEEDED'
            ? 'Faktur tersedia dan sesuai di Accurate.'
            : 'Faktur ditemukan dan sesuai. Konfirmasikan Hubungkan ulang untuk memperbarui status tanpa mengirim faktur baru.',
      };
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      observation = { status: 'DIFFERENT', target: original, message: error.message };
    }
  } else if (candidate) {
    try {
      verifyInvoiceDelivery(delivery, candidate);
      observation = {
        status: 'RELINK_REQUIRED',
        target: candidate,
        message:
          'Faktur ditemukan dengan ID baru. Konfirmasikan Hubungkan ulang agar penerimaan dapat memakai faktur ini.',
      };
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      observation = { status: 'DIFFERENT', target: candidate, message: error.message };
    }
  } else if (
    !delivery.targetId &&
    delivery.attemptedAt &&
    !(await confirmedRejectedWrite(delivery))
  ) {
    observation = {
      status: 'HELD',
      target: null,
      message:
        'Request sebelumnya sudah dikirim, tetapi hasilnya belum pasti. Periksa Accurate; draft pengiriman ulang belum dapat dibuka untuk mencegah duplikasi.',
    };
  } else
    observation = {
      status: 'MISSING',
      target: null,
      message: 'Faktur tidak ditemukan di Accurate. Anda dapat mengirim ulang setelah konfirmasi.',
    };
  return { ...prepared, observation };
}

export async function blockedInvoiceReceipts(invoiceId: string, tx: DbExecutor) {
  const missing = await confirmedMissingReceipts(invoiceId, tx);
  return (await receipts.forInvoice(invoiceId, tx)).some(
    (row) =>
      !isSimulationReceipt(row) &&
      !missing.has(row.id) &&
      (row.attemptedAt !== null || row.status !== 'DRAFT'),
  );
}

export async function recheckInvoiceConnection(
  delivery: Delivery,
  prepared: { connectionId: string; fingerprint: string },
  tx: DbExecutor,
) {
  await connections.lockById(prepared.connectionId, tx);
  const connection = await accurateConnection(tx, delivery.branchId);
  const destination = await accurate.destination(delivery.branchId, tx);
  if (
    !connection.enabled ||
    connection.mode !== 'live' ||
    connection.id !== prepared.connectionId ||
    connection.fingerprint !== prepared.fingerprint ||
    destination?.databaseId !== delivery.databaseId ||
    destination.targetBranchId !== delivery.targetBranchId
  )
    throw new HttpError(409, 'Koneksi atau tujuan Accurate berubah. Jalankan Sync kembali.');
}
