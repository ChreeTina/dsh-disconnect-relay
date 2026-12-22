param([Parameter(Mandatory)][ValidateSet('0.2.2-rc.5','0.2.3-alpha.4','0.3.0-alpha.1','0.3.0-rc.1','0.3.0-rc.2','0.3.0-rc.3','0.3.0-rc.4')][string]$Version,[Parameter(Mandatory)][string]$Upstream,[Parameter(Mandatory)][string]$Tar)
$ErrorActionPreference='Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {throw 'Disposable GitHub-hosted Windows worker required; not a live PC.'}
if (!(Test-Path $env:RUNNER_TEMP)) {throw 'Missing runner temp'}
$tarPath=(Resolve-Path $Tar).Path
if ((Get-FileHash $tarPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne '5cf50631f3b1d84cc8b42b910838ecaf5cfe9b635038388f134f7f31a4249bc0') {throw 'Candidate SHA mismatch; this harness expects exact v0.3.10 build.'}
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
  # Fail if the desktop profile rejects this package; never widen a manifest here.
  $spec='file:'+($tarPath -replace '\\','/')
  Checked 'pnpm.cmd' @('dsh','plugin','--profile','desktop','add',$spec)
  # Dedicated job contains no other Electron app. Prevent accidentally assessing a pre-existing listener.
  if (Get-NetTCPConnection -LocalPort 9222 -State Listen -ErrorAction SilentlyContinue) {throw 'CDP port already in use'}
  $p=Start-Process -FilePath 'cmd.exe' -ArgumentList @('/d','/c','pnpm.cmd --dir apps/desktop run start') -WorkingDirectory (Get-Location).Path -RedirectStandardOutput "$work/desktop.out" -RedirectStandardError "$work/desktop.err" -PassThru
  try {
    Checked 'node.exe' @((Join-Path $PSScriptRoot 'probe.mjs'),$Version,'0.3.10',$scheme,(Join-Path $env:RUNNER_TEMP 'relay-native-proof.json'))
  } finally {
    if (!$p.HasExited) { & taskkill /T /F /PID $p.Id | Out-Null }
  }
} finally {Pop-Location}
