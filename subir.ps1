# Sobe o app Mulligans no Docker (banco SQLite persistido na pasta data/).
# Se TS_AUTHKEY estiver preenchida no .env, sobe tambem o Tailscale Funnel.
# Uso: .\subir.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'O Docker Desktop nao esta rodando. Abra-o, espere ele iniciar e rode este script de novo.' -ForegroundColor Red
    exit 1
}

if (-not (Test-Path .env)) {
    Write-Host 'Nao achei o arquivo .env. Copie o .env.example para .env e preencha antes de subir.' -ForegroundColor Red
    exit 1
}

# Le a chave do Tailscale sem mostrar o valor.
$linha = Select-String -Path .env -Pattern '^TS_AUTHKEY=(.+)$' | Select-Object -First 1
$comTailscale = $null -ne $linha -and $linha.Matches[0].Groups[1].Value.Trim().Length -gt 0

if ($comTailscale) {
    Write-Host 'Subindo o app e o Tailscale Funnel...' -ForegroundColor Cyan
    docker compose up -d --build
} else {
    Write-Host 'TS_AUTHKEY vazia no .env: subindo so o app (sem acesso pela internet).' -ForegroundColor Yellow
    docker compose up -d --build app
}
if ($LASTEXITCODE -ne 0) { Write-Host 'Falhou ao subir. Veja a mensagem acima.' -ForegroundColor Red; exit 1 }

Write-Host ''
docker compose ps
Write-Host ''
Write-Host 'App local: http://localhost:3000' -ForegroundColor Green
if (-not $comTailscale) { exit 0 }

# Espera o Tailscale entrar na rede e descobre o endereco publico (ate ~90 s).
Write-Host ''
Write-Host 'Aguardando o Tailscale Funnel ficar pronto...' -ForegroundColor Cyan
$url = $null
$estado = ''
for ($i = 0; $i -lt 30 -and -not $url; $i++) {
    Start-Sleep -Seconds 3
    $json = docker compose exec -T tailscale tailscale status --json 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $json) { continue }
    try { $st = ($json -join '') | ConvertFrom-Json } catch { continue }
    $estado = $st.BackendState
    if ($estado -eq 'Running' -and $st.Self.DNSName) { $url = 'https://' + $st.Self.DNSName.TrimEnd('.') }
    elseif ($estado -eq 'NeedsLogin') { break }
}

if ($url) {
    Write-Host ''
    Write-Host 'Endereco publico (Tailscale Funnel):' -ForegroundColor Green
    Write-Host "  $url" -ForegroundColor Green
    # Confere se o Funnel esta realmente aberto para a internet.
    $funnel = (docker compose exec -T tailscale tailscale funnel status 2>$null) -join ' '
    if ($funnel -notmatch 'Funnel on') {
        Write-Host 'Atencao: o Funnel nao aparece como ligado. Confira, no painel do Tailscale, se o Funnel esta liberado em Access controls e se HTTPS esta ativo em DNS.' -ForegroundColor Yellow
    }
} elseif ($estado -eq 'NeedsLogin') {
    Write-Host 'O Tailscale nao conseguiu entrar na rede: a TS_AUTHKEY parece invalida ou expirada. Gere outra chave, atualize o .env e rode .\subir.ps1 de novo.' -ForegroundColor Red
} else {
    Write-Host 'O Tailscale ainda nao ficou pronto. Veja o motivo com:  docker compose logs tailscale' -ForegroundColor Yellow
}
