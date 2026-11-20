
$ErrorActionPreference = "Stop"

# ==========================================
# CONFIGURATION
# ==========================================

$BaseUrl = "http://localhost:4000/api/v1"
$RequestedQty = [decimal]5
$ApprovedQty = [decimal]3

$script:Headers = @{}
$script:Passed = 0
$script:Failed = 0

# ==========================================
# HELPERS
# ==========================================

function Write-Info($Message) {
    Write-Host "[INFO] $Message" -ForegroundColor Cyan
}

function Write-Pass($Message) {
    $script:Passed++
    Write-Host "[PASS] $Message" -ForegroundColor Green
}

function Write-Fail($Message) {
    $script:Failed++
    Write-Host "[FAIL] $Message" -ForegroundColor Red
    throw $Message
}

function Invoke-Api {
    param(
        [string]$Method,
        [string]$Path,
        $Body = $null
    )

    $Uri = "$BaseUrl$Path"

    try {
        if ($null -ne $Body) {
            $Json = ConvertTo-Json -InputObject $Body -Depth 20

            return Invoke-RestMethod `
                -Uri $Uri `
                -Method $Method `
                -Headers $script:Headers `
                -ContentType "application/json" `
                -Body $Json
        }

        return Invoke-RestMethod `
            -Uri $Uri `
            -Method $Method `
            -Headers $script:Headers
    }
    catch {
        $Message = $_.ErrorDetails.Message

        if ([string]::IsNullOrWhiteSpace($Message)) {
            $Message = $_.Exception.Message
        }

        throw "$Method $Path failed: $Message"
    }
}

function Convert-ToDecimal($Value) {
    return [decimal]::Parse(
        [string]$Value,
        [Globalization.CultureInfo]::InvariantCulture
    )
}

function Assert-Equal($Actual, $Expected, $Message) {
    if ($Actual -ne $Expected) {
        Write-Fail "$Message. Expected=$Expected Actual=$Actual"
    }

    Write-Pass $Message
}

# ==========================================
# 1. LOGIN
# ==========================================

Write-Host "`n========== 1. LOGIN ==========" -ForegroundColor Yellow

$Username = Read-Host "Admin username"
$SecurePassword = Read-Host "Admin password" -AsSecureString

$PasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR(
    $SecurePassword
)

try {
    $Password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR(
        $PasswordPointer
    )

    $Login = Invoke-Api `
        -Method POST `
        -Path "/auth/login" `
        -Body @{
            username = $Username
            password = $Password
        }
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($PasswordPointer)
    $Password = $null
    $SecurePassword = $null
}

if (-not $Login.data.accessToken) {
    Write-Fail "Login response does not contain accessToken"
}

$script:Headers = @{
    Authorization = "Bearer $($Login.data.accessToken)"
}

Write-Pass "Login successful"

# ==========================================
# 2. VERIFY PERMISSIONS
# ==========================================

Write-Host "`n========== 2. VERIFY PERMISSIONS ==========" -ForegroundColor Yellow

$Me = Invoke-Api -Method GET -Path "/auth/me"
$Permissions = $Me.data.user.permissions

$RequiredPermissions = @(
    "items.read",
    "inventory.read",
    "issues.create",
    "issues.submit",
    "issues.approve",
    "handovers.create",
    "handovers.read"
)

foreach ($Permission in $RequiredPermissions) {
    if ($Permissions -notcontains $Permission) {
        Write-Fail "Missing permission: $Permission"
    }

    Write-Pass "Permission: $Permission"
}

# ==========================================
# 3. FIND BULK ITEM WITH ENOUGH STOCK
# ==========================================

Write-Host "`n========== 3. FIND BULK ITEM ==========" -ForegroundColor Yellow

$ItemsResponse = Invoke-Api `
    -Method GET `
    -Path "/items?trackingMode=BULK&status=active&page=1&limit=100"

$CandidateItems = @($ItemsResponse.data)

if ($CandidateItems.Count -eq 0) {
    Write-Fail "No active BULK items found"
}

$SelectedItem = $null
$InitialBalance = $null

foreach ($Item in $CandidateItems) {
    $BalanceResponse = Invoke-Api `
        -Method GET `
        -Path "/inventory/balances/$($Item.id)"

    $Balances = @($BalanceResponse.data.balances)

    # Single warehouse decision:
    # only test items having exactly one balance row.
    if ($Balances.Count -ne 1) {
        continue
    }

    $Balance = $Balances[0]

    $Available = Convert-ToDecimal $Balance.availableQty

    if ($Available -ge $RequestedQty) {
        $SelectedItem = $Item
        $InitialBalance = $Balance
        break
    }
}

if ($null -eq $SelectedItem) {
    Write-Fail "No BULK item has at least $RequestedQty available in exactly one warehouse"
}

$ItemId = $SelectedItem.id

$InitialOnHand = Convert-ToDecimal $InitialBalance.onHandQty
$InitialReserved = Convert-ToDecimal $InitialBalance.reservedQty
$InitialAvailable = Convert-ToDecimal $InitialBalance.availableQty

Write-Info "Selected item: $($SelectedItem.code) - $($SelectedItem.name)"
Write-Info "Item ID: $ItemId"
Write-Info "Tracking mode: $($SelectedItem.trackingMode)"
Write-Info "Initial onHand: $InitialOnHand"
Write-Info "Initial reserved: $InitialReserved"
Write-Info "Initial available: $InitialAvailable"

Write-Pass "Found eligible BULK item"

# ==========================================
# 4. CONFIRM BEFORE WRITING DATA
# ==========================================

Write-Host "`n========== 4. CONFIRM TEST ==========" -ForegroundColor Yellow

Write-Host "The test will create:"
Write-Host "  - One issue for $RequestedQty units"
Write-Host "  - One partial approval for $ApprovedQty units"
Write-Host "  - One handover for $ApprovedQty units"
Write-Host ""
Write-Host "This will permanently write business records and change inventory."

$Confirmation = Read-Host "Type YES to continue"

if ($Confirmation -cne "YES") {
    Write-Host "Cancelled. No issue was created." -ForegroundColor Yellow
    return
}

# ==========================================
# 5. CREATE ISSUE
# ==========================================

Write-Host "`n========== 5. CREATE ISSUE ==========" -ForegroundColor Yellow

$IssueBody = @{
    recipientType = "EMPLOYEE"
    recipientName = "TEST BULK ISSUE FLOW"
    recipientCode = "TEST-BULK-FLOW"
    purpose = "Automated integration test - partial issue approval"
    note = "Created by test-bulk-issue-flow.ps1"
    lines = @(
        @{
            itemId = $ItemId
            requestedQty = $RequestedQty
            serialAssetIds = @()
            note = "Request 5, approve 3"
        }
    )
}

$IssueResponse = Invoke-Api `
    -Method POST `
    -Path "/issues" `
    -Body $IssueBody

$Issue = $IssueResponse.data

if (-not $Issue.id -or @($Issue.lines).Count -ne 1) {
    Write-Fail "Create issue returned an unexpected response"
}

$IssueId = $Issue.id
$IssueLineId = $Issue.lines[0].id

Write-Info "Issue ID: $IssueId"
Write-Info "Issue code: $($Issue.code)"
Write-Info "Issue line ID: $IssueLineId"

Write-Pass "Issue created"

# ==========================================
# 6. SUBMIT ISSUE
# ==========================================

Write-Host "`n========== 6. SUBMIT ISSUE ==========" -ForegroundColor Yellow

$SubmitResponse = Invoke-Api `
    -Method POST `
    -Path "/issues/$IssueId/submit"

Assert-Equal $SubmitResponse.data.status "PENDING_APPROVAL" "Issue submitted"

# ==========================================
# 7. PARTIAL APPROVAL
# ==========================================

Write-Host "`n========== 7. PARTIAL APPROVAL ==========" -ForegroundColor Yellow

$ApprovalBody = @{
    lines = @(
        @{
            issueLineId = $IssueLineId
            approvedQty = $ApprovedQty
        }
    )
    comment = "Integration test: partial approval"
}

$ApprovalResponse = Invoke-Api `
    -Method POST `
    -Path "/issue-approvals/$IssueId/approve" `
    -Body $ApprovalBody

$Approval = $ApprovalResponse.data

Write-Info "Approval status: $($Approval.status)"

# Verify inventory after reservation.
$AfterApprovalResponse = Invoke-Api `
    -Method GET `
    -Path "/inventory/balances/$ItemId"

$AfterApproval = $AfterApprovalResponse.data.balances[0]

$AfterApprovalOnHand = Convert-ToDecimal $AfterApproval.onHandQty
$AfterApprovalReserved = Convert-ToDecimal $AfterApproval.reservedQty
$AfterApprovalAvailable = Convert-ToDecimal $AfterApproval.availableQty

Assert-Equal $AfterApprovalOnHand $InitialOnHand `
    "On-hand unchanged after approval"

Assert-Equal $AfterApprovalReserved ($InitialReserved + $ApprovedQty) `
    "Reserved increased by approved quantity"

Assert-Equal $AfterApprovalAvailable ($InitialAvailable - $ApprovedQty) `
    "Available decreased by approved quantity"

# ==========================================
# 8. CREATE HANDOVER
# ==========================================

Write-Host "`n========== 8. CREATE HANDOVER ==========" -ForegroundColor Yellow

$HandoverStart = [DateTime]::UtcNow

$HandoverResponse = Invoke-Api `
    -Method POST `
    -Path "/handovers/issue/$IssueId" `
    -Body @{
        handoverNote = "Integration test handover"
    }

$Handover = $HandoverResponse.data

if (-not $Handover.id) {
    Write-Fail "Handover response does not contain ID"
}

Write-Info "Handover ID: $($Handover.id)"

Write-Pass "Handover created"

# ==========================================
# 9. VERIFY FINAL INVENTORY
# ==========================================

Write-Host "`n========== 9. VERIFY FINAL INVENTORY ==========" -ForegroundColor Yellow

$FinalBalanceResponse = Invoke-Api `
    -Method GET `
    -Path "/inventory/balances/$ItemId"

$FinalBalance = $FinalBalanceResponse.data.balances[0]

$FinalOnHand = Convert-ToDecimal $FinalBalance.onHandQty
$FinalReserved = Convert-ToDecimal $FinalBalance.reservedQty
$FinalAvailable = Convert-ToDecimal $FinalBalance.availableQty

Assert-Equal $FinalOnHand ($InitialOnHand - $ApprovedQty) `
    "On-hand decreased by handed-over quantity"

Assert-Equal $FinalReserved $InitialReserved `
    "Reserved returned to initial value"

Assert-Equal $FinalAvailable ($InitialAvailable - $ApprovedQty) `
    "Available decreased by handed-over quantity"

# ==========================================
# 10. VERIFY ISSUE AND HANDOVER
# ==========================================

Write-Host "`n========== 10. VERIFY ISSUE AND HANDOVER ==========" -ForegroundColor Yellow

$IssueDetailResponse = Invoke-Api `
    -Method GET `
    -Path "/issues/$IssueId"

$FinalIssue = $IssueDetailResponse.data

Assert-Equal $FinalIssue.status "COMPLETED" "Issue status is COMPLETED"

$HandoverDetailResponse = Invoke-Api `
    -Method GET `
    -Path "/handovers/issue/$IssueId"

if ($HandoverDetailResponse.data.id -ne $Handover.id) {
    Write-Fail "Handover detail does not match created handover"
}

Write-Pass "Handover detail verified"

# ==========================================
# 11. VERIFY ISSUE TRANSACTION
# ==========================================

Write-Host "`n========== 11. VERIFY ISSUE TRANSACTION ==========" -ForegroundColor Yellow

$TransactionResponse = Invoke-Api `
    -Method GET `
    -Path "/inventory/transactions?itemId=$ItemId&type=ISSUE&page=1&limit=100"

$IssueTransactions = @(
    $TransactionResponse.data | Where-Object {
        $_.referenceCode -eq $Issue.code -and
        ([DateTime]$_.createdAt).ToUniversalTime() -ge $HandoverStart.AddSeconds(-5)
    }
)

if ($IssueTransactions.Count -eq 0) {
    Write-Fail "No ISSUE inventory transaction found for this issue"
}

$IssueTransaction = $IssueTransactions[0]
$TransactionQty = [Math]::Abs(
    (Convert-ToDecimal $IssueTransaction.quantity)
)

Assert-Equal $TransactionQty $ApprovedQty `
    "ISSUE transaction quantity matches handover quantity"

Write-Info "ISSUE transaction quantity: $($IssueTransaction.quantity)"

# ==========================================
# SUMMARY
# ==========================================

Write-Host "`n========== TEST SUMMARY ==========" -ForegroundColor Yellow

Write-Host "Issue ID:       $IssueId"
Write-Host "Issue code:     $($Issue.code)"
Write-Host "Handover ID:    $($Handover.id)"
Write-Host "Item:           $($SelectedItem.code)"
Write-Host "Requested:      $RequestedQty"
Write-Host "Approved:       $ApprovedQty"
Write-Host ""
Write-Host "Initial onHand: $InitialOnHand"
Write-Host "Final onHand:   $FinalOnHand"
Write-Host "Initial reserved: $InitialReserved"
Write-Host "Final reserved:   $FinalReserved"
Write-Host "Initial available: $InitialAvailable"
Write-Host "Final available:   $FinalAvailable"
Write-Host ""
Write-Host "Passed: $script:Passed" -ForegroundColor Green
Write-Host "Failed: $script:Failed" -ForegroundColor Red

Write-Host "`nBULK ISSUE FLOW TEST COMPLETED" -ForegroundColor Green
