# Accurate receipt Sync and editable recovery

Finance and Super Admin can check previously successful actual receipts from history, a receipt detail, or a serial bulk action scoped to the current company/search/payment-period/status filters. Bulk targets include all matching pages. `Muat ulang` continues to refresh Intgrte data only. Simulation receipts never enter the actual Sync flow.

## Observations

- **MATCHED / Tersinkron:** the stored ID and exact receipt number resolve to the same, financially matching receipt.
- **MISSING / Tidak tersinkron:** both the exact-number lookup and the previous ID confirm absence. Only a recognized missing-record response in a valid HTTP 200 Accurate envelope proves absence. Access denial, malformed responses, timeouts, rate limits, and server failures never do.
- **RELINK_REQUIRED / Tidak tersinkron:** the original ID is absent and the same receipt number resolves to a replacement whose invoice, customer, branch, currency, bank, date, payment method, gross/net amounts and expense allocation match. Free-text descriptions may differ on manually recreated receipts. Updating the local reference requires confirmation and a fresh lookup; no payment is posted by this action.
- **DIFFERENT / Tidak tersinkron:** renamed receipts, inconsistent ID/number lookups, or different financial details remain held for Finance review.
- **ERROR / Gagal diperiksa:** the last receipt delivery state remains unchanged, and the result does not authorize recovery.

Automatic relinking requires the same receipt number. A manually recreated receipt with a different number is never guessed from its amount. Even when the original cannot be found, recovery cannot open if another manual receipt has already cleared the invoice balance.

## Editing and sending again

`Edit & kirim ulang` checks absence again, verifies the current invoice balance, archives the previous snapshot, and opens a local draft. Finance must select the bank mapping, save any changes, review the result, and explicitly confirm a new submission. The original receipt number and stage suffix are retained: recovering receipt `RC-A` does not create a new `RC-B` stage. Source payments are immutable.

Missing stages no longer count as settled receivables. Other proven-missing stages reserve their original amounts until they are recovered, preventing one draft from consuming their allocation. Recovery proceeds one draft per source payment at a time; successful later stages retain their IDs, amounts, fees and suffixes. Unknown, queued and sending stages still block conflicting writes. Fee rounding uses the unchanged successful stages and the edited draft's selected rate.

Invoice recovery now offers the same opportunity to edit. A confirmed missing invoice opens a separate preview batch referencing the same immutable uploaded document. The previous batch and delivery archive remain available. The normal invoice review, item corrections and mapping controls apply to the recovery draft. Source identity and totals remain immutable. Submission rechecks absence, versions, company connection, mappings and receipt holds, updates the source version and queues one new delivery. A recovery draft can be resumed from the original batch or cancelled; cancelling restores the ability to Sync the original reference. A manually recreated invoice appearing during review prevents submission and prompts cancellation followed by Sync.

Invoice Sync also checks terminal `FAILED` and `NEEDS_REVIEW` deliveries. A failed delivery with no attempted write and no remote invoice can open a correction draft; a matching existing invoice requires confirmed relinking instead. The worker records definitive API write rejections from valid HTTP 200 rejection envelopes, tied to the exact attempt, version, payload and destination; after another empty lookup, those rejected attempts can also open a correction draft. Timeouts, server failures, stale rejection evidence and historical attempts without definitive rejection evidence remain held when no confirmed target exists. Cancelling recovery restores the original failed/successful state. Invalid old item totals do not prevent opening a correction draft, but the corrected draft must pass the normal validation before submission. Sync and recovery actions are available inside the submitted invoice's review dialog; opening or resuming recovery navigates directly into its editable review.

Every check and resolution rechecks Finance/Super Admin authority, company activation, document/version fingerprints, connection identity and concurrent work under transaction locks. Snapshot archives and audits preserve earlier generations. Sync itself never posts a financial transaction. Existing uncertain-write reconciliation remains available for attempts that never obtained a confirmed target ID.

## API and deployment

- `GET /api/receipts/accurate-sync/targets` uses the receipt history filters and returns `{ id, version, number }[]` without pagination truncation.
- `POST /api/receipts/:id/accurate-sync` accepts `{ version }`.
- `POST /api/receipts/:id/accurate-sync/resolve` accepts `{ version, syncVersion, action: "relink" | "edit", confirmed: true }`.
- Invoice resolution additionally accepts `action: "edit"`; existing `relink` and `resubmit` inputs retain compatibility.
- Receipt history/detail add current `accurateSync` metadata and available Sync targets. Dashboard counts follow the updated stored workflow states.

Deploy the matching frontend/backend and run `npm run db:migrate` before serving the new backend. Migration **0005_receipt_sync_recovery** adds `accurate_receipt_checks`, `accurate_receipt_archives`, and `invoice_recovery_drafts`. Existing column definitions and historical migrations are unchanged. The migration has already been applied to the local development database; no production data or Accurate transaction is changed by development tests.

Validation uses disposable MySQL databases, intercepted vendor APIs, and mocked browser sessions. It covers absence, replacement IDs, financial mismatches, failed reads, stale confirmations, partial payments, multiple missing stages, preserved source files, cancellation, edited invoice resubmission, roles and responsive UI.
