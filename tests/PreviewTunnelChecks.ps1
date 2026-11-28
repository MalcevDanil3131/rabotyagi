#requires -Version 7.2
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/PreviewTunnel.psm1') -Force
$checks = 0
function Check([bool]$Condition, [string]$Description) {
    if (-not $Condition) { throw "FAIL: $Description" }
    $script:checks++; Write-Host "OK: $Description"
}
$registered='ssh_tunnel-1 | {"type":"run.localhost.tunnel.registered","data":{"address":"sample.app.lhr.life","message":"https://sample.app.lhr.life https://admin.localhost.run/ https://localhost.run/docs/"}}'
Check ((Get-PreviewTunnelUrl @($registered) LocalhostRun) -ceq 'https://sample.app.lhr.life') 'registered address wins over documentation and administrator links'
Check ($null -eq (Get-PreviewTunnelUrl @('https://admin.localhost.run/', 'not JSON {') LocalhostRun)) 'unstructured messages do not select a destination'
Check ($null -eq (Get-PreviewTunnelUrl @('{"type":"run.localhost.tunnel.registered","data":{"address":"evil.invalid"}}') LocalhostRun)) 'foreign hostname is rejected'
Check ($null -eq (Get-PreviewTunnelUrl @('{"type":"other","data":{"address":"sample.app.lhr.life"}}') LocalhostRun)) 'only a registration event defines the public address'
Check ((Get-PreviewTunnelUrl @($registered, $registered.Replace('sample.app.lhr.life','new.app.lhr.life')) LocalhostRun) -ceq 'https://new.app.lhr.life') 'latest registered address is used'
Check ((Get-PreviewTunnelUrl @('https://old.trycloudflare.com', 'https://new.trycloudflare.com') Cloudflare) -ceq 'https://new.trycloudflare.com') 'Cloudflare fallback selects the latest issued URL'
Write-Host "PASS: $checks tunnel URL checks without database or network access."
