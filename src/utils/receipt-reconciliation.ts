import { createHash } from 'node:crypto';
import type { accurateReceipts, accurateReceiptChecks } from '../db/schema/index.js';
export type ReceiptSnapshot = typeof accurateReceipts.$inferSelect;
export type ReceiptCheck = typeof accurateReceiptChecks.$inferSelect;

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  return value;
}
export const receiptFingerprint = (row: ReceiptSnapshot) =>
  createHash('sha256')
    .update(
      JSON.stringify(
        canonical({
          ...row,
          updatedAt: undefined,
          createdAt: undefined,
          actorId: undefined,
          error: undefined,
        }),
      ),
    )
    .digest('hex');
export const canSyncReceipt = (row: ReceiptSnapshot) =>
  !row.databaseId.startsWith('SIMULATION:') &&
  ['SUCCEEDED', 'NEEDS_REVIEW'].includes(row.status) &&
  !!row.targetId &&
  !!row.attemptedAt &&
  !!row.payload &&
  !!row.verification &&
  !row.verification.simulation;
export const currentReceiptCheck = (row: ReceiptSnapshot, check: ReceiptCheck | undefined) =>
  check?.fingerprint === receiptFingerprint(row) ? check : undefined;
export function missingReceiptIds(records: ReceiptSnapshot[], checks: ReceiptCheck[]) {
  return new Set(
    records
      .filter(
        (row) =>
          row.status === 'NEEDS_REVIEW' &&
          canSyncReceipt(row) &&
          currentReceiptCheck(
            row,
            checks.find((check) => check.receiptId === row.id),
          )?.status === 'MISSING',
      )
      .map((row) => row.id),
  );
}
export function publicReceiptCheck(row: ReceiptSnapshot, check?: ReceiptCheck) {
  const current = currentReceiptCheck(row, check);
  return current
    ? {
        receiptId: row.id,
        receiptVersion: row.version,
        status: current.status,
        message: current.message,
        version: current.version,
        checkedAt: current.checkedAt,
        targetId: current.target?.id ?? null,
        canEdit: current.status === 'MISSING' && canSyncReceipt(row),
        canRelink: current.status === 'RELINK_REQUIRED' && canSyncReceipt(row),
      }
    : null;
}
