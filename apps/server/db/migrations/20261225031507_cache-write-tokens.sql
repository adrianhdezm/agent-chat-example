ALTER TABLE `thread_turns` ADD `cache_write_input_tokens` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `cache_write_input_tokens` integer DEFAULT 0 NOT NULL;