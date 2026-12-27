CREATE TABLE "sales" (
	"simulation_id" uuid PRIMARY KEY NOT NULL,
	"order_count" integer NOT NULL,
	"revenue_cents" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "nonnegative_order_count" CHECK ("sales"."order_count" >= 0),
	CONSTRAINT "nonnegative_revenue" CHECK ("sales"."revenue_cents" >= 0)
);
