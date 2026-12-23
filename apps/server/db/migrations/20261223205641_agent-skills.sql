CREATE TABLE `thread_skills` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`skill_id` text NOT NULL,
	`version` integer NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`instructions` text NOT NULL,
	`files` text NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `thread_skills_thread_id_name_idx` ON `thread_skills` (`thread_id`,`name`);--> statement-breakpoint
ALTER TABLE `agents` ADD `skill_ids` text DEFAULT '[]' NOT NULL;