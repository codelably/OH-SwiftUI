# Build only the native UI under test. No changes to the IDE project or Swift products.
param([switch]$PreviewInput)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$project = Join-Path $root 'examples/QuickStart'
$lab = Join-Path $root '.ohswiftui-local/SettingsLab'
if ($PreviewInput) { $lab = Join-Path $root '.ohswiftui-local/SettingsPreviewInput' }
$main = 'entry/src/main'
foreach ($relative in @('hvigorfile.ts','hvigor/hvigor-config.json5','oh-package.json5',
    'entry/oh-package.json5','entry/hvigorfile.ts',"$main/module.json5","$main/ets/EntryAbility.ets",
    "$main/cpp/types/libquickstart/index.d.ts","$main/cpp/types/libquickstart/oh-package.json5",
    "$main/ets/pages/Settings.ets","$main/ets/pages/SettingsInput.ts",'AppScope/app.json5')) {
    $destination = Join-Path $lab $relative
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destination) | Out-Null
    Copy-Item -LiteralPath "$project/$relative" -Destination $destination -Force
}
foreach ($folder in @('AppScope', $main)) {
    Copy-Item -LiteralPath "$project/$folder/resources" -Destination "$lab/$folder/" -Recurse -Force
}
Copy-Item -LiteralPath "$PSScriptRoot/Index.ets" -Destination "$lab/$main/ets/pages/Index.ets" -Force
$profile = Get-Content "$project/build-profile.template.json5" -Raw | ConvertFrom-Json
$profile.app.products = @($profile.app.products | Where-Object name -eq 'default')
$profile.modules[0].targets = @($profile.modules[0].targets | Where-Object name -eq 'default')
$profile | ConvertTo-Json -Depth 12 | Set-Content "$lab/build-profile.json5" -Encoding utf8
'{"apiType":"stageMode","targets":[{"name":"default"}]}' | Set-Content "$lab/entry/build-profile.json5" -Encoding utf8
$app = Get-Content "$lab/AppScope/app.json5" -Raw | ConvertFrom-Json
$app.app.bundleName = 'com.codelably.ohswiftui.settingslab'
if ($PreviewInput) {
    $app.app.bundleName = 'com.codelably.ohswiftui.previewinput'
    Copy-Item -LiteralPath "$PSScriptRoot/PreviewInput.ets" -Destination "$lab/$main/ets/PreviewInput.ets" -Force
    $module = Get-Content "$lab/$main/module.json5" -Raw | ConvertFrom-Json
    $module.module.deviceTypes = @('phone')
    $module.module | Add-Member -NotePropertyName extensionAbilities -NotePropertyValue @(
        @{ name = 'PreviewInput'; srcEntry = './ets/PreviewInput.ets'; type = 'inputMethod'; exported = $true
            metadata = @(@{ name = 'ohos.extension.input_method'; resource = '$profile:input_method_config' }) }
    )
    $module | ConvertTo-Json -Depth 15 | Set-Content "$lab/$main/module.json5" -Encoding utf8
    '{"subtypes":[{"id":"preview","label":"$string:app_name","locale":"zh-CN","language":"zh","mode":"lower"}]}' |
        Set-Content "$lab/$main/resources/base/profile/input_method_config.json" -Encoding utf8
}
$app | ConvertTo-Json -Depth 5 | Set-Content "$lab/AppScope/app.json5" -Encoding utf8
'{"string":[{"name":"app_name","value":"Settings Lab"}]}' | Set-Content "$lab/AppScope/resources/base/element/string.json" -Encoding utf8
if ($PreviewInput) {
    '{"string":[{"name":"app_name","value":"Settings Lab Preview Input"}]}' |
        Set-Content "$lab/AppScope/resources/base/element/string.json" -Encoding utf8
}
Push-Location $lab
try {
    ohpm install --all
    if ($LASTEXITCODE) { throw 'Settings Lab dependency check failed' }
    hvigorw --no-daemon --mode module -p module=entry@default -p product=default -p buildMode=debug default@PackageHap
    if ($LASTEXITCODE) { throw 'Settings Lab build failed' }
} finally { Pop-Location }
