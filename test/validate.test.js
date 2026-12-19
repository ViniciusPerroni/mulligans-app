import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { contarLista, listaParaTexto, resultadoPartida, textoParaLista, validarLista, validarMatchup } from '../src/validate.js';

const lista = {
  Criaturas: [[4, 'Myr Enforcer'], [3, 'Krark-Clan Shaman']],
  Mágicas: [[4, 'Thoughtcast'], [49, 'Island']],
  Sideboard: [[4, 'Pyroblast'], [2, 'Hydroblast'], [4, 'Blue Elemental Blast']],
};

test('conta main e side separados', () => {
  const { main, side } = contarLista(lista);
  assert.equal(main['Myr Enforcer'], 4);
  assert.equal(side.Pyroblast, 4);
});

test('plano válido passa', () => {
  assert.deepEqual(validarMatchup({ nome: 'X', entram: ['+4 Pyroblast'], saem: ['-3 Krark-Clan Shaman', '-1 Myr Enforcer'] }, lista), []);
});

test('entram diferente de saem falha', () => {
  const e = validarMatchup({ nome: 'X', entram: ['+4 Pyroblast'], saem: ['-3 Krark-Clan Shaman'] }, lista);
  assert.ok(e.some(x => x.includes('iguais')));
});

test('carta que não existe falha', () => {
  const e = validarMatchup({ nome: 'X', entram: ['+1 Annul'], saem: ['-1 Myr Enforcer'] }, lista);
  assert.ok(e.some(x => x.includes('Annul')));
});

test('carta do main não pode entrar pelo side', () => {
  const e = validarMatchup({ nome: 'X', entram: ['+1 Thoughtcast'], saem: ['-1 Myr Enforcer'] }, lista);
  assert.ok(e.some(x => x.includes('sideboard')));
});

test('mais cópias do que a lista tem falha', () => {
  const e = validarMatchup({ nome: 'X', entram: ['+5 Pyroblast'], saem: ['-4 Myr Enforcer', '-1 Thoughtcast'] }, lista);
  assert.ok(e.some(x => x.includes('só tem 4')));
});

test('alternativas com barra somam as cópias das opções', () => {
  assert.deepEqual(validarMatchup({ nome: 'X', entram: ['+6 Blue Elemental Blast / Hydroblast'], saem: ['-4 Myr Enforcer', '-2 Thoughtcast'] }, lista), []);
  const e = validarMatchup({ nome: 'X', entram: ['+7 Blue Elemental Blast / Hydroblast'], saem: ['-4 Myr Enforcer', '-3 Thoughtcast'] }, lista);
  assert.ok(e.length);
});

test('formato inválido falha', () => {
  const e = validarMatchup({ nome: 'X', entram: ['4 Pyroblast'], saem: ['-4 Myr Enforcer'] }, lista);
  assert.ok(e.some(x => x.includes('formato')));
});

test('lista precisa de 60 no main e no máximo 15 no side', () => {
  assert.deepEqual(validarLista(lista), []);
  assert.ok(validarLista({ Main: [[59, 'Island']] }).length);
  assert.ok(validarLista({ Main: [[60, 'Island']], Sideboard: [[16, 'Annul']] }).length);
});

test('texto do editor vira lista e volta', () => {
  const t = listaParaTexto(lista);
  assert.deepEqual(textoParaLista(t), lista);
});

test('resultado da partida', () => {
  assert.equal(resultadoPartida([{ res: 'V' }, { res: 'D' }, { res: 'V' }]), 'V');
  assert.equal(resultadoPartida([{ res: 'D' }, { res: 'D' }]), 'D');
  assert.equal(resultadoPartida([{ res: 'V' }, { res: 'D' }]), 'E');
});

test('todos os guias do seed passam nas regras', () => {
  for (const f of fs.readdirSync('seed')) {
    const d = JSON.parse(fs.readFileSync(`seed/${f}`, 'utf8'));
    assert.deepEqual(validarLista(d.lista), [], f);
    for (const m of d.matchups) {
      assert.deepEqual(validarMatchup({ nome: m.d, entram: m.i, saem: m.o }, d.lista), [], `${f}: ${m.d}`);
      assert.ok(m.p in d.posturas, `${f}: ${m.d} postura`);
    }
  }
});
