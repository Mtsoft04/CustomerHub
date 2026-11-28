BEGIN;
SET LOCAL lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "customer_task_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "customer_task_status" AS ENUM ('TODO', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "customer_notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "customer_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "assignee_id" UUID,
    "contact_id" UUID,
    "title" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "priority" "customer_task_priority" NOT NULL DEFAULT 'MEDIUM',
    "status" "customer_task_status" NOT NULL DEFAULT 'TODO',
    "due_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "customer_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_notes_customer_id_deleted_at_is_pinned_id_idx" ON "customer_notes"("customer_id", "deleted_at", "is_pinned" DESC, "id");

-- CreateIndex
CREATE INDEX "customer_notes_author_id_idx" ON "customer_notes"("author_id");

-- CreateIndex
CREATE INDEX "customer_tasks_customer_id_deleted_at_status_id_idx" ON "customer_tasks"("customer_id", "deleted_at", "status", "id");

-- CreateIndex
CREATE INDEX "customer_tasks_assignee_id_workspace_id_idx" ON "customer_tasks"("assignee_id", "workspace_id");

-- CreateIndex
CREATE INDEX "customer_tasks_contact_id_customer_id_idx" ON "customer_tasks"("contact_id", "customer_id");

-- CreateIndex
CREATE INDEX "customer_tasks_creator_id_idx" ON "customer_tasks"("creator_id");

-- CreateIndex
CREATE UNIQUE INDEX "contacts_id_customer_id_key" ON "contacts"("id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_id_workspace_id_key" ON "customers"("id", "workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_members_id_workspace_id_key" ON "workspace_members"("id", "workspace_id");

-- AddForeignKey
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_tasks" ADD CONSTRAINT "customer_tasks_customer_id_workspace_id_fkey" FOREIGN KEY ("customer_id", "workspace_id") REFERENCES "customers"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_tasks" ADD CONSTRAINT "customer_tasks_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_tasks" ADD CONSTRAINT "customer_tasks_assignee_id_workspace_id_fkey" FOREIGN KEY ("assignee_id", "workspace_id") REFERENCES "workspace_members"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "customer_tasks" ADD CONSTRAINT "customer_tasks_contact_id_customer_id_fkey" FOREIGN KEY ("contact_id", "customer_id") REFERENCES "contacts"("id", "customer_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
