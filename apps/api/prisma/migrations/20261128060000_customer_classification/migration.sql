BEGIN;
SET LOCAL lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "classification_kind" AS ENUM ('GROUP', 'SOURCE', 'TAG');

-- CreateEnum
CREATE TYPE "custom_field_type" AS ENUM ('TEXT', 'LONG_TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SINGLE_SELECT', 'MULTI_SELECT', 'EMAIL', 'PHONE', 'URL');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "owner_membership_id" UUID;

-- CreateTable
CREATE TABLE "customer_classifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "kind" "classification_kind" NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "color" VARCHAR(7),
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "customer_classifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_classification_assignments" (
    "customer_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "classification_id" UUID NOT NULL,
    "kind" "classification_kind" NOT NULL,

    CONSTRAINT "customer_classification_assignments_pkey" PRIMARY KEY ("customer_id","classification_id")
);

-- CreateTable
CREATE TABLE "custom_field_definitions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "type" "custom_field_type" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "default_value" JSONB,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "custom_field_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_field_values" (
    "customer_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "definition_id" UUID NOT NULL,
    "value" JSONB NOT NULL,

    CONSTRAINT "custom_field_values_pkey" PRIMARY KEY ("customer_id","definition_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_classifications_workspace_id_kind_key_key" ON "customer_classifications"("workspace_id", "kind", "key");

-- CreateIndex
CREATE UNIQUE INDEX "customer_classifications_id_workspace_id_kind_key" ON "customer_classifications"("id", "workspace_id", "kind");

-- CreateIndex
CREATE INDEX "customer_classification_assignments_workspace_id_classifica_idx" ON "customer_classification_assignments"("workspace_id", "classification_id", "customer_id");

-- CreateIndex
CREATE INDEX "custom_field_definitions_workspace_id_archived_at_display_o_idx" ON "custom_field_definitions"("workspace_id", "archived_at", "display_order", "id");

-- CreateIndex
CREATE UNIQUE INDEX "custom_field_definitions_workspace_id_key_key" ON "custom_field_definitions"("workspace_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "custom_field_definitions_id_workspace_id_key" ON "custom_field_definitions"("id", "workspace_id");

-- CreateIndex
CREATE INDEX "custom_field_values_workspace_id_definition_id_idx" ON "custom_field_values"("workspace_id", "definition_id");

-- CreateIndex
CREATE INDEX "customers_workspace_id_owner_membership_id_idx" ON "customers"("workspace_id", "owner_membership_id");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_owner_membership_id_workspace_id_fkey" FOREIGN KEY ("owner_membership_id", "workspace_id") REFERENCES "workspace_members"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_classifications" ADD CONSTRAINT "customer_classifications_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_classification_assignments" ADD CONSTRAINT "customer_classification_assignments_customer_id_workspace__fkey" FOREIGN KEY ("customer_id", "workspace_id") REFERENCES "customers"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_classification_assignments" ADD CONSTRAINT "customer_classification_assignments_classification_id_work_fkey" FOREIGN KEY ("classification_id", "workspace_id", "kind") REFERENCES "customer_classifications"("id", "workspace_id", "kind") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "custom_field_definitions" ADD CONSTRAINT "custom_field_definitions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "custom_field_values" ADD CONSTRAINT "custom_field_values_customer_id_workspace_id_fkey" FOREIGN KEY ("customer_id", "workspace_id") REFERENCES "customers"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "custom_field_values" ADD CONSTRAINT "custom_field_values_definition_id_workspace_id_fkey" FOREIGN KEY ("definition_id", "workspace_id") REFERENCES "custom_field_definitions"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE UNIQUE INDEX "customer_classification_one_source_key"
ON "customer_classification_assignments" ("customer_id")
WHERE "kind" = 'SOURCE';

COMMIT;
