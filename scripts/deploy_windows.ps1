# Copy the WeRead WAF app and scriptlet onto a mounted Kindle (Windows).
# Usage: powershell -ExecutionPolicy Bypass -File deploy_windows.ps1 [-KindleDrive D:]
param(
    [string]$KindleDrive = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

function Find-Kindle {
    $vols = Get-PSDrive -PSProvider FileSystem
    foreach ($v in $vols) {
        $candidate = $v.Root
        if ((Test-Path (Join-Path $candidate "documents")) -and
            (Test-Path (Join-Path $candidate "extensions"))) {
            return $candidate.TrimEnd('\')
        }
    }
    return $null
}

if (-not $KindleDrive) {
    $found = Find-Kindle
    if (-not $found) {
        Write-Error "Kindle not found: no drive has both documents\ and extensions\. Connect the Kindle over USB or pass -KindleDrive."
    }
    $KindleDrive = $found
} else {
    $KindleDrive = $KindleDrive.TrimEnd('\')
}

if (-not (Test-Path (Join-Path $KindleDrive "documents"))) {
    Write-Error "$KindleDrive does not look like a Kindle mount (missing documents\)."
}

$appSrc = Join-Path $Root "assets\wereadapp"
$appDst = Join-Path $KindleDrive "extensions\wereadapp"
$shSrc  = Join-Path $Root "assets\scriptlet\微信读书.sh"
$shDst  = Join-Path $KindleDrive "documents\微信读书.sh"

New-Item -ItemType Directory -Force -Path $appDst | Out-Null
Copy-Item -Path (Join-Path $appSrc "*") -Destination $appDst -Recurse -Force
Copy-Item -Path $shSrc -Destination $shDst -Force

Write-Host "installed to $KindleDrive"
foreach ($pair in @(
        @((Join-Path $appSrc "js\wereadshim.js"), (Join-Path $appDst "js\wereadshim.js")),
        @($shSrc, $shDst))) {
    $a = (Get-FileHash $pair[0] -Algorithm MD5).Hash
    $b = (Get-FileHash $pair[1] -Algorithm MD5).Hash
    if ($a -ne $b) { Write-Error "copy verification failed for $($pair[1])" }
    Write-Host ("ok  {0}  {1}" -f $b, (Split-Path -Leaf $pair[1]))
}
Write-Host "now eject the Kindle safely, then open 微信读书 from its home screen"
