CREATE TABLE "inventory" (
	"simulation_id" uuid NOT NULL,
	"product_id" text NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "inventory_simulation_id_product_id_pk" PRIMARY KEY("simulation_id","product_id"),
	CONSTRAINT "nonnegative_stock" CHECK ("inventory"."quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "simulations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "valid_close_time" CHECK ("simulations"."closed_at" >= "simulations"."started_at")
);
--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_simulation_id_simulations_id_fk" FOREIGN KEY ("simulation_id") REFERENCES "public"."simulations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "simulations_one_open" ON "simulations" USING btree ((1)) WHERE "simulations"."closed_at" IS NULL;