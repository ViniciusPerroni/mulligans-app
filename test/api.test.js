import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { criarApp } from '../src/app.js';
import { COOKIE, criarSessao, garantirAdmin, hashSenha } from '../src/auth.js';
import { abrirBanco, importarSeed } from '../src/db.js';

let base, servidor, db;

before(async () => {
  db = abrirBanco(':memory:');
  importarSeed(db);
  garantirAdmin(db, { email: 'admin@teste.com', senha: 'senha-admin-123' });
  db.prepare(`INSERT INTO users (email,nome,senha,papel) VALUES ('editor@teste.com','Editor',?,'editor')`).run(hashSenha('senha-editor-123'));
  servidor = criarApp(db, { limiteLogin: 1000, emailDono: 'admin@teste.com' }).listen(0);
  await new Promise(r => servidor.once('listening', r));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => servidor.close());

// Cliente simples que guarda o cookie de sessão.
function cliente() {
  let cookie = '';
  return async (metodo, url, corpo) => {
    const r = await fetch(base + url, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: r.status, json: await r.json().catch(() => null) };
  };
}

// Cliente já logado como admin (sessão criada direto no banco, sem gastar logins).
function clienteAdmin() {
  const id = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  const cookie = `${COOKIE}=${criarSessao(db, id)}`;
  return async (metodo, url, corpo) => {
    const r = await fetch(base + url, { method: metodo, headers: { 'content-type': 'application/json', cookie }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
}

test('seed importou os quatro guias', async () => {
  const c = cliente();
  assert.equal((await c('GET', '/api/decks')).status, 401);
  assert.equal((await c('GET', '/api/decks/grixis-affinity')).status, 401);
  // Sessão criada direto no banco, para não gastar o limite de tentativas de login.
  const adminId = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  const headers = { cookie: `${COOKIE}=${criarSessao(db, adminId)}` };
  const r = await fetch(base + '/api/decks', { headers });
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).map(d => d.id), ['spy-walls', 'mono-red-madness', 'grixis-affinity', 'dimir-faeries']);
  const g = await fetch(base + '/api/decks/grixis-affinity', { headers });
  assert.equal((await g.json()).matchups.length, 43);
});

test('cadastro aberto, mas só entra depois que o admin aprova', async () => {
  const c = cliente();
  const novo = { email: 'jogador@teste.com', nome: 'Jogador', senha: 'senha-jogador-1' };
  const r = await c('POST', '/api/cadastro', novo);
  assert.equal(r.status, 201);
  assert.equal(r.json.pendente, true);
  assert.equal((await c('GET', '/api/eu')).json.user, null); // cadastro não abre sessão
  assert.equal((await c('POST', '/api/cadastro', novo)).status, 409);
  assert.equal((await c('POST', '/api/entrar', { email: novo.email, senha: novo.senha })).status, 403); // ainda pendente

  // Sessão do admin criada direto no banco, para não gastar o limite de logins.
  const adminId = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  const headers = { cookie: `${COOKIE}=${criarSessao(db, adminId)}`, 'content-type': 'application/json' };
  const lista = await (await fetch(base + '/api/usuarios', { headers })).json();
  const pend = lista.find(u => u.email === novo.email);
  assert.equal(pend.aprovado, 0);

  // Reprovar: o pedido some, mas a pessoa pode pedir de novo.
  assert.equal((await fetch(base + `/api/usuarios/${pend.id}/reprovar`, { method: 'POST', headers, body: '{}' })).status, 200);
  assert.equal((await (await fetch(base + '/api/usuarios', { headers })).json()).some(u => u.email === novo.email), false);
  assert.equal((await c('POST', '/api/cadastro', novo)).status, 201);

  // Aprovar: agora entra.
  const outro = (await (await fetch(base + '/api/usuarios', { headers })).json()).find(u => u.email === novo.email);
  assert.equal((await fetch(base + `/api/usuarios/${outro.id}/aprovar`, { method: 'POST', headers, body: '{}' })).status, 200);
  assert.equal((await fetch(base + `/api/usuarios/${outro.id}/reprovar`, { method: 'POST', headers, body: '{}' })).status, 404); // já aprovado não é apagado
  const ok = await c('POST', '/api/entrar', { email: novo.email, senha: novo.senha });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.user.papel, 'jogador');
  // Jogador não aprova ninguém.
  assert.equal((await c('POST', `/api/usuarios/${outro.id}/aprovar`, {})).status, 403);
});

test('login errado e certo', async () => {
  const c = cliente();
  assert.equal((await c('POST', '/api/entrar', { email: 'admin@teste.com', senha: 'x' })).status, 401);
  const r = await c('POST', '/api/entrar', { email: 'admin@teste.com', senha: 'senha-admin-123' });
  assert.equal(r.status, 200);
  assert.equal((await c('GET', '/api/eu')).json.user.papel, 'admin');
});

test('pedidos que alteram dados precisam ser JSON', async () => {
  const r = await fetch(base + '/api/entrar', { method: 'POST', body: 'email=a', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(r.status, 415);
});

test('jogador não edita guia; editor edita com validação', async () => {
  const j = cliente();
  await j('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  assert.equal((await j('POST', '/api/decks/spy-walls/matchups', { nome: 'X' })).status, 403);

  const ed = cliente();
  await ed('POST', '/api/entrar', { email: 'editor@teste.com', senha: 'senha-editor-123' });
  assert.equal((await ed('POST', '/api/decks/spy-walls/matchups', { nome: 'X' })).status, 403); // editar guia é só do admin
  const e = clienteAdmin();
  const ruim = await e('POST', '/api/decks/spy-walls/matchups', { nome: 'Teste', postura: 'C', entram: ['+1 Swamp'], saem: [] });
  assert.equal(ruim.status, 400);
  assert.ok(ruim.json.erros.some(x => x.includes('iguais')));
  const ok = await e('POST', '/api/decks/spy-walls/matchups', { nome: 'Teste', postura: 'C', entram: ['+1 Swamp'], saem: ['-1 Wall of Roots'], dicas: ['Dica'] });
  assert.equal(ok.status, 201);
  const d = (await e('GET', '/api/decks/spy-walls')).json;
  assert.equal(d.matchups.at(-1).nome, 'Teste');
  assert.equal((await e('DELETE', `/api/decks/spy-walls/matchups/${ok.json.id}`)).status, 200);
});

test('editar a lista não pode quebrar matchups existentes', async () => {
  const e = clienteAdmin();
  const d = (await e('GET', '/api/decks/spy-walls')).json;
  const lista = structuredClone(d.lista);
  lista.Sideboard = lista.Sideboard.filter(([, n]) => n !== 'Swamp');
  lista.Sideboard.push([1, 'Mountain']);
  const r = await e('PUT', '/api/decks/spy-walls', { lista });
  assert.equal(r.status, 400);
  assert.ok(r.json.erros.some(x => x.includes('Swamp')));
});

test('guias não guardam fonte nem origem da lista, mesmo que o pedido mande', async () => {
  const e = clienteAdmin();
  const r = await e('PUT', '/api/decks/spy-walls', { resumo: 'Resumo novo', fonte: 'Guia do Fulano', lista_fonte: 'https://exemplo.com/lista' });
  assert.equal(r.status, 200);
  const d = (await e('GET', '/api/decks/spy-walls')).json;
  assert.equal(d.resumo, 'Resumo novo');   // o resto do pedido vale
  assert.equal(d.fonte, '');
  assert.equal(d.lista_fonte, '');
});

test('criar e excluir deck é só do dono; editor não consegue', async () => {
  const deck = { nome: 'Deck Teste', posturas: { A: ['Agressor', '#e4002b'] }, lista: { Main: [[60, 'Mountain']], Sideboard: [[1, 'Pyroblast']] } };
  const e = cliente();
  await e('POST', '/api/entrar', { email: 'editor@teste.com', senha: 'senha-editor-123' });
  assert.equal((await e('POST', '/api/decks', deck)).status, 403);
  assert.equal((await e('DELETE', '/api/decks/spy-walls')).status, 403);
  const donoId = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  const d = { cookie: `${COOKIE}=${criarSessao(db, donoId)}`, 'content-type': 'application/json' };
  const r = await fetch(base + '/api/decks', { method: 'POST', headers: d, body: JSON.stringify(deck) });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).id, 'deck-teste');
});

test('partidas: cada jogador vê só as suas, com estatísticas', async () => {
  const j = cliente();
  await j('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  const d = (await j('GET', '/api/decks/spy-walls')).json;
  const elves = d.matchups.find(m => m.nome === 'Elves');
  const p = await j('POST', '/api/partidas', { data: '2026-12-19', tipo: 'regular', deck_id: 'spy-walls', matchup_id: elves.id,
    games: [{ inicio: 'play', res: 'V' }, { inicio: 'draw', res: 'D' }, { inicio: 'play', res: 'V' }] });
  assert.equal(p.status, 201);
  const ruim = await j('POST', '/api/partidas', { data: '2026-12-19', games: [] });
  assert.equal(ruim.status, 400);

  const lista = (await j('GET', '/api/partidas')).json;
  assert.equal(lista.length, 1);
  assert.equal(lista[0].resultado, 'V');
  assert.equal(lista[0].oponente, 'Elves');
  const st = (await j('GET', '/api/estatisticas?deck=spy-walls')).json;
  assert.equal(st.geral.v, 1);
  assert.equal(st.porMatchup[0].matchup_id, elves.id);

  const a = cliente();
  await a('POST', '/api/entrar', { email: 'admin@teste.com', senha: 'senha-admin-123' });
  assert.equal((await a('GET', '/api/partidas')).json.length, 0);
  assert.equal((await a('DELETE', `/api/partidas/${p.json.id}`)).status, 404);
});

test('partidas: Torneio Foguete é um tipo válido; tipo desconhecido vira regular', async () => {
  const j = cliente();
  await j('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  const base = { data: '2026-12-19', deck_id: 'spy-walls', oponente: 'Elves', games: [{ inicio: 'play', res: 'V' }, { inicio: 'draw', res: 'V' }] };
  const f = await j('POST', '/api/partidas', { ...base, tipo: 'foguete' });
  assert.equal(f.status, 201);
  const x = await j('POST', '/api/partidas', { ...base, tipo: 'inventado' });
  const tipos = (await j('GET', '/api/partidas')).json.filter(p => [f.json.id, x.json.id].includes(p.id)).map(p => p.tipo).sort();
  assert.deepEqual(tipos, ['foguete', 'regular']);
  for (const id of [f.json.id, x.json.id]) await j('DELETE', `/api/partidas/${id}`);
});

test('admin muda papel; jogador não vê usuários', async () => {
  const j = cliente();
  await j('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  assert.equal((await j('GET', '/api/usuarios')).status, 403);
  const a = cliente();
  await a('POST', '/api/entrar', { email: 'admin@teste.com', senha: 'senha-admin-123' });
  const us = (await a('GET', '/api/usuarios')).json;
  const jog = us.find(u => u.email === 'jogador@teste.com');
  assert.equal((await a('PUT', `/api/usuarios/${jog.id}`, { papel: 'editor' })).status, 200);
  assert.equal((await j('GET', '/api/eu')).json.user.papel, 'editor');
});

test('perfil: campos opcionais, foto validada e cada um só mexe no próprio', async () => {
  const c = cliente();
  assert.equal((await c('GET', '/api/perfil')).status, 401);
  await c('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  const vazio = (await c('GET', '/api/perfil')).json;
  assert.equal(vazio.nick_mtgo, '');
  assert.equal(vazio.foto, '');
  const foto = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const ok = await c('PUT', '/api/perfil', { nick_mtgo: ' Fulano ', equipe: 'Mulligans', foto });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.nick_mtgo, 'Fulano');
  assert.equal(ok.json.foto, foto);
  // Sem mandar foto, ela é mantida; mandando vazio, é removida.
  assert.equal((await c('PUT', '/api/perfil', { nick_arena: 'arena1' })).json.foto, foto);
  assert.equal((await c('PUT', '/api/perfil', { foto: '' })).json.foto, '');
  // Foto que não é imagem e campos grandes demais são recusados.
  assert.equal((await c('PUT', '/api/perfil', { foto: 'data:text/html;base64,PGI+' })).status, 400);
  assert.equal((await c('PUT', '/api/perfil', { foto: 'javascript:alert(1)' })).status, 400);
  assert.equal((await c('PUT', '/api/perfil', { nick_melee: 'x'.repeat(61) })).status, 400);
  // O perfil do admin não foi tocado.
  const a = cliente();
  await a('POST', '/api/entrar', { email: 'admin@teste.com', senha: 'senha-admin-123' });
  assert.equal((await a('GET', '/api/perfil')).json.nick_arena, '');
});

test('perfil: o jogador muda o próprio nome (obrigatório, até 60 caracteres, só o dele)', async () => {
  const c = cliente();
  await c('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  const original = (await c('GET', '/api/perfil')).json.nome;
  assert.ok(original);

  // Muda o nome: espaços sobrando saem, e o app inteiro passa a usar o novo.
  const ok = await c('PUT', '/api/perfil', { nome: '  João   da  Silva ' });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.nome, 'João da Silva');
  assert.equal((await c('GET', '/api/eu')).json.user.nome, 'João da Silva');
  assert.ok((await c('GET', '/api/jogadores')).json.some(j => j.nome === 'João da Silva'));

  // Pedido sem nome (ex.: só trocando um nick) não mexe no nome.
  assert.equal((await c('PUT', '/api/perfil', { nick_arena: 'arena1' })).json.nome, 'João da Silva');

  // Vazio, só espaços ou grande demais são recusados, e o nome continua o mesmo.
  assert.equal((await c('PUT', '/api/perfil', { nome: '' })).status, 400);
  assert.equal((await c('PUT', '/api/perfil', { nome: '    ' })).status, 400);
  assert.equal((await c('PUT', '/api/perfil', { nome: 'x'.repeat(61) })).status, 400);
  assert.equal((await c('GET', '/api/perfil')).json.nome, 'João da Silva');
  assert.equal((await c('PUT', '/api/perfil', { nome: 'x'.repeat(60) })).status, 200); // 60 pode

  // Cada um só muda o próprio: o nome do admin não foi tocado, mesmo mandando um id.
  const a = cliente();
  await a('POST', '/api/entrar', { email: 'admin@teste.com', senha: 'senha-admin-123' });
  assert.notEqual((await a('GET', '/api/perfil')).json.nome, 'João da Silva');
  assert.equal((await c('PUT', '/api/perfil', { nome: 'Outro', id: 1, user_id: 1 })).status, 200);
  assert.notEqual((await a('GET', '/api/perfil')).json.nome, 'Outro');

  await c('PUT', '/api/perfil', { nome: original }); // devolve o nome para os outros testes
});

test('gerenciar usuários: qualquer admin vê a lista e aprova; só o dono é "gerencia" e troca papéis', async () => {
  const outro = db.prepare(`INSERT INTO users (email,nome,senha,papel) VALUES ('outro@teste.com','Outro',?,'admin')`).run(hashSenha('senha-outro-123'));
  const cookie = `${COOKIE}=${criarSessao(db, outro.lastInsertRowid)}`;
  assert.equal((await fetch(base + '/api/usuarios', { headers: { cookie } })).status, 200);
  assert.equal((await fetch(base + '/api/usuarios/1/aprovar', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' })).status, 404); // já aprovado: autorizado, mas não há pedido
  assert.equal((await fetch(base + '/api/usuarios/1', { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ papel: 'jogador' }) })).status, 403);
  assert.equal((await (await fetch(base + '/api/eu', { headers: { cookie } })).json()).user.gerencia, false);
  const donoId = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  const dono = { cookie: `${COOKIE}=${criarSessao(db, donoId)}` };
  assert.equal((await fetch(base + '/api/usuarios', { headers: dono })).status, 200);
  assert.equal((await (await fetch(base + '/api/eu', { headers: dono })).json()).user.gerencia, true);
});

test('eventos: nome e rodadas, uma partida por rodada, cada jogador só vê os seus', async () => {
  const j = cliente();
  await j('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  const base = { nome: 'Liga', rodadas: 3, data: '2026-12-19', deck_id: 'spy-walls' };
  assert.equal((await j('POST', '/api/eventos', { ...base, nome: '' })).status, 400);
  assert.equal((await j('POST', '/api/eventos', { ...base, rodadas: 0 })).status, 400);
  assert.equal((await j('POST', '/api/eventos', { ...base, rodadas: 31 })).status, 400);
  assert.equal((await j('POST', '/api/eventos', { ...base, data: undefined })).status, 400);   // a data é escolhida pelo jogador
  assert.equal((await j('POST', '/api/eventos', { ...base, data: 'hoje' })).status, 400);
  assert.equal((await j('POST', '/api/eventos', { ...base, deck_id: undefined })).status, 400); // precisa de deck
  assert.equal((await j('POST', '/api/eventos', { ...base, deck_id: 'nao-existe' })).status, 400);
  const c = await j('POST', '/api/eventos', { ...base, nome: 'Liga da loja' });
  assert.equal(c.status, 201);
  const id = c.json.id;

  const jogo = (rodada, res = 'V') => ({ evento_id: id, rodada, oponente: 'Elves', games: [{ inicio: 'play', res }, { inicio: 'draw', res }] });
  const r1 = await j('POST', '/api/partidas', { ...jogo(1), data: '1999-01-01', evento: 'ignorado' });
  assert.equal(r1.status, 201);
  assert.equal((await j('POST', '/api/partidas', jogo(1))).status, 409);   // rodada repetida
  assert.equal((await j('POST', '/api/partidas', jogo(4))).status, 400);   // fora das rodadas
  assert.equal((await j('POST', '/api/partidas', jogo(2, 'D'))).status, 201);

  const ev = (await j('GET', `/api/eventos/${id}`)).json;
  assert.equal(ev.partidas.length, 2);
  assert.equal(ev.partidas[0].data, '2026-12-19');   // data e nome vêm do evento
  assert.equal(ev.partidas[0].evento, 'Liga da loja');
  assert.equal(ev.deck_nome, 'Spy Walls');
  assert.ok(ev.partidas.every(p => p.deck_id === 'spy-walls'));
  // O deck é o do evento mesmo que a partida mande outro.
  const outro = await j('POST', '/api/partidas', { ...jogo(3), deck_id: 'mono-red-madness' });
  assert.equal(outro.status, 201);
  assert.equal((await j('GET', `/api/eventos/${id}`)).json.partidas[2].deck_id, 'spy-walls');
  assert.equal((await j('DELETE', `/api/partidas/${outro.json.id}`)).status, 200);
  assert.deepEqual([ev.v, ev.d, ev.jogadas], [1, 1, 2]);
  assert.equal((await j('GET', '/api/eventos')).json[0].jogadas, 2);

  assert.equal((await j('PUT', `/api/eventos/${id}`, { ...base, rodadas: 1 })).status, 400); // há partida na rodada 2
  assert.equal((await j('PUT', `/api/eventos/${id}`, { ...base, nome: 'Liga nova', rodadas: 5 })).status, 200);
  assert.equal((await j('GET', `/api/eventos/${id}`)).json.partidas[0].evento, 'Liga nova');

  // Mudar a data e o deck do evento vale para todas as partidas dele.
  assert.equal((await j('PUT', `/api/eventos/${id}`, { ...base, nome: 'Liga nova', rodadas: 5, data: '2026-12-01', deck_id: 'mono-red-madness' })).status, 200);
  const depois = (await j('GET', `/api/eventos/${id}`)).json;
  assert.equal(depois.data, '2026-12-01');
  assert.equal(depois.deck_nome, 'Mono Red Madness');
  assert.ok(depois.partidas.every(p => p.data === '2026-12-01' && p.deck_id === 'mono-red-madness'));
  assert.equal((await j('GET', '/api/eventos')).json[0].deck_nome, 'Mono Red Madness');

  // Outro jogador não vê nem usa o evento.
  const a = cliente();
  await a('POST', '/api/entrar', { email: 'admin@teste.com', senha: 'senha-admin-123' });
  assert.equal((await a('GET', `/api/eventos/${id}`)).status, 404);
  assert.equal((await a('POST', '/api/partidas', jogo(3))).status, 400);
  assert.equal((await a('DELETE', `/api/eventos/${id}`)).status, 404);

  assert.equal((await j('DELETE', `/api/eventos/${id}`)).status, 200);
  assert.equal((await j('GET', '/api/partidas')).json.some(p => p.evento_id === id), false); // as partidas dele também foram
});

test('partida com deck sem guia: nome livre, estatística por deck e sugestões', async () => {
  const j = cliente();
  await j('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  const games = [{ inicio: 'play', res: 'V' }, { inicio: 'draw', res: 'V' }];
  const r = await j('POST', '/api/partidas', { data: '2026-12-19', meu_deck: ' Mono Blue Terror ', oponente: 'Burn', games });
  assert.equal(r.status, 201);
  const lista = (await j('GET', '/api/partidas')).json;
  const p = lista.find(x => x.id === r.json.id);
  assert.equal(p.deck_id, null);
  assert.equal(p.deck_nome, 'Mono Blue Terror');
  const st = (await j('GET', '/api/estatisticas')).json;
  assert.equal(st.porDeck.find(d => d.nome === 'Mono Blue Terror').v, 1);
  // Com deck de guia, o texto livre é ignorado.
  const g = await j('POST', '/api/partidas', { data: '2026-12-19', deck_id: 'spy-walls', meu_deck: 'ignorado', oponente: 'Burn', games });
  assert.equal((await j('GET', '/api/partidas')).json.find(x => x.id === g.json.id).meu_deck, '');
  const nomes = (await j('GET', '/api/nomes-decks')).json;
  assert.ok(nomes.includes('Mono Blue Terror') && nomes.includes('Spy Walls') && nomes.includes('Elves'));
  assert.equal((await cliente()('GET', '/api/nomes-decks')).status, 401);
});

test('jogadores: todo logado vê o perfil dos outros, sem e-mail e sem pendentes', async () => {
  assert.equal((await cliente()('GET', '/api/jogadores')).status, 401);
  const j = cliente();
  await j('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  await j('PUT', '/api/perfil', { nick_arena: 'ArenaFan', equipe: 'Mulligans' });
  const e = cliente();
  await e('POST', '/api/entrar', { email: 'editor@teste.com', senha: 'senha-editor-123' });
  await e('POST', '/api/cadastro', { email: 'pendente@teste.com', nome: 'Pendente', senha: '12345678' });
  const lista = (await e('GET', '/api/jogadores')).json;
  const jog = lista.find(u => u.nome === 'Jogador');
  assert.ok(jog);
  assert.equal(lista.some(u => u.nome === 'Pendente'), false);
  assert.equal(JSON.stringify(lista).includes('@teste.com'), false);
  const perfil = (await e('GET', `/api/jogadores/${jog.id}`)).json;
  assert.equal(perfil.nick_arena, 'ArenaFan');
  assert.equal(perfil.equipe, 'Mulligans');
  assert.equal('email' in perfil, false);
  const pend = db.prepare(`SELECT id FROM users WHERE email='pendente@teste.com'`).get().id;
  assert.equal((await e('GET', `/api/jogadores/${pend}`)).status, 404);
});

test('tutorial de como contribuir: PDF só para logado', async () => {
  assert.equal((await fetch(base + '/api/como-contribuir')).status, 401);
  const donoId = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  const r = await fetch(base + '/api/como-contribuir', { headers: { cookie: `${COOKIE}=${criarSessao(db, donoId)}` } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
});

test('admin que não é o dono: aprova cadastros e concede conquistas, mas não edita guias nem troca papéis', async () => {
  db.prepare(`INSERT INTO users (email,nome,senha,papel) VALUES ('admin2@teste.com','Admin Dois',?,'admin')`).run(hashSenha('senha-admin2-123'));
  db.prepare(`INSERT INTO users (email,nome,senha,papel,aprovado) VALUES ('novo@teste.com','Novato',?,'jogador',0)`).run(hashSenha('senha-novo-123'));
  db.prepare(`INSERT INTO users (email,nome,senha,papel,aprovado) VALUES ('novo2@teste.com','Novato Dois',?,'jogador',0)`).run(hashSenha('senha-novo2-123'));
  const a2 = cliente();
  await a2('POST', '/api/entrar', { email: 'admin2@teste.com', senha: 'senha-admin2-123' });
  assert.equal((await a2('GET', '/api/eu')).json.user.gerencia, false); // não é o dono

  // Pode: ver e aprovar/reprovar cadastros, conceder e remover conquistas.
  const us = (await a2('GET', '/api/usuarios')).json;
  const novo = us.find(u => u.email === 'novo@teste.com'), novo2 = us.find(u => u.email === 'novo2@teste.com');
  assert.equal((await a2('POST', `/api/usuarios/${novo.id}/aprovar`, {})).status, 200);
  assert.equal((await a2('POST', `/api/usuarios/${novo2.id}/reprovar`, {})).status, 200);
  const c = await a2('POST', `/api/jogadores/${novo.id}/conquistas`, { codigo: 'festeiro', data: '2026-12-01' });
  assert.equal(c.status, 201);
  assert.equal((await a2('DELETE', `/api/jogadores/${novo.id}/conquistas/${c.json.id}`)).status, 200);

  // Não pode: trocar papéis (nem o do dono), editar guias, criar ou excluir decks.
  const donoId = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  assert.equal((await a2('PUT', `/api/usuarios/${novo.id}`, { papel: 'admin' })).status, 403);
  assert.equal((await a2('PUT', `/api/usuarios/${donoId}`, { papel: 'jogador' })).status, 403);
  assert.equal(db.prepare('SELECT papel FROM users WHERE id=?').get(donoId).papel, 'admin');
  const mu = { nome: 'Teste', postura: 'C', entram: ['+1 Swamp'], saem: ['-1 Wall of Roots'] };
  assert.equal((await a2('POST', '/api/decks/spy-walls/matchups', mu)).status, 403);
  assert.equal((await a2('PUT', '/api/decks/spy-walls/matchups/1', mu)).status, 403);
  assert.equal((await a2('DELETE', '/api/decks/spy-walls/matchups/1')).status, 403);
  assert.equal((await a2('PUT', '/api/decks/spy-walls/ordem', { ids: [] })).status, 403);
  assert.equal((await a2('PUT', '/api/decks/spy-walls', { resumo: 'x' })).status, 403);
  assert.equal((await a2('POST', '/api/decks', { nome: 'Outro' })).status, 403);
  assert.equal((await a2('DELETE', '/api/decks/spy-walls')).status, 403);
  assert.ok(db.prepare(`SELECT 1 FROM matchups WHERE deck_id='spy-walls'`).get()); // nada foi apagado

  // Jogador comum não aprova nem concede.
  const j = cliente();
  await j('POST', '/api/entrar', { email: 'jogador@teste.com', senha: 'senha-jogador-1' });
  assert.equal((await j('GET', '/api/usuarios')).status, 403);
  assert.equal((await j('POST', `/api/jogadores/${novo.id}/conquistas`, { codigo: 'festeiro', data: '2026-12-01' })).status, 403);
});

test('admin redefine a senha de um jogador e o jogador passa a entrar só com a nova', async () => {
  db.prepare(`INSERT INTO users (email,nome,senha,papel) VALUES ('troca@teste.com','Troca Senha',?,'jogador')`).run(hashSenha('senha-antiga-1'));
  const jog = cliente();
  await jog('POST', '/api/entrar', { email: 'troca@teste.com', senha: 'senha-antiga-1' });
  assert.equal((await jog('GET', '/api/eu')).status, 200);
  const a = clienteAdmin();
  const id = db.prepare(`SELECT id FROM users WHERE email='troca@teste.com'`).get().id;
  assert.equal((await a('POST', `/api/usuarios/${id}/senha`, { senha: 'curta' })).status, 400);
  assert.equal((await a('POST', `/api/usuarios/${id}/senha`, { senha: 'senha-nova-123' })).status, 200);
  assert.equal((await jog('GET', '/api/eu')).json.user, null);               // sessão antiga caiu
  const novo = cliente();
  assert.equal((await novo('POST', '/api/entrar', { email: 'troca@teste.com', senha: 'senha-antiga-1' })).status, 401);
  assert.equal((await novo('POST', '/api/entrar', { email: 'troca@teste.com', senha: 'senha-nova-123' })).status, 200);
  assert.equal((await jog('POST', `/api/usuarios/${id}/senha`, { senha: 'qualquer-senha-1' })).status, 401);
});

test('desativar: some das listas, perde o acesso na hora e pode ser reativado; regras de quem pode', async () => {
  db.prepare(`INSERT INTO users (email,nome,senha,papel) VALUES ('sai@teste.com','Vai Sair',?,'jogador')`).run(hashSenha('senha-sai-1234'));
  const id = db.prepare(`SELECT id FROM users WHERE email='sai@teste.com'`).get().id;
  const jog = cliente();
  await jog('POST', '/api/entrar', { email: 'sai@teste.com', senha: 'senha-sai-1234' });
  const a = clienteAdmin();
  assert.ok((await a('GET', '/api/jogadores')).json.some(j => j.id === id));

  assert.equal((await jog('POST', `/api/usuarios/${id}/desativar`, {})).status, 403);     // jogador não desativa
  assert.equal((await a('POST', `/api/usuarios/${id}/desativar`, {})).status, 200);
  assert.equal((await jog('GET', '/api/eu')).json.user, null);                            // sessão aberta caiu
  const volta = cliente();
  const r = await volta('POST', '/api/entrar', { email: 'sai@teste.com', senha: 'senha-sai-1234' });
  assert.equal(r.status, 403);
  assert.match(r.json.erro, /desativada/);
  assert.equal((await a('GET', '/api/jogadores')).json.some(j => j.id === id), false);    // não aparece
  assert.equal((await a('GET', `/api/jogadores/${id}`)).status, 404);
  assert.equal((await a('GET', '/api/usuarios')).json.find(u => u.id === id).ativo, 0);   // a gestão ainda o vê

  assert.equal((await a('POST', `/api/usuarios/${id}/reativar`, {})).status, 200);
  assert.equal((await volta('POST', '/api/entrar', { email: 'sai@teste.com', senha: 'senha-sai-1234' })).status, 200);
  assert.ok((await a('GET', '/api/jogadores')).json.some(j => j.id === id));

  // Ninguém desativa a si mesmo; admin que não é o dono não mexe em outro admin (nem no dono).
  const donoId = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  assert.equal((await a('POST', `/api/usuarios/${donoId}/desativar`, {})).status, 400);
  assert.equal((await a('POST', `/api/usuarios/${donoId}/senha`, { senha: 'outra-senha-123' })).status, 400);
  db.prepare(`INSERT INTO users (email,nome,senha,papel) VALUES ('adm3@teste.com','Adm Tres',?,'admin')`).run(hashSenha('senha-adm3-1234'));
  const a3 = cliente();
  await a3('POST', '/api/entrar', { email: 'adm3@teste.com', senha: 'senha-adm3-1234' });
  assert.equal((await a3('POST', `/api/usuarios/${donoId}/desativar`, {})).status, 403);
  assert.equal((await a3('POST', `/api/usuarios/${donoId}/senha`, { senha: 'outra-senha-123' })).status, 403);
  assert.equal((await a3('POST', `/api/usuarios/${id}/desativar`, {})).status, 200);       // jogador comum pode
  assert.equal((await a('POST', `/api/usuarios/${id}/reativar`, {})).status, 200);
});
