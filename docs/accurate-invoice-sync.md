# Checking and reconnecting Sales Invoices in Accurate

Previously successful invoices can become unavailable when they are deleted directly in Accurate. Recreating the same number creates a new internal reference, while intgrte still retains the historical delivery reference. This feature checks the current remote state without changing the source invoice or automatically creating financial transactions.

## Finance workflow

- Use the Sync icon on an invoice row in a submitted live batch. The former Refresh preview action becomes Sync Accurate when the batch contains eligible live invoices.
- Bulk Sync checks each distinct eligible invoice sequentially, shows actual progress and a result summary, and can stop after the current check. It does not automatically reconnect or resend invoices.
- A matching original invoice remains Tersinkron. A confirmed absence, different data, replacement ID, or receipt-related hold is shown as Tidak tersinkron with its reason and last-check time. Connection, authorization, and malformed-response failures are Gagal diperiksa and do not authorize resubmission.
- When a replacement with the same number has matching customer, date, total, branch and IDR currency, Hubungkan ulang requires confirmation. Only the internal reference changes; no Accurate invoice is updated.
- When the exact-number search is empty and reading the original ID explicitly reports that the invoice is missing, Kirim ulang faktur offers a separate confirmation. The worker performs another exact-number lookup before any new POST. A newly appeared invoice blocks that write rather than being overwritten.
- Receipt review provides Periksa kembali sisa tagihan and Lihat Faktur Penjualan. The latter opens the correct batch and focuses the originating row, including the appropriate page. Unsaved receipt edits keep the existing leave confirmation.

## History and concurrency

Successful delivery records remain the source for existing receipt drafts. Current remote observations live in accurate_invoice_checks. Before a reference replacement or an explicitly confirmed new attempt, the complete previous delivery is retained in accurate_delivery_archives with its generation, actor and reason. Audit events separately record checks, reconnections and resubmissions.

Requests validate batch version, row ownership, company activity, current Finance/Super Admin authority, connection/database/branch consistency and the observation version. Confirmation rechecks Accurate before taking local locks, then rechecks the local delivery fingerprint, connection and receipt state under the invoice lock. Queued or running invoice work cannot be reset.

A successful, queued, sending, or attempted receipt prevents reference replacement and resubmission. A DRAFT receipt that has never been attempted remains intact, including its source fingerprint, mapping, custom rate, amounts and notes. Receipt enqueue and delivery also compare the current invoice ID with the ID verified during preflight, closing the race between a Sync and a receipt submission.

The original invoice ID is checked as well as the invoice number. A renamed original does not authorize a new invoice. Duplicate-number matches, wrong identity/currency/totals, access failures and incomplete vendor data require inspection. Simulation batches retain their existing local workflow and Refresh preview behavior.

## API and deployment

POST /imports/:id/rows/:rowId/accurate-sync accepts only a positive batch version. POST /imports/:id/rows/:rowId/accurate-sync/resolve additionally requires syncVersion, action (relink or resubmit), and confirmed=true. The client cannot supply a replacement ID, destination, payload or monetary amount. Bulk uses these same row checks rather than a separate financial bulk endpoint.

Apply MySQL migration 0004_clammy_sasquatch.sql with npm run db:migrate before starting the updated API or worker. It adds the two tables above and their foreign keys; existing table and column definitions are unchanged. Deploy the matching frontend and backend together.

This is an explicit point-in-time check. Further external changes can require another Sync. There is no background polling of Accurate and no automatic invoice creation during Sync. Tests use isolated MySQL schemas and mock vendor APIs, including confirmed resubmission and uncertain-write cases; no test writes a financial transaction to an actual Accurate database.
