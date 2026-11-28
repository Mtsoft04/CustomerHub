BEGIN;

SET LOCAL lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "activity_type" AS ENUM ('NOTE', 'CALL', 'EMAIL', 'MEETING');

-- CreateTable
CREATE TABLE "customer_activities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "type" "activity_type" NOT NULL,
    "subject" VARCHAR(160) NOT NULL,
    "notes" TEXT,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "customer_activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_activities_timeline_idx" ON "customer_activities"("customer_id", "deleted_at", "occurred_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "customer_activities_author_id_idx" ON "customer_activities"("author_id");

-- AddForeignKey
ALTER TABLE "customer_activities" ADD CONSTRAINT "customer_activities_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_activities" ADD CONSTRAINT "customer_activities_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
