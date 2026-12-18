param([int]$ApiPort = 18000, [int]$ChainPort = 18545, [int]$WebPort = 15173, [int]$BoardPort = 18001, [switch]$KeepAlive)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$nodePath = (Get-Command node.exe).Source
$metadata = $null
try {
    $probe = [System.Net.Sockets.TcpClient]::new()
    try {
        $task = $probe.ConnectAsync('127.0.0.1', $BoardPort)
        if ($task.Wait(300) -and $probe.Connected) { throw "Board port $BoardPort is in use." }
    } catch [System.AggregateException] { } finally { $probe.Dispose() }
    Push-Location (Join-Path $repoRoot 'contracts')
    try { & npm.cmd run compile; if ($LASTEXITCODE -ne 0) { throw 'Contract build failed.' } }
    finally { Pop-Location }
    $startOutput = @(& (Join-Path $repoRoot 'qa\web\start-isolated.ps1') -ApiPort $ApiPort -ChainPort $ChainPort -WebPort $WebPort)
    $startOutput | ForEach-Object { Write-Output $_ }
    $line = $startOutput | Where-Object { $_ -is [string] -and $_.StartsWith('ISOLATED_SERVICES=') } | Select-Object -Last 1
    if (-not $line) { throw 'Missing isolated service metadata.' }
    $metadata = $line.Substring('ISOLATED_SERVICES='.Length) | ConvertFrom-Json
    & $nodePath (Join-Path $PSScriptRoot 'prepare.mjs') $metadata.run_path $BoardPort
    if ($LASTEXITCODE -ne 0) { throw 'Demo preparation failed.' }
    $board = Start-Process -FilePath $nodePath -ArgumentList @((Join-Path $PSScriptRoot 'balance-board.mjs'), $metadata.run_path) `
        -WorkingDirectory $repoRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $metadata.run_path 'board.out.log') `
        -RedirectStandardError (Join-Path $metadata.run_path 'board.err.log')
    $metadata.processes = @($metadata.processes) + @{role='board'; pid=$board.Id; started=$board.StartTime.ToUniversalTime().ToString('o')}
    $metadata | Add-Member -NotePropertyName board_url -NotePropertyValue "http://127.0.0.1:$BoardPort"
    $metadata | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $metadata.run_path 'services.json') -Encoding utf8
    $metadata | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $repoRoot 'qa\web\runtime\latest-demo.json') -Encoding utf8
    & $nodePath (Join-Path $PSScriptRoot 'write-access-guide.mjs') $metadata.run_path
    if ($LASTEXITCODE -ne 0) { throw 'Could not update the demo access guide.' }
    Write-Output ('DEMO_READY=' + ($metadata | ConvertTo-Json -Depth 5 -Compress))
    Write-Output ('Accounts: ' + (Join-Path $metadata.run_path 'DEMO-ACCOUNTS.md'))
    if ($KeepAlive) {
        while (-not (Test-Path -LiteralPath (Join-Path $metadata.run_path 'stop.requested'))) {
            foreach ($record in $metadata.processes) {
                if (-not (Get-Process -Id $record.pid -ErrorAction SilentlyContinue)) { throw ("Demo " + $record.role + " stopped; inspect logs in " + $metadata.run_path) }
            }
            Start-Sleep -Seconds 2
        }
    }
} catch {
    if ($metadata) { & (Join-Path $repoRoot 'qa\web\stop-isolated.ps1') -ServicesFile (Join-Path $metadata.run_path 'services.json') }
    throw
}
