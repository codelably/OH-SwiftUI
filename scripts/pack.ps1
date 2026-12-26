# Build the local offline npm installer. Never include the machine's paths or signing profile.
param(
    [string]$HomeDir = $env:OHSWIFT_HOME,
    [string]$Frontend = $env:OHSWIFT_FRONTEND
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (!$HomeDir) { $HomeDir = "$root/.ohswiftui-local" }
$lock = Get-Content "$root/toolchain/swift-ohos.json" -Raw | ConvertFrom-Json
$sdk = (Resolve-Path "$HomeDir/$($lock.version)").Path
if (!$Frontend) { $Frontend = (Get-Content "$HomeDir/paths.json" -Raw | ConvertFrom-Json).frontend }
$bin = Split-Path -Parent (Resolve-Path -LiteralPath $Frontend).Path
$pkg = Get-Content "$root/package.json" -Raw | ConvertFrom-Json
$har = "oh-swift-ui-$($pkg.version).har"
if (!(Test-Path "$root/dist/$har")) { throw 'Build the matching HAR with scripts/build-kit.ps1 first.' }
$temp = "$root/.ohswiftui-local/pack-$([guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory -Path "$temp/package/dist" -Force | Out-Null
Push-Location $root
try {
    $archive = npm.cmd pack --silent --offline --ignore-scripts --cache "$root/.ohswiftui-local/npm-cache" --pack-destination $temp
    if ($LASTEXITCODE) { throw 'npm pack failed' }
    tar -xf "$temp/$archive" -C $temp
    if ($LASTEXITCODE) { throw 'Cannot stage the CLI' }
    $assets = "$temp/package/dist"
    if (!(Test-Path "$assets/$har")) { throw 'Missing HAR in package' }
    $payload = "$assets/windows-x64.tar.gz"
    # The frontend's DLLs are resolved relative to the executable.
    $binaries = @(Get-ChildItem -LiteralPath $bin -File | Where-Object {
        $_.Name -eq 'swift-frontend.exe' -or $_.Extension -eq '.dll'
    } | ForEach-Object { "bin/$($_.Name)" })
    if ((Split-Path -Leaf $bin) -ne 'bin' -or 'bin/swift-frontend.exe' -notin $binaries) { throw 'Expected bin/swift-frontend.exe' }
    tar -czf $payload -C $sdk resource providers/driver/build/swift/lib/swift/ohos/libswiftCore.so page-sdk LICENSE NOTICE -C (Split-Path -Parent $bin) @binaries
    if ($LASTEXITCODE) { throw 'Cannot pack the toolchain' }
    $items = tar -tf $payload
    if ($LASTEXITCODE -or $items -match '(^/|\.\./|\\|(?:local|paths)\.json$|\.(?:log|p12|p7b|pem|key|jks|hap)$)') {
        throw 'Unexpected SDK contents'
    }
    (Get-FileHash $payload).Hash.ToLowerInvariant() | Set-Content "$payload.sha256" -Encoding ascii
    $result = "$root/dist/$archive"
    tar -czf "$temp/full.tgz" -C $temp package
    if ($LASTEXITCODE) { throw 'Installer packaging failed' }
    Copy-Item -LiteralPath "$temp/full.tgz" -Destination $result -Force
    Get-FileHash $result | Select-Object Hash, Path
} finally {
    Pop-Location
    $workspace = [IO.Path]::GetFullPath("$root/.ohswiftui-local")
    $resolved = (Resolve-Path -LiteralPath $temp).Path
    if ((Split-Path -Parent $resolved) -eq $workspace -and (Split-Path -Leaf $resolved) -match '^pack-[0-9a-f]{8}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
