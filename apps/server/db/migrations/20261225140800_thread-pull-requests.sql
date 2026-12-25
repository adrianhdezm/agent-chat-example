-- IF NOT EXISTS, as a database may have the same table from this migration before it was made anew.
CREATE TABLE IF NOT EXISTS `thread_pull_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`name` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`github_name` text NOT NULL,
	`base` text NOT NULL,
	`state` text DEFAULT 'proposed' NOT NULL,
	`number` integer,
	`url` text,
	`pushed_commit` text,
	FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `thread_pull_requests_thread_id_name_idx` ON `thread_pull_requests` (`thread_id`,`name`);