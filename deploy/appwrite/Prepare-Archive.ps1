#requires -Version 7.2
param([string]$Path = (Join-Path $PSScriptRoot '../../.tools/appwrite/rabotyagi-cloud.tar.gz'))
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$Path = [IO.Path]::GetFullPath($Path)
$root = Join-Path (Split-Path -Parent $Path) ('cloud-source-' + [Guid]::NewGuid().ToString('N'))
$frontendOutput = Join-Path $repo 'frontend/dist'
if (-not (Test-Path (Join-Path $frontendOutput 'index.html'))) { throw 'Build the React frontend first.' }
New-Item -ItemType Directory -Force (Join-Path $root 'public') | Out-Null
foreach ($source in @('app', 'package.json', 'package-lock.json', 'next.config.mjs', 'proxy.mjs')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $source) -Destination $root -Recurse
}
Copy-Item -Path (Join-Path $frontendOutput '*') -Destination (Join-Path $root 'public') -Recurse
tar.exe -czf $Path -C $root app public package.json package-lock.json next.config.mjs proxy.mjs
if ($LASTEXITCODE -ne 0) { throw 'Archive creation failed.' }
Write-Output $Path
