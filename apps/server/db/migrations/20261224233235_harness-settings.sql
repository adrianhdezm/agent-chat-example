CREATE TABLE `harness_settings` (
	`harness` text PRIMARY KEY NOT NULL,
	`default_model` text,
	`is_default` integer DEFAULT false NOT NULL
);
