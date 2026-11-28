#requires -Version 7.2
[CmdletBinding()]
param([switch]$Public, [switch]$SkipBuild, [switch]$NoBrowser,
    [ValidateSet('LocalhostRun', 'Cloudflare')][string]$TunnelProvider = 'LocalhostRun',
    [ValidateSet('', 'us')][string]$TunnelRegion = '')
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Import-Module (Join-Path $PSScriptRoot 'PreviewTunnel.psm1') -Force
$runtime = Join-Path $repo '.tools/preview-runtime'
$null = New-Item -ItemType Directory -Path $runtime -Force
$emptyEnv = Join-Path $runtime 'empty.env'
[IO.File]::WriteAllText($emptyEnv, '')
$compose = @('compose', '--env-file', $emptyEnv, '--project-name', 'rabotyagi-preview',
    '--project-directory', $repo, '-f', (Join-Path $repo 'compose.production.yaml'), '-f', (Join-Path $repo 'compose.preview.yaml'))
$saved = @{}
$mutex = [Threading.Mutex]::new($false, 'Local\RabotyagiPreviewLaunch')
$owned = $false
function Compose([string[]]$Arguments, [string]$Log = 'launch.log') {
    & docker @script:compose @Arguments *> (Join-Path $script:runtime $Log)
    if ($LASTEXITCODE -ne 0) { throw "Preview operation failed. See .tools/preview-runtime/$Log" }
}
function Secret([string]$Name) {
    $path = Join-Path $script:runtime "$Name.xml"
    if (-not (Test-Path -LiteralPath $path)) {
        if ($Name -in @('database', 'administrator')) {
            $volumes = & docker volume ls --format '{{.Name}}'
            if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect Docker storage.' }
            if ($volumes -contains 'rabotyagi-preview_postgres_data') {
                throw "Preview database already exists. Restore its local $Name.xml before continuing."
            }
        }
        ConvertTo-SecureString ('Aa1!' + [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))) -AsPlainText -Force | Export-Clixml -LiteralPath $path
    }
    return [Net.NetworkCredential]::new('', (Import-Clixml -LiteralPath $path)).Password
}
try {
    try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (-not $owned) { throw 'Another preview launch is in progress.' }
    & docker info --format '{{.ServerVersion}}' *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Starting Docker Desktop. Existing containers may resume under their restart policies.'
        & docker desktop start --detach *> (Join-Path $runtime 'docker-start.log')
        if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and try again.' }
        for ($i=0; $i -lt 60; $i++) {
            & docker info --format '{{.ServerVersion}}' *> $null
            if ($LASTEXITCODE -eq 0) { break }
            Start-Sleep -Seconds 1
        }
        if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop is not ready.' }
    }
    $settings = @{
        SITE_DOMAIN='localhost'; ACME_EMAIL='preview@example.invalid'; RABOTYAGI_RELEASE='preview'
        RABOTYAGI_DB_NAME='rabotyagi_preview'; RABOTYAGI_DB_USER='preview_admin'
        RABOTYAGI_DB_PASSWORD=(Secret 'database'); BOOTSTRAP_ADMIN_EMAIL='admin@preview.invalid'
        BOOTSTRAP_ADMIN_PASSWORD=(Secret 'administrator'); RABOTYAGI_PROXY_IP='172.29.232.10'
        RABOTYAGI_PROXY_SUBNET='172.29.232.0/24'; PREVIEW_HOST='preview.invalid'; PREVIEW_TUNNEL_REGION=$TunnelRegion
    }
    foreach ($key in $settings.Keys) {
        $saved[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
        [Environment]::SetEnvironmentVariable($key, $settings[$key], 'Process')
    }
    Compose @('config', '--quiet') 'configuration.log'
    if (-not $SkipBuild) {
        Write-Host 'Building the isolated preview...'
        Compose @('build', 'api', 'frontend') 'build.log'
    }
    # A schema change always runs with this preview API stopped.
    Compose @('stop', 'api')
    Compose @('up', '-d', '--wait', 'postgres')
    Compose @('run', '--rm', 'migrate') 'migrate.log'
    # Check the account in this isolated database instead of trusting a local flag.
    $count = & docker @compose exec -T postgres psql -X -U preview_admin -d rabotyagi_preview -t -A -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM "AspNetUsers";'
    if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect the isolated preview accounts.' }
    if (($count -join '').Trim() -eq '0') { Compose @('run', '--rm', 'bootstrap') 'bootstrap.log' }
    if ($Public) {
        $tunnelService = if ($TunnelProvider -eq 'LocalhostRun') { 'ssh_tunnel' } else { 'tunnel' }
        $otherTunnel = if ($TunnelProvider -eq 'LocalhostRun') { 'tunnel' } else { 'ssh_tunnel' }
        Compose @('stop', $otherTunnel)
        if ($TunnelProvider -eq 'LocalhostRun') { Compose @('build', 'ssh_tunnel') 'tunnel-build.log' }
        Compose @('up', '-d', '--no-deps', $tunnelService) 'tunnel-start.log'
        $tunnelId = (& docker @compose ps -q $tunnelService).Trim()
        $startedAt = (& docker inspect $tunnelId --format '{{.State.StartedAt}}').Trim()
        $url = $null
        for ($i=0; $i -lt 45; $i++) {
            $logs = & docker @compose logs --no-color --since $startedAt $tunnelService 2>&1
            $url = Get-PreviewTunnelUrl -Lines @($logs | ForEach-Object { [string]$_ }) -Provider $TunnelProvider
            if ($url) { break }
            Start-Sleep -Seconds 1
        }
        if (-not $url) { throw 'A public tunnel address was not issued. See the tunnel logs.' }
        $env:PREVIEW_HOST = ([Uri]$url).Host
    } else {
        Compose @('stop', 'tunnel', 'ssh_tunnel')
        $url = 'https://localhost:3443'
    }
    Compose @('up', '-d', '--wait', '--wait-timeout', '180', 'api', 'frontend') 'start.log'
    'https://localhost:3443' | Set-Content -LiteralPath (Join-Path $runtime 'url.txt')
    if ($Public) {
        $ready = $false
        $consecutive = 0
        for ($i=0; $i -lt 45; $i++) {
            try {
                $page = Invoke-WebRequest -Uri $url -SkipHttpErrorCheck -TimeoutSec 5
                $api = Invoke-WebRequest -Uri "$url/api/account" -SkipHttpErrorCheck -TimeoutSec 5
                if ($page.StatusCode -eq 200 -and $page.Content.Contains('id="root"') -and $api.StatusCode -eq 401) {
                    $consecutive++
                    if ($consecutive -ge 5) { $ready = $true; break }
                } else { $consecutive = 0 }
            } catch { $consecutive = 0 }
            Start-Sleep -Seconds 2
        }
        if (-not $ready) { throw 'The public HTTPS route is not stable. The tunnel will be stopped. The local preview remains at https://localhost:3443; data is preserved.' }
    }
    $url | Set-Content -LiteralPath (Join-Path $runtime 'url.txt')
    Write-Host "Ready: $url"
    Write-Host 'Separate preview database; demo quick-login is disabled.'
    Write-Host 'Administrator: admin@preview.invalid. Use scripts/Copy-PreviewPassword.ps1 locally.'
    if (-not $Public) { Write-Host 'The localhost certificate is local. No certificate has been installed into Windows.' }
    if (-not $NoBrowser) { Start-Process $url }
} catch {
    # Never leave the public tunnel pointing at a half-configured deployment.
    if ($owned -and $saved.Count -gt 0) { & docker @compose stop tunnel ssh_tunnel *> $null }
    throw
} finally {
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key], 'Process') }
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
