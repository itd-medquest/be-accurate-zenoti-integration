import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { randomUUID, randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { eq } from 'drizzle-orm';
import { createTestDatabase, closeTestDatabases } from './helpers/mysql-database.js';
import { emptyCandidate } from '../src/utils/import-validation.js';

Object.assign(process.env, {
  DATABASE_URL: await createTestDatabase(),
  NODE_ENV: 'test',
  RUN_WORKER: 'false',
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
  ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  FRONTEND_URL: 'http://localhost:3000',
});
const { db, closeDb } = await import('../src/db/index.js');
const { migrate } = await import('../src/db/migrate.js');
const s = await import('../src/db/schema/index.js');
const sync = await import('../src/services/invoice-reconciliation.service.js');
const receipts = await import('../src/services/receipts.service.js');
const delivery = await import('../src/services/receipt-delivery.service.js');
const worker = await import('../src/services/sync.service.js');
const { app } = await import('../src/app.js');
const { encrypt } = await import('../src/utils/encryption.js');
const { hashPassword } = await import('better-auth/crypto');
const { receiptSourceGroups } = await import('../src/utils/receipt-amounts.js');
const { getImport } = await import('../src/services/import.service.js');
const { getImportOverview } = await import('../src/services/import-overview.service.js');
const { importOverviewQuerySchema } =
  await import('../src/validations/import-overview.validation.js');
const nativeFetch = globalThis.fetch;
const actorId = randomUUID();
const cookies: Record<string, string> = {};
type Remote = {
  id: string;
  number: string;
  totalAmount: number;
  primeOwing: number;
  branchId: number;
  customerId: number;
  currencyId: number;
  customer: { id: number; customerNo: string };
  currency: { id: number; code: string };
  transDate: string;
};
const remote = new Map<string, Remote>();
let writes = 0,
  reads = 0,
  serial = 1000,
  mode = 'normal',
  databaseId = '99';
let readHook: (() => Promise<void>) | undefined;
let server: Server,
  base = '';
const accounts = [
  {
    id: 101,
    no: '110101',
    name: 'Test Bank',
    accountType: 'CASH_BANK',
    suspended: false,
    currency: { id: 50, code: 'IDR' },
  },
  {
    id: 201,
    no: '610001',
    name: 'Test Fee',
    accountType: 'EXPENSE',
    suspended: false,
    currency: { id: 50, code: 'IDR' },
  },
];
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (!url.hostname.endsWith('.accurate.id')) return nativeFetch(input, init);
  reads++;
  if (readHook) {
    const hook = readHook;
    readHook = undefined;
    await hook();
  }
  if (url.pathname === '/api/api-token.do')
    return Response.json({
      s: true,
      d: { database: { id: databaseId, alias: 'Test', host: 'https://public.accurate.id' } },
    });
  if (url.pathname.endsWith('/sales-invoice/list.do')) {
    if (mode === 'network') throw new Error('Offline');
    if (mode === 'denied')
      return Response.json({ s: false, d: ['Tidak memiliki hak akses'] }, { status: 403 });
    if (mode === 'malformed') return Response.json({ s: true, d: null });
    return Response.json({
      s: true,
      d: [...remote.values()]
        .filter((row) => row.number === url.searchParams.get('filter.number.val'))
        .map((row) => ({ id: row.id, number: row.number })),
    });
  }
  if (url.pathname.endsWith('/sales-invoice/detail.do')) {
    const row = remote.get(url.searchParams.get('id') ?? '');
    return Response.json(
      row ? { s: true, d: row } : { s: false, d: ['Faktur Penjualan tidak tepat'] },
    );
  }
  if (url.pathname.endsWith('/glaccount/detail.do'))
    return Response.json({
      s: true,
      d: accounts.find((row) => String(row.id) === url.searchParams.get('id')),
    });
  if (url.pathname.endsWith('/glaccount/list.do')) return Response.json({ s: true, d: accounts });
  if (url.pathname.endsWith('/sales-invoice/save.do')) {
    writes++;
    const body = new URLSearchParams(String(init?.body));
    assert.equal(init?.method, 'POST');
    assert.equal(body.has('id'), false);
    const row: Remote = {
      id: String(++serial),
      number: body.get('number')!,
      totalAmount: 199000,
      primeOwing: 199000,
      branchId: 300,
      customerId: 501,
      currencyId: 50,
      customer: { id: 501, customerNo: body.get('customerNo')! },
      currency: { id: 50, code: 'IDR' },
      transDate: body.get('transDate')!,
    };
    remote.set(row.id, row);
    if (mode === 'timeout-after-save') throw new Error('Lost response after commit');
    return Response.json({ s: true, r: { id: row.id } });
  }
  throw new Error(`Unexpected vendor route: ${url.pathname}`);
};

