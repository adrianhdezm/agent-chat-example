CREATE TABLE `thread_sessions` (
	`thread_id` text PRIMARY KEY NOT NULL,
	`harness` text NOT NULL,
	`resume_state` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON UPDATE no action ON DELETE cascade
);
