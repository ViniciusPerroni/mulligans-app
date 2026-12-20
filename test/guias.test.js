import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco, importarSeed } from '../src/db.js';

// Os guias não citam quem os criou: nem o nome (ou apelido) do autor, nem expressões como "o autor".
// Também não há fonte nem origem da lista: nada que leve ao guia original (título, site, link ou data).
// Ao aceitar um guia novo, acrescente aqui o nome de quem o escreveu.
const AUTORES = /mister\s*twin|luffy|chap[eé]u\s*de\s*palha|barff|hypergeomancer|metafy/i;
const MENCAO = /\b(o|a|do|da|pelo|pela)\s+(autor|autora|criador|criadora)\b/i;

test('os guias do seed não citam o nome de quem os criou', () => {
  const db = abrirBanco(':memory:');
  importarSeed(db);
  const textos = [];
  for (const d of db.prepare('SELECT * FROM decks').all())
    for (const c of ['nome', 'cores', 'resumo', 'planos', 'chave', 'posturas', 'lista', 'lista_fonte', 'fonte']) textos.push([`deck ${d.id}.${c}`, d[c]]);
  for (const m of db.prepare('SELECT * FROM matchups').all())
    for (const c of ['nome', 'postura', 'entram', 'saem', 'dicas']) textos.push([`matchup ${m.deck_id}/${m.nome}.${c}`, m[c]]);
  const achados = textos.filter(([, t]) => AUTORES.test(t) || MENCAO.test(t)).map(([onde, t]) => `${onde}: ${t.slice(0, 80)}`);
  assert.deepEqual(achados, []);
  for (const d of db.prepare('SELECT id, fonte, lista_fonte FROM decks').all()) {
    assert.equal(d.fonte, '', `${d.id}: fonte deve ficar vazia`);
    assert.equal(d.lista_fonte, '', `${d.id}: origem da lista deve ficar vazia`);
  }
});
