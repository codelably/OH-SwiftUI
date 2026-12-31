# Install only the dedicated HeapWindow HAP in an empty test slot before running.
param(
    [Parameter(Mandatory)][string]$Device,
    [Parameter(Mandatory)][string]$Project,
    [ValidateSet(0,1,2)][int[]]$Scenarios = @(0,1,2)
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$lab = (Resolve-Path -LiteralPath $Project).Path
$bundle = 'com.codelably.layoutlab'
if (!(Select-String 'HeapWindow stage=' "$lab/entry/src/main/ets/pages/Index.ets") -or
    !(Select-String 'com\.codelably\.layoutlab' "$lab/AppScope/app.json5")) { throw 'Expected HeapWindow fixture' }
if (!(hdc -t $Device shell "hidumper -s RenderService -a screen" | Select-String 'screen\[0\].*render resolution=1920x1200')) {
    throw 'Unexpected screen size'
}
$dest = "$lab/window-$([guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory $dest | Out-Null
Write-Host "Window samples $dest"
foreach ($kind in $Scenarios) {
    hdc -t $Device shell "aa force-stop $bundle" | Out-Null
    Start-Sleep -Milliseconds 650
    $launch = hdc -t $Device shell "aa start -a EntryAbility -b $bundle -W"
    if (!($launch -match 'StartMode: Cold')) { throw 'Expected a new process' }
    Start-Sleep -Milliseconds 900
    $appId = (hdc -t $Device shell "pidof $bundle").Trim()
    if ($appId -notmatch '^\d+$') { throw 'Invalid process' }
    $guard = 'aa dump -a |grep -A2 "process name .com.codelably.layoutlab" |grep -q "#FOREGROUND" || exit 1'
    $tap = hdc -t $Device shell "$guard; uitest uiInput click $(880+80*$kind) 492"
    if (!($tap -match 'No Error')) { throw 'Tap failed' }
    foreach ($n in 0,100,200,300,400,500) {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        do {
            $tag = "HeapWindow stage=$n kind=$kind "
            $row = hdc -t $Device shell "hilog -x -P $appId -T JSAPP | grep '$tag' | tail -1"
            if ($row) { break }
            Start-Sleep -Milliseconds 400
        } while ($timer.Elapsed.TotalSeconds -lt 26)
        if (!$row -or $row -notmatch "mounted=$n released=$n\b") { throw "Incomplete cycles $kind $n $row" }
        $row | Tee-Object -FilePath "$dest/$kind.log" -Append
        hdc -t $Device shell "hidumper --mem $appId" | Set-Content "$dest/$kind-$n.mem"
    }
    Start-Sleep -Seconds 6
    if ((hdc -t $Device shell "pidof $bundle").Trim() -ne $appId) { throw 'Process changed' }
    hdc -t $Device shell "hidumper --mem $appId" | Set-Content "$dest/$kind-idle.mem"
    $trace = @(hdc -t $Device shell "hilog -x -P $appId -T LabRefs,LabHeap,OHCounter,OHSwiftUI")
    Set-Content -LiteralPath "$dest/$kind-release.log" -Value ($trace -join [Environment]::NewLine)
}
