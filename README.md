# Mulligans · Guias de Sideboard

App do time Mulligans para Pauper:

- **Guias de sideboard por deck:** explicação, lista, posturas e o que entra e sai em cada matchup, com dicas.
- **PDF A4 do side** para torneio competitivo, com só o que entra e o que sai.
- **Editor de guias** só para admins, com as regras conferidas automaticamente.
- **Registro de partidas:** cada jogador registra as suas e vê a taxa de vitória por deck e matchup.

Tecnologia: Node.js 24 + Express + SQLite embutido do Node (`node:sqlite`), front em HTML e JavaScript puro, sem etapa de build. Tudo roda num container Docker, e o Tailscale Funnel publica o app na internet com HTTPS, sem precisar de domínio.

---

## 1. O que você precisa

- **Docker:** Docker Desktop no Windows ou macOS, ou Docker Engine no Linux.
- **Conta gratuita no Tailscale:** <https://tailscale.com>.

## 2. Primeira instalação

1. Clone o repositório e entre na pasta:
   ```bash
   git clone https://github.com/ViniciusPerroni/mulligans-app.git
   cd mulligans-app
   ```
2. Crie o arquivo de configuração a partir do exemplo:
   ```bash
   cp .env.example .env
   ```
   No Windows (PowerShell): `copy .env.example .env`
3. Abra o `.env` e preencha:
   - `ADMIN_EMAIL` e `ADMIN_PASSWORD`: o seu login de admin. Ele só é criado na primeira vez que o app sobe.
   - Cadastro: qualquer pessoa pode pedir acesso pela tela de login, mas só entra depois que você aprova em **Usuários**.
   - `TS_AUTHKEY`: veja o passo 4.
4. Gere a chave do Tailscale:
   1. No painel do Tailscale, abra **Settings → Keys → Generate auth key**.
   2. Marque **Reusable** e gere a chave.
   3. Cole no `.env` em `TS_AUTHKEY`.
   4. Ainda no painel, em **Access controls**, confirme que o Funnel está liberado. O Tailscale mostra um aviso com botão para habilitar na primeira vez.
5. Suba tudo:
   ```bash
   docker compose up -d --build
   ```
6. Abra o app:
   - **No notebook:** <http://localhost:3000>
   - **Para o time:** `https://mulligans-app.<sua-rede>.ts.net`. O nome exato aparece no painel do Tailscale, em **Machines**. A URL é fixa e continua a mesma quando o notebook reinicia.

O Docker sobe os dois serviços sozinho quando o notebook liga (`restart: unless-stopped`). No Windows, deixe o Docker Desktop configurado para iniciar com o sistema.

## 3. Uso do dia a dia

| Quero… | Comando |
|---|---|
| Ver se está rodando | `docker compose ps` |
| Ver os logs | `docker compose logs -f app` |
| Atualizar depois de um `git pull` | `docker compose up -d --build` |
| Parar tudo | `docker compose down` |

### Papéis

- **jogador:** lê os guias e registra as próprias partidas.
- **editor:** igual ao jogador (o papel existe, mas não dá permissões a mais).
- **admin:** edita os guias. Só o dono (e-mail do `ADMIN_EMAIL`) gerencia usuários e cria ou exclui decks.

## 4. Dados e backup

- O banco é um arquivo único: `data/mulligans.db`.
- Todo dia o app grava uma cópia em `data/backups/mulligans-AAAA-MM-DD.db` e mantém as últimas 14 (ajuste em `BACKUP_DIAS`).
- **Recomendado:** sincronize a pasta `data/backups` com um serviço de nuvem (Google Drive, OneDrive, Dropbox). Assim, se o notebook der problema, os dados não se perdem.

**Para restaurar um backup:**
```bash
docker compose down
cp data/backups/mulligans-AAAA-MM-DD.db data/mulligans.db
rm -f data/mulligans.db-wal data/mulligans.db-shm
docker compose up -d
```

## 5. Rodar sem Docker (desenvolvimento)

Precisa de Node.js 22.13 ou mais novo.
```bash
npm install
ADMIN_EMAIL=voce@exemplo.com ADMIN_PASSWORD=uma-senha npm run dev
npm test
```

## 6. Estrutura

```
src/index.js     sobe o servidor, cria o admin, agenda backups
src/app.js       rotas da API e do front
src/db.js        banco, migrações e importação dos guias de seed/
src/auth.js      login, sessões e papéis
src/validate.js  regras dos guias (entram = saem etc.)
src/backup.js    backup diário
public/          front (index.html, app.js, style.css, logo)
seed/            guias iniciais (importados só quando o banco está vazio)
test/            testes automáticos (npm test)
```

> **Aviso de uso:** em torneio competitivo, use só o PDF impresso do side, com o que entra e o que sai. O app (dicas, posturas e listas) é para eventos regulares, jogos casuais e partidas online. Na dúvida, confirme com o juiz ou organizador.
