param([Parameter(Mandatory=$true)][string]$ServicesFile)
$ErrorActionPreference = 'Stop'
$metadata = Get-Content -LiteralPath $ServicesFile -Raw | ConvertFrom-Json
$runtimeRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'runtime')) + [IO.Path]::DirectorySeparatorChar
$runPath = [IO.Path]::GetFullPath([string]$metadata.run_path)
if (-not $runPath.StartsWith($runtimeRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The services file does not belong to this isolated test runtime.'
}
Set-Content -LiteralPath (Join-Path $runPath 'stop.requested') -Value 'stop' -Encoding utf8
foreach ($record in $metadata.processes) {
    $process = Get-Process -Id $record.pid -ErrorAction SilentlyContinue
    if ($process -and $process.StartTime.ToUniversalTime().Ticks -eq ([datetime]$record.started).ToUniversalTime().Ticks) {
        & taskkill.exe /PID $record.pid /T /F | Out-Null
        Write-Output ("Stopped isolated " + $record.role)
    }
}
if ($metadata.drive_audio_api_url) {
    $envFile = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\frontend\.env.local'))
    if (Test-Path -LiteralPath $envFile) {
        $content = [IO.File]::ReadAllText($envFile)
        $setting = 'VITE_DEV_DRIVE_AUDIO_API_URL=' + $metadata.drive_audio_api_url
        $updated = [regex]::Replace($content, '(?m)^' + [regex]::Escape($setting) + '\r?\n?', '')
        if ($updated -ne $content) { [IO.File]::WriteAllText($envFile, $updated, [Text.UTF8Encoding]::new($false)) }
    }
}
