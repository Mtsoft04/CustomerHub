BEGIN;
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "department" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "secondary_phone" TEXT;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "billing_address" TEXT,
ADD COLUMN     "company_size" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "deleted_by_id" UUID,
ADD COLUMN     "district" TEXT,
ADD COLUMN     "industry" TEXT,
ADD COLUMN     "legal_name" TEXT,
ADD COLUMN     "postal_code" TEXT,
ADD COLUMN     "province" TEXT,
ADD COLUMN     "registration_number" TEXT,
ADD COLUMN     "trading_name" TEXT,
ADD COLUMN     "updated_by_id" UUID,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX "customers_workspace_id_deleted_at_created_at_id_idx" ON "customers"("workspace_id", "deleted_at", "created_at" DESC, "id");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
