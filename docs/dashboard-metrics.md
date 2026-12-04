# Combined dashboard metrics

The dashboard reads intgrte's database only. Opening it never requests Accurate balances, sends transactions, prepares receipt drafts, or changes stored source records.

## Population and identity

- Invoice documents originate in active import rows whose parent batches are neither DELETED nor ARCHIVED. Deleted rows are excluded. Unrelated seeded/demo invoice records without an active upload do not enter the dashboard.
- Draft uploads are included before a persisted invoice exists. The invoice ID, source ID and source invoice number are reconciled within a company so duplicate uploads and retries count once. Identical invoice numbers in different companies remain separate.
- Receipts reuse the same read-only projection as receipt history, including eligible payments that have not been reviewed yet. Only receipts connected to a visible uploaded invoice are included. One receipt workflow per invoice and mode is counted, including multiple payments or settlement stages; each stage is not a new dashboard document.
- Total documents includes invoice and receipt workflows, with a separate type breakdown. Local-only records and simulations remain visible in the total but are separately identified and never reported as actual delivery successes or failures.

## Mutually exclusive categories

| Category | Meaning |
| --- | --- |
| Synced | Actual invoice delivery has a successful stored target reference, or the live receipt workflow is fully settled with a successful reference. |
| Waiting | Valid unsubmitted invoices, receipt sources awaiting review, receipt drafts, queued jobs, and partial receipts with remaining settlement. |
| Processing | Invoice processing/sending or a receipt currently SENDING. A QUEUED receipt remains waiting. |
| Attention | Invalid source data, conflicts, delivery failures or review holds, or a current Accurate check reporting a missing/different/unavailable invoice. |
| Local | Submitted full redemption or free consultation saved without an Accurate transaction. |
| Simulation | Persisted invoice or receipt simulation; excluded from actual delivery status counts. |

The invariant is total = synced + waiting + processing + attention + local + simulation. The API retains the invoice/receipt breakdown; dashboard cards use short descriptive captions. Partial receipts stay waiting until the whole workflow settles. A stale check fingerprint cannot override a newer delivery.

## Period and health

The requested day count denotes complete WIB calendar days, including today. Invoices use upload dates; receipt history uses the saved payment date or source payment date. Future upload/payment days are excluded. An invoice outside the upload window can still contribute a receipt whose payment falls within the window. Current delivery state is shown for the scoped documents; this is not a historical status snapshot.

Integration health is round(100 * actual successes / completed actual delivery outcomes, 1). Completed outcomes include successes and attention cases that have an actual delivery attempt or historical successful delivery. Validation-only holds before delivery, drafts, queues, in-flight work, local records, and simulations are excluded from the denominator. No completed outcomes returns rate 0 with health.completed = 0; the UI displays an em dash. Actual failed outcomes with no successes display 0%.

## API and deployment

GET /api/dashboard retains its request schema and existing fields. Summary counts and trend now cover the combined document population. Additive response fields include summary.invoices/receipts/local/simulation/partial, breakdown, health, hasActiveWork, period, and recent[].dashboardStatus. The closed/open/outstanding composition and recent invoice list remain invoice-only. The recent status projection does not modify the stored sync status.

Queued/running work sets hasActiveWork so the client continues serial visible-tab polling. Drafts alone do not start polling.

Deploy the matching frontend and backend together. No MySQL schema change, migration, credential change, or cleanup of production data is required. The previous production discrepancy is corrected by changing the read model, not deleting records.

Tests use disposable MySQL schemas and mocked browser APIs. Coverage includes demo contamination, status classification, deduplication, deleted uploads, sync observations, partial/multiple-stage receipts, health denominators, WIB boundaries, branch isolation, responsive cards, filters, and queue polling.
