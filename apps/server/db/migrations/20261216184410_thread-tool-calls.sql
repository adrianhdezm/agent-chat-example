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
CREATE UNIQUE INDEX `thread_tool_calls_thread_id_position_idx` ON `thread_tool_calls` (`thread_id`,`position`);