CREATE TABLE `accurate_receipt_archives` (
	`id` varchar(100) NOT NULL,
	`receipt_id` varchar(100) NOT NULL,
	`generation` int NOT NULL,
	`snapshot` json NOT NULL,
	`actor_id` varchar(100) NOT NULL,
	`reason` varchar(32) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `accurate_receipt_archives_id` PRIMARY KEY(`id`),
	CONSTRAINT `receipt_archive_generation` UNIQUE(`receipt_id`,`generation`)
);
--> statement-breakpoint
CREATE TABLE `accurate_receipt_checks` (
	`receipt_id` varchar(100) NOT NULL,
	`status` varchar(32) NOT NULL,
	`message` text NOT NULL,
	`target` json,
	`fingerprint` varchar(64) NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`generation` int NOT NULL DEFAULT 0,
	`checked_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `accurate_receipt_checks_receipt_id` PRIMARY KEY(`receipt_id`)
);
--> statement-breakpoint
CREATE TABLE `invoice_recovery_drafts` (
	`id` varchar(100) NOT NULL,
	`invoice_id` varchar(100) NOT NULL,
	`batch_id` varchar(100) NOT NULL,
	`origin_batch_id` varchar(100) NOT NULL,
	`generation` int NOT NULL,
	`source_version` int NOT NULL,
	`status` varchar(32) NOT NULL DEFAULT 'DRAFT',
	`actor_id` varchar(100) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `invoice_recovery_drafts_id` PRIMARY KEY(`id`),
	CONSTRAINT `invoice_recovery_batch` UNIQUE(`batch_id`),
	CONSTRAINT `invoice_recovery_generation` UNIQUE(`invoice_id`,`generation`)
);
--> statement-breakpoint
ALTER TABLE `accurate_receipt_archives` ADD CONSTRAINT `accurate_receipt_archives_receipt_id_accurate_receipts_id_fk` FOREIGN KEY (`receipt_id`) REFERENCES `accurate_receipts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accurate_receipt_checks` ADD CONSTRAINT `accurate_receipt_checks_receipt_id_accurate_receipts_id_fk` FOREIGN KEY (`receipt_id`) REFERENCES `accurate_receipts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_recovery_drafts` ADD CONSTRAINT `invoice_recovery_drafts_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_recovery_drafts` ADD CONSTRAINT `invoice_recovery_drafts_batch_id_import_batches_id_fk` FOREIGN KEY (`batch_id`) REFERENCES `import_batches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_recovery_drafts` ADD CONSTRAINT `invoice_recovery_drafts_origin_batch_id_import_batches_id_fk` FOREIGN KEY (`origin_batch_id`) REFERENCES `import_batches`(`id`) ON DELETE no action ON UPDATE no action;