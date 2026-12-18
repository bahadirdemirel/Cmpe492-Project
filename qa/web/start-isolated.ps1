param([int]$ApiPort = 18000, [int]$ChainPort = 18545, [int]$WebPort = 15173, [switch]$KeepAlive)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$runPath = Join-Path $PSScriptRoot ('runtime\' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff'))
New-Item -ItemType Directory -Path $runPath -Force | Out-Null
$pythonPath = Join-Path $repoRoot 'backend\.venv\Scripts\python.exe'
$nodePath = (Get-Command node.exe).Source
$environmentKeys = @('DJANGO_DB_PATH','DJANGO_MEDIA_ROOT','DJANGO_SECRET_KEY','DJANGO_ALLOWED_HOSTS',
    'CHAIN_RPC_URL','CHAIN_ID','JUKECOIN_ADDRESS','CORS_ALLOWED_ORIGINS','WALLET_LOGIN_DOMAIN',
    'VITE_API_URL','VITE_CHAIN_RPC_URL','VITE_CHAIN_ID','VITE_JUKECOIN_ADDRESS','VITE_DEV_DRIVE_AUDIO_API_URL')
$savedEnvironment = @{}
foreach ($key in $environmentKeys) { $savedEnvironment[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
foreach ($port in @($ApiPort, $ChainPort, $WebPort)) {
    $probe = [System.Net.Sockets.TcpClient]::new()
    try {
        $task = $probe.ConnectAsync('127.0.0.1', $port)
        if ($task.Wait(300) -and $probe.Connected) { throw "Port $port is already in use. Choose another port." }
    } catch [System.AggregateException] { } finally { $probe.Dispose() }
}
$env:DJANGO_DB_PATH = Join-Path $runPath 'db.sqlite3'
$env:DJANGO_MEDIA_ROOT = Join-Path $runPath 'media'
$env:DJANGO_SECRET_KEY = 'isolated-local-test-only-not-for-deployment'
$env:DJANGO_ALLOWED_HOSTS = 'localhost,127.0.0.1'
$env:CHAIN_RPC_URL = "http://127.0.0.1:$ChainPort"
$env:CHAIN_ID = '31337'
$env:JUKECOIN_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3'
$env:CORS_ALLOWED_ORIGINS = "http://127.0.0.1:$WebPort"
$env:WALLET_LOGIN_DOMAIN = "127.0.0.1:$WebPort"
$env:VITE_API_URL = "http://127.0.0.1:$ApiPort/api"
$env:VITE_DEV_DRIVE_AUDIO_API_URL = $env:VITE_API_URL
$env:VITE_CHAIN_RPC_URL = "http://127.0.0.1:$ChainPort"
$env:VITE_CHAIN_ID = '31337'
$env:VITE_JUKECOIN_ADDRESS = $env:JUKECOIN_ADDRESS
$processes = @()
try {
    Push-Location (Join-Path $repoRoot 'backend')
    try { & $pythonPath manage.py migrate --noinput; if ($LASTEXITCODE -ne 0) { throw 'Migration failed.' } }
    finally { Pop-Location }
    $definitions = @(
        @{Role='chain'; File=$nodePath; Args=@('node_modules/hardhat/dist/src/cli.js','node','--hostname','127.0.0.1','--port',"$ChainPort"); Dir=(Join-Path $repoRoot 'contracts')},
        @{Role='api'; File=$pythonPath; Args=@('manage.py','runserver',"127.0.0.1:$ApiPort",'--noreload'); Dir=(Join-Path $repoRoot 'backend')},
        @{Role='keeper'; File=$nodePath; Args=@('scripts/keeper.mjs'); Dir=(Join-Path $repoRoot 'contracts')},
        @{Role='web'; File=$nodePath; Args=@('node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',"$WebPort",'--strictPort'); Dir=(Join-Path $repoRoot 'frontend')}
    )
    foreach ($definition in $definitions) {
        $process = Start-Process -FilePath $definition.File -ArgumentList $definition.Args -WorkingDirectory $definition.Dir -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $runPath ($definition.Role + '.out.log')) `
            -RedirectStandardError (Join-Path $runPath ($definition.Role + '.err.log')) -PassThru
        $processes += @{role=$definition.Role; pid=$process.Id; started=$process.StartTime.ToUniversalTime().ToString('o')}
    }
    $metadata = @{run_path=$runPath; api_url="http://127.0.0.1:$ApiPort/api"; chain_url="http://127.0.0.1:$ChainPort"; web_url="http://127.0.0.1:$WebPort"; processes=$processes}
    $metadata | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $runPath 'services.json') -Encoding utf8
    Write-Output ('ISOLATED_SERVICES=' + ($metadata | ConvertTo-Json -Depth 4 -Compress))
    if ($KeepAlive) {
        while ($true) {
            if (Test-Path -LiteralPath (Join-Path $runPath 'stop.requested')) { break }
            foreach ($record in $processes) {
                if (-not (Get-Process -Id $record.pid -ErrorAction SilentlyContinue)) {
                    throw ("The isolated " + $record.role + " service stopped. Inspect its log in " + $runPath)
                }
            }
            Start-Sleep -Seconds 2
        }
    }
} catch {
    foreach ($record in $processes) { Stop-Process -Id $record.pid -ErrorAction SilentlyContinue }
    throw
} finally {
    foreach ($key in $environmentKeys) { [Environment]::SetEnvironmentVariable($key, $savedEnvironment[$key], 'Process') }
}
