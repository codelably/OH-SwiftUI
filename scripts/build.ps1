# PowerShell 7. Use -Run only with the intended ARM64 test device connected.
param(
    [ValidateSet('default','baseline','prebuilt','openswiftui')][string]$Product = 'default',
    [ValidateSet('debug','release')][string]$Mode = 'release',
    [switch]$Run,
    [switch]$NativeHost,
    [switch]$Unsigned
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sample = if ($NativeHost) { "tests/NativeHost" } else { "examples/QuickStart" }
$project = Join-Path $root $sample
if ($Run -and $Unsigned) { throw 'Cannot install an unsigned HAP.' }
if (!$NativeHost) {
    if ($Product -ne 'default') { throw 'Choose -NativeHost to build a test product.' }
    $version = (Get-Content "$root/package.json" -Raw | ConvertFrom-Json).version
    if (!(Test-Path -LiteralPath "$root/dist/oh-swift-ui-$version.har")) { & "$PSScriptRoot/build-kit.ps1" }
    node "$PSScriptRoot/prepare-quickstart.cjs"
    if ($LASTEXITCODE) { throw 'Cannot prepare QuickStart.' }
}
if (!(Test-Path -LiteralPath "$project/build-profile.json5")) {
    Copy-Item -LiteralPath "$project/build-profile.template.json5" -Destination "$project/build-profile.json5"
}
if ($Run) {
    $devices = @(hdc list targets | Where-Object { $_.Trim() -and $_ -notmatch 'Empty|Fail|Error' })
    if ($devices.Count -ne 1) { throw 'Connect exactly one OpenHarmony test device.' }
    $bundle = (Get-Content -LiteralPath "$project/AppScope/app.json5" -Raw | ConvertFrom-Json).app.bundleName
    if ($bundle -cne 'com.codelably.ohswiftui.quickstart') { throw 'Unexpected application ID.' }
}

Push-Location -LiteralPath $project
try {
    ohpm install --all
    if ($LASTEXITCODE) { throw 'ohpm install failed.' }
    # Stop at packaging for unsigned builds, without editing the IDE profile.
    $task = if ($Unsigned) { "$Product@PackageHap" } else { 'assembleHap' }
    hvigorw --no-daemon --mode module -p "module=entry@$Product" -p "product=$Product" -p "buildMode=$Mode" $task
    if ($LASTEXITCODE) { throw 'Hvigor build failed. Deployment skipped.' }
    $base = "$project/entry/build/$Product/outputs/$Product/entry-$Product"
    $hap = "$base-unsigned.hap"
    if (!$Unsigned -and (Test-Path -LiteralPath "$base-signed.hap") -and
        (Get-Item -LiteralPath "$base-signed.hap").LastWriteTimeUtc -ge (Get-Item -LiteralPath $hap).LastWriteTimeUtc) {
        $hap = "$base-signed.hap"
    } elseif ($Run) {
        throw "No signed HAP. Configure signingConfigs in $sample/build-profile.json5."
    }
    if (!(Test-Path -LiteralPath $hap)) { throw "Missing build output: $hap" }
    Write-Host "$sample ($Product, $Mode): $hap"
    if ($Run) {
        $install = hdc install -r $hap
        $install | Write-Host
        if ($LASTEXITCODE -or !($install -match 'install bundle successfully')) { throw 'HAP installation failed.' }
        $launch = hdc shell aa start -a EntryAbility -b $bundle -W
        $launch | Write-Host
        if ($LASTEXITCODE -or !($launch -match 'start ability successfully')) { throw "$sample launch failed." }
    }
} finally {
    Pop-Location
}
