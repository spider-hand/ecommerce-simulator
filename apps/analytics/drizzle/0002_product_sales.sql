CREATE TABLE "product_sales" (
	"simulation_id" uuid PRIMARY KEY NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"ranking" jsonb NOT NULL
);
