ALTER TABLE `skills` ADD `is_user_invocable` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `thread_skills` ADD `is_user_invocable` integer DEFAULT true NOT NULL;