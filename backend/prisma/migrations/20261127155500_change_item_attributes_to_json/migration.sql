-- AlterTable
ALTER TABLE "items"
ALTER COLUMN "attributes" TYPE JSON
USING "attributes"::JSON;
