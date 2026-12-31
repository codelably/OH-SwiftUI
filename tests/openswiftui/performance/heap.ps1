param(
    [Parameter(Mandatory)][string]$Device,
    [Parameter(Mandatory)][string]$Project,
    [ValidateSet('click','clickOnly','churn','replay','layout','mount')][string[]]$Cases = @('click','clickOnly','churn','replay','layout','mount'),
    [ValidateRange(1,2000)][int]$Batch = 500,
    [switch]$Control
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path "$PSScriptRoot/../../..").Path
$work = (Resolve-Path -LiteralPath $Project).Path
$kit = "$root/kits/oh-swift-ui/src/main/cpp"
$ndk = (Get-Content "$root/.ohswiftui-local/paths.json" -Raw | ConvertFrom-Json).native
$libs = "$work/entry/build/swift/source/release/arm64-v8a"
$remote = '/data/local/tmp/oh_heap_' + [guid]::NewGuid().ToString('N').Substring(0,8)
$flags = @('--target=aarch64-linux-ohos',"--sysroot=$ndk/sysroot",'-D__OHOS_API__=23',
    '-std=c++17','-DOH_SWIFT_PAGE','-DOH_OPEN_SWIFTUI','-O2')
$flags += "-I$kit"
# The control binary links the same workload without allocation accounting.
$mode = if ($Control) { "control" } else { "ledger" }
$dest = "$work/$mode-$([guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory -Path $dest | Out-Null
if (!$Control) {
    $flags += @('-DHEAP_LEDGER','-rdynamic',"$PSScriptRoot/HeapLedger.cpp")
}
$compiler = "$ndk/llvm/bin/clang++.exe"
& $compiler @flags -g -funwind-tables -fno-builtin -fno-omit-frame-pointer "$PSScriptRoot/HeapProbe.cpp" "$kit/page_runtime.cpp" -lnative_drawing -limage_source -lpixelmap '-lhilog_ndk.z' -luv -ldl '-Wl,-rpath,$ORIGIN' -o "$dest/heap-check"


function Send-LayoutFile([string]$Source) {
    $name = Split-Path -Leaf $Source
    $result = hdc -t $Device file send (Resolve-Path -LiteralPath $Source).Path "$remote/$name"
    if (!($result -match 'FileTransfer finish')) { throw "Transfer failed for $name $result" }
}

$names = Get-Content "$libs/libraries.txt"
if ($names -cmatch '[^A-Za-z0-9_.]' -or $names -cnotmatch '^lib\w+\.so$' -or $names -cnotcontains 'libanswer.so') {
    throw 'Unexpected runtime file names'
}
Write-Host "Heap logs and matching executable in $dest"
if ((hdc -t $Device shell "mkdir -m 700 $remote && echo READY") -notcontains 'READY') { throw 'Cannot create isolated test directory' }
try {
    foreach ($name in $names) { Send-LayoutFile "$libs/$name" }
    Send-LayoutFile "$dest/heap-check"
    hdc -t $Device shell "chmod 700 $remote/heap-check"
    foreach ($case in $Cases) {
        $log = hdc -t $Device shell "cd $remote && LD_LIBRARY_PATH=. timeout 180 ./heap-check $case $Batch 2>&1"
        if (!$log) { throw 'No allocation records' }
        $log | Set-Content "$dest/heap-$case-$Batch.log"
        $log | Where-Object { $_ -match "^reused=|PASS heap" }
        if ($log -notcontains 'PASS heap') { throw "Heap probe failed for $case" }
        if (!$Control -and (@($log -match '^reused=0 .*step=\d+ allocated=\d+ ').Count -ne 6 -or
            $log -match '^reused=[1-9]' -or !($log -match '^reused=0 .*step=-1 '))) {
            throw "Invalid allocation history for $case"
        }
    }
} finally {
    $clean = hdc -t $Device shell "cd $remote && rm -f heap-check $($names -join ' ') && cd .. && rmdir $remote && echo CLEAN"
    if ($clean -notcontains 'CLEAN') { throw "Check $remote" }
}
