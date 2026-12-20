# Para o app Mulligans, fecha o acesso pela internet (Funnel) e para o container do Tailscale, se houver.
# Os dados ficam salvos na pasta data/; para voltar, rode .\subir.ps1
# Uso: .\parar.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

# Fecha o Funnel do Tailscale instalado neste PC, se foi este app que o abriu.
$ts = (Get-Command tailscale -ErrorAction SilentlyContinue).Source
if (-not $ts -and (Test-Path 'C:\Program Files\Tailscale\tailscale.exe')) { $ts = 'C:\Program Files\Tailscale\tailscale.exe' }
if ($ts) {
    $ErrorActionPreference = 'Continue'
    # So mexe no Funnel do PC se ele estiver apontando para este app (porta 3000); outras configuracoes ficam como estao.
    $atual = (& $ts funnel status 2>&1) -join ' '
    if ($atual -match '(127\.0\.0\.1|localhost):3000') {
        Write-Host 'Fechando o acesso pela internet (Funnel)...' -ForegroundColor Cyan
        & $ts funnel reset 2>&1 | Out-Null
    }
    $ErrorActionPreference = 'Stop'
}

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'O Docker Desktop nao esta rodando, entao nao ha container para parar.' -ForegroundColor Yellow
    exit 0
}

Write-Host 'Parando o app...' -ForegroundColor Cyan
docker compose stop
if ($LASTEXITCODE -ne 0) { Write-Host 'Falhou ao parar. Veja a mensagem acima.' -ForegroundColor Red; exit 1 }

Write-Host ''
Write-Host 'Parado. O banco continua salvo em data\. Para subir de novo: .\subir.ps1' -ForegroundColor Green
