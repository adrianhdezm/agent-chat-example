ALTER TABLE `agents` ADD `can_write` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `can_write` integer DEFAULT true NOT NULL;