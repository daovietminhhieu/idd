import type { Prisma } from "@prisma/client";

type TransactionClient = Prisma.TransactionClient;

/**
 * Khóa các dòng tồn kho theo thứ tự itemId tăng dần.
 *
 * Các transaction xử lý nhiều vật phẩm sẽ lấy khóa theo cùng
 * một thứ tự để hạn chế deadlock.
 *
 * Nếu số dư chưa tồn tại, hàm không tự tạo:
 * nghiệp vụ hiện tại sẽ kiểm tra và trả lỗi phù hợp.
 */
export async function lockInventoryBalances(
  tx: TransactionClient,
  warehouseId: string,
  itemIds: string[],
): Promise<void> {
  const isValidUuid = (value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    );

  if (!isValidUuid(warehouseId) || itemIds.some((id) => !isValidUuid(id))) {
    throw new Error("Invalid warehouse or item ID when locking inventory.");
  }

  const sortedItemIds = [...new Set(itemIds)].sort();

  for (const itemId of sortedItemIds) {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "inventory_balances"
      WHERE "warehouseId" = ${warehouseId}::uuid
        AND "itemId" = ${itemId}::uuid
      FOR UPDATE
    `;
  }
}
