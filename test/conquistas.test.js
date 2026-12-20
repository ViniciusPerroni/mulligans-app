import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { calcularAutomaticas } from '../src/conquistas.js';
import { criarApp } from '../src/app.js';
import { COOKIE, criarSessao, garantirAdmin, hashSenha } from '../src/auth.js';
import { abrirBanco, importarSeed } from '../src/db.js';

let n = 0;
const g = (...rs) => rs.map(res => ({ inicio: 'play', res }));
const partida = (o) => ({ id: ++n, data: '2026-03-02', tipo: 'regular', deck_id: null, deck_nome: 'Deck X', evento_id: null, resultado: 'V', games: g('V', 'V'), oponente: 'Elves', ...o });
const achar = (lista, codigo, deck) => lista.find(a => a.codigo === codigo && (!deck || a.deck === deck));

test('escada por deck: calouro, piloto e mestre, com o que falta para o próximo', () => {
  const mk = (qtd) => calcularAutomaticas(Array.from({ length: qtd }, () => partida({})));
  let a = achar(mk(1), 'deck-calouro');
  assert.ok(a.ganha); assert.equal(a.proximo, 'Piloto Experiente'); assert.equal(a.meta, 20);
  a = achar(mk(14), 'deck-calouro'); assert.equal(`${a.atual}/${a.meta}`, '14/20');
  assert.ok(achar(mk(19), 'deck-calouro'));
  a = achar(mk(20), 'deck-piloto'); assert.ok(a.ganha); assert.equal(a.proximo, 'Mestre do Deck');
  assert.ok(achar(mk(49), 'deck-piloto'));
  a = achar(mk(50), 'deck-mestre'); assert.ok(a.ganha); assert.equal(a.proximo, null);
});

test('cada deck tem a sua escada; o nome do deck é padronizado', () => {
  const ps = [partida({ deck_nome: 'UB Faerie' }), partida({ deck_nome: 'Dimir Faeries' }), partida({ deck_id: 'spy-walls', deck_nome: 'Spy Walls' })];
  const decks = calcularAutomaticas(ps).filter(a => a.codigo === 'deck-calouro').map(a => `${a.deck}:${a.atual}`).sort();
  assert.deepEqual(decks, ['Dimir Faeries:2', 'Spy Walls:1']);
});

test('Semana de Fogo: mais de 8 partidas regulares ou online na mesma semana (segunda a domingo)', () => {
  const dias = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08'];
  const oito = [...dias.map(data => partida({ data })), partida({ data: '2026-03-08', tipo: 'online' })];
  assert.equal(achar(calcularAutomaticas(oito), 'semana-de-fogo').ganha, false);
  const nove = [...oito, partida({ data: '2026-03-08' })];
  assert.equal(achar(calcularAutomaticas(nove), 'semana-de-fogo').ganha, true);
  // O domingo 08/03 e a segunda 09/03 são semanas diferentes.
  const quebrada = [...oito, partida({ data: '2026-03-09' })];
  assert.equal(achar(calcularAutomaticas(quebrada), 'semana-de-fogo').ganha, false);
  // Competitivo e casual não contam.
  const outros = [...oito, partida({ data: '2026-03-04', tipo: 'competitivo' })];
  assert.equal(achar(calcularAutomaticas(outros), 'semana-de-fogo').ganha, false);
});

test('Grinder: mais de 20 partidas online', () => {
  const on = (q) => Array.from({ length: q }, () => partida({ tipo: 'online' }));
  assert.equal(achar(calcularAutomaticas(on(20)), 'grinder').ganha, false);
  assert.equal(achar(calcularAutomaticas(on(21)), 'grinder').ganha, true);
});

test('sequência de vitórias: empate e derrota zeram', () => {
  const r = (...res) => res.map((resultado, i) => partida({ data: '2026-03-0' + (i % 9 + 1), resultado }));
  assert.equal(achar(calcularAutomaticas(r('V', 'V', 'V')), 'embalado').ganha, true);
  assert.equal(achar(calcularAutomaticas(r('V', 'V', 'D', 'V', 'V')), 'embalado').ganha, false);
  assert.equal(achar(calcularAutomaticas(r('V', 'V', 'E', 'V', 'V')), 'embalado').ganha, false);
  assert.equal(achar(calcularAutomaticas(r('V', 'V', 'V', 'V', 'V')), 'em-chamas').ganha, true);
});

test('primeiro sangue, virada de mesa e sem dó', () => {
  assert.equal(achar(calcularAutomaticas([partida({ resultado: 'D', games: g('D', 'D') })]), 'primeiro-sangue').ganha, false);
  assert.equal(achar(calcularAutomaticas([partida({})]), 'primeiro-sangue').ganha, true);
  const virada = partida({ games: g('D', 'V', 'V') });
  assert.equal(achar(calcularAutomaticas([virada]), 'virada-de-mesa').ganha, true);
  assert.equal(achar(calcularAutomaticas([partida({})]), 'virada-de-mesa').ganha, false);
  const dois = Array.from({ length: 5 }, () => partida({ games: g('V', 'V', null) }));
  assert.equal(achar(calcularAutomaticas(dois), 'sem-do').ganha, true);
  assert.equal(achar(calcularAutomaticas([...dois.slice(1), virada]), 'sem-do').ganha, false);
});

test('torneio completo e invicto', () => {
  const ev = [{ id: 1, rodadas: 3 }];
  const rodada = (resultado) => partida({ evento_id: 1, resultado });
  assert.equal(achar(calcularAutomaticas([rodada('V'), rodada('V')], ev), 'torneio-completo').ganha, false);
  const completo = calcularAutomaticas([rodada('V'), rodada('E'), rodada('V')], ev);
  assert.equal(achar(completo, 'torneio-completo').ganha, true);
  assert.equal(achar(completo, 'invicto').ganha, true); // empate não é derrota
  assert.equal(achar(calcularAutomaticas([rodada('V'), rodada('D'), rodada('V')], ev), 'invicto').ganha, false);
  assert.equal(achar(calcularAutomaticas([rodada('V'), rodada('V')], [{ id: 1, rodadas: 2 }].map(e => e)), 'invicto').ganha, false); // só 2 rodadas
});

test('explorador do meta: decks diferentes (nomes padronizados contam uma vez só)', () => {
  const ops = ['Dimir Faeries', 'UB Faerie', 'Elves', 'Dredge', 'Spy Walls', 'MonoR Madness', 'Mono Red Madness', 'Tron Eldrazi', 'Infect', 'Jund Wildfire', 'Altar Tron', 'Boros Bully'];
  const a = achar(calcularAutomaticas(ops.map(oponente => partida({ oponente }))), 'explorador-do-meta');
  assert.equal(a.atual, 10); assert.ok(a.ganha);
});

