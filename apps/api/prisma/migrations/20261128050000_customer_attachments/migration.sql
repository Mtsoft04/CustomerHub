BEGIN;
SET LOCAL lock_timeout = '5s';

-- CreateTable
CREATE TABLE "customer_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "uploader_id" UUID NOT NULL,
    "storage_key" UUID NOT NULL,
    "original_name" VARCHAR(180) NOT NULL,
    "mime_type" VARCHAR(50) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "customer_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_attachments_storage_key_key" ON "customer_attachments"("storage_key");

-- CreateIndex
CREATE INDEX "customer_attachments_customer_id_deleted_at_id_idx" ON "customer_attachments"("customer_id", "deleted_at", "id");

-- CreateIndex
CREATE INDEX "customer_attachments_uploader_id_idx" ON "customer_attachments"("uploader_id");

-- AddForeignKey
ALTER TABLE "customer_attachments" ADD CONSTRAINT "customer_attachments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_attachments" ADD CONSTRAINT "customer_attachments_uploader_id_fkey" FOREIGN KEY ("uploader_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
