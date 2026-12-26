CREATE TABLE "customers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"icon_path" text NOT NULL,
	"unit_price_cents" integer NOT NULL,
	"initial_quantity" integer NOT NULL,
	CONSTRAINT "positive_price" CHECK ("products"."unit_price_cents" > 0),
	CONSTRAINT "nonnegative_quantity" CHECK ("products"."initial_quantity" >= 0)
);
