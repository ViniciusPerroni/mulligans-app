# Regras para a IA neste projeto

Este app é mantido por vibe coding: o dono não programa. Siga estas regras sempre.

## Fluxo de trabalho
1. Antes de mudar qualquer coisa, leia os arquivos envolvidos.
2. Faça mudanças pequenas e focadas no que foi pedido. Não reescreva o que não foi pedido.
3. Depois de cada mudança, rode `npm test`. Se algo falhar, corrija antes de seguir.
4. **Faça um commit a cada alteração que funciona**, com mensagem em português explicando o que mudou e por quê.
5. Nunca faça commit de `.env`, `data/` ou senhas.
6. Ao terminar, explique em linguagem simples o que mudou e como testar.

## Stack (não troque sem pedido explícito)
- Node.js 24 + Express 5 + `node:sqlite` (SQLite embutido do Node). **Não adicione dependências nativas** (como better-sqlite3), porque elas exigem compilação no Docker.
- Front em HTML, CSS e JavaScript puro, em `public/`, **sem framework e sem etapa de build**.
- Prefira não adicionar dependências. Se for inevitável, justifique no commit.

## Regras de negócio (estão em `src/validate.js` e cobertas por `test/validate.test.js`)
- Em cada matchup, **o número de cartas que entram é igual ao das que saem**.
- Toda carta que entra precisa existir no **sideboard**, e toda carta que sai precisa existir no **main deck**.
- Nenhum plano pode usar mais cópias de uma carta do que a lista tem.
- Itens no formato `+4 Nome` (entram) e `-4 Nome` (saem). Alternativas com ` / ` (ex.: `+3 Blue Elemental Blast / Hydroblast`).
- Main com pelo menos 60 cartas, sideboard com no máximo 15. O grupo do side se chama `Sideboard`.
- Nomes de cartas e de decks ficam **em inglês**, nunca traduzidos.
- Os guias **não indicam a origem**: nada de nome ou apelido de autor, "o autor", título do guia original, site, link ou data de fonte. Os campos `fonte` e `lista_fonte` ficam sempre vazios (o servidor ignora o que vier, e a tela não os mostra). O teste `test/guias.test.js` barra isso; ao aceitar um guia novo, acrescente o nome do autor na lista dele.
- Se mudar uma regra, atualize os testes junto.

## Conquistas
- Automáticas: calculadas das partidas em `src/conquistas.js` (nada é guardado; mudar a regra vale para todos). Concedidas: só o admin dá, ficam em `conquistas_concedidas` e o catálogo é `MANUAIS` no mesmo arquivo.
- Todo jogador vê as conquistas de todos (diferente das partidas). Os ícones SVG ficam em `public/icones.js`.
- Se mudar uma regra de conquista, atualize `test/conquistas.test.js`.

## Banco de dados
- As mudanças de esquema são migrações em `src/db.js` (array `MIGRACOES`). **Adicione uma nova migração no fim; nunca edite uma antiga**, porque o banco do servidor já rodou as anteriores.
- `seed/` só é importado quando o banco está vazio. Depois disso, os guias vivem no banco e são editados pelo app.

## Segurança
- Todo texto vindo da API vai para o HTML via `esc()` no `public/app.js`.
- Rotas que alteram dados exigem login e o papel certo. `exigirDono` (admin com o e-mail do `ADMIN_EMAIL`) é só para editar guias, criar/excluir decks e trocar papéis. `exigir('admin')` (qualquer admin) é para aprovar cadastros e conceder conquistas.
- Partidas: cada jogador só vê e altera as próprias.
- Pedidos POST/PUT/PATCH precisam ser JSON (proteção contra CSRF). Não remova isso.

## Visual (identidade Mulligans)
- Fundo preto, vermelho `#e3262b` como destaque, títulos em Anton maiúsculo, texto em Inter.
- O logo fica à direita no topo de todas as telas, exceto na home, onde aparece grande e centralizado.
- O PDF de side (rota `#/imprimir/<deck>`) é preto e branco, com fundo zebrado, só com entram e saem, sem dicas, posturas ou logo, e cabe em uma folha A4.
- Pense primeiro no celular: botões com pelo menos 44 px e campos com fonte de 16 px.
