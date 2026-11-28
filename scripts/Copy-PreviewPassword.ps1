#requires -Version 7.2
# Explicit local operator action; no password is printed or written to a plain-text file.
$path = Join-Path (Split-Path -Parent $PSScriptRoot) '.tools/preview-runtime/administrator.xml'
if (-not (Test-Path -LiteralPath $path)) { throw 'Start the preview first.' }
$credential = [Net.NetworkCredential]::new('', (Import-Clixml -LiteralPath $path))
Set-Clipboard -Value $credential.Password
$credential = $null
Write-Host 'Preview administrator password copied. Login: admin@preview.invalid'