// ---- API ----
let base, servidor, db;
before(async () => {
  db = abrirBanco(':memory:');
  importarSeed(db);
  garantirAdmin(db, { email: 'admin@teste.com', senha: 'senha-admin-123' });
  db.prepare(`INSERT INTO users (email,nome,senha,papel) VALUES ('jog@teste.com','Jogador',?,'jogador')`).run(hashSenha('senha-jogador-123'));
  servidor = criarApp(db, { limiteLogin: 1000, emailDono: 'admin@teste.com' }).listen(0);
  await new Promise(r => servidor.once('listening', r));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => servidor.close());
const como = (email) => {
  const cookie = `${COOKIE}=${criarSessao(db, db.prepare('SELECT id FROM users WHERE email=?').get(email).id)}`;
  return async (m, url, corpo) => {
    const r = await fetch(base + url, { method: m, headers: { 'content-type': 'application/json', cookie }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
};

test('só admin concede e remove conquistas; todo logado vê as de todos', async () => {
  const admin = como('admin@teste.com'), jog = como('jog@teste.com');
  const idJog = db.prepare(`SELECT id FROM users WHERE email='jog@teste.com'`).get().id;
  const dados = { codigo: 'top8-clm', data: '2026-11-01', obs: 'Etapa final' };

  assert.equal((await jog('POST', `/api/jogadores/${idJog}/conquistas`, dados)).status, 403);
  assert.equal((await jog('GET', '/api/conquistas/manuais')).status, 403);
  assert.equal((await admin('POST', `/api/jogadores/${idJog}/conquistas`, { ...dados, codigo: 'inventada' })).status, 400);
  assert.equal((await admin('POST', `/api/jogadores/${idJog}/conquistas`, { ...dados, data: 'ontem' })).status, 400);
  const ok = await admin('POST', `/api/jogadores/${idJog}/conquistas`, dados);
  assert.equal(ok.status, 201);

  // Outro jogador (e o próprio) enxergam a conquista concedida, tanto no perfil quanto na listagem.
  const admId = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  const vista = await admin('GET', `/api/jogadores/${idJog}/conquistas`);
  assert.equal(vista.json.concedidas[0].nome, 'Top 8 Finais CLM');
  assert.ok(vista.json.automaticas.length > 0);
  const lista = (await jog('GET', '/api/jogadores')).json;
  assert.ok(lista.find(j => j.id === idJog).conquistas.some(c => c.codigo === 'top8-clm'));
  assert.equal(lista.find(j => j.id === admId).conquistas.length, 0);

  assert.equal((await jog('DELETE', `/api/jogadores/${idJog}/conquistas/${ok.json.id}`)).status, 403);
  assert.equal((await admin('DELETE', `/api/jogadores/${idJog}/conquistas/${ok.json.id}`)).status, 200);
  assert.equal((await admin('GET', `/api/jogadores/${idJog}/conquistas`)).json.concedidas.length, 0);
});

test('conquistas especiais: como obter, aviso do capitão e contagem de quem já tem (sem nomes)', async () => {
  const admin = como('admin@teste.com'), jog = como('jog@teste.com');
  const idJog = db.prepare(`SELECT id FROM users WHERE email='jog@teste.com'`).get().id;
  const nomeAdmin = db.prepare(`SELECT nome FROM users WHERE email='admin@teste.com'`).get().nome;
  const idAdm = db.prepare(`SELECT id FROM users WHERE email='admin@teste.com'`).get().id;
  await admin('POST', `/api/jogadores/${idAdm}/conquistas`, { codigo: 'campeao-clm', data: '2026-11-01' });
  await admin('POST', `/api/jogadores/${idJog}/conquistas`, { codigo: 'campeao-clm', data: '2026-11-02' });
  await admin('POST', `/api/jogadores/${idJog}/conquistas`, { codigo: 'finais-clm', data: '2026-11-02' });

  const r = (await jog('GET', `/api/jogadores/${idJog}/conquistas`)).json;
  assert.equal(r.especiais.length, 13);
  assert.ok(r.especiais.every(m => m.como));
  assert.equal(r.especiais.find(m => m.codigo === 'nao-bebi-a-agua').nome, 'Não Bebi a Água');
  assert.equal(r.especiais.find(m => m.codigo === 'campeao-clm').vezes, 1);
  assert.equal(r.especiais.find(m => m.codigo === 'top8-lg').vezes, 0);
  assert.equal(r.especiais.find(m => m.codigo === 'contribuidor-guias').link.href, '/api/como-contribuir');
  assert.match(r.obsRegistro, /capitão do seu time/);

  // Só números: 2 jogadores têm o título; 1 tem as finais. Nenhum nome de outro jogador na resposta.
  assert.equal(r.contagem['campeao-clm'], 2);
  assert.equal(r.contagem['finais-clm'], 1);
  assert.equal(r.contagem['top8-lg'] ?? 0, 0);
  assert.ok(!JSON.stringify(r).includes(nomeAdmin));

  // A contagem também vale para as automáticas, contando os degraus mais baixos de quem está num mais alto.
  const ps = Array.from({ length: 21 }, () => partida({}));
  const ins = db.prepare(`INSERT INTO partidas (user_id,data,tipo,deck_id,oponente,games,resultado) VALUES (?,?,?,?,?,?,?)`);
  for (const p of ps) ins.run(idJog, p.data, 'regular', 'spy-walls', 'Elves', JSON.stringify(p.games), 'V');
  const r2 = (await jog('GET', `/api/jogadores/${idJog}/conquistas`)).json;
  assert.equal(r2.contagem['deck-calouro'], 1);
  assert.equal(r2.contagem['deck-piloto'], 1);
  assert.equal(r2.contagem['deck-mestre'] ?? 0, 0);
  assert.equal(r2.contagem['primeiro-sangue'], 1);
});

test('Fogueteiro: 20 partidas de Torneio Foguete; o Foguete também conta como online (Grinder e Semana de Fogo)', () => {
  const fog = (q, o = {}) => Array.from({ length: q }, () => partida({ tipo: 'foguete', ...o }));
  let a = achar(calcularAutomaticas(fog(19)), 'fogueteiro');
  assert.equal(a.ganha, false); assert.equal(`${a.atual}/${a.meta}`, '19/20');
  assert.equal(achar(calcularAutomaticas(fog(20)), 'fogueteiro').ganha, true);
  // Partida online comum não conta para o Fogueteiro.
  assert.equal(achar(calcularAutomaticas(Array.from({ length: 25 }, () => partida({ tipo: 'online' }))), 'fogueteiro').atual, 0);
  // Grinder: 21 entre online e foguete.
  const misto = [...fog(11), ...Array.from({ length: 10 }, () => partida({ tipo: 'online' }))];
  assert.equal(achar(calcularAutomaticas(misto), 'grinder').ganha, true);
  assert.equal(achar(calcularAutomaticas(fog(20)), 'grinder').ganha, false);
  // Semana de Fogo: 9 na mesma semana, contando o Foguete.
  const semana = [...fog(4, { data: '2026-03-03' }), ...Array.from({ length: 5 }, () => partida({ data: '2026-03-04' }))];
  assert.equal(achar(calcularAutomaticas(semana), 'semana-de-fogo').ganha, true);
});
