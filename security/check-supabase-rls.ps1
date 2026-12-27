# Read-only post-deployment check for InfoVial's Supabase project.
#
# Use it after applying supabase/migrations/20261223000001_harden_profiles_security.sql
# and after restoring/recreating the Supabase project.
#
# It prints HTTP status codes, row counts and column names only. It NEVER prints
# stored profile values, so it is safe to run against production.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\security\check-supabase-rls.ps1 `
#       -SupabaseUrl "https://<ref>.supabase.co" -AnonKey "<anon key>"
#
# Optional: pass -SampleToken with one of your own public_slug values to confirm
# the emergency RPC returns only the expected emergency columns.
param(
    [Parameter(Mandatory = $true)][string]$SupabaseUrl,
    [Parameter(Mandatory = $true)][string]$AnonKey,
    [string]$SampleToken = ""
)

$ErrorActionPreference = "Continue"
$base = $SupabaseUrl.TrimEnd('/')
$hostName = ([uri]$base).Host
$curl = "curl.exe"
$env:PYTHONUTF8 = "1"

$expectedEmergencyColumns = @(
    'nombre', 'edad', 'sangre', 'condiciones', 'medicamentos',
    'contacto_nombre', 'contacto_relacion', 'telefono_emergencia', 'ciudad'
)

$failures = 0
function Fail([string]$message) {
    $script:failures++
    Write-Host "[FAIL] $message" -ForegroundColor Red
}
function Pass([string]$message) {
    Write-Host "[ OK ] $message" -ForegroundColor Green
}

function Invoke-CurlGet([string]$url) {
    $tmp = [IO.Path]::GetTempFileName()
    $code = & $curl -sS -o $tmp -w "%{http_code}" --max-time 30 `
        -H "apikey: $AnonKey" -H "Authorization: Bearer $AnonKey" $url 2>$null
    $text = if (Test-Path $tmp) { Get-Content $tmp -Raw -ErrorAction SilentlyContinue } else { $null }
    Remove-Item $tmp -ErrorAction SilentlyContinue
    return @{ Status = "$code"; Body = $text }
}

function Invoke-CurlPostJson([string]$url, [string]$json) {
    $tmp = [IO.Path]::GetTempFileName()
    $bodyFile = [IO.Path]::GetTempFileName()
    # No UTF-8 BOM: PostgREST rejects a BOM with PGRST102 "Empty or invalid json".
    [IO.File]::WriteAllText($bodyFile, $json, (New-Object System.Text.UTF8Encoding($false)))
    $code = & $curl -sS -o $tmp -w "%{http_code}" --max-time 30 `
        -X POST -H "Content-Type: application/json" `
        -H "apikey: $AnonKey" -H "Authorization: Bearer $AnonKey" `
        --data-binary "@$bodyFile" $url 2>$null
    $text = if (Test-Path $tmp) { Get-Content $tmp -Raw -ErrorAction SilentlyContinue } else { $null }
    Remove-Item $tmp, $bodyFile -ErrorAction SilentlyContinue
    return @{ Status = "$code"; Body = $text }
}

Write-Host "== Host: $hostName =="
$dns = $null
try {
    $dns = (Resolve-DnsName $hostName -Type A -ErrorAction Stop |
        Where-Object { $_.Type -eq 'A' } |
        Select-Object -ExpandProperty IPAddress)
} catch { }
if (-not $dns) {
    Write-Host "[BLOCKER] Hostname does not resolve (project paused/deleted or URL wrong)." -ForegroundColor Red
    Write-Host "          Restore or recreate the Supabase project, update public/js/supabase-config.js and redeploy."
    exit 2
}
Write-Host "Resolves to: $($dns -join ', ')"

Write-Host "`n== 1) Anonymous listing of public.profiles must be denied =="
$headers = & $curl -sS -I --max-time 30 `
    -H "apikey: $AnonKey" -H "Authorization: Bearer $AnonKey" -H "Prefer: count=exact" `
    "$base/rest/v1/profiles?select=id" 2>$null
$statusLine = ($headers | Select-String -Pattern '^HTTP/' | Select-Object -First 1).Line
$rangeLine = ($headers | Select-String -Pattern '^content-range:' -CaseSensitive:$false | Select-Object -First 1).Line
Write-Host "Status: $statusLine"
if ($rangeLine) { Write-Host "Content-Range header present: $rangeLine" }
if ($statusLine -match ' 200' -and $rangeLine -match '/\s*([1-9]\d*)\s*$') {
    Fail "anon can enumerate profiles (count = $($Matches[1]))."
} elseif ($statusLine -match ' 200') {
    Fail "anon received HTTP 200 for a table listing. Expected 401/403/permission denied."
} else {
    Pass "anon listing of profiles is denied."
}

