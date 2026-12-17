ALTER TABLE `environments` ADD `description` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `environments` ADD `variables` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `environments` ADD `archived_at` integer;--> statement-breakpoint
ALTER TABLE `threads` ADD `environment_text` text DEFAULT '' NOT NULL;