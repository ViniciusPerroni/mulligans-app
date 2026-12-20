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
if ($comTailscale) {
    Write-Host 'Endereco publico: veja em  docker compose logs tailscale  (https://mulligans-app.<sua-rede>.ts.net)' -ForegroundColor Green
}
