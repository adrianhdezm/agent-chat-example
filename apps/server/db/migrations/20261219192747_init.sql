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
CREATE TABLE `thread_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`position` integer NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `thread_messages_thread_id_position_idx` ON `thread_messages` (`thread_id`,`position`);--> statement-breakpoint
CREATE TABLE `thread_sessions` (
	`thread_id` text PRIMARY KEY NOT NULL,
	`harness` text NOT NULL,
	`resume_state` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `thread_tool_calls` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`position` integer NOT NULL,
	`tool_use_id` text NOT NULL,
	`tool_name` text NOT NULL,
	`native_tool_name` text NOT NULL,
	`tool_input` text NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`last_message_id` text,
	`turns_before` integer NOT NULL,
	`started_at` integer NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `thread_tool_calls_thread_id_position_idx` ON `thread_tool_calls` (`thread_id`,`position`);--> statement-breakpoint
CREATE TABLE `thread_turns` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`position` integer NOT NULL,
	`outcome` text NOT NULL,
	`duration_ms` integer NOT NULL,
	`input_tokens` integer NOT NULL,
	`cached_input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`last_message_id` text,
	`ended_at` integer NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `thread_turns_thread_id_position_idx` ON `thread_turns` (`thread_id`,`position`);--> statement-breakpoint
CREATE TABLE `threads` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`has_own_title` integer NOT NULL,
	`agent_id` text DEFAULT 'c1a0de00-0000-4000-8000-000000000001' NOT NULL,
	`agent_name` text DEFAULT 'Claude' NOT NULL,
	`harness` text DEFAULT 'claude' NOT NULL,
	`model` text,
	`instructions` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`last_seen_at` integer,
	`last_finished_at` integer,
	`active_turn_started_at` integer,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`cached_input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
INSERT INTO `agents` (`id`, `name`, `harness`, `model`, `instructions`, `is_built_in`, `created_at`, `updated_at`) VALUES
	('c1a0de00-0000-4000-8000-000000000001', 'Claude', 'claude', NULL, '', true, 1797454371000, 1797454371000),
	('c0de0000-0000-4000-8000-000000000002', 'Codex', 'codex', NULL, '', true, 1797454371000, 1797454371000);
