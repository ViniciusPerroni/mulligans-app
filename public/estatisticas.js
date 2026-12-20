// Cálculo das estatísticas do jogador (puro, sem DOM: também é usado nos testes).

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// Semestre da data informada (AAAA-MM-DD): jan–jun ou jul–dez.
export function semestreDe(hojeISO) {
  const ano = Number(hojeISO.slice(0, 4));
  const primeiro = Number(hojeISO.slice(5, 7)) <= 6;
  return primeiro ? { de: `${ano}-01-01`, ate: `${ano}-06-30` } : { de: `${ano}-07-01`, ate: `${ano}-12-31` };
}

const vazio = () => ({ n: 0, v: 0, d: 0, e: 0 });
const soma = (o, r) => { o.n++; if (r === 'V') o.v++; else if (r === 'D') o.d++; else o.e++; };

function chavesMes(de, ate) {
  const r = [];
  let [a, m] = de.slice(0, 7).split('-').map(Number);
  const [fa, fm] = ate.slice(0, 7).split('-').map(Number);
  while (a < fa || (a === fa && m <= fm)) {
    r.push(`${a}-${String(m).padStart(2, '0')}`);
    if (++m > 12) { m = 1; a++; }
  }
  return r;
}
export const rotuloMes = (k) => `${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`;

export const nomeDoDeck = (p) => p.deck_nome || 'Sem deck';

// deck vazio = todos os decks
export function calcularEstatisticas(todas, de = '', ate = '', filtroDeck = '') {
  const ps = todas.filter(p => (!de || p.data >= de) && (!ate || p.data <= ate) && (!filtroDeck || nomeDoDeck(p) === filtroDeck))
    .sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id);
  const geral = vazio();
  const games = { v: 0, d: 0 };
  const playDraw = { play: { v: 0, d: 0 }, draw: { v: 0, d: 0 } };
  const g1 = { v: 0, d: 0 }, pos = { v: 0, d: 0 };
  const mes = new Map(), deck = new Map(), tipo = new Map(), mu = new Map();
  const conta = (mapa, k) => { if (!mapa.has(k)) mapa.set(k, vazio()); return mapa.get(k); };

  let seq = 0, sinal = '', melhorV = 0;
  for (const p of ps) {
    soma(geral, p.resultado);
    soma(conta(mes, p.data.slice(0, 7)), p.resultado);
    soma(conta(deck, nomeDoDeck(p)), p.resultado);
    soma(conta(tipo, p.tipo), p.resultado);
    if (p.oponente) soma(conta(mu, p.oponente), p.resultado);
    p.games.forEach((g, i) => {
      if (g.res !== 'V' && g.res !== 'D') return;
      const k = g.res.toLowerCase();
      games[k]++;
      (i === 0 ? g1 : pos)[k]++;
      if (playDraw[g.inicio]) playDraw[g.inicio][k]++;
    });
    if (p.resultado === 'E') { seq = 0; sinal = ''; }
    else if (p.resultado === sinal) seq++;
    else { sinal = p.resultado; seq = 1; }
    if (sinal === 'V') melhorV = Math.max(melhorV, seq);
  }

  // Meses em sequência (inclui os sem partidas) para o gráfico ficar contínuo.
  let chaves = [...mes.keys()].sort();
  if (de && ate) {
    const todos = chavesMes(de, ate);
    if (todos.length <= 36) chaves = todos;
  }
  const porMes = chaves.map(k => ({ chave: k, rotulo: rotuloMes(k), ...(mes.get(k) || vazio()) }));
  const lista = (m) => [...m].map(([nome, o]) => ({ nome, ...o })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome));

  return {
    geral, games, playDraw, g1, pos, porMes,
    porDeck: lista(deck), porTipo: lista(tipo), porMatchup: lista(mu),
    sequencia: { atual: seq, sinal, melhorVitorias: melhorV },
    ultimas: ps.slice(-10).map(p => p.resultado),
  };
}
