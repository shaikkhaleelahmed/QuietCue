$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node 20 or later before continuing.' }
    & node verify-sdk.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Install the SDK as described in README.md. Camera remains off.' }
    $secret = Read-Host 'Presage developer key (private, remains in local process memory)' -AsSecureString
    try {
        if ($secret.Length -eq 0) { throw 'Key required for live mode.' }
        $start = [System.Diagnostics.ProcessStartInfo]::new()
        $start.FileName = (Get-Command node -CommandType Application | Select-Object -First 1).Source
        $start.Arguments = 'host.mjs --port 4173'
        $start.WorkingDirectory = $PSScriptRoot
        $start.UseShellExecute = $false
        $start.EnvironmentVariables['PRESAGE_API_KEY'] = ([PSCredential]::new('local',$secret)).GetNetworkCredential().Password
        try { $server = [System.Diagnostics.Process]::Start($start) }
        finally { $start.EnvironmentVariables.Remove('PRESAGE_API_KEY') }
    } finally { $secret.Dispose() }
    try {
        Write-Host 'When the host reports ready, visit http://127.0.0.1:4173/?record=1'
        Write-Host 'Read the camera notice. Nothing starts until you consent. Use Stop camera and then Ctrl+C here to exit.'
        while (-not $server.WaitForExit(500)) { }
    } finally {
        if (-not $server.HasExited) { $server.Kill() }
        $server.Dispose()
    }
} finally { Pop-Location }
