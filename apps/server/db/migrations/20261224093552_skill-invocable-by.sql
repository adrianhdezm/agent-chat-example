ALTER TABLE `skills` ADD `invocable_by` text DEFAULT 'anyone' NOT NULL;--> statement-breakpoint
UPDATE `skills` SET `invocable_by` = 'agent' WHERE `is_user_invocable` = 0;--> statement-breakpoint
ALTER TABLE `skills` DROP COLUMN `is_user_invocable`;--> statement-breakpoint
ALTER TABLE `thread_skills` ADD `invocable_by` text DEFAULT 'anyone' NOT NULL;--> statement-breakpoint
UPDATE `thread_skills` SET `invocable_by` = 'agent' WHERE `is_user_invocable` = 0;--> statement-breakpoint
ALTER TABLE `thread_skills` DROP COLUMN `is_user_invocable`;