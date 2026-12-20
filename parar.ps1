# Para o app Mulligans (e o Tailscale, se estiver rodando).
# Os dados ficam salvos na pasta data/; para voltar, rode .\subir.ps1
# Uso: .\parar.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'O Docker Desktop nao esta rodando, entao nao ha nada para parar.' -ForegroundColor Yellow
    exit 0
}

Write-Host 'Parando o app...' -ForegroundColor Cyan
docker compose stop
if ($LASTEXITCODE -ne 0) { Write-Host 'Falhou ao parar. Veja a mensagem acima.' -ForegroundColor Red; exit 1 }

Write-Host ''
Write-Host 'Parado. O banco continua salvo em data\. Para subir de novo: .\subir.ps1' -ForegroundColor Green
