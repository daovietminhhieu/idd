ALTER TABLE "inventory_transactions"
DROP CONSTRAINT "inventory_transactions_quantity_positive";

ALTER TABLE "inventory_transactions"
ADD CONSTRAINT "inventory_transactions_quantity_nonzero"
CHECK ("quantity" <> 0);
