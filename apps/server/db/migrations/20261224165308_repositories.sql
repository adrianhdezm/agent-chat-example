CREATE TABLE `repositories` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`folder` text NOT NULL,
	`github_name` text,
	`branch` text,
	`can_push` integer,
	`status` text NOT NULL,
	`error` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `repositories_project_id_name_idx` ON `repositories` (`project_id`,lower("name"));--> statement-breakpoint
CREATE TABLE `thread_worktrees` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`name` text NOT NULL,
	`repository_folder` text NOT NULL,
	`folder` text NOT NULL,
	`branch` text NOT NULL,
	`is_ready` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `thread_worktrees_thread_id_name_idx` ON `thread_worktrees` (`thread_id`,`name`);