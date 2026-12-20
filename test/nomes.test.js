import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nomeOficial } from '../src/nomes.js';
import { abrirBanco, importarSeed } from '../src/db.js';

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
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mull-'));
  const arq = path.join(pasta, 't.db');
  const db = abrirBanco(arq);
  const ultima = db.prepare('PRAGMA user_version').get().user_version;
  db.exec(`INSERT INTO users (email,nome,senha) VALUES ('a@a.com','A','x');
    INSERT INTO decks (id,nome) VALUES ('d','Deck');
    INSERT INTO matchups (deck_id,nome,postura) VALUES ('d','Mono-Red Madness','A'),('d','UB Faerie','A');
    INSERT INTO partidas (user_id,data,deck_id,oponente,resultado) VALUES (1,'2026-01-01','d','MonoR Madness','V'),(1,'2026-01-02','d','Dimir-Faeries','D'),(1,'2026-01-03','d','Deck Novo','E');
    PRAGMA user_version = ${ultima - 1};`);
  db.close();
  const db2 = abrirBanco(arq); // sobe a migração de nomes, como no servidor
  assert.deepEqual(db2.prepare('SELECT nome FROM matchups ORDER BY id').all().map(r => r.nome), ['Mono Red Madness', 'Dimir Faeries']);
  const ps = db2.prepare('SELECT oponente, matchup_id FROM partidas ORDER BY id').all();
  assert.deepEqual(ps.map(p => p.oponente), ['Mono Red Madness', 'Dimir Faeries', 'Deck Novo']);
  assert.ok(ps[0].matchup_id && ps[1].matchup_id && ps[2].matchup_id === null);
  db2.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});
