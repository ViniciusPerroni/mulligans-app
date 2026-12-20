# Sobe o app Mulligans no Docker (banco SQLite persistido na pasta data/) e abre o acesso pela
# internet com o Tailscale Funnel, usando o Tailscale instalado neste PC. Mostra a URL no final.
# Com TS_AUTHKEY no .env, usa o container do Tailscale (endereco mulligans-app.<rede>.ts.net).
# Sem a chave, usa o Tailscale instalado neste PC (endereco com o nome do PC).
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

# Tailscale instalado neste PC?
$ts = (Get-Command tailscale -ErrorAction SilentlyContinue).Source
if (-not $ts -and (Test-Path 'C:\Program Files\Tailscale\tailscale.exe')) { $ts = 'C:\Program Files\Tailscale\tailscale.exe' }

# Chave do Tailscale no .env (so para o modo container). O valor nunca e mostrado.
$linha = Select-String -Path .env -Pattern '^TS_AUTHKEY=(.+)$' | Select-Object -First 1
$comChave = $null -ne $linha -and $linha.Matches[0].Groups[1].Value.Trim().Length -gt 0
$modoContainer = $comChave   # com chave, o container cria o endereco mulligans-app.<rede>.ts.net

if ($modoContainer) {
    Write-Host 'Subindo o app e o container do Tailscale Funnel...' -ForegroundColor Cyan
    docker compose up -d --build
} else {
    Write-Host 'Subindo o app...' -ForegroundColor Cyan
    docker compose up -d --build app
}
if ($LASTEXITCODE -ne 0) { Write-Host 'Falhou ao subir. Veja a mensagem acima.' -ForegroundColor Red; exit 1 }

Write-Host ''
docker compose ps
Write-Host ''
Write-Host 'App local: http://localhost:3000' -ForegroundColor Green

$ErrorActionPreference = 'Continue'

if ($ts -and -not $modoContainer) {
    # ---- Funnel pelo Tailscale instalado neste PC ----
    try { $st = (& $ts status --json) -join '' | ConvertFrom-Json } catch { $st = $null }
    if (-not $st -or $st.BackendState -ne 'Running') {
        Write-Host 'O Tailscale esta instalado, mas nao esta conectado. Abra o Tailscale, entre na sua conta e rode .\subir.ps1 de novo.' -ForegroundColor Yellow
        exit 0
    }
    if (-not $st.CertDomains -or $st.CertDomains.Count -eq 0) {
        Write-Host 'Falta ativar o HTTPS na sua rede Tailscale (o Funnel exige).' -ForegroundColor Yellow
        Write-Host '  1. Abra https://login.tailscale.com/admin/dns' -ForegroundColor Yellow
        Write-Host '  2. Ligue o MagicDNS e clique em "Enable HTTPS" (HTTPS Certificates).' -ForegroundColor Yellow
        Write-Host '  3. Rode .\subir.ps1 de novo.' -ForegroundColor Yellow
        exit 0
    }
    Write-Host ''
    Write-Host 'Ligando o Tailscale Funnel...' -ForegroundColor Cyan
    $job = Start-Job -ScriptBlock { param($c) & $c funnel --bg 3000 2>&1 } -ArgumentList $ts
    if (-not (Wait-Job $job -Timeout 40)) {
        Stop-Job $job; Remove-Job $job -Force
        Write-Host 'O Funnel demorou para responder. Rode manualmente para ver o que ele pede:  tailscale funnel --bg 3000' -ForegroundColor Yellow
        exit 0
    }
    $saida = (Receive-Job $job) -join "`n"
    Remove-Job $job -Force
    $situacao = (& $ts funnel status 2>&1) -join ' '
    if ($situacao -match 'Funnel on') {
        Write-Host ''
        Write-Host 'Endereco publico (Tailscale Funnel):' -ForegroundColor Green
        Write-Host ('  https://' + $st.Self.DNSName.TrimEnd('.')) -ForegroundColor Green
    } else {
        Write-Host 'O Funnel nao ficou ligado. Resposta do Tailscale:' -ForegroundColor Yellow
        Write-Host $saida
        Write-Host 'Se aparecer um link, abra-o para liberar o Funnel na sua conta e rode .\subir.ps1 de novo.' -ForegroundColor Yellow
    }
    exit 0
}

if (-not $modoContainer) {
    Write-Host 'Tailscale nao encontrado neste PC e TS_AUTHKEY vazia no .env: o app so abre neste computador.' -ForegroundColor Yellow
    exit 0
}

# ---- Funnel pelo container do Tailscale (precisa da TS_AUTHKEY) ----
Write-Host ''
Write-Host 'Aguardando o Tailscale Funnel ficar pronto...' -ForegroundColor Cyan
$url = $null
$estado = ''
for ($i = 0; $i -lt 30 -and -not $url; $i++) {
    Start-Sleep -Seconds 3
    $json = docker compose exec -T tailscale tailscale status --json 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $json) { continue }
    try { $s2 = ($json -join '') | ConvertFrom-Json } catch { continue }
    $estado = $s2.BackendState
    if ($estado -eq 'Running' -and $s2.Self.DNSName) { $url = 'https://' + $s2.Self.DNSName.TrimEnd('.') }
    elseif ($estado -eq 'NeedsLogin') { break }
}
if ($url) {
    Write-Host ''
    Write-Host 'Endereco publico (Tailscale Funnel):' -ForegroundColor Green
    Write-Host "  $url" -ForegroundColor Green
    $funnel = (docker compose exec -T tailscale tailscale funnel status 2>$null) -join ' '
    if ($funnel -notmatch 'Funnel on') {
        Write-Host 'Atencao: o Funnel nao aparece como ligado. Confira o Funnel em Access controls e o HTTPS em DNS, no painel do Tailscale.' -ForegroundColor Yellow
    }
} elseif ($estado -eq 'NeedsLogin') {
    Write-Host 'O Tailscale nao conseguiu entrar na rede: a TS_AUTHKEY parece invalida ou expirada. Gere outra, atualize o .env e rode .\subir.ps1 de novo.' -ForegroundColor Red
} else {
    Write-Host 'O Tailscale ainda nao ficou pronto. Veja o motivo com:  docker compose logs tailscale' -ForegroundColor Yellow
}
