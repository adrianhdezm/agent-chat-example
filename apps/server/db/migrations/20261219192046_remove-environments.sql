-- The copies first, as they refer to the environments: drizzle-kit writes these two the other way round, which fails.
DROP TABLE `working_copies`;--> statement-breakpoint
DROP TABLE `environments`;--> statement-breakpoint
ALTER TABLE `threads` DROP COLUMN `environment_id`;--> statement-breakpoint
ALTER TABLE `threads` DROP COLUMN `environment_name`;--> statement-breakpoint
ALTER TABLE `threads` DROP COLUMN `environment_text`;--> statement-breakpoint
ALTER TABLE `threads` DROP COLUMN `start_branch`;--> statement-breakpoint
ALTER TABLE `threads` DROP COLUMN `working_copy_id`;