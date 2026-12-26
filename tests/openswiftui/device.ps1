# Execute only the probe and its runtime in a new, disposable directory on one test device.
param([switch]$Graph, [switch]$Page)
$ErrorActionPreference = 'Stop'
$devices = @(hdc list targets | Where-Object { $_.Trim() -and $_ -notmatch 'Empty|Fail|Error' })
if ($devices.Count -ne 1) { throw 'Connect one ARM64 OHOS test device.' }
$target = if ($Page) { 'page' } else { 'ohos' }
$build = (Resolve-Path "$PSScriptRoot/../../.ohswiftui-local/openswiftui/$target/arm64-v8a").Path
$remote = '/data/local/tmp/ohswiftui-probe-' + [guid]::NewGuid().ToString('N')
$files = @('libswiftCore.so','libc++_shared.so','foundation-probe')
if ($Graph) { $files += @('libCompute.so','graph-probe','geometry-probe') }
if ($Page) { $files += @('libanswer.so','page-probe') }
if ($Graph -or $Page) {
    $files += @('libswift_Concurrency.so','libswift_RegexParser.so',
        'libswift_StringProcessing.so','libswiftDispatch.so','libswiftGlibc.so','libswiftSwiftOnoneSupport.so',
        'libswiftSynchronization.so','lib_FoundationICU.so','libFoundationEssentials.so','libFoundation.so',
        'libFoundationInternationalization.so','libBlocksRuntime.so','libdispatch.so')
}
foreach ($file in $files) {
    if (!(Test-Path -LiteralPath (Join-Path $build $file) -PathType Leaf)) { throw "Missing $file. Run build.cjs --scan first." }
}
$created = hdc shell "mkdir -m 700 $remote && echo created"
if ($LASTEXITCODE -or !($created -match 'created')) { throw 'Failed to create probe directory.' }
try {
    foreach ($file in $files) {
        $sent = hdc file send (Join-Path $build $file) "$remote/"
        if ($LASTEXITCODE -or !($sent -match 'FileTransfer finish')) { throw "Failed to send $file. $sent" }
    }
    $probes = @{'foundation-probe' = '^PASS Compute KeyTable=256'}
    if ($Page) { $probes['page-probe'] = '^PASS OpenSwiftUI ViewGraph State DisplayList' }
    if ($Graph) { $probes['graph-probe'] = '^PASS Compute Graph 20 cycles x 100 derived updates with OpenSwiftUICore VersionSeed' }
    if ($Graph) { $probes['geometry-probe'] = '^PASS OpenCoreGraphics OpenQuartzCore affine round trip' }
    foreach ($probe in $probes.Keys) {
        $result = hdc shell "cd $remote && chmod 700 $probe && LD_LIBRARY_PATH=$remote ./$probe && echo completed"
        $result
        if ($LASTEXITCODE -or !($result -match $probes[$probe]) -or !($result -match '^completed')) {
            throw "Device probe failed in $probe."
        }
    }
} finally {
    foreach ($file in $files) { hdc shell "rm -f $remote/$file" | Out-Null }
    hdc shell "rmdir $remote"
}
