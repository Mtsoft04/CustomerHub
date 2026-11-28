BEGIN;
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "audit_logs" ALTER COLUMN "customer_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "merged_into_id" UUID;

-- CreateTable
CREATE TABLE "customer_import_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "file_name" VARCHAR(180) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "row_count" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "report" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_merge_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "primary_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_merge_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_saved_views" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "query" VARCHAR(3000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_saved_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_import_jobs_workspace_id_id_idx" ON "customer_import_jobs"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_merge_records_source_id_key" ON "customer_merge_records"("source_id");

-- CreateIndex
CREATE INDEX "customer_merge_records_workspace_id_primary_id_idx" ON "customer_merge_records"("workspace_id", "primary_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_merge_records_source_id_workspace_id_key" ON "customer_merge_records"("source_id", "workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_saved_views_workspace_id_user_id_name_key" ON "customer_saved_views"("workspace_id", "user_id", "name");

-- CreateIndex
CREATE INDEX "customers_merged_into_id_workspace_id_idx" ON "customers"("merged_into_id", "workspace_id");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_merged_into_id_workspace_id_fkey" FOREIGN KEY ("merged_into_id", "workspace_id") REFERENCES "customers"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_import_jobs" ADD CONSTRAINT "customer_import_jobs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_import_jobs" ADD CONSTRAINT "customer_import_jobs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_merge_records" ADD CONSTRAINT "customer_merge_records_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_merge_records" ADD CONSTRAINT "customer_merge_records_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_merge_records" ADD CONSTRAINT "customer_merge_records_primary_id_workspace_id_fkey" FOREIGN KEY ("primary_id", "workspace_id") REFERENCES "customers"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_merge_records" ADD CONSTRAINT "customer_merge_records_source_id_workspace_id_fkey" FOREIGN KEY ("source_id", "workspace_id") REFERENCES "customers"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_saved_views" ADD CONSTRAINT "customer_saved_views_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_saved_views" ADD CONSTRAINT "customer_saved_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "customers" ADD CONSTRAINT "customer_merge_target_distinct" CHECK ("merged_into_id" IS NULL OR "merged_into_id" <> "id");
ALTER TABLE "customer_import_jobs" ADD CONSTRAINT "customer_import_status_valid" CHECK ("status" IN ('UPLOADED', 'VALIDATED', 'COMPLETED'));

CREATE FUNCTION customer_normalized_name(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN translate(lower(btrim(normalize(value, NFC))), 'àáâãäåèéêëìíîïòóôõöùúûüýÿāăąēĕėęěĩīĭįōŏőũūŭůűųŷơưǎǐǒǔǖǘǚǜǟǡǫǭǻȁȃȅȇȉȋȍȏȕȗȧȩȫȭȯȱȳḁḕḗḙḛḝḭḯṍṏṑṓṳṵṷṹṻẏẙạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđ', 'aaaaaaeeeeiiiiooooouuuuyyaaaeeeeeiiiiooouuuuuuyouaiouuuuuaaooaaaeeiioouuaeooooyaeeeeeiioooouuuuuyyaaaaaaaaaaaaeeeeeeeeiioooooooooooouuuuuuuyyyyd');

CREATE INDEX customers_identity_email_idx ON customers (workspace_id, lower(btrim(email))) WHERE merged_into_id IS NULL;
CREATE INDEX customers_identity_phone_idx ON customers (workspace_id, regexp_replace(phone, '[^0-9]', '', 'g')) WHERE merged_into_id IS NULL;
CREATE INDEX customers_identity_tax_idx ON customers (workspace_id, regexp_replace(lower(tax_code), '[^a-z0-9]', '', 'g')) WHERE merged_into_id IS NULL;
CREATE INDEX customers_identity_name_idx ON customers (workspace_id, customer_normalized_name(name)) WHERE merged_into_id IS NULL;
CREATE INDEX customers_identity_legal_name_idx ON customers (workspace_id, customer_normalized_name(legal_name)) WHERE merged_into_id IS NULL;

COMMIT;
