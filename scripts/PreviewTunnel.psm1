function Get-PreviewTunnelUrl {
    param([string[]]$Lines, [ValidateSet('LocalhostRun', 'Cloudflare')][string]$Provider)
    $url = $null
    if ($Provider -eq 'Cloudflare') {
        $found = [regex]::Matches(($Lines -join "`n"), 'https://[a-z0-9-]+\.trycloudflare\.com')
        if ($found.Count) { $url = $found[$found.Count - 1].Value }
    } else {
        foreach ($line in $Lines) {
            $start = $line.IndexOf('{')
            if ($start -lt 0) { continue }
            try { $event = ConvertFrom-Json -InputObject $line.Substring($start) -ErrorAction Stop } catch { continue }
            # Documentation and account links in the message are not tunnel addresses.
            if ($event.type -eq 'run.localhost.tunnel.registered' -and
                $event.data.address -cmatch '^[a-z0-9-]+\.(?:app\.)?(?:lhr\.life|localhost\.run)$') {
                $url = 'https://' + $event.data.address
            }
        }
    }
    return $url
}
Export-ModuleMember -Function Get-PreviewTunnelUrl
