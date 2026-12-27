ALTER TABLE "sales" RENAME COLUMN "updated_at" TO "window_end";--> statement-breakpoint
ALTER TABLE "sales" DROP CONSTRAINT "sales_pkey";--> statement-breakpoint
ALTER TABLE "sales" ALTER COLUMN "revenue_cents" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_simulation_id_window_end_pk" PRIMARY KEY("simulation_id","window_end");