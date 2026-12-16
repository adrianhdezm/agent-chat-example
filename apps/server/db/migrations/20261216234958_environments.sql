CREATE TABLE `environments` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`folder` text NOT NULL,
	`is_built_in` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `environments_folder_unique` ON `environments` (`folder`);--> statement-breakpoint
CREATE UNIQUE INDEX `environments_name_idx` ON `environments` (lower("name"));--> statement-breakpoint
ALTER TABLE `threads` ADD `environment_id` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `environment_name` text;--> statement-breakpoint
INSERT INTO `environments` (`id`, `name`, `folder`, `is_built_in`, `created_at`, `updated_at`) VALUES
	('defa0000-0000-4000-8000-000000000001', 'Default', 'default', true, 1797465000000, 1797465000000);
--> statement-breakpoint
UPDATE `threads` SET `environment_id` = 'defa0000-0000-4000-8000-000000000001', `environment_name` = 'Default'
	WHERE `id` NOT IN (SELECT `thread_id` FROM `thread_messages`);
