CREATE TABLE `accurate_delivery_archives` (
	`id` varchar(100) NOT NULL,
	`invoice_id` varchar(100) NOT NULL,
	`generation` int NOT NULL,
	`snapshot` json NOT NULL,
	`actor_id` varchar(100) NOT NULL,
	`reason` varchar(32) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `accurate_delivery_archives_id` PRIMARY KEY(`id`),
	CONSTRAINT `accurate_delivery_archive_generation` UNIQUE(`invoice_id`,`generation`)
);
--> statement-breakpoint
CREATE TABLE `accurate_invoice_checks` (
	`invoice_id` varchar(100) NOT NULL,
	`status` varchar(32) NOT NULL,
	`message` text NOT NULL,
	`target` json,
	`fingerprint` varchar(64) NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`generation` int NOT NULL DEFAULT 0,
	`checked_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `accurate_invoice_checks_invoice_id` PRIMARY KEY(`invoice_id`)
);
--> statement-breakpoint
ALTER TABLE `accurate_delivery_archives` ADD CONSTRAINT `accurate_delivery_archives_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `accurate_invoice_checks` ADD CONSTRAINT `accurate_invoice_checks_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE no action ON UPDATE no action;