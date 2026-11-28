#requires -Version 7.2
[CmdletBinding()]
param([switch]$Local)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $repo '.tools/preview-runtime'
$url = if ($Local) { 'https://localhost:3443' } else { (Get-Content -LiteralPath (Join-Path $runtime 'url.txt') -Raw).Trim() }
if (-not $Local -and $url -cnotmatch '^https://[a-z0-9-]+\.(?:trycloudflare\.com|(?:app\.)?lhr\.life|localhost\.run)$') { throw 'Start the public preview first.' }
$container = docker inspect rabotyagi-preview-api-1 | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $container[0].Config.Labels.'com.docker.compose.project' -cne 'rabotyagi-preview' -or
    ($container[0].Config.Env -join "`n") -notmatch 'Database=rabotyagi_preview;') { throw 'Preview isolation check failed.' }
$checks = 0
$clients = [Collections.Generic.List[Net.Http.HttpClient]]::new()
if ($Local) {
    $caPath = Join-Path $runtime 'local-root.crt'
    docker cp 'rabotyagi-preview-frontend-1:/data/caddy/pki/authorities/local/root.crt' $caPath
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read the isolated preview CA certificate.' }
    Add-Type -TypeDefinition @'
using System.Net.Http;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
public static class PreviewTls {
    public static HttpClientHandler Handler(string path) {
        var root = X509CertificateLoader.LoadCertificateFromFile(path);
        var handler = new HttpClientHandler();
        handler.ServerCertificateCustomValidationCallback = (request, certificate, originalChain, errors) => {
            if (certificate == null || (errors & SslPolicyErrors.RemoteCertificateNameMismatch) != 0) return false;
            using var chain = new X509Chain();
            chain.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
            chain.ChainPolicy.CustomTrustStore.Add(root);
            if (originalChain != null) foreach (var item in originalChain.ChainElements) chain.ChainPolicy.ExtraStore.Add(item.Certificate);
            chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
            return chain.Build(certificate);
        };
        return handler;
    }
}
'@
}
function Client {
    $handler = if ($script:Local) { [PreviewTls]::Handler($script:caPath) } else { [Net.Http.HttpClientHandler]::new() }
    $http = [Net.Http.HttpClient]::new($handler)
    $http.BaseAddress = [Uri]"$script:url/api/"
    $http.DefaultRequestHeaders.Add('Origin', $script:url)
    $http.Timeout = [TimeSpan]::FromSeconds(30)
    $script:clients.Add($http)
    return $http
}
function Check([bool]$Condition, [string]$Description) {
    if (-not $Condition) { throw "FAIL: $Description" }
    $script:checks++; Write-Host "OK: $Description"
}
function Request($Client, [string]$Path, [int]$Expected = 200, [string]$Method = 'GET', $Body = $null) {
    $request = [Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::new($Method), $Path)
    try {
        if ($null -ne $Body) { $request.Content = [Net.Http.StringContent]::new(($Body | ConvertTo-Json -Compress), [Text.Encoding]::UTF8, 'application/json') }
        $response = $Client.SendAsync($request).GetAwaiter().GetResult()
        try {
            Check ([int]$response.StatusCode -eq $Expected) "$Method $Path returns $Expected through HTTPS (actual $([int]$response.StatusCode))"
            $bodyText = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
            if ($bodyText -and $Expected -lt 300) { return ConvertFrom-Json -InputObject $bodyText }
        } finally { $response.Dispose() }
    } finally { $request.Dispose() }
}
try {
    $admin=Client; $customer=Client; $worker=Client; $outsider=Client
    Request $outsider 'account' 401
    Request $outsider 'demo/accounts' 404
    $password = [Net.NetworkCredential]::new('', (Import-Clixml (Join-Path $runtime 'administrator.xml'))).Password
    Request $admin 'account/login' 200 POST @{email='admin@preview.invalid';password=$password}
    $password = $null
    $run = [Guid]::NewGuid().ToString('N')
    $testPassword = 'Aa1!' + [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
    foreach ($fixture in @(@($customer,'client'),@($worker,'worker'),@($outsider,'outsider'))) {
        Request $fixture[0] 'account/register' 200 POST @{name='Проверка';surname=$fixture[1];phoneNumber='+70000000000';email="$($fixture[1]).$run@preview.invalid";password=$testPassword}
    }
    $workerId=(Request $worker 'account').id
    Request $admin "user/$workerId/role" 200 PUT @{role='Worker'}
    Request $worker 'account' 401
    Request $worker 'account/login' 200 POST @{email="worker.$run@preview.invalid";password=$testPassword}
    Request $worker 'worker/availability' 200 PUT @{hours=4}
    Request $customer 'address' 200 POST @{country='Россия';city='Тестовый город';street='Проверочная';houseNumber='1'}
    $order=Request $customer 'order' 201 POST @{orderType='furniture';title='Проверка запуска с компьютера';comment='Тестовый монтаж и проверка креплений';addressText='Тестовый город, Проверочная, 1'}
    $id=$order.id
    Request $outsider "order/$id" 404
    Request $customer 'order/status' 403 PATCH @{orderId=$id;status='published'}
    Request $admin 'order/status' 200 PATCH @{orderId=$id;status='published'}
    Request $worker 'order/executor' 200 PATCH @{orderId=$id;executorId=$workerId}
    Request $worker 'order/status' 409 PATCH @{orderId=$id;status='inProgress'}
    $order=Request $worker "order/$id"
    Request $worker "order/$id/price" 200 POST @{amount=2500.50;scope='Монтаж с крепежом и проверкой';expectedUpdated=$order.updated}
    $order=Request $customer "order/$id"
    Request $customer "order/$id/price/decision" 200 POST @{accepted=$true;expectedUpdated=$order.updated}
    Request $worker 'order/status' 200 PATCH @{orderId=$id;status='inProgress'}
    $form=[Net.Http.MultipartFormDataContent]::new()
    try {
        $form.Add([Net.Http.StringContent]::new('Монтаж выполнен, крепления проверены.'), 'Summary')
        foreach ($flag in @('WorkDone','WorkplaceClean','ClientInformed')) { $form.Add([Net.Http.StringContent]::new('true'), $flag) }
        $form.Add([Net.Http.ByteArrayContent]::new([Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=')), 'Photos', 'result.png')
        $response=$worker.PostAsync("order/$id/report",$form).GetAwaiter().GetResult()
        try { Check ([int]$response.StatusCode -eq 200) 'multipart photo report passes the HTTPS reverse proxy' } finally { $response.Dispose() }
    } finally { $form.Dispose() }
    $order=Request $customer "order/$id"
    Request $worker "order/$id/review" 403 POST @{approved=$true;expectedUpdated=$order.updated}
    Request $customer "order/$id/review" 200 POST @{approved=$true;expectedUpdated=$order.updated}
    $order=Request $customer "order/$id"
    Check ($order.status -ceq 'completed' -and $order.priceAmount -eq 2500.50 -and $order.photos.Count -eq 1) 'client acceptance completes the order and retains price and photo'
    $history=@(Request $customer "order/$id/history")
    Check ($history.Count -ge 8) 'all stages have persistent history'
    Request $outsider "order/$id/history" 404
    Request $outsider "order/$id/photos/$($order.photos[0].id)" 404
    Request $customer 'user' 403
    @{url=$url;orderId=$id;checks=$checks;finishedUtc=[DateTimeOffset]::UtcNow} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $runtime 'checks.json')
    Write-Host "PASS: $checks preview checks at $url; completed order $id."
} finally { foreach ($client in $clients) { $client.Dispose() } }
