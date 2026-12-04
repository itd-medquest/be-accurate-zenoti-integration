import { int, json, mysqlTable, text, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { currentTime, time } from './columns.js';
import { accurateReceipts } from './receipts.schema.js';
import { invoices } from './invoices.schema.js';
import { importBatches } from './imports.schema.js';
import type { AccurateReceiptResult } from '../../utils/accurate-receipt.js';

export type ReceiptSyncStatus = 'MATCHED' | 'MISSING' | 'RELINK_REQUIRED' | 'DIFFERENT' | 'ERROR';

export const accurateReceiptChecks = mysqlTable('accurate_receipt_checks', {
  receiptId: varchar('receipt_id', { length: 100 })
    .primaryKey()
    .references(() => accurateReceipts.id),
  status: varchar('status', { length: 32 }).$type<ReceiptSyncStatus>().notNull(),
  message: text('message').notNull(),
  target: json('target').$type<AccurateReceiptResult | null>(),
  fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
  version: int('version').notNull().default(1),
  generation: int('generation').notNull().default(0),
  checkedAt: time('checked_at').notNull().default(currentTime),
});

export const accurateReceiptArchives = mysqlTable(
  'accurate_receipt_archives',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    receiptId: varchar('receipt_id', { length: 100 })
      .notNull()
      .references(() => accurateReceipts.id),
    generation: int('generation').notNull(),
    snapshot: json('snapshot').$type<Record<string, unknown>>().notNull(),
    actorId: varchar('actor_id', { length: 100 }).notNull(),
    reason: varchar('reason', { length: 32 }).notNull(),
    createdAt: time('created_at').notNull().default(currentTime),
  },
  (table) => [uniqueIndex('receipt_archive_generation').on(table.receiptId, table.generation)],
);

export const invoiceRecoveryDrafts = mysqlTable(
  'invoice_recovery_drafts',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    invoiceId: varchar('invoice_id', { length: 100 })
      .notNull()
      .references(() => invoices.id),
    batchId: varchar('batch_id', { length: 100 })
      .notNull()
      .references(() => importBatches.id),
    originBatchId: varchar('origin_batch_id', { length: 100 })
      .notNull()
      .references(() => importBatches.id),
    generation: int('generation').notNull(),
    sourceVersion: int('source_version').notNull(),
    status: varchar('status', { length: 32 }).notNull().default('DRAFT'),
    actorId: varchar('actor_id', { length: 100 }).notNull(),
    createdAt: time('created_at').notNull().default(currentTime),
  },
  (table) => [
    uniqueIndex('invoice_recovery_batch').on(table.batchId),
    uniqueIndex('invoice_recovery_generation').on(table.invoiceId, table.generation),
  ],
);
