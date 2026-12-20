import test from 'node:test';
import assert from 'node:assert/strict';
import { nomeOficial } from '../src/nomes.js';
import { DatabaseSync } from 'node:sqlite';
import { MIGRACOES, abrirBanco, importarSeed, padronizarNomes } from '../src/db.js';

test('grafias diferentes viram o mesmo nome oficial', () => {
  for (const n of ['Dimir Faeries', 'dimir-faeries', 'UB Faerie', 'UB-Faeries']) assert.equal(nomeOficial(n), 'Dimir Faeries');
  for (const n of ['Mono Red Madness', 'Mono-Red Madness', 'MonoR Madness']) assert.equal(nomeOficial(n), 'Mono Red Madness');
  assert.equal(nomeOficial('Tron Cascata'), 'Cascade Tron');
});

test('variações entre parênteses são preservadas', () => {
  assert.equal(nomeOficial('UB Faerie (lista tradicional)'), 'Dimir Faeries (lista tradicional)');
  assert.equal(nomeOficial('Mono Blue Fae (plano alternativo)'), 'Mono Blue Faeries (plano alternativo)');
  assert.equal(nomeOficial('Dimir Faeries (mirror)'), 'Dimir Faeries');
  assert.equal(nomeOficial('Mono Red Madness (Mirror)'), 'Mono Red Madness');
});

test('nome desconhecido não é alterado', () => {
  assert.equal(nomeOficial('  Deck   Novo '), 'Deck Novo');
  assert.equal(nomeOficial(''), '');
});

test('o seed não tem dois matchups com o mesmo nome no mesmo guia', () => {
  const db = abrirBanco(':memory:');
  importarSeed(db);
  const rep = db.prepare('SELECT deck_id, lower(nome) n, COUNT(*) c FROM matchups GROUP BY 1,2 HAVING c>1').all();
  assert.deepEqual(rep.map(r => ({ ...r })), []);
});

test('a migração unifica nomes de matchups e de partidas já registradas', () => {
  const db = abrirBanco(':memory:');
  db.exec(`INSERT INTO users (email,nome,senha) VALUES ('a@a.com','A','x');
    INSERT INTO decks (id,nome) VALUES ('d','Deck');
    INSERT INTO matchups (deck_id,nome,postura) VALUES ('d','Mono-Red Madness','A'),('d','UB Faerie','A');
    INSERT INTO partidas (user_id,data,deck_id,oponente,resultado) VALUES (1,'2026-01-01','d','MonoR Madness','V'),(1,'2026-01-02','d','Dimir-Faeries','D'),(1,'2026-01-03','d','Deck Novo','E');`);
  padronizarNomes(db); // é o que a migração roda no banco do servidor
  assert.deepEqual(db.prepare('SELECT nome FROM matchups ORDER BY id').all().map(r => r.nome), ['Mono Red Madness', 'Dimir Faeries']);
  const ps = db.prepare('SELECT oponente, matchup_id FROM partidas ORDER BY id').all();
  assert.deepEqual(ps.map(p => p.oponente), ['Mono Red Madness', 'Dimir Faeries', 'Deck Novo']);
  assert.ok(ps[0].matchup_id && ps[1].matchup_id && ps[2].matchup_id === null);
});

