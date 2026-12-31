# PowerShell 7. Isolated ARM64 runtime test. No app installation or signing.
param(
    [Parameter(Mandatory)][string]$Device,
    [ValidateRange(1,100)][int]$Runs = 1,
    [string]$Cli = $env:OHSWIFT_CLI
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent $PSScriptRoot
$HomeDir = if ($env:OHSWIFT_HOME) { $env:OHSWIFT_HOME } else { "$root/.ohswiftui-local" }
if (!$Cli) { $Cli = "$root/cli/oh-swift-ui.cjs" }
if ((hdc list targets) -notcontains $Device) { throw 'Select a connected hdc target' }
$ndk = (Get-Content "$HomeDir/paths.json" -Raw | ConvertFrom-Json).native
$kit = "$root/kits/oh-swift-ui/src/main/cpp"
$id = [guid]::NewGuid().ToString('N').Substring(0,8)
$work = "$root/.ohswiftui-local/layout-$id"
$remote = "/data/local/tmp/oh_layout_$id"
$module = "$work/entry"
$libs = "$module/build/swift/source/release/arm64-v8a"
node $Cli init $work --bundle com.codelably.layoutlab | Out-Null
New-Item -Type Directory "$module/src/main/swift/Views" | Out-Null
Copy-Item "$PSScriptRoot/fixtures/layout/*.swift" "$module/src/main/swift/Views"
Copy-Item "$PSScriptRoot/fixtures/layout/*.ets" "$module/src/main/ets/pages/" -Force
node "$PSScriptRoot/fixtures/layout/images.cjs" "$module/src/main/swift/Images"
node $Cli build --swift-only --module $module --variant release
$flags = @('--target=aarch64-linux-ohos',"--sysroot=$ndk/sysroot",'-D__OHOS_API__=23',
    '-std=c++17','-DOH_SWIFT_PAGE','-DOH_OPEN_SWIFTUI',"-I$kit",'-O2')
$compiler = "$ndk/llvm/bin/clang++.exe"
& $compiler @flags "$PSScriptRoot/openswiftui/LayoutProbe.cpp" "$kit/page_runtime.cpp" -lnative_drawing -limage_source -lpixelmap '-lhilog_ndk.z' -luv -ldl '-Wl,-rpath,$ORIGIN' -o "$work/check"
& $compiler @flags -shared -fPIC "$PSScriptRoot/openswiftui/Incompatible.cpp" -o "$work/libanswer.so"

function Send-LayoutFile([string]$Source) {
    $name = Split-Path -Leaf $Source
    $result = hdc -t $Device file send (Resolve-Path -LiteralPath $Source).Path "$remote/$name"
    if (!($result -match 'FileTransfer finish')) { throw "Transfer failed for $name $result" }
}

$names = Get-Content "$libs/libraries.txt"
if ($names -cmatch '[^A-Za-z0-9_.]' -or $names -cnotmatch '^lib\w+\.so$' -or $names -cnotcontains 'libanswer.so') {
    throw 'Unexpected runtime file names'
}
Write-Host "Test project and logs in $work"
if ((hdc -t $Device shell "mkdir -m 700 $remote && echo READY") -notcontains 'READY') { throw 'Cannot create isolated test directory' }
try {
    foreach ($name in $names) { Send-LayoutFile "$libs/$name" }
    Send-LayoutFile "$work/check"
    hdc -t $Device shell "chmod 700 $remote/check"
    for ($i=1; $i -le $Runs; ++$i) {
        $log = hdc -t $Device shell "cd $remote && LD_LIBRARY_PATH=. timeout 45 ./check"
        $log | Tee-Object -FilePath "$work/run-$i.log"
        $appeared = @($log -match '^Profile appeared ' -replace '^Profile appeared ' | Sort-Object)
        $disappeared = @($log -match '^Profile disappeared ' -replace '^Profile disappeared ' | Sort-Object)
        if ($appeared.Count -ne 2 -or $appeared[0] -eq $appeared[1] -or
            ($appeared -join ',') -ne ($disappeared -join ',') -or
            !($log -match '^PASS interop 100 updates .*stale=0$')) { throw "Interop regression on run $i" }
        if (!($log -match '^PASS resize,')) { throw "Device regression failed on run $i" }
    }
    Send-LayoutFile "$work/libanswer.so"
    $log = hdc -t $Device shell "cd $remote && LD_LIBRARY_PATH=. ./check mismatch"
    $log | Tee-Object -FilePath "$work/mismatch.log"
    if (!($log -match '^PASS incompatible ABI expected=4 actual=3')) { throw 'ABI guard failed' }
} finally {
    $clean = hdc -t $Device shell "cd $remote && rm -f check $($names -join ' ') && cd .. && rmdir oh_layout_$id && echo CLEAN"
    if ($clean -notcontains 'CLEAN') { throw "Check device test files in $remote" }
}