before(async () => {
  await migrate();
  const password = randomBytes(24).toString('hex');
  const hash = await hashPassword(password);
  await db.insert(s.integrationConfigs).values({
    id: 'accurate',
    enabled: true,
    encryptedSecret: encrypt(
      JSON.stringify({
        version: 1,
        apiToken: randomBytes(24).toString('hex'),
        signatureSecret: randomBytes(24).toString('hex'),
        mode: 'live',
        taxPolicy: 'gross-no-tax',
      }),
    ),
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test address');
  base = `http://127.0.0.1:${address.port}`;
  for (const role of ['finance', 'super_admin', 'viewer']) {
    const id = role === 'finance' ? actorId : randomUUID();
    const email = `${role}@reconciliation.example.test`;
    await db.insert(s.user).values({ id, name: role, email, role, active: true });
    await db
      .insert(s.account)
      .values({
        id: randomUUID(),
        userId: id,
        accountId: id,
        providerId: 'credential',
        password: hash,
      });
    const response = await nativeFetch(base + '/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(response.status, 200);
    cookies[role] = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
  }
});
after(async () => {
  globalThis.fetch = nativeFetch;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDb();
  await closeTestDatabases();
});

async function fixture() {
  mode = 'normal';
  databaseId = '99';
  readHook = undefined;
  const invoiceId = randomUUID(),
    branchId = randomUUID(),
    batchId = randomUUID(),
    fileId = randomUUID(),
    rowId = randomUUID();
  const targetId = String(++serial),
    number = `SYNC-${serial}`,
    receiptNumber = `RECEIPT-${serial}`;
  const items = [
    {
      id: 'item',
      name: 'Service',
      kind: 'service' as const,
      quantity: 1,
      unitPrice: 199000,
      discount: 0,
      tax: 0,
      mapped: true,
    },
  ];
  const payments = [
    {
      id: `${invoiceId}:receipt:${receiptNumber}:1`,
      amount: 199000,
      method: 'qris' as const,
      paidAt: '2026-11-06T00:00:00+07:00',
    },
  ];
  await db
    .insert(s.branches)
    .values({
      id: branchId,
      name: number,
      centerId: number,
      accurateDatabaseId: '99',
      accurateBranchId: '300',
    });
  await db
    .insert(s.accurateDestinations)
    .values({
      branchId,
      databaseId: '99',
      databaseName: 'Test',
      targetBranchId: '300',
      targetBranchName: 'Test',
    });
  await db
    .insert(s.invoices)
    .values({
      id: invoiceId,
      sourceId: invoiceId,
      branchId,
      number,
      customer: 'Customer',
      customerId: 'CUSTOMER',
      date: new Date('2026-11-06T00:00:00+07:00'),
      businessStatus: 'CLOSED',
      paymentStatus: 'PAID',
      syncStatus: 'SYNCED',
      total: 199000,
      outstanding: 0,
      items,
      payments,
    });
  const payload = {
    number,
    customerNo: 'CUSTOMER',
    branchId: '300',
    transDate: '06/11/2026',
    currencyCode: 'IDR',
    'detailItem[0].itemNo': 'SERVICE',
    'detailItem[0].quantity': '1',
    'detailItem[0].unitPrice': '199000',
  };
  await db
    .insert(s.accurateDeliveries)
    .values({
      invoiceId,
      branchId,
      databaseId: '99',
      targetBranchId: '300',
      sourceVersion: 1,
      requestedNumber: number,
      payload,
      expectedTotal: 199000,
      status: 'SUCCEEDED',
      attemptedAt: new Date('2026-11-20T00:00:00Z'),
      targetId,
      targetNumber: number,
    });
  await db
    .insert(s.importBatches)
    .values({ id: batchId, branchId, uploaderId: actorId, status: 'SUBMITTED' });
  await db
    .insert(s.importFiles)
    .values({
      id: fileId,
      batchId,
      name: 'source.pdf',
      storedName: 'isolated.pdf',
      hash: 'test',
      size: 1,
      format: 'PDF',
    });
  const candidate = {
    ...emptyCandidate('PDF'),
    sourceId: invoiceId,
    sourceInvoiceNumber: number,
    number: receiptNumber,
    customer: 'Customer',
    customerId: 'CUSTOMER',
    businessStatus: 'CLOSED',
    date: '2026-11-06',
    subtotal: 199000,
    total: 199000,
    totalPaid: 199000,
    outstanding: 0,
    items,
    payments,
  };
  await db
    .insert(s.importRows)
    .values({ id: rowId, batchId, fileId, position: 1, candidate, status: 'QUEUED', invoiceId });
  const target: Remote = {
    id: targetId,
    number,
    totalAmount: 199000,
    primeOwing: 199000,
    branchId: 300,
    customerId: 501,
    currencyId: 50,
    customer: { id: 501, customerNo: 'CUSTOMER' },
    currency: { id: 50, code: 'IDR' },
    transDate: '06/11/2026',
  };
  remote.set(targetId, target);
  const mappingId = randomUUID();
  await db
    .insert(s.receiptAccountMappings)
    .values({
      id: mappingId,
      branchId,
      databaseId: '99',
      bank: 'BCA',
      method: 'QRIS',
      accountId: '101',
      accountNo: '110101',
      accountName: 'Test Bank',
      feeAccountId: '201',
      feeAccountNo: '610001',
      feeAccountName: 'Test Fee',
    });
  const draft = await receipts.prepareReceipt(
    invoiceId,
    receiptSourceGroups(payments)[0].key,
    actorId,
  );
  const saved = await receipts.saveReceiptDraft(
    draft.id,
    {
      version: draft.version,
      mappingId,
      mappingVersion: 1,
      paymentDate: '2026-11-07',
      paymentReference: receiptNumber,
      notes: 'Keep this note',
    },
    actorId,
  );
  return {
    invoiceId,
    branchId,
    batchId,
    rowId,
    target,
    payload,
    draft: saved,
    scope: { batchId, rowId, version: 1, actorId },
  };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
const stored = async (f: Fixture) =>
  (
    await db
      .select()
      .from(s.accurateDeliveries)
      .where(eq(s.accurateDeliveries.invoiceId, f.invoiceId))
  )[0];
function recreate(f: Fixture) {
  remote.delete(f.target.id);
  const target = { ...f.target, id: String(++serial) };
  remote.set(target.id, target);
  return target;
}

test('an unchanged live invoice is checked without writes or losing historical success', async () => {
  const f = await fixture(),
    priorWrites = writes;
  const result = await sync.checkInvoice(f.scope);
  assert.equal(result.status, 'MATCHED');
  assert.equal(writes, priorWrites);
  assert.equal((await stored(f)).targetId, f.target.id);
  assert.equal((await getImport(f.batchId)).rows[0].accurateSync?.status, 'MATCHED');
});

test('recreated invoice relinks only after confirmation and restores the existing receipt balance without changing its source or rate', async () => {
  const f = await fixture(),
    newer = recreate(f),
    priorWrites = writes;
  const before = await receipts.receiptDetail(f.draft.id);
  assert.equal(before.balance, null);
  assert.match(before.delivery.message, /lakukan Sync/);
  assert.equal(before.invoice.sourceBatch?.batchId, f.batchId);
  const check = await sync.checkInvoice(f.scope);
  assert.equal(check.status, 'RELINK_REQUIRED');
  assert.equal((await stored(f)).targetId, f.target.id);
  assert.equal((await getImport(f.batchId)).rows[0].accurateSync?.canRelink, true);
  await sync.resolveInvoice(f.scope, check.version, 'relink');
  assert.equal((await stored(f)).targetId, newer.id);
  assert.equal(writes, priorWrites);
  const after = await receipts.receiptDetail(f.draft.id);
  assert.equal(after.balance?.outstanding, 199000);
  assert.equal(after.delivery.enabled, true);
  assert.deepEqual(after.draft, before.draft);
  const archives = await db
    .select()
    .from(s.accurateDeliveryArchives)
    .where(eq(s.accurateDeliveryArchives.invoiceId, f.invoiceId));
  assert.equal(archives.length, 1);
  assert.equal(archives[0].snapshot.targetId, f.target.id);
  assert.deepEqual(archives[0].snapshot.payload, f.payload);
  await assert.rejects(sync.resolveInvoice(f.scope, check.version, 'relink'), /Sync berubah/);
});

test('confirmed missing invoice queues one archived new delivery and preserves the receipt draft', async () => {
  const f = await fixture();
  remote.delete(f.target.id);
  const check = await sync.checkInvoice(f.scope),
    priorWrites = writes;
  assert.equal(check.status, 'MISSING');
  assert.equal((await stored(f)).status, 'SUCCEEDED');
  const overview = await getImportOverview(importOverviewQuerySchema.parse({ branch: f.branchId }));
  assert.equal(overview.summary.failed, 1);
  assert.equal(overview.summary.sent, 0);
  const results = await Promise.allSettled([
    sync.resolveInvoice(f.scope, check.version, 'resubmit'),
    sync.resolveInvoice(f.scope, check.version, 'resubmit'),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(writes, priorWrites);
  assert.equal((await db.select().from(s.jobs).where(eq(s.jobs.invoiceId, f.invoiceId))).length, 1);
  assert.equal(await worker.processOne(), true);
  assert.equal(writes, priorWrites + 1);
  assert.notEqual((await stored(f)).targetId, f.target.id);
  assert.equal((await stored(f)).status, 'SUCCEEDED');
  const batch = await getImport(f.batchId);
  assert.equal(batch.rows[0].accurateSync?.status, 'MATCHED');
  assert.equal((await receipts.receiptDetail(f.draft.id)).delivery.enabled, true);
});

test('a remote invoice appearing before confirmation or before the worker prevents a duplicate financial write', async () => {
  const f = await fixture();
  remote.delete(f.target.id);
  const check = await sync.checkInvoice(f.scope),
    priorWrites = writes;
  recreate(f);
  await assert.rejects(
    sync.resolveInvoice(f.scope, check.version, 'resubmit'),
    /Kondisi faktur.*berubah/,
  );
  assert.equal(writes, priorWrites);
  assert.equal((await stored(f)).targetId, f.target.id);
  remote.delete([...remote.values()].find((row) => row.number === f.target.number)!.id);
  const second = await sync.checkInvoice(f.scope);
  await sync.resolveInvoice(f.scope, second.version, 'resubmit');
  recreate(f);
  await worker.processOne();
  assert.equal(writes, priorWrites);
  assert.equal((await stored(f)).status, 'NEEDS_REVIEW');
});

test('a resubmission with a lost response reconciles its committed invoice without a second POST', async () => {
  const f = await fixture();
  remote.delete(f.target.id);
  const check = await sync.checkInvoice(f.scope);
  const priorWrites = writes;
  await sync.resolveInvoice(f.scope, check.version, 'resubmit');
  mode = 'timeout-after-save';
  await worker.processOne();
  assert.equal(writes, priorWrites + 1);
  assert.equal((await stored(f)).status, 'NEEDS_REVIEW');
  assert.ok((await stored(f)).attemptedAt);
  mode = 'normal';
  await worker.enqueue(f.invoiceId, actorId);
  await worker.processOne();
  assert.equal(writes, priorWrites + 1);
  assert.equal((await stored(f)).status, 'SUCCEEDED');
  assert.equal((await getImport(f.batchId)).rows[0].accurateSync?.status, 'MATCHED');
  assert.equal((await db.select().from(s.accurateDeliveryArchives).where(eq(s.accurateDeliveryArchives.invoiceId, f.invoiceId))).length, 1);
});

for (const state of ['network', 'denied', 'malformed'])
  test(`${state} failure is not classified as a missing invoice`, async () => {
    const f = await fixture();
    remote.delete(f.target.id);
    mode = state;
    const check = await sync.checkInvoice(f.scope);
    assert.equal(check.status, 'ERROR');
    assert.equal((await getImport(f.batchId)).rows[0].accurateSync?.canResubmit, false);
    await assert.rejects(sync.resolveInvoice(f.scope, check.version, 'resubmit'), /Sync berubah/);
  });

for (const field of ['total', 'customer', 'branch', 'currency', 'date'])
  test(`a recreated invoice with a different ${field} cannot be adopted`, async () => {
    const f = await fixture(),
      target = recreate(f);
    if (field === 'total') target.totalAmount++;
    if (field === 'customer') target.customer = { id: 502, customerNo: 'OTHER' };
    if (field === 'branch') target.branchId++;
    if (field === 'currency') target.currency = { id: 51, code: 'USD' };
    if (field === 'date') target.transDate = '07/11/2026';
    assert.equal((await sync.checkInvoice(f.scope)).status, 'DIFFERENT');
    assert.equal((await stored(f)).targetId, f.target.id);
  });

test('a renamed original and duplicate-number matches are held without authorizing a new invoice', async () => {
  const f = await fixture();
  f.target.number += '-RENAMED';
  assert.equal((await sync.checkInvoice(f.scope)).status, 'DIFFERENT');
  f.target.number = f.payload.number;
  remote.set(String(++serial), { ...f.target, id: String(serial) });
  assert.equal((await sync.checkInvoice(f.scope)).status, 'ERROR');
});

for (const status of ['SUCCEEDED', 'QUEUED', 'SENDING', 'NEEDS_REVIEW'])
  test(`${status} receipt prevents reference changes`, async () => {
    const f = await fixture();
    recreate(f);
    await db
      .update(s.accurateReceipts)
      .set({
        status,
        ...(status === 'SUCCEEDED' || status === 'NEEDS_REVIEW' ? { attemptedAt: new Date() } : {}),
      })
      .where(eq(s.accurateReceipts.id, f.draft.id));
    assert.equal((await sync.checkInvoice(f.scope)).status, 'HELD');
    assert.equal((await stored(f)).targetId, f.target.id);
  });

test('a receipt queued after Sync blocks confirmation, and stale versions never replace the reference', async () => {
  const f = await fixture();
  recreate(f);
  const check = await sync.checkInvoice(f.scope);
  await db
    .update(s.accurateReceipts)
    .set({ status: 'QUEUED' })
    .where(eq(s.accurateReceipts.id, f.draft.id));
  await assert.rejects(
    sync.resolveInvoice(f.scope, check.version, 'relink'),
    /penerimaan.*diproses/i,
  );
  await db
    .update(s.accurateReceipts)
    .set({ status: 'DRAFT' })
    .where(eq(s.accurateReceipts.id, f.draft.id));
  await sync.checkInvoice(f.scope);
  await assert.rejects(sync.resolveInvoice(f.scope, check.version, 'relink'), /Sync berubah/);
});

test('changed database, inactive company, modified source and revoked authority do not change invoice references', async () => {
  const f = await fixture();
  recreate(f);
  databaseId = 'OTHER';
  assert.equal((await sync.checkInvoice(f.scope)).status, 'ERROR');
  databaseId = '99';
  await db.update(s.branches).set({ active: false }).where(eq(s.branches.id, f.branchId));
  await assert.rejects(sync.checkInvoice(f.scope), /Batch berubah/);
  await db.update(s.branches).set({ active: true }).where(eq(s.branches.id, f.branchId));
  await db.update(s.invoices).set({ version: 2 }).where(eq(s.invoices.id, f.invoiceId));
  await assert.rejects(sync.checkInvoice(f.scope), /Sync hanya/);
  await db.update(s.invoices).set({ version: 1 }).where(eq(s.invoices.id, f.invoiceId));
  readHook = async () => {
    await db.update(s.user).set({ active: false }).where(eq(s.user.id, actorId));
  };
  await assert.rejects(sync.checkInvoice(f.scope), /Akses pengguna/);
  await db.update(s.user).set({ active: true }).where(eq(s.user.id, actorId));
  assert.equal((await stored(f)).targetId, f.target.id);
});

test('a changed invoice reference between receipt preflight and enqueue invalidates the prepared receipt', async () => {
  const f = await fixture();
  const newer = { ...f.target, id: String(++serial) };
  remote.set(newer.id, newer);
  readHook = async () => {
    await db
      .update(s.accurateDeliveries)
      .set({ targetId: newer.id })
      .where(eq(s.accurateDeliveries.invoiceId, f.invoiceId));
  };
  await assert.rejects(
    delivery.submitReceipt(f.draft.id, f.draft.version, actorId),
    /Referensi faktur diperbarui/,
  );
  const [draft] = await db
    .select()
    .from(s.accurateReceipts)
    .where(eq(s.accurateReceipts.id, f.draft.id));
  assert.equal(draft.status, 'DRAFT');
  assert.equal(draft.attemptedAt, null);
});

test('HTTP Sync and resolution enforce roles, strict inputs, confirmation and batch-row scope', async () => {
  const f = await fixture(),
    beforeReads = reads;
  const path = `/api/imports/${f.batchId}/rows/${f.rowId}/accurate-sync`;
  const request = (role: string, suffix = '', body: unknown = { version: 1 }) =>
    nativeFetch(base + path + suffix, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        ...(cookies[role] ? { Cookie: cookies[role] } : {}),
      },
      body: JSON.stringify(body),
    });
  assert.equal((await request('anonymous')).status, 401);
  assert.equal((await request('viewer')).status, 403);
  assert.equal((await request('finance', '', { version: 1, targetId: '9999' })).status, 400);
  assert.equal(
    (
      await request('finance', '/resolve', {
        version: 1,
        syncVersion: 1,
        action: 'resubmit',
        confirmed: false,
      })
    ).status,
    400,
  );
  assert.equal(reads, beforeReads);
  assert.equal((await request('finance')).status, 200);
  assert.equal((await request('super_admin')).status, 200);
  await db
    .update(s.importBatches)
    .set({ status: 'PREVIEW' })
    .where(eq(s.importBatches.id, f.batchId));
  assert.equal((await request('finance')).status, 409);
});