test('a migração dos eventos dá a cada evento antigo o deck mais usado nas partidas dele', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const iEventos = MIGRACOES.findIndex(m => typeof m === 'string' && m.includes('ALTER TABLE eventos ADD COLUMN deck_id'));
  MIGRACOES.slice(0, iEventos).forEach(m => (typeof m === 'function' ? m(db) : db.exec(m))); // o banco como estava antes
  db.exec(`INSERT INTO users (email,nome,senha) VALUES ('a@a.com','A','x');
    INSERT INTO decks (id,nome) VALUES ('d1','Deck 1'),('d2','Deck 2');
    INSERT INTO eventos (id,user_id,nome,data,rodadas) VALUES (1,1,'E1','2026-01-01',3),(2,1,'E2','2026-01-02',3),(3,1,'E3','2026-01-03',3);
    INSERT INTO partidas (user_id,data,deck_id,evento_id,rodada,oponente,resultado) VALUES (1,'2026-01-01','d1',1,1,'X','V'),(1,'2026-01-01','d1',1,2,'X','V'),(1,'2026-01-01','d2',1,3,'X','V');
    INSERT INTO partidas (user_id,data,meu_deck,evento_id,rodada,oponente,resultado) VALUES (1,'2026-01-02','Dredge',2,1,'X','V');`);
  db.exec(MIGRACOES[iEventos]);
  const evs = db.prepare('SELECT id, deck_id, meu_deck FROM eventos ORDER BY id').all().map(e => ({ ...e }));
  assert.deepEqual(evs, [{ id: 1, deck_id: 'd1', meu_deck: '' }, { id: 2, deck_id: null, meu_deck: 'Dredge' }, { id: 3, deck_id: null, meu_deck: '' }]);
});

test('a migração do tipo foguete refaz a tabela de partidas sem perder nada', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const i = MIGRACOES.findIndex(m => typeof m === 'string' && m.includes('partidas_nova'));
  MIGRACOES.slice(0, i).forEach(m => (typeof m === 'function' ? m(db) : db.exec(m))); // o banco como estava antes
  db.exec(`INSERT INTO users (email,nome,senha) VALUES ('a@a.com','A','x');
    INSERT INTO decks (id,nome) VALUES ('d','Deck');
    INSERT INTO matchups (id,deck_id,nome,postura) VALUES (7,'d','Elves','A');
    INSERT INTO eventos (id,user_id,nome,data,rodadas) VALUES (1,1,'E','2026-01-01',3);
    INSERT INTO partidas (id,user_id,data,evento,tipo,deck_id,matchup_id,oponente,games,resultado,notas,evento_id,rodada,meu_deck)
      VALUES (5,1,'2026-01-01','E','online','d',7,'Elves','[{"inicio":"play","res":"V"}]','V','nota',1,1,''),
             (9,1,'2026-01-02','','casual',NULL,NULL,'Dredge','[]','D','',NULL,NULL,'Meu deck');`);
  assert.throws(() => db.exec(`INSERT INTO partidas (user_id,data,tipo,oponente,resultado) VALUES (1,'2026-01-03','foguete','X','V')`)); // antes não existia
  db.exec(MIGRACOES[i]);
  const ps = db.prepare('SELECT id,tipo,deck_id,matchup_id,oponente,notas,evento_id,rodada,meu_deck FROM partidas ORDER BY id').all().map(p => ({ ...p }));
  assert.deepEqual(ps, [
    { id: 5, tipo: 'online', deck_id: 'd', matchup_id: 7, oponente: 'Elves', notas: 'nota', evento_id: 1, rodada: 1, meu_deck: '' },
    { id: 9, tipo: 'casual', deck_id: null, matchup_id: null, oponente: 'Dredge', notas: '', evento_id: null, rodada: null, meu_deck: 'Meu deck' },
  ]);
  db.exec(`INSERT INTO partidas (user_id,data,tipo,oponente,resultado) VALUES (1,'2026-01-03','foguete','X','V')`); // agora vale
  assert.throws(() => db.exec(`INSERT INTO partidas (user_id,data,tipo,oponente,resultado) VALUES (1,'2026-01-03','inventado','X','V')`));
  assert.throws(() => db.exec(`INSERT INTO partidas (user_id,data,oponente,resultado,evento_id,rodada) VALUES (1,'2026-01-04','X','V',1,1)`)); // índice único da rodada
  assert.equal(db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='index' AND name IN ('partidas_user','partidas_rodada')").get().c, 2);
  db.exec('DELETE FROM eventos WHERE id=1'); // o ON DELETE CASCADE do evento continua valendo
  assert.equal(db.prepare('SELECT COUNT(*) c FROM partidas WHERE evento_id=1').get().c, 0);
});
