# PowerShell 7. Offline, unsigned clean-room test on a provisioned Windows host.
param(
    [string]$Archive = $env:OHSWIFT_ARCHIVE,
    [string]$Frontend = $env:OHSWIFT_FRONTEND,
    [string]$Native = $env:OHSWIFT_NATIVE,
    [string]$PageSDK = $env:OHSWIFTUI_SDK,
    [string]$Previous = $env:OHSWIFT_PREVIOUS_CLI,
    [switch]$KeepWork
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$lock = Get-Content "$root/toolchain/swift-ohos.json" -Raw | ConvertFrom-Json
if (!$PageSDK) { $PageSDK = "$root/.ohswiftui-local/$($lock.version)/page-sdk" }
if (!$Previous) { $Previous = "$root/dist/codelably-oh-swift-ui-cli-0.2.0-preview.2.tgz" }
if (!(Test-Path "$PageSDK/page.json")) { throw 'Provide -PageSDK or run node toolchain/openswiftui/core.cjs sdk' }
$previousHash = (Get-FileHash -LiteralPath $Previous).Hash
$dev = $previousHash -eq 'C4D59D2059E8E681425031CD31C9D0DC8E7C1FD0661B2353678553C6054BDFE6'
if (!$dev -and $previousHash -ne 'E5ED46822C0B29655BB06F486AF131CE861FDCACB3E8CD650D2B552222E2706F') {
    throw 'Expected the published 0.2.0-preview.2 or archived dev.1 package'
}
$Previous = (Resolve-Path $Previous).Path
$PageSDK = (Resolve-Path $PageSDK).Path
$timer = [Diagnostics.Stopwatch]::StartNew()
if (!$Archive) { $Archive = "$root/.OH-SwiftUI/swift-ohos/$($lock.archive)" }
if ((!$Frontend -or !$Native) -and (Test-Path "$root/.ohswiftui-local/paths.json")) {
    $local = Get-Content "$root/.ohswiftui-local/paths.json" -Raw | ConvertFrom-Json
    if (!$Frontend) { $Frontend = $local.frontend }
    if (!$Native) { $Native = $local.native }
}
if (!$Frontend -or !$Native -or !(Test-Path -LiteralPath $Archive)) {
    throw 'Provide -Archive, -Frontend and -Native or configure the OHSWIFT environment variables.'
}
$Archive = (Resolve-Path -LiteralPath $Archive).Path
$work = "$root/.ohswiftui-local/ci-$([guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory -Path $work | Out-Null
Write-Host "Logs in $work"
function Invoke-StageBuild([string]$Project, [string]$Mode, [string]$Step, [string]$Expected) {
    Push-Location $Project
    try {
        $log = "$work/$Step.log"
        hvigorw --no-daemon --mode module -p module=entry@default -p product=default -p "buildMode=$Mode" assembleHap *> $log
        $status = $LASTEXITCODE
        $content = Get-Content $log -Raw
        $failure = $Step -like '*invalid'
        if (($status -ne 0) -ne $failure -or $content -notmatch $Expected) {
            Get-Content $log -Tail 30 | Write-Host
            throw "$Step failed, expected $Expected"
        }
        if (!$failure) {
            if ($content -notmatch 'default@CompileSwift') { throw 'Missing Hvigor Swift task' }
            node "$root/tests/verify-hap.cjs" default "$Project/entry" | Write-Host
            if ($LASTEXITCODE) { throw "Invalid $Step HAP" }
        }
        Write-Host "PASS $Step $([Math]::Round($timer.Elapsed.TotalSeconds,1))s elapsed"
    } finally { Pop-Location }
}
$oldHome, $oldCLI, $oldPageSDK = $env:OHSWIFT_HOME, $env:OHSWIFT_CLI, $env:OHSWIFTUI_SDK
Push-Location $root
try {
    $env:OHSWIFT_HOME = "$work/sdk"
    $env:OHSWIFTUI_SDK = $null
    & "$root/scripts/build-kit.ps1"
    $tarball = npm.cmd pack --offline --silent --ignore-scripts --cache "$work/npm" --pack-destination $work
    if ($LASTEXITCODE) { throw 'npm pack failed' }
    $files = tar -tf "$work/$tarball"
    if ($LASTEXITCODE -or $files -match '^package/(examples|tests|scripts)/|build-profile\.json5$|(\.p7b|\.p12|\.cer|\.jks|\.so|\.hap|local\.json)$|\.ohswiftui-local/') {
        throw 'Unexpected package contents'
    }
    npm.cmd install --offline --no-save --no-audit --no-fund --ignore-scripts --cache "$work/npm" --prefix $work "$work/$tarball"
    if ($LASTEXITCODE) { throw 'Offline install failed' }
    $env:OHSWIFT_CLI = "$work/node_modules/@codelably/oh-swift-ui-cli/cli/oh-swift-ui.cjs"
    $bin = "$work/node_modules/.bin/oh-swift-ui.cmd"
    if ((& "$work/node_modules/.bin/ohswiftui.cmd" --version) -ne (& $bin --version)) { throw 'Legacy CLI mismatch' }
    & $bin setup --archive $Archive --frontend $Frontend --native $Native
    if ($LASTEXITCODE) { throw 'Toolchain setup failed' }
    & $bin doctor
    if ($LASTEXITCODE) { throw 'Toolchain diagnostic failed' }
    & $bin toolchain
    if ($LASTEXITCODE) { throw 'Cannot inspect toolchain' }
    $version = (Get-Content "$root/package.json" -Raw | ConvertFrom-Json).version
    $har = "$root/dist/oh-swift-ui-$version.har"
    $projects = node tests/tooling.cjs $work $har | Tee-Object -FilePath "$work/projects.log" | Select-Object -Last 1
    if ($LASTEXITCODE) { throw 'CLI project tests failed' }
    & $bin doctor --module "$projects/Fresh/entry"
    if ($LASTEXITCODE) { throw 'Generated module cannot find the pinned SDK' }
    $diagnostic = & $bin doctor --module "$projects/Page/entry" 2>&1
    if (!$LASTEXITCODE -or !($diagnostic -match 'OHSWIFTUI_SDK')) { throw 'Expected missing page SDK diagnostic' }
    & $bin setup --page-sdk $PageSDK
    if ($LASTEXITCODE) { throw 'Cannot register the offline page SDK' }
    & $bin doctor --module "$projects/Page/entry"
    if ($LASTEXITCODE) { throw 'Page SDK diagnostic failed' }
    New-Item -ItemType Directory -Path "$work/previous" | Out-Null
    tar -xf $Previous -C "$work/previous"
    if ($LASTEXITCODE) { throw 'Cannot extract previous CLI' }
    $legacy = "$projects/Legacy"
    $priorCLI = if ($dev) { 'tools/ohswiftui.cjs' } else { 'cli/oh-swift-ui.cjs' }
    node "$work/previous/package/$priorCLI" init $legacy --bundle com.example.legacy | Out-Null
    if ($LASTEXITCODE) { throw 'Cannot create app using previous CLI' }
    $edits = if ($dev) { 'swift/Answer.swift','swift/Counter.swift','ets/pages/SwiftPanel.ets' }
             else { 'swift/Index.swift','ets/pages/Index.ets' }
    $owned = $edits | ForEach-Object {
        $file = "$legacy/entry/src/main/$_"
        Add-Content $file '// user edit'
        Get-FileHash $file
    }
    $owned = @($owned) + (Get-FileHash "$legacy/build-profile.json5")
    $oldHar = "$legacy/entry/oh-swift-ui/oh-swift-ui.har"
    & $bin upgrade "$legacy/entry" | Out-Null
    if ($LASTEXITCODE) { throw 'Upgrade preview failed' }
    if (!$dev -and (Get-FileHash $oldHar).Hash -ne (Get-FileHash "$work/previous/package/dist/oh-swift-ui-0.2.0-preview.2.har").Hash) {
        throw 'Upgrade preview changed HAR'
    }
    & $bin upgrade "$legacy/entry" --apply | Out-Null
    if ($LASTEXITCODE) { throw 'Upgrade failed' }
    if (!$dev -and (Get-FileHash $oldHar).Hash -ne (Get-FileHash $har).Hash) { throw 'Stale HAR' }
    $again = & $bin upgrade "$legacy/entry" --apply
    if ($LASTEXITCODE -or !($again -match '当前版本')) { throw 'Upgrade is not idempotent' }
    foreach ($item in $owned) {
        if ((Get-FileHash $item.Path).Hash -ne $item.Hash) { throw "Lost user change $($item.Path)" }
    }
    foreach ($name in 'KitPage','KitExisting','Fresh','Existing','Page','Embedded','Legacy') {
        Push-Location "$projects/$name"
        try {
            ohpm install --all
            if ($LASTEXITCODE) { throw 'ohpm install failed' }
        } finally { Pop-Location }
    }
    $views = "$projects/KitPage/entry/src/main/swift/Views"
    New-Item -ItemType Directory -Path $views | Out-Null
    Copy-Item -LiteralPath "$root/tests/fixtures/nodes/CountView.swift" -Destination $views
    Copy-Item -LiteralPath "$root/tests/fixtures/nodes/Index.ets" -Destination "$projects/KitPage/entry/src/main/ets/pages/Index.ets" -Force
    Invoke-StageBuild "$projects/KitPage" debug har-clean 'Swift compile:.*CountView.swift'
    Invoke-StageBuild "$projects/KitExisting" release har-integrated 'Swift compile:'
    $fresh = "$projects/Fresh"
    $swift = "$fresh/entry/src/main/swift/Answer.swift"
    $page = "$fresh/entry/src/main/ets/pages/Index.ets"
    $library = "$fresh/entry/build/default/verified/libs/arm64-v8a/libanswer.so"
    Invoke-StageBuild $fresh debug clean 'Swift compile:'
    $result = & $bin build --module "$fresh/entry" --swift-only --variant debug
    if ($LASTEXITCODE -or !($result -match 'Swift cache hit')) { throw 'CLI and Hvigor caches differ' }
    $first = (Get-FileHash $library).Hash
    Add-Content $page '// ArkTS edit'
    Invoke-StageBuild $fresh debug incremental 'Swift cache hit'
    if ((Get-FileHash $library).Hash -ne $first) { throw 'Unexpected Swift change' }
    $changed = (Get-Content $swift -Raw).Replace('40 + 2','40 + 3')
    Set-Content $swift $changed -NoNewline
    Invoke-StageBuild $fresh debug changed 'Swift compile:'
    if ((Get-FileHash $library).Hash -eq $first) { throw 'Stale Swift library in HAP' }
    try {
        Set-Content $swift 'func answer() -> Int32 { missingSymbol }'
        Invoke-StageBuild $fresh debug invalid 'Answer\.swift:1:\d+:\s*error:'
    } finally { Set-Content $swift $changed -NoNewline }
    Invoke-StageBuild $fresh debug repaired 'Swift (compile:|cache hit)'
    if ((Get-FileHash $library).Hash -eq $first) { throw 'Repair restored stale Swift code' }
    Invoke-StageBuild "$projects/Existing" release integrated 'Swift compile:'
    Invoke-StageBuild $legacy debug upgraded 'Swift compile:'
    $ui = "$projects/Page"
    $source = "$ui/entry/src/main/swift/Index.swift"
    $output = "$ui/entry/build/default/verified/libs/arm64-v8a/libanswer.so"
    $images = "$ui/entry/src/main/swift/Images"
    node "$root/tests/fixtures/layout/images.cjs" $images
    if ($LASTEXITCODE) { throw 'Image fixture generation failed' }
    Invoke-StageBuild $ui debug page-clean 'Swift compile:'
    $digest = (Get-FileHash $output).Hash
    Add-Content "$ui/entry/src/main/ets/pages/Index.ets" '// ArkTS edit'
    Invoke-StageBuild $ui debug page-incremental 'Swift cache hit'
    if ((Get-FileHash $output).Hash -ne $digest) { throw 'Unexpected page change' }
    Copy-Item "$images/portrait.png" "$images/tea.png" -Force
    Invoke-StageBuild $ui debug image-changed 'Swift compile:'
    if ((Get-FileHash $output).Hash -eq $digest) { throw 'Stale image in HAP' }
    $digest = (Get-FileHash $output).Hash
    $edited = (Get-Content $source -Raw).Replace('Hello World','Hello Swift')
    Set-Content $source $edited -NoNewline
    Invoke-StageBuild $ui debug page-changed 'Swift compile:'
    $changedDigest = (Get-FileHash $output).Hash
    if ($changedDigest -eq $digest) { throw 'Stale Swift page' }
    try {
        Set-Content $source ($edited.Replace('Text(message)', 'Text(missingMessage)')) -NoNewline
        Invoke-StageBuild $ui debug page-invalid 'Index\.swift:\d+:\d+:\s*error:'
    } finally { Set-Content $source $edited -NoNewline }
    Invoke-StageBuild $ui debug page-repaired 'Swift (compile:|cache hit)'
    if ((Get-FileHash $output).Hash -ne $changedDigest) { throw 'Unexpected repaired page' }
    Invoke-StageBuild "$projects/Embedded" release page-integrated 'Swift compile:'
    node tests/compatibility.cjs
    if ($LASTEXITCODE) { throw 'Compatibility checks failed' }
    Copy-Item -LiteralPath "$work/sdk/compatibility/arm64-v8a/results.json" -Destination "$work/results.json"
    if (!$KeepWork) {
        $base = (Resolve-Path -LiteralPath $work).Path
        if ((Split-Path -Parent $base) -ne [IO.Path]::GetFullPath("$root/.ohswiftui-local") -or
            (Split-Path -Leaf $base) -notmatch '^ci-[0-9a-f]{8}$') { throw 'Unexpected test workspace' }
        foreach ($item in Get-ChildItem -LiteralPath $base -Directory) {
            if ($item.Name -match '^(node_modules|npm|previous|sdk|projects-[a-zA-Z0-9]{6})$' -and
                !$item.LinkType -and $item.Parent.FullName -eq $base) {
                Remove-Item -LiteralPath $item.FullName -Recurse -Force
            }
        }
    }
    Write-Host "PASS Kit HAR, offline CLI, upgrade from $(Split-Path -Leaf $Previous), both templates, incremental builds, diagnostics and repair"
} finally {
    Pop-Location
    $env:OHSWIFT_HOME = $oldHome
    $env:OHSWIFT_CLI = $oldCLI
    $env:OHSWIFTUI_SDK = $oldPageSDK
}
