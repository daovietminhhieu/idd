$ErrorActionPreference = "Stop"

$BaseUrl = "http://localhost:4000/api/v1"
$Quantity = [decimal]8
$InvariantCulture = [System.Globalization.CultureInfo]::InvariantCulture

function Invoke-Api {
    param(
        [Parameter(Mandatory)][string]$Method,
        [Parameter(Mandatory)][string]$Path,
        [object]$Body
    )

    $params = @{
        Uri         = "$BaseUrl$Path"
        Method      = $Method
        Headers     = $script:Headers
        ContentType = "application/json"
    }

    if ($null -ne $Body) {
        $params.Body = $Body | ConvertTo-Json -Depth 20
    }

    Invoke-RestMethod @params
}

function Convert-ToDecimal {
    param([object]$Value)
    return [decimal]::Parse([string]$Value, $InvariantCulture)
}

function Get-ApprovalErrorCode {
    param([string]$ErrorBody)

    if ([string]::IsNullOrWhiteSpace($ErrorBody)) {
        return $null
    }

    try {
        $parsed = $ErrorBody | ConvertFrom-Json
        return $parsed.error.code
    }
    catch {
        return $null
    }
}

Write-Host "`n========== 1. LOGIN ==========" -ForegroundColor Cyan

$Username = Read-Host "Admin username"
$SecurePassword = Read-Host "Admin password" -AsSecureString
$PasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecurePassword)

try {
    $Password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($PasswordPointer)

    $Login = Invoke-RestMethod `
        -Uri "$BaseUrl/auth/login" `
        -Method POST `
        -ContentType "application/json" `
        -Body (@{
            username = $Username
            password = $Password
        } | ConvertTo-Json)
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($PasswordPointer)
    $Password = $null
    $SecurePassword = $null
}

if (-not $Login.data.accessToken) {
    throw "Login failed: access token not found."
}

$script:Headers = @{
    Authorization = "Bearer $($Login.data.accessToken)"
}

Write-Host "[PASS] Login successful." -ForegroundColor Green

Write-Host "`n========== 2. FIND TEST ITEM ==========" -ForegroundColor Cyan

$BalanceResponse = Invoke-Api `
    -Method GET `
    -Path "/inventory/balances?trackingMode=BULK&page=1&limit=100&sortOrder=desc"

$Candidates = @(
    $BalanceResponse.data | Where-Object {
        $_.item.trackingMode -eq "BULK" -and
        $_.item.isActive -eq $true -and
        (Convert-ToDecimal $_.availableQty) -ge 8 -and
        (Convert-ToDecimal $_.availableQty) -lt 16
    }
)

if ($Candidates.Count -eq 0) {
    throw "Không tìm thấy vật phẩm BULK có availableQty từ 10 đến dưới 14. Chưa tạo dữ liệu nào."
}

$SelectedBalance = $Candidates[0]
$ItemId = $SelectedBalance.item.id
$ItemCode = $SelectedBalance.item.code
$ItemName = $SelectedBalance.item.name
$WarehouseId = $SelectedBalance.warehouse.id

$InitialOnHand = Convert-ToDecimal $SelectedBalance.onHandQty
$InitialReserved = Convert-ToDecimal $SelectedBalance.reservedQty
$InitialAvailable = Convert-ToDecimal $SelectedBalance.availableQty

Write-Host "Item       : $ItemCode - $ItemName"
Write-Host "Item ID    : $ItemId"
Write-Host "Warehouse  : $($SelectedBalance.warehouse.name)"
Write-Host "On hand    : $InitialOnHand"
Write-Host "Reserved   : $InitialReserved"
Write-Host "Available  : $InitialAvailable"

if ($InitialReserved -gt $InitialOnHand) {
    throw "Dữ liệu tồn kho ban đầu đã không hợp lệ: reservedQty > onHandQty."
}

Write-Host "`n========== 3. CONFIRM ==========" -ForegroundColor Yellow
Write-Host "Script sẽ tạo 2 phiếu xuất, mỗi phiếu yêu cầu 8 đơn vị."
Write-Host "Hai phiếu sẽ được gửi duyệt và duyệt đồng thời."
Write-Host "Dữ liệu phiếu và lịch sử duyệt sẽ được giữ lại trong database."
Write-Host "Không thực hiện bàn giao hoặc xóa dữ liệu."

$Confirm = Read-Host "Nhập YES để tiếp tục"

if ($Confirm -cne "YES") {
    Write-Host "Đã hủy. Không tạo phiếu." -ForegroundColor Yellow
    return
}

$RunId = [Guid]::NewGuid().ToString("N").Substring(0, 10).ToUpper()

Write-Host "`n========== 4. CREATE TWO ISSUES ==========" -ForegroundColor Cyan

$CreatedIssues = @()

