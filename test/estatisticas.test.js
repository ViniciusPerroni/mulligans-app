import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularEstatisticas, semestreDe } from '../public/estatisticas.js';

const g = (...r) => r.map((res, i) => ({ inicio: i === 1 ? 'draw' : 'play', res }));
let id = 0;
const P = (data, resultado, games, extra = {}) => ({ id: ++id, data, resultado, games, tipo: 'regular', deck_nome: 'Faeries', oponente: 'Boros', ...extra });

test('semestre atual: jan–jun ou jul–dez', () => {
  assert.deepEqual(semestreDe('2026-03-10'), { de: '2026-01-01', ate: '2026-06-30' });
  assert.deepEqual(semestreDe('2026-12-20'), { de: '2026-07-01', ate: '2026-12-31' });
  assert.deepEqual(semestreDe('2026-06-30'), { de: '2026-01-01', ate: '2026-06-30' });
  assert.deepEqual(semestreDe('2026-07-01'), { de: '2026-07-01', ate: '2026-12-31' });
});

test('filtra por data inicial e final (inclusivas) e soma tudo', () => {
  const ps = [
    P('2026-06-30', 'V', g('V', 'V')),
    P('2026-07-01', 'V', g('V', 'D', 'V')),
    P('2026-08-15', 'D', g('D', 'D')),
    P('2026-12-31', 'E', g('V', 'D', null)),
    P('2027-01-01', 'V', g('V', 'V')),
  ];
  const s = calcularEstatisticas(ps, '2026-07-01', '2026-12-31');
  assert.deepEqual(s.geral, { n: 3, v: 1, d: 1, e: 1 });
  assert.deepEqual(s.games, { v: 3, d: 4 });          // games sem resultado não contam
  assert.deepEqual(s.g1, { v: 2, d: 1 });
  assert.deepEqual(s.pos, { v: 1, d: 3 });
  assert.equal(s.porMes.length, 6);                     // jul–dez, inclusive os meses vazios
  assert.equal(s.porMes[0].rotulo, 'jul/26');
  assert.equal(s.porMes[1].n, 1);
  assert.equal(s.porMes[2].n, 0);
});

test('play × draw, sequências e últimas partidas', () => {
  const ps = ['V', 'V', 'V', 'D', 'V', 'V'].map((r, i) => P('2026-07-0' + (i + 1), r, g(r, r)));
  const s = calcularEstatisticas(ps, '', '');
  assert.equal(s.sequencia.melhorVitorias, 3);
  assert.deepEqual(s.sequencia, { atual: 2, sinal: 'V', melhorVitorias: 3 });
  assert.deepEqual(s.ultimas, ['V', 'V', 'V', 'D', 'V', 'V']);
  assert.equal(s.playDraw.play.v + s.playDraw.play.d, 6);  // 1º game = play
  assert.equal(s.playDraw.draw.v + s.playDraw.draw.d, 6);  // 2º game = draw
});

test('matchup e deck agrupam; sem datas usa os meses com partidas', () => {
  const ps = [P('2026-02-01', 'V', g('V', 'V')), P('2026-04-01', 'D', g('D', 'D'), { oponente: 'Burn', deck_nome: 'Terror' })];
  const s = calcularEstatisticas(ps);
  assert.deepEqual(s.porMes.map(m => m.chave), ['2026-02', '2026-04']);
  assert.equal(s.porMatchup.length, 2);
  assert.equal(s.porDeck.find(d => d.nome === 'Terror').d, 1);
  assert.equal(calcularEstatisticas([]).geral.n, 0);
});

test('filtro por deck (vazio = todos) e "Sem deck"', () => {
  const ps = [P('2026-07-01', 'V', g('V', 'V')), P('2026-07-02', 'D', g('D', 'D'), { deck_nome: 'Terror' }), P('2026-07-03', 'V', g('V', 'V'), { deck_nome: '' })];
  assert.equal(calcularEstatisticas(ps, '', '', '').geral.n, 3);
  assert.equal(calcularEstatisticas(ps, '', '', 'Terror').geral.n, 1);
  assert.equal(calcularEstatisticas(ps, '', '', 'Sem deck').geral.v, 1);
  assert.equal(calcularEstatisticas(ps, '2026-07-02', '', 'Faeries').geral.n, 0);
});
