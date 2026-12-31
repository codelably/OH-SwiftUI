# Build a standalone Release HAR in a disposable, unsigned Stage workspace.
param([string]$SourceRoot)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$root = if ($SourceRoot) { (Resolve-Path -LiteralPath $SourceRoot).Path } else { $repo }
$cli = Get-Content "$root/package.json" -Raw | ConvertFrom-Json
$pkg = Get-Content "$root/kits/oh-swift-ui/oh-package.json5" -Raw | ConvertFrom-Json
if ($cli.version -ne $pkg.version) { throw 'CLI and HAR versions must match.' }
$work = Join-Path $repo ('.ohswiftui-local/har-' + [guid]::NewGuid().ToString('N').Substring(0,8))
$kit = "$work/kits/oh-swift-ui"
$src = "$root/kits/oh-swift-ui"
$module = 'codelably_oh_swift_ui'
New-Item -ItemType Directory -Path $kit -Force | Out-Null
Write-Host "Stage workspace $work"
foreach ($item in 'Index.ets','README.md','LICENSE','CHANGELOG.md','src','build-profile.json5','oh-package.json5','hvigorfile.ts') {
    Copy-Item -LiteralPath "$src/$item" -Destination $kit -Recurse
}
$stage = "$root/cli/templates/stage"
foreach ($item in 'AppScope','hvigor','hvigorfile.ts','oh-package.json5') {
    Copy-Item -LiteralPath "$stage/$item" -Destination $work -Recurse
}
$profile = Get-Content "$stage/build-profile.template.json5" -Raw | ConvertFrom-Json
$profile.app.products = @($profile.app.products[0])
$profile.modules = @(@{name=$module;srcPath='./kits/oh-swift-ui';targets=@(@{name='default';applyToProducts=@('default')})})
$profile | ConvertTo-Json -Depth 20 | Set-Content "$work/build-profile.json5" -Encoding utf8
Push-Location $work
try {
    ohpm install --all
    if ($LASTEXITCODE) { throw 'ohpm install failed' }
    hvigorw --no-daemon --mode module -p "module=$module@default" -p product=default -p buildMode=release assembleHar *> "$work/har.log"
    if ($LASTEXITCODE) { Get-Content "$work/har.log" -Tail 32; throw 'assembleHar failed' }
    $archive = "$kit/build/default/outputs/default/$module.har"
    $files = tar -tf $archive
    if ($LASTEXITCODE -or $files -match '\.(p12|p7b|pem|key|jks|log|swift|hap)$|/oh_modules/|local\.json$') { throw 'Unexpected HAR contents' }
    foreach ($name in 'Index.ets','README.md','LICENSE','CHANGELOG.md','src/main/ets/SwiftNode.ets','libs/arm64-v8a/liboh_swift_ui.so') {
        if ($files -notcontains "package/$name") { throw "Missing $name in HAR" }
    }
    $packed = tar -xOf $archive package/oh-package.json5 | ConvertFrom-Json
    if ($packed.name -ne '@codelably/oh-swift-ui' -or $packed.version -ne $pkg.version -or $packed.metadata.debug -ne $false) {
        throw 'Unexpected HAR identity or build mode'
    }
    New-Item -ItemType Directory -Path "$root/dist" -Force | Out-Null
    $dest = "$root/dist/oh-swift-ui-$($pkg.version).har"
    Copy-Item -LiteralPath $archive -Destination $dest -Force
    Write-Host "Release HAR $dest"
    Get-FileHash $dest | Select-Object -ExpandProperty Hash
    $built = $true
} finally { Pop-Location }
if ($built) {
    $resolved = (Resolve-Path -LiteralPath $work).Path
    if ((Split-Path -Parent $resolved) -eq [IO.Path]::GetFullPath("$repo/.ohswiftui-local") -and
        (Split-Path -Leaf $resolved) -match '^har-[0-9a-f]{8}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