for ($i = 1; $i -le 2; $i++) {
    $IssueBody = @{
        recipientType = "EMPLOYEE"
        recipientName = "CONCURRENCY TEST $RunId - $i"
        recipientCode = "CONC-$RunId-$i"
        purpose = "Inventory concurrency test"
        note = "Automated concurrency test $RunId"
        lines = @(
            @{
                itemId = $ItemId
                requestedQty = $Quantity
                serialAssetIds = @()
                note = "Concurrency request 7 units"
            }
        )
    }

    $Created = Invoke-Api `
        -Method POST `
        -Path "/issues" `
        -Body $IssueBody

    $Issue = $Created.data

    if (-not $Issue.id -or -not $Issue.lines -or $Issue.lines.Count -ne 1) {
        throw "Không đọc được issue ID hoặc issue line ID của phiếu thứ $i."
    }

    $CreatedIssues += [PSCustomObject]@{
        Number     = $i
        IssueId    = $Issue.id
        IssueCode  = $Issue.code
        IssueLineId = $Issue.lines[0].id
    }

    Write-Host "[CREATED] $($Issue.code) | $($Issue.id)"
    Write-Host "           Line ID: $($Issue.lines[0].id)"
}

Write-Host "`n========== 5. SUBMIT TWO ISSUES ==========" -ForegroundColor Cyan

foreach ($Issue in $CreatedIssues) {
    Invoke-Api `
        -Method POST `
        -Path "/issues/$($Issue.IssueId)/submit" `
        -Body $null | Out-Null

    Write-Host "[SUBMITTED] $($Issue.IssueCode)"
}

Write-Host "`n========== 6. RUN APPROVALS CONCURRENTLY ==========" -ForegroundColor Cyan

$Token = $Login.data.accessToken

$ApprovalJobScript = {
    param(
        [string]$BaseUrl,
        [string]$Token,
        [string]$IssueId,
        [string]$IssueLineId
    )

    $Headers = @{ Authorization = "Bearer $Token" }

    $Body = @{
        lines = @(
            @{
                issueLineId = $IssueLineId
                approvedQty = 8
            }
        )
        comment = "Concurrent approval test"
    } | ConvertTo-Json -Depth 10

    try {
        $Response = Invoke-RestMethod `
            -Uri "$BaseUrl/issue-approvals/$IssueId/approve" `
            -Method POST `
            -Headers $Headers `
            -ContentType "application/json" `
            -Body $Body

        [PSCustomObject]@{
            IssueId     = $IssueId
            Success     = $true
            StatusCode  = 200
            ErrorBody   = $null
            ResponseJson = ($Response | ConvertTo-Json -Depth 20 -Compress)
        }
    }
    catch {
        $StatusCode = 0
        $ErrorBody = $_.ErrorDetails.Message

        if ($_.Exception.Response) {
            try {
                $StatusCode = [int]$_.Exception.Response.StatusCode
            }
            catch {}

            if ([string]::IsNullOrWhiteSpace($ErrorBody)) {
                try {
                    $Stream = $_.Exception.Response.GetResponseStream()
                    $Reader = New-Object System.IO.StreamReader($Stream)
                    $ErrorBody = $Reader.ReadToEnd()
                    $Reader.Dispose()
                }
                catch {}
            }
        }

        [PSCustomObject]@{
            IssueId      = $IssueId
            Success      = $false
            StatusCode   = $StatusCode
            ErrorBody    = $ErrorBody
            ResponseJson = $null
        }
    }
}

$Jobs = @()

foreach ($Issue in $CreatedIssues) {
    $Jobs += Start-Job `
        -ScriptBlock $ApprovalJobScript `
        -ArgumentList $BaseUrl, $Token, $Issue.IssueId, $Issue.IssueLineId
}

try {
    $Jobs | Wait-Job | Out-Null
    $ApprovalResults = @($Jobs | Receive-Job)
}
finally {
    $Jobs | Remove-Job -Force -ErrorAction SilentlyContinue
}

foreach ($Result in $ApprovalResults) {
    if ($Result.Success) {
        Write-Host "[APPROVAL HTTP $($Result.StatusCode)] $($Result.IssueId)" -ForegroundColor Green
    }
    else {
        Write-Host "[APPROVAL HTTP $($Result.StatusCode)] $($Result.IssueId)" -ForegroundColor Yellow
        Write-Host "Error: $($Result.ErrorBody)"
    }
}

Write-Host "`n========== 7. RETRY SERIALIZATION CONFLICT ONCE ==========" -ForegroundColor Cyan

foreach ($Result in $ApprovalResults) {
    if ($Result.Success) {
        continue
    }

    $ErrorCode = Get-ApprovalErrorCode $Result.ErrorBody

    if ($Result.StatusCode -eq 409 -and $ErrorCode -eq "TRANSACTION_CONFLICT") {
        $Issue = $CreatedIssues | Where-Object { $_.IssueId -eq $Result.IssueId }

        Write-Host "Retrying $($Issue.IssueCode) once after TRANSACTION_CONFLICT..."

        $RetryBody = @{
            lines = @(
                @{
                    issueLineId = $Issue.IssueLineId
                    approvedQty = $Quantity
                }
            )
            comment = "Single retry after serialization conflict"
        }

        try {
            Invoke-Api `
                -Method POST `
                -Path "/issue-approvals/$($Issue.IssueId)/approve" `
                -Body $RetryBody | Out-Null

            $Result.Success = $true
            $Result.StatusCode = 200
            $Result.ErrorBody = $null

            Write-Host "[RETRY SUCCESS] $($Issue.IssueCode)" -ForegroundColor Green
        }
        catch {
            $Result.Success = $false
            $Result.ErrorBody = $_.ErrorDetails.Message
            Write-Host "[RETRY FAILED] $($Issue.IssueCode)" -ForegroundColor Yellow
            Write-Host $Result.ErrorBody
        }
    }
}

Write-Host "`n========== 8. READ FINAL ISSUE STATES ==========" -ForegroundColor Cyan

$FinalIssues = @()

foreach ($Issue in $CreatedIssues) {
    $Detail = Invoke-Api `
        -Method GET `
        -Path "/issues/$($Issue.IssueId)" `
        -Body $null

    $FinalIssues += $Detail.data

    Write-Host "$($Issue.IssueCode) | Status: $($Detail.data.status)"
}

Write-Host "`n========== 9. READ FINAL INVENTORY ==========" -ForegroundColor Cyan

$FinalBalanceResponse = Invoke-Api `
    -Method GET `
    -Path "/inventory/balances/$ItemId" `
    -Body $null

$FinalBalance = $FinalBalanceResponse.data.balances |
    Where-Object { $_.warehouse.id -eq $WarehouseId } |
    Select-Object -First 1

if (-not $FinalBalance) {
    throw "Không tìm thấy số dư kho sau khi kiểm thử."
}

$FinalOnHand = Convert-ToDecimal $FinalBalance.onHandQty
$FinalReserved = Convert-ToDecimal $FinalBalance.reservedQty
$FinalAvailable = Convert-ToDecimal $FinalBalance.availableQty

$ReservedIncrease = $FinalReserved - $InitialReserved
$AvailableDecrease = $InitialAvailable - $FinalAvailable

Write-Host "Initial onHand    : $InitialOnHand"
Write-Host "Final onHand      : $FinalOnHand"
Write-Host "Initial reserved  : $InitialReserved"
Write-Host "Final reserved    : $FinalReserved"
Write-Host "Reserved increase : $ReservedIncrease"
Write-Host "Initial available : $InitialAvailable"
Write-Host "Final available   : $FinalAvailable"
Write-Host "Available decrease: $AvailableDecrease"

Write-Host "`n========== 10. ASSERTIONS ==========" -ForegroundColor Cyan

$SuccessCount = @($FinalIssues | Where-Object { $_.status -eq "APPROVED" -or $_.status -eq "RESERVED" }).Count

# Một số workflow có thể đặt tên trạng thái đã duyệt khác nhau.
# Vì vậy, dùng cả kết quả HTTP thành công và trạng thái phiếu để đối chiếu.
$SuccessfulApprovalCount = @($ApprovalResults | Where-Object { $_.Success }).Count

$Checks = @(
    [PSCustomObject]@{
        Name = "Exactly one approval succeeded"
        Pass = ($SuccessfulApprovalCount -eq 1)
        Actual = $SuccessfulApprovalCount
    },
    [PSCustomObject]@{
        Name = "Reserved quantity increased by exactly 8"
        Pass = ($ReservedIncrease -eq 8)
        Actual = $ReservedIncrease
    },
    [PSCustomObject]@{
        Name = "On-hand quantity unchanged"
        Pass = ($FinalOnHand -eq $InitialOnHand)
        Actual = $FinalOnHand
    },
    [PSCustomObject]@{
        Name = "Reserved quantity does not exceed on-hand"
        Pass = ($FinalReserved -le $FinalOnHand)
        Actual = "$FinalReserved <= $FinalOnHand"
    },
    [PSCustomObject]@{
        Name = "Available quantity is non-negative"
        Pass = ($FinalAvailable -ge 0)
        Actual = $FinalAvailable
    },
    [PSCustomObject]@{
        Name = "Available quantity decreased by 7"
        Pass = ($AvailableDecrease -eq 8)
        Actual = $AvailableDecrease
    }
)

foreach ($Check in $Checks) {
    if ($Check.Pass) {
        Write-Host "[PASS] $($Check.Name) | $($Check.Actual)" -ForegroundColor Green
    }
    else {
        Write-Host "[FAIL] $($Check.Name) | $($Check.Actual)" -ForegroundColor Red
    }
}

$FailedChecks = @($Checks | Where-Object { -not $_.Pass })

Write-Host "`n========== RESULT =========="

if ($FailedChecks.Count -eq 0) {
    Write-Host "CONCURRENCY TEST: PASS" -ForegroundColor Green
}
else {
    Write-Host "CONCURRENCY TEST: FAIL" -ForegroundColor Red
    Write-Host "Không tự động sửa hoặc xóa dữ liệu. Cần kiểm tra các phiếu và giao dịch vừa tạo."
}

$Token = $null
$Login = $null

