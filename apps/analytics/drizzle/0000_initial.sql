CREATE TABLE "product_sales" (
	"simulation_id" uuid PRIMARY KEY NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"ranking" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"simulation_id" uuid NOT NULL,
	"order_count" integer NOT NULL,
	"revenue_cents" bigint NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	CONSTRAINT "sales_simulation_id_window_end_pk" PRIMARY KEY("simulation_id","window_end"),
	CONSTRAINT "nonnegative_order_count" CHECK ("sales"."order_count" >= 0),
	CONSTRAINT "nonnegative_revenue" CHECK ("sales"."revenue_cents" >= 0)
);