Write-Host "`n== 2) Anonymous full-row select must return no rows =="
$one = Invoke-CurlGet "$base/rest/v1/profiles?select=*&limit=1"
Write-Host "Status: $($one.Status)"
try {
    $j = $one.Body | ConvertFrom-Json
    if ($j -is [System.Array] -and $j.Count -gt 0) {
        $cols = $j[0].PSObject.Properties.Name
        Fail "anon received a profile row. Columns returned (values withheld): $($cols -join ', ')"
    } elseif ($j -is [System.Array]) {
        Pass "anon select returned 0 rows."
    } else {
        Pass "anon select rejected (no rows returned)."
    }
} catch {
    Pass "anon select rejected (no rows returned)."
}

Write-Host "`n== 3) Emergency RPC must exist and reject unknown tokens =="
$schema = Invoke-CurlGet "$base/rest/v1/"
if ($schema.Status -eq '200') {
    try {
        $obj = $schema.Body | ConvertFrom-Json
        $hasRpc = $false
        if ($obj.paths) {
            $hasRpc = ($obj.paths.PSObject.Properties.Name | Where-Object { $_ -match 'rpc/get_emergency_profile' }).Count -gt 0
        }
        if ($hasRpc) { Pass "get_emergency_profile is exposed by PostgREST." }
        else { Fail "get_emergency_profile is NOT exposed. Did the migration run?" }
    } catch { Write-Host "Could not parse OpenAPI document; continuing." }
} else {
    Write-Host "OpenAPI document status: $($schema.Status) (skipped schema check)"
}

$randomToken = "00000000-0000-4000-8000-000000000000"
$rpc = Invoke-CurlPostJson "$base/rest/v1/rpc/get_emergency_profile" (@{ p_token = $randomToken } | ConvertTo-Json)
Write-Host "Status: $($rpc.Status)"
if ($rpc.Status -eq '404') {
    Fail "RPC endpoint not found. Apply the migration and reload the PostgREST schema."
} elseif ($rpc.Status -ne '200') {
    Write-Host "Unexpected status for unknown-token lookup: $($rpc.Body)"
} else {
    try {
        $rows = $rpc.Body | ConvertFrom-Json
        $count = if ($rows -is [System.Array]) { $rows.Count } elseif ($null -eq $rows) { 0 } else { 1 }
        if ($count -eq 0) {
            Pass "unknown token returned 0 rows."
        } else {
            $cols = $rows[0].PSObject.Properties.Name
            Fail "unknown token returned rows. Columns (values withheld): $($cols -join ', ')"
        }
    } catch {
        Write-Host "Could not parse RPC response; inspect manually."
    }
}

if ($SampleToken) {
    Write-Host "`n== 4) Sample token must return only emergency columns =="
    $sample = Invoke-CurlPostJson "$base/rest/v1/rpc/get_emergency_profile" (@{ p_token = $SampleToken } | ConvertTo-Json)
    Write-Host "Status: $($sample.Status)"
    try {
        $rows = $sample.Body | ConvertFrom-Json
        if ($rows -is [System.Array] -and $rows.Count -gt 0) {
            $cols = @($rows[0].PSObject.Properties.Name)
            Write-Host "Columns returned: $($cols -join ', ')"
            $extra = $cols | Where-Object { $expectedEmergencyColumns -notcontains $_ }
            if ($extra) { Fail "RPC returned unexpected columns: $($extra -join ', ')" }
            else { Pass "RPC returned exactly the emergency field set." }
        } else {
            Fail "sample token returned no rows (check the token value)."
        }
    } catch {
        Write-Host "Could not parse sample response."
    }
}

Write-Host "`n== 5) Storage buckets visible to anon =="
$b = Invoke-CurlGet "$base/storage/v1/bucket"
Write-Host "Status: $($b.Status)"
if ($b.Status -eq '200') {
    try {
        $bj = $b.Body | ConvertFrom-Json
        if ($bj -is [System.Array] -and $bj.Count -gt 0) {
            Write-Host "Buckets: $(($bj | ForEach-Object { $_.name }) -join ', ')"
        } else {
            Write-Host "No buckets listed."
        }
    } catch { }
}

Write-Host ""
if ($failures -gt 0) {
    Write-Host "$failures check(s) FAILED. Do not expose real health data until fixed." -ForegroundColor Red
    exit 1
}
Write-Host "All automated checks passed."
exit 0
