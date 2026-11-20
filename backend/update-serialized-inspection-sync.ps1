$ErrorActionPreference = "Stop"

$inspectionPath = ".\src\modules\inspections\service.ts"
$approvalPath = ".\src\modules\receipt-approvals\service.ts"

if (!(Test-Path $inspectionPath) -or !(Test-Path $approvalPath)) {
    throw "Không tìm thấy file service cần cập nhật."
}

$inspectionFullPath = (Resolve-Path $inspectionPath).Path
$approvalFullPath = (Resolve-Path $approvalPath).Path

$inspectionSource = [System.IO.File]::ReadAllText($inspectionFullPath)
$approvalSource = [System.IO.File]::ReadAllText($approvalFullPath)

if ([string]::IsNullOrWhiteSpace($inspectionSource) -or
    [string]::IsNullOrWhiteSpace($approvalSource)) {
    throw "Không đọc được nội dung service. Dừng cập nhật."
}

# Chuẩn hóa xuống dòng để tránh lỗi CRLF/LF.
$inspectionSource = $inspectionSource.Replace("`r`n", "`n")
$approvalSource = $approvalSource.Replace("`r`n", "`n")

# ==================================================
# 1. INSPECTION SERVICE
# ==================================================

$inspectionMarker = @(
'      const receipt = await tx.receiptLine.findUniqueOrThrow({'
'        where: {'
'          id: receiptLineId,'
'        },'
'        select: {'
'          receiptId: true,'
'        },'
'      });'
) -join "`n"

$inspectionReplacement = @(
'      // Đồng bộ số lượng kiểm định SERIALIZED về ReceiptLine.'
'      // Mỗi SerialAsset có một Inspection riêng.'
'      if (inspection.serialAssetId) {'
'        const serialAssets = await tx.serialAsset.findMany({'
'          where: {'
'            receiptLineId,'
'          },'
'          select: {'
'            inspections: {'
'              select: {'
'                status: true,'
'              },'
'            },'
'          },'
'        });'
''
'        const passedQty = serialAssets.filter((asset) =>'
'          asset.inspections.some('
'            (result) => result.status === "PASSED",'
'          ),'
'        ).length;'
''
'        const failedQty = serialAssets.filter((asset) =>'
'          asset.inspections.some('
'            (result) => result.status === "FAILED",'
'          ),'
'        ).length;'
''
'        await tx.receiptLine.update({'
'          where: {'
'            id: receiptLineId,'
'          },'
'          data: {'
'            passedQty: new Prisma.Decimal(passedQty),'
'            failedQty: new Prisma.Decimal(failedQty),'
'          },'
'        });'
'      }'
''
'      const receipt = await tx.receiptLine.findUniqueOrThrow({'
'        where: {'
'          id: receiptLineId,'
'        },'
'        select: {'
'          receiptId: true,'
'        },'
'      });'
) -join "`n"

if (!$inspectionSource.Contains($inspectionMarker)) {
    throw "Không tìm thấy vị trí chèn trong inspection service. Không ghi file."
}

if ($inspectionSource.Contains("Đồng bộ số lượng kiểm định SERIALIZED về ReceiptLine.")) {
    throw "Inspection service có vẻ đã được cập nhật trước đó. Dừng để tránh chèn trùng."
}

$inspectionSource = $inspectionSource.Replace(
    $inspectionMarker,
    $inspectionReplacement
)

# ==================================================
# 2. APPROVAL SERVICE
# ==================================================

$approvalMarker = @(
'      // Bước 2: bảo đảm tất cả inspection đã hoàn thành.'
'      assertReceiptInspectionCompleted(receipt);'
''
'      const inputMap = new Map<'
) -join "`n"

$approvalReplacement = @(
'      // Bước 2: bảo đảm tất cả inspection đã hoàn thành.'
'      assertReceiptInspectionCompleted(receipt);'
''
'      // Đồng bộ lại dữ liệu SERIALIZED cho các phiếu'
'      // đã hoàn tất kiểm định trước khi có bản sửa này.'
'      for (const line of receipt.lines) {'
'        if (line.item.trackingMode !== "SERIALIZED") {'
'          continue;'
'        }'
''
'        const passedQty = line.serialAssets.filter((asset) =>'
'          asset.inspections.some('
'            (inspection) => inspection.status === "PASSED",'
'          ),'
'        ).length;'
''
'        const failedQty = line.serialAssets.filter((asset) =>'
'          asset.inspections.some('
'            (inspection) => inspection.status === "FAILED",'
'          ),'
'        ).length;'
''
'        await tx.receiptLine.update({'
'          where: {'
'            id: line.id,'
'          },'
'          data: {'
'            passedQty: new Prisma.Decimal(passedQty),'
'            failedQty: new Prisma.Decimal(failedQty),'
'          },'
'        });'
'      }'
''
'      const inputMap = new Map<'
) -join "`n"

if (!$approvalSource.Contains($approvalMarker)) {
    throw "Không tìm thấy vị trí chèn trong approval service. Không ghi file."
}

if ($approvalSource.Contains("Đồng bộ lại dữ liệu SERIALIZED cho các phiếu")) {
    throw "Approval service có vẻ đã được cập nhật trước đó. Dừng để tránh chèn trùng."
}

$approvalSource = $approvalSource.Replace(
    $approvalMarker,
    $approvalReplacement
)

# ==================================================
# 3. BACKUP TRƯỚC KHI GHI
# ==================================================

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = ".\backups\serialized-inspection-sync-$timestamp"

New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

Copy-Item $inspectionFullPath "$backupDir\service-inspections.ts"
Copy-Item $approvalFullPath "$backupDir\service-receipt-approvals.ts"

Write-Host "Backup created: $backupDir" -ForegroundColor Green

# ==================================================
# 4. GHI FILE
# ==================================================

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

[System.IO.File]::WriteAllText(
    $inspectionFullPath,
    $inspectionSource,
    $utf8NoBom
)

[System.IO.File]::WriteAllText(
    $approvalFullPath,
    $approvalSource,
    $utf8NoBom
)

Write-Host "Updated both service files." -ForegroundColor Green

# ==================================================
# 5. VALIDATION
# ==================================================

Write-Host "`n========== PRISMA VALIDATION =========="

npx prisma validate

if ($LASTEXITCODE -ne 0) {
    throw "Prisma validation failed. Backup: $backupDir"
}

Write-Host "`n========== TYPESCRIPT CHECK =========="

npx tsc --noEmit

if ($LASTEXITCODE -ne 0) {
    throw "TypeScript check failed. Backup: $backupDir"
}

Write-Host "`nSERIALIZED INSPECTION SYNC COMPLETED" -ForegroundColor Green
Write-Host "Backup: $backupDir"
Write-Host "No migration, seed, reset or database update was executed."
