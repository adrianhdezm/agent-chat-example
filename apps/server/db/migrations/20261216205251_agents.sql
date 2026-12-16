CREATE TABLE `agents` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`harness` text NOT NULL,
	`model` text,
	`instructions` text NOT NULL,
	`is_built_in` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agents_name_idx` ON `agents` (lower("name"));--> statement-breakpoint
ALTER TABLE `threads` ADD `agent_id` text DEFAULT 'c1a0de00-0000-4000-8000-000000000001' NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `agent_name` text DEFAULT 'Claude' NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `model` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `instructions` text DEFAULT '' NOT NULL;--> statement-breakpoint
INSERT INTO `agents` (`id`, `name`, `harness`, `model`, `instructions`, `is_built_in`, `created_at`, `updated_at`) VALUES
	('c1a0de00-0000-4000-8000-000000000001', 'Claude', 'claude', NULL, '', true, 1797454371000, 1797454371000),
	('c0de0000-0000-4000-8000-000000000002', 'Codex', 'codex', NULL, '', true, 1797454371000, 1797454371000);
--> statement-breakpoint
UPDATE `threads` SET `agent_id` = 'c0de0000-0000-4000-8000-000000000002', `agent_name` = 'Codex' WHERE `harness` = 'codex';
