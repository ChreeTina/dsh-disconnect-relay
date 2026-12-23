param([Parameter(Mandatory)][string]$Version,[Parameter(Mandatory)][string]$Upstream,[Parameter(Mandatory)][string]$Tar)
$ErrorActionPreference='Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {throw 'Disposable GitHub-hosted Windows worker required; not a live PC.'}
if (!(Test-Path $env:RUNNER_TEMP)) {throw 'Missing runner temp'}
$tarPath=(Resolve-Path $Tar).Path
$env:RELAY_VERIFIED_SHA=(Get-Content (Join-Path (Split-Path $tarPath) 'verified-sha.txt') -Raw).Trim()
if ($env:RELAY_VERIFIED_SHA -notmatch '^[a-f0-9]{64}$') {throw 'Invalid derivation receipt'}
if ((Get-FileHash $tarPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $env:RELAY_VERIFIED_SHA) {throw 'Candidate SHA mismatch; this harness expects exact frozen v0.3.11 build.'}
$work=Join-Path $env:RUNNER_TEMP ('relay-desktop-'+[guid]::NewGuid())
$null=New-Item -ItemType Directory $work
$env:DSH_HOME=Join-Path $work 'dsh-home'
$env:DSH_DESKTOP_USER_DATA_DIR=Join-Path $work 'electron-profile'
$env:DSH_DESKTOP_OPEN_DEVTOOLS='0'
$env:DSH_DESKTOP_RENDERER_DEBUG_PORT='9222'
$env:DSH_TELEMETRY_MODE='DISABLED'
$env:CI='true'
function Checked([string]$Cmd,[string[]]$Argv) {& $Cmd @Argv; if ($LASTEXITCODE -ne 0) {throw "$Cmd failed ($LASTEXITCODE)"}}
Push-Location $Upstream
try {
  $lock=Get-Content (Join-Path $PSScriptRoot 'hosts.json') -Raw|ConvertFrom-Json -AsHashtable
  $head=(git rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0 -or $head -ne $lock[$Version]) {throw 'Upstream SHA mismatch'}
  $desktop=Get-Content apps/desktop/package.json -Raw|ConvertFrom-Json
  if ($desktop.version -ne $Version) {throw 'Official Desktop package version differs from CLI host: inspect separately.'}
  $code=Get-Content apps/desktop/src/ipc.ts -Raw
  $m=[regex]::Match($code, '(?m)export\s+const\s+SCHEME(?:\s*:[^=]+)?\s*=\s*[''"]([a-z][a-z0-9+-]+)[''"]')
  if (!$m.Success) {throw 'Check custom scheme in this tag; do not substitute HTTP'}
  $scheme=$m.Groups[1].Value
  if (!(Get-Command pnpm.cmd -ErrorAction SilentlyContinue)) { throw 'Install pinned pnpm from root packageManager first' }
  Checked 'pnpm.cmd' @('install','--frozen-lockfile')
  Checked 'pnpm.cmd' @('run','build:artifacts')
  Checked 'pnpm.cmd' @('--dir','apps/desktop','run','build')
  # Dedicated job contains no other Electron app. Prevent accidentally assessing a pre-existing listener.
  if (Get-NetTCPConnection -LocalPort 9222 -State Listen -ErrorAction SilentlyContinue) {throw 'CDP port already in use'}
  $base=(Resolve-Path (Join-Path $PSScriptRoot '../../baseline')).Path
  $env:RELAY_TEST_KEY='local-fixture-only'
  $env:RELAY_API_PORT='37921'
  if(Get-NetTCPConnection -LocalPort 37921 -State Listen -ErrorAction SilentlyContinue){throw 'Fixture port occupied'}
  $null=New-Item -ItemType Directory -Force $env:DSH_HOME
  $fixture=Join-Path $work 'fixture-workspace'
  $null=New-Item -ItemType Directory $fixture
  $env:RELAY_FIXTURE_DIR=$fixture
  $overlay=[IO.File]::ReadAllText((Join-Path $base 'test/mock-overlay.yml'))
  if([regex]::Matches($overlay,'baseURL: http://127.0.0.1:37921/(old|new)/v1').Count -ne 2){throw 'Unexpected fixture'}
  # A has a visible deterministic backoff; provider retryAfter is not always forwarded by vintage hosts.
  $expectedLine='      relay-old:'
  if([regex]::Matches($overlay,$expectedLine).Count -ne 1){throw 'Cannot scope mock retry policy'}
  $overlay=$overlay.Replace($expectedLine, $expectedLine+"`n        retryPolicy:`n          mode: normal`n          maxRetries: 1`n          retryableCodes: [RATE_LIMIT]`n          backoff: {initialDelayMs: 30000, maxDelayMs: 45000, jitterRatio: 0}")
  if ($env:RELAY_MODE -eq 'mixed') { $overlay+="`n- id: dsh-daruma`n  config:`n    channels: []`n" }
  [IO.File]::WriteAllText((Join-Path $env:DSH_HOME 'cordis.patch.yml'),$overlay)
  $mock=Start-Process -FilePath 'node.exe' -ArgumentList ('"'+(Join-Path $PSScriptRoot 'mock-historical.mjs')+'"') -WorkingDirectory $work -PassThru
  $p=Start-Process -FilePath 'cmd.exe' -ArgumentList @('/d','/c','pnpm.cmd --dir apps/desktop run start') -WorkingDirectory (Get-Location).Path -RedirectStandardOutput "$work/desktop.out" -RedirectStandardError "$work/desktop.err" -PassThru
  try {
    $env:RELAY_DESKTOP_TAR=$tarPath
    Checked 'node.exe' @((Join-Path $PSScriptRoot 'install-on-desktop.mjs'),$scheme)
    Checked 'python.exe' @((Join-Path $PSScriptRoot 'installed-payload.py'),$tarPath,$env:DSH_HOME,$env:RELAY_MODE)
    Checked 'node.exe' @((Join-Path $PSScriptRoot 'probe.mjs'),$Version,'0.3.11',$scheme,(Join-Path $env:RUNNER_TEMP 'relay-native-proof.json'))
    if ($env:RELAY_MODE -eq 'mixed') {
    Checked 'node.exe' @((Join-Path $PSScriptRoot 'mix-managed.mjs'),$Version,'install')
    }
    Checked 'node.exe' @((Join-Path $PSScriptRoot 'perform-handoff.mjs'),$Version)
    Checked 'python.exe' @((Join-Path $PSScriptRoot 'installed-payload.py'),$tarPath,$env:DSH_HOME,$env:RELAY_MODE)
    [IO.File]::WriteAllText((Join-Path $env:RUNNER_TEMP 'relay-handoff-passed'),$Version)

  } finally {
    if (!$mock.HasExited) {Stop-Process -Id $mock.Id -Force}
    if (!$p.HasExited) { & taskkill /T /F /PID $p.Id | Out-Null }
  }
} finally {Pop-Location}
