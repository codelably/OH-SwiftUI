param(
    [Parameter(Mandatory)][string]$Device,
    [Parameter(Mandatory)][string]$Project,
    [switch]$LegacyPage
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path "$PSScriptRoot/../../..").Path
$work = (Resolve-Path -LiteralPath $Project).Path
$kit = "$work/probe-source/kits/oh-swift-ui/src/main/cpp"
$ndk = (Get-Content "$root/.ohswiftui-local/paths.json" -Raw | ConvertFrom-Json).native
$libs = "$work/entry/build/swift/source/release/arm64-v8a"
$remote = '/data/local/tmp/oh_read_' + [guid]::NewGuid().ToString('N').Substring(0,8)
$flags = @('--target=aarch64-linux-ohos',"--sysroot=$ndk/sysroot",'-D__OHOS_API__=23',
    '-std=c++17','-DOH_SWIFT_PAGE','-DOH_OPEN_SWIFTUI','-O2')
if ($LegacyPage) {
    if ((Get-Content "$work/probe-source/package.json" -Raw | ConvertFrom-Json).version -ne '0.2.0-preview.3') {
        throw 'Use a pre-optimization ABI 4 page'
    }
    $kit = "$root/kits/oh-swift-ui/src/main/cpp"
    $flags += '-DTEST_LEGACY_PAGE'
} elseif (Select-String -LiteralPath "$kit/counter_frame.h" -Pattern 'oh_page_pressed\(' -Quiet) {
    $flags += '-DTEST_PRESSED'
}
$flags += "-I$kit"
$compiler = "$ndk/llvm/bin/clang++.exe"
& $compiler @flags "$PSScriptRoot/ReadProbe.cpp" "$kit/page_runtime.cpp" -lnative_drawing -limage_source -lpixelmap '-lhilog_ndk.z' -luv -ldl '-Wl,-rpath,$ORIGIN' -o "$work/check"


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
    for ($i=1; $i -le 3; ++$i) {
        $log = hdc -t $Device shell "cd $remote && LD_LIBRARY_PATH=. timeout 45 ./check"
        $log | Tee-Object -FilePath "$work/read-$i.log"
        if (!($log -match '^PASS snapshot replay')) { throw "Device regression failed on run $i" }
    }
} finally {
    $clean = hdc -t $Device shell "cd $remote && rm -f check $($names -join ' ') && cd .. && rmdir $remote && echo CLEAN"
    if ($clean -notcontains 'CLEAN') { throw "Check $remote" }
}
