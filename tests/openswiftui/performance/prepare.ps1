# Generate a local unsigned test project. Do not modify either installed SDK or the release HAR.
param(
    [Parameter(Mandatory)][ValidateSet('0.2.0-preview.2','0.2.0-preview.3')][string]$Version,
    [switch]$HeapWindow
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path "$PSScriptRoot/../../..").Path
$archive = "$root/dist/codelably-oh-swift-ui-cli-$Version.tgz"
$base = $Version -eq '0.2.0-preview.2'
if ($base -and (Get-FileHash $archive).Hash -ne 'E5ED46822C0B29655BB06F486AF131CE861FDCACB3E8CD650D2B552222E2706F') {
    throw 'Use the published baseline CLI'
}
$id = [guid]::NewGuid().ToString('N').Substring(0,8)
$lab = "$root/.ohswiftui-local/layout-$id"
$sdk = "$root/.ohswiftui-local/probe-sdk-$id"
$source = "$lab/probe-source"
$oldHome = $env:OHSWIFT_HOME
$oldSDK = $env:OHSWIFTUI_SDK
$oldCli = $env:OHSWIFT_CLI
Push-Location $root
try {
    $env:OHSWIFT_HOME = "$sdk/home"
    $env:OHSWIFTUI_SDK = $null
    $env:OHSWIFT_CLI = "$sdk/node_modules/@codelably/oh-swift-ui-cli/cli/oh-swift-ui.cjs"
    $native = (Get-Content "$root/.ohswiftui-local/paths.json" -Raw | ConvertFrom-Json).native
    npm.cmd install --offline --no-save --no-audit --no-fund --ignore-scripts --cache "$sdk/cache" --prefix $sdk $archive
    node $env:OHSWIFT_CLI setup --native $native
    $object = Get-ChildItem "$sdk/home/*/page-sdk/*OpenSwiftUICore.o" -Recurse
    if ($base -and (Get-FileHash $object.FullName).Hash -ne '29D3B70AFBD7509301E28A12640E5222757CB1F9D2691B82296F86C069477762') {
        throw 'Unexpected baseline core'
    }
    Get-FileHash $object.FullName | Format-List
    node $env:OHSWIFT_CLI init $lab --bundle com.codelably.layoutlab
    if (!$base) {
        Copy-Item "$root/runtime/openswiftui/PageHost.swift" "$lab/entry/oh-swift-ui/framework/" -Force
    }
    New-Item -ItemType Directory $source | Out-Null
    git archive --format=tar "--output=$lab/src.tar" v0.2.0-preview.2 package.json cli/templates kits/oh-swift-ui
    tar -xf "$lab/src.tar" -C $source
    if (!$base) {
        Copy-Item package.json "$source/package.json" -Force
        Copy-Item kits/oh-swift-ui "$source/kits/" -Recurse -Force
    }
    $probe = if ($HeapWindow) { "heap" } else { "layout" }
    node "$PSScriptRoot/instrument.cjs" $lab $probe
    & "$root/scripts/build-kit.ps1" -SourceRoot $source
    Copy-Item "$source/dist/oh-swift-ui-$Version.har" "$lab/entry/oh-swift-ui/oh-swift-ui.har" -Force
    Set-Location $lab
    ohpm install --all
    hvigorw --no-daemon --mode module -p module=entry@default -p product=default -p buildMode=release default@PackageHap
    Write-Host "Test project $lab"
} finally {
    Pop-Location
    $env:OHSWIFT_HOME = $oldHome
    $env:OHSWIFTUI_SDK = $oldSDK
    $env:OHSWIFT_CLI = $oldCli
}
