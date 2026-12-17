CREATE TABLE `working_copies` (
	`id` text PRIMARY KEY NOT NULL,
	`environment_id` text NOT NULL,
	`repositories` text NOT NULL,
	`branch` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`environment_id`) REFERENCES `environments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `environments` ADD `repositories` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `environments` ADD `setup_script` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `environments` ADD `setup_status` text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE `environments` ADD `setup_error` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `start_branch` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `working_copy_id` text;