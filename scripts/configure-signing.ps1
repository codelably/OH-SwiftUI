# PowerShell 7. One-time setup for an existing OpenHarmony signing identity.
param(
    [string]$SigningDir = $env:OHSWIFT_SIGNING_DIR,
    [string]$SourceProfile,
    [string]$Sdk = $env:DEVECO_SDK_HOME
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$local = Join-Path $root '.ohswiftui-local'
$app = Join-Path $root 'examples/QuickStart'
$target = Join-Path $app 'build-profile.json5'
$template = Join-Path $app 'build-profile.template.json5'
if (!$Sdk) {
    $Sdk = Join-Path (Split-Path -Parent (Split-Path -Parent (Get-Command hvigorw).Source)) 'sdk'
}
if (!$SigningDir -and (Test-Path -LiteralPath "$local/signing-dir.txt")) {
    $SigningDir = (Get-Content -LiteralPath "$local/signing-dir.txt" -Raw).Trim()
}
if (!$SigningDir) { throw 'Specify an external OpenHarmony signing directory with -SigningDir.' }
$SigningDir = (Resolve-Path -LiteralPath $SigningDir).Path
if (!$SourceProfile) { $SourceProfile = Join-Path (Split-Path -Parent $SigningDir) 'build-profile.json5' }
$SourceProfile = (Resolve-Path -LiteralPath $SourceProfile).Path
$base = Split-Path -Parent $SourceProfile

$jar = Join-Path $Sdk 'default/openharmony/toolchains/lib/hap-sign-tool.jar'
$certificate = Join-Path $SigningDir 'OpenHarmonyApplication.pem'
$store = Join-Path $SigningDir 'OpenHarmony.p12'
# Reuse DevEco's encrypted fields only for the exact same keystore and certificate.
try {
    $source = Get-Content -LiteralPath $SourceProfile -Raw | ConvertFrom-Json
    $inputConfig = if (Test-Path -LiteralPath $target) { $target } else { $template }
    $config = Get-Content -LiteralPath $inputConfig -Raw | ConvertFrom-Json
} catch { throw 'Expected JSON-compatible DevEco profiles. No signing configuration changed.' }
$materials = @($source.app.signingConfigs.material | Where-Object {
    $_.keyAlias -ceq 'OpenHarmony Application Release' -and $_.signAlg -eq 'SHA256withECDSA' -and
    [IO.Path]::GetFullPath($_.storeFile, $base) -eq $store -and
    [IO.Path]::GetFullPath($_.certpath, $base) -eq $certificate
})
if ($materials.Count -ne 1) { throw 'Expected one matching OpenHarmony identity in -SourceProfile.' }
if (@($config.app.signingConfigs | Where-Object { $_.name -ne 'quickstart' }).Count -or
    @($config.app.products | Where-Object { $_.signingConfig -and $_.signingConfig -ne 'quickstart' }).Count) {
    throw 'Existing custom signing configuration detected. Configure it in DevEco Studio.'
}
$credentials = Get-Content -LiteralPath "$SigningDir/signing.local.json" -Raw | ConvertFrom-Json
$material = $materials[0]
foreach ($value in @($material.storePassword, $material.keyPassword)) {
    if (!$value -or $value -notmatch '^[0-9a-f]{64,}$' -or
        $value -cin @($credentials.KeyPassword, $credentials.KeystorePassword)) {
        throw 'Expected DevEco encrypted password fields.'
    }
}
$bundle = (Get-Content -LiteralPath "$app/AppScope/app.json5" -Raw | ConvertFrom-Json).app.bundleName
$profile = Get-Content -LiteralPath "$SigningDir/UnsgnedReleasedProfileTemplate.json" -Raw | ConvertFrom-Json
$now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
if ($bundle -cne 'com.codelably.ohswiftui.quickstart' -or $profile.type -ne 'release' -or $now -lt $profile.validity.'not-before' -or
    $now -ge $profile.validity.'not-after') { throw 'Invalid bundle name or profile validity.' }

$profile.uuid = [guid]::NewGuid().ToString()
$profile.'bundle-info'.'bundle-name' = $bundle
$profile.'bundle-info'.'app-feature' = 'hos_normal_app'
$profile.'bundle-info'.apl = 'normal'
$profile.acls = @{ 'allowed-acls' = @() }
$profile.permissions = @{ 'restricted-permissions' = @() }
$output = Join-Path $local 'signing'
New-Item -ItemType Directory -Path $output -Force | Out-Null
$profile | ConvertTo-Json -Depth 15 | Set-Content -LiteralPath "$output/profile.json" -Encoding utf8NoBOM

function Invoke-QuickStartSigningTool([string]$Action, [string[]]$Options) {
    $log = & java -jar $jar $Action @Options 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "$Action failed. Check the signing directory, credentials and SDK."
    }
}

$sign = @('-mode','localSign','-keystoreFile',$store,'-keystorePwd',$credentials.KeystorePassword,
    '-keyAlias','OpenHarmony Application Release','-keyPwd',$credentials.KeyPassword,
    '-signAlg','SHA256withECDSA')
Invoke-QuickStartSigningTool 'sign-profile' ($sign + @('-profileCertFile',$certificate,
    '-inFile',"$output/profile.json",'-outFile',"$output/pending.p7b"))
Invoke-QuickStartSigningTool 'verify-profile' @('-inFile',"$output/pending.p7b",'-outFile',"$output/verified.json")
$embedded = (Get-Content -LiteralPath "$output/verified.json" -Raw | ConvertFrom-Json).content
$identity = $embedded.'bundle-info'
if ($identity.'bundle-name' -cne $bundle -or $identity.apl -ne 'normal' -or
    $identity.'app-feature' -ne 'hos_normal_app' -or $embedded.uuid -ne $profile.uuid -or
    $embedded.permissions.'restricted-permissions'.Count -or $embedded.acls.'allowed-acls'.Count) {
    throw 'Unexpected QuickStart identity or permission request.'
}
Copy-Item -LiteralPath "$output/pending.p7b" -Destination "$output/quickstart.p7b" -Force
$config.app.signingConfigs = @(@{
    name = 'quickstart'
    type = 'HarmonyOS'
    material = [ordered]@{
        storeFile = $store.Replace('\','/')
        storePassword = $material.storePassword
        keyAlias = $material.keyAlias
        keyPassword = $material.keyPassword
        signAlg = $material.signAlg
        profile = '../../.ohswiftui-local/signing/quickstart.p7b'
        certpath = $certificate.Replace('\','/')
    }
})
foreach ($product in $config.app.products) {
    $product | Add-Member -NotePropertyName signingConfig -NotePropertyValue quickstart -Force
}
$config | ConvertTo-Json -Depth 50 | Set-Content -LiteralPath $target -Encoding utf8NoBOM
Write-Host "Verified $bundle profile and configured native signing for QuickStart."
