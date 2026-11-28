#requires -Version 7.2
$ErrorActionPreference = 'Stop'
foreach ($name in @('ssh_tunnel', 'tunnel', 'frontend', 'api', 'postgres')) {
    $id = "rabotyagi-preview-$name-1"
    $project = & docker inspect $id --format '{{index .Config.Labels "com.docker.compose.project"}}' 2>$null
    if ($LASTEXITCODE -ne 0) { continue }
    if ($project -cne 'rabotyagi-preview') { throw 'Unexpected container project. Nothing else will be stopped.' }
    & docker stop $id
    if ($LASTEXITCODE -ne 0) { throw "Cannot stop preview $name." }
}
Write-Host 'Preview stopped. Database, photographs and keys are preserved.'
