CREATE UNIQUE INDEX "contacts_customer_active_primary_key"
ON "contacts" ("customer_id")
WHERE "is_primary" AND "deleted_at" IS NULL;
