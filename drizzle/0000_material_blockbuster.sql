CREATE TABLE `gym_chunks` (
	`uid` text NOT NULL,
	`part` integer NOT NULL,
	`data` blob NOT NULL,
	PRIMARY KEY(`uid`, `part`)
);
--> statement-breakpoint
CREATE TABLE `gym_write_guards` (
	`uid` text PRIMARY KEY NOT NULL,
	`expected` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `gym_profiles` (
	`uid` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`wid` text NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER gym_expected_revision BEFORE INSERT ON gym_write_guards
WHEN COALESCE((SELECT revision FROM gym_profiles WHERE uid=NEW.uid),0) != NEW.expected
BEGIN SELECT RAISE(ABORT,'gym_revision_conflict'); END;
