// Conquistas do jogador.
// - Automáticas: calculadas na hora a partir das partidas e eventos (nada é guardado, então mudar uma regra vale para todos).
// - Concedidas: o admin dá ao jogador (ficam na tabela conquistas_concedidas); o catálogo está em MANUAIS.
// Os ícones (SVG) ficam em public/icones.js e são escolhidos pelas chaves `icone` e `nivel` daqui.
import { nomeOficial } from './nomes.js';

// nivel 1 = borda vermelha, 2 = branca, 3 = dourada.
export const MANUAIS = [
  { codigo: 'top8-lg', nome: 'Top 8 Liga Gaúcha', desc: 'Chegou ao Top 8 de uma etapa da Liga Gaúcha.', icone: 'top8', rotulo: 'LG', nivel: 1 },
  { codigo: 'campeao-etapa-lg', nome: 'Campeão de Etapa da Liga Gaúcha', desc: 'Venceu uma etapa da Liga Gaúcha.', icone: 'trofeu', rotulo: 'LG', nivel: 2 },
  { codigo: 'campeao-lgp', nome: 'Campeão LGP Tour', desc: 'Campeão do LGP Tour.', icone: 'trofeu', rotulo: 'LGP', nivel: 3 },
  { codigo: 'top8-clm', nome: 'Top 8 Finais CLM', desc: 'Chegou ao Top 8 das finais da CLM.', icone: 'top8', rotulo: 'CLM', nivel: 1 },
  { codigo: 'finais-clm', nome: 'Classificado às Finais da CLM', desc: 'Garantiu vaga nas finais da CLM.', icone: 'subida', rotulo: 'CLM', nivel: 2 },
  { codigo: 'campeao-clm', nome: 'Campeão CLM', desc: 'Campeão da CLM.', icone: 'trofeu', rotulo: 'CLM', nivel: 3 },
  { codigo: 'contribuidor-guias', nome: 'Contribuidor dos Guias', desc: 'Ajudou a construir os guias de side do Mulligans.', icone: 'livro', rotulo: '', nivel: 2 },
  { codigo: 'capitao', nome: 'Capitão', desc: 'É ou foi capitão de uma das equipes do Mulligans.', icone: 'capitao', rotulo: '', nivel: 3 },
  // Vida de time
  { codigo: 'confeiteiro', nome: 'Confeiteiro', desc: 'Preparou uma sobremesa para um evento do time.', icone: 'bolo', rotulo: '', nivel: 1 },
  { codigo: 'assistente-de-assador', nome: 'Assistente de Assador', desc: 'Ajudou o assador no churrasco de um evento do time.', icone: 'avental', rotulo: '', nivel: 1 },
  { codigo: 'assador', nome: 'Assador', desc: 'Assou o churrasco de um evento do time.', icone: 'espeto', rotulo: '', nivel: 2 },
  { codigo: 'festeiro', nome: 'Festeiro', desc: 'Organizou e sediou um evento do time.', icone: 'festa', rotulo: '', nivel: 3 },
  // Viagens do time
  { codigo: 'nao-bebi-a-agua', nome: 'Não Bebi a Água', desc: 'Jogou um Mega Torneio da Mont, em Campinas, e voltou sem beber a água.', icone: 'copo', rotulo: 'MONT', nivel: 2 },
];
const COMO = {
  'top8-lg': 'Terminar entre os 8 melhores em uma etapa da Liga Gaúcha Pauper (LGP).',
  'campeao-etapa-lg': 'Vencer uma etapa da Liga Gaúcha Pauper (LGP).',
  'campeao-lgp': 'Vencer o LGP Tour, evento da Liga Gaúcha Pauper realizado em várias lojas. O campeão ganha um bye.',
  'top8-clm': 'Terminar entre os 8 melhores nas finais do Circuito Liga Magic (CLM), disputado no Liga Fest.',
  'finais-clm': 'Classificar-se para as finais do Circuito Liga Magic (CLM), disputado no Liga Fest.',
  'campeao-clm': 'Ser campeão do Circuito Liga Magic (CLM), disputado no Liga Fest.',
  'contribuidor-guias': 'Enviar um guia de side para o Mulligans. Há um PDF que ensina a criar um guia.',
  'capitao': 'É ou foi capitão de uma das equipes do Mulligans.',
  'confeiteiro': 'Fazer uma sobremesa para um evento do time.',
  'assistente-de-assador': 'Ajudar o assador no churrasco de um evento do time.',
  'assador': 'Assar o churrasco de um evento do time.',
  'festeiro': 'Organizar e sediar um evento do time.',
  'nao-bebi-a-agua': 'Jogar um Mega Torneio da Mont, em Campinas. Quem foi e voltou sem beber a água da cidade leva a fama.',
};
const LINKS = { 'contribuidor-guias': { texto: 'Baixar o PDF: como criar um guia', href: '/api/como-contribuir' } };
for (const m of MANUAIS) { m.como = COMO[m.codigo]; if (LINKS[m.codigo]) m.link = LINKS[m.codigo]; }
// Quem registra as conquistas concedidas (o jogador não precisa pedir).
export const OBS_REGISTRO = 'O capitão do seu time é o responsável por registrar essa conquista quando acontecer.';
export const MANUAL_POR_CODIGO = new Map(MANUAIS.map(m => [m.codigo, m]));

// Escadas: cada degrau vale a partir de `meta`. Um valor abaixo do primeiro degrau deixa a conquista "bloqueada".
const ESCADAS = {
  deck: [
    { meta: 1, codigo: 'deck-calouro', nome: 'Calouro do Deck', desc: 'De 1 a 19 partidas com o mesmo deck.', icone: 'cartas', nivel: 1 },
    { meta: 20, codigo: 'deck-piloto', nome: 'Piloto Experiente', desc: 'De 20 a 49 partidas com o mesmo deck.', icone: 'cartas', nivel: 2 },
    { meta: 50, codigo: 'deck-mestre', nome: 'Mestre do Deck', desc: '50 ou mais partidas com o mesmo deck.', icone: 'caveira', nivel: 3 },
  ],
  semana: [{ meta: 9, codigo: 'semana-de-fogo', nome: 'Semana de Fogo', desc: 'Mais de 8 partidas regulares, online ou de Torneio Foguete registradas na mesma semana (segunda a domingo).', icone: 'fogo', nivel: 2 }],
  grinder: [{ meta: 21, codigo: 'grinder', nome: 'Grinder', desc: 'Mais de 20 partidas online (ou de Torneio Foguete) registradas.', icone: 'monitor', nivel: 2 }],
  fogueteiro: [{ meta: 20, codigo: 'fogueteiro', nome: 'Fogueteiro', desc: 'Registrar 20 partidas de Torneio Foguete.', icone: 'foguete', nivel: 2 }],
  sangue: [{ meta: 1, codigo: 'primeiro-sangue', nome: 'Primeiro Sangue', desc: 'Primeira vitória registrada.', icone: 'gota', nivel: 1 }],
  sequencia: [
    { meta: 3, codigo: 'embalado', nome: 'Embalado', desc: '3 vitórias seguidas.', icone: 'chamas', nivel: 1 },
    { meta: 5, codigo: 'em-chamas', nome: 'Em Chamas', desc: '5 vitórias seguidas.', icone: 'chamas', nivel: 2 },
    { meta: 10, codigo: 'inferno', nome: 'Inferno', desc: '10 vitórias seguidas.', icone: 'chamas', nivel: 3 },
  ],
  virada: [{ meta: 1, codigo: 'virada-de-mesa', nome: 'Virada de Mesa', desc: 'Vencer uma partida depois de perder o primeiro game.', icone: 'virada', nivel: 2 }],
  semdo: [{ meta: 5, codigo: 'sem-do', nome: 'Sem Dó', desc: 'Vencer 5 partidas por 2–0.', icone: 'doiszero', nivel: 2 }],
  invicto: [{ meta: 1, codigo: 'invicto', nome: 'Invicto', desc: 'Terminar um evento de 3 ou mais rodadas sem nenhuma derrota (todas as rodadas registradas).', icone: 'coroa', nivel: 3 }],
  completo: [{ meta: 1, codigo: 'torneio-completo', nome: 'Torneio Completo', desc: 'Registrar todas as rodadas de um evento.', icone: 'bandeira', nivel: 1 }],
  meta: [
    { meta: 10, codigo: 'explorador-do-meta', nome: 'Explorador do Meta', desc: 'Enfrentar 10 decks diferentes.', icone: 'alvo', nivel: 1 },
    { meta: 25, codigo: 'cacador-de-metagame', nome: 'Caçador de Metagame', desc: 'Enfrentar 25 decks diferentes.', icone: 'alvo', nivel: 3 },
  ],
};

// Posição do valor na escada: o degrau mais alto já atingido e o próximo (com o quanto falta).
function degrau(escada, valor, extra = {}) {
  let i = -1;
  escada.forEach((d, k) => { if (valor >= d.meta) i = k; });
  const ganha = i >= 0;
  const obtidos = escada.slice(0, i + 1).map(d => d.codigo);
  const ref = escada[ganha ? i : 0];
  const prox = escada[i + 1] || null;
  return {
    codigo: ref.codigo, nome: ref.nome, desc: ref.desc, icone: ref.icone, nivel: ref.nivel, rotulo: ref.rotulo || '',
    ganha, obtidos, atual: valor, meta: prox ? prox.meta : ref.meta, proximo: prox ? prox.nome : null, ...extra,
  };
}

const DIA = 86400000;
const diaNum = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return Date.UTC(y, m - 1, d) / DIA; };
const segundaDaSemana = (iso) => { const n = diaNum(iso); return n - ((n + 3) % 7); }; // 1º/1/1970 foi quinta

const lerGames = (g) => { try { return Array.isArray(g) ? g : JSON.parse(g || '[]'); } catch { return []; } };

// partidas: linhas de `partidas` (com deck_nome) do jogador; eventos: [{ id, rodadas }] do jogador.
export function calcularAutomaticas(partidas, eventos = []) {
  const ps = [...partidas].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id));

  // Por deck (o do guia ou o texto livre "meu deck").
  const porDeck = new Map();
  for (const p of ps) {
    const nome = p.deck_nome ? (p.deck_id ? p.deck_nome : nomeOficial(p.deck_nome)) : '';
    if (!nome) continue;
    const k = p.deck_id ? 'g:' + p.deck_id : 'm:' + nome.toLowerCase();
    const x = porDeck.get(k) || { nome, n: 0 };
    x.n++; porDeck.set(k, x);
  }

  const vitorias = ps.filter(p => p.resultado === 'V').length;
  // Torneio Foguete é jogado online: conta para o Grinder e para a Semana de Fogo, além do Fogueteiro.
  const online = ps.filter(p => p.tipo === 'online' || p.tipo === 'foguete').length;
  const foguete = ps.filter(p => p.tipo === 'foguete').length;

  // Melhor semana de partidas regulares/online.
  const semanas = new Map();
  for (const p of ps) if (p.tipo === 'regular' || p.tipo === 'online' || p.tipo === 'foguete') { const s = segundaDaSemana(p.data); semanas.set(s, (semanas.get(s) || 0) + 1); }
  const melhorSemana = Math.max(0, ...semanas.values());

  // Maior sequência de vitórias (empate ou derrota zera).
  let seq = 0, melhorSeq = 0;
  for (const p of ps) { seq = p.resultado === 'V' ? seq + 1 : 0; melhorSeq = Math.max(melhorSeq, seq); }

  let viradas = 0, semDo = 0;
  for (const p of ps) {
    const g = lerGames(p.games);
    if (p.resultado === 'V' && g[0]?.res === 'D') viradas++;
    if (p.resultado === 'V' && g.filter(x => x.res === 'V').length === 2 && g.filter(x => x.res === 'D').length === 0) semDo++;
  }

  // Eventos: completo = todas as rodadas registradas; invicto = completo, 3+ rodadas e nenhuma derrota.
  let completos = 0, invictos = 0;
  for (const ev of eventos) {
    const doEvento = ps.filter(p => p.evento_id === ev.id);
    if (doEvento.length >= ev.rodadas) {
      completos++;
      if (ev.rodadas >= 3 && !doEvento.some(p => p.resultado === 'D')) invictos++;
    }
  }

  const oponentes = new Set(ps.map(p => nomeOficial(p.oponente).toLowerCase()).filter(Boolean));

  const decks = [...porDeck.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'en'));
  return [
    ...(decks.length ? decks.map(d => degrau(ESCADAS.deck, d.n, { deck: d.nome })) : [degrau(ESCADAS.deck, 0)]),
    degrau(ESCADAS.sangue, vitorias),
    degrau(ESCADAS.sequencia, melhorSeq),
    degrau(ESCADAS.virada, viradas),
    degrau(ESCADAS.semdo, semDo),
    degrau(ESCADAS.completo, completos),
    degrau(ESCADAS.invicto, invictos),
    degrau(ESCADAS.semana, melhorSemana),
    degrau(ESCADAS.grinder, online),
    degrau(ESCADAS.fogueteiro, foguete),
    degrau(ESCADAS.meta, oponentes.size),
  ];
}

// Dados de uma concedida para a tela (catálogo + data e observação).
export function concedidaParaJson(c) {
  const m = MANUAL_POR_CODIGO.get(c.codigo);
  if (!m) return null; // código que saiu do catálogo
  return { id: c.id, codigo: m.codigo, nome: m.nome, desc: m.desc, icone: m.icone, rotulo: m.rotulo, nivel: m.nivel, data: c.data, obs: c.obs };
}

// Resumo curto para a listagem de jogadores: concedidas primeiro, depois as automáticas ganhas, das mais altas para as mais baixas.
export function resumoGanhas(automaticas, concedidas) {
  const auto = automaticas.filter(a => a.ganha).sort((a, b) => b.nivel - a.nivel)
    .map(a => ({ codigo: a.codigo, nome: a.deck ? `${a.nome} · ${a.deck}` : a.nome, icone: a.icone, rotulo: a.rotulo, nivel: a.nivel }));
  const man = concedidas.map(c => ({ codigo: c.codigo, nome: c.nome, icone: c.icone, rotulo: c.rotulo, nivel: c.nivel }));
  return [...man, ...auto];
}

// Quantos jogadores têm cada conquista (só números, sem nomes). porJogador: lista de { automaticas, concedidas }.
export function contarConquistas(porJogador) {
  const total = {};
  for (const c of porJogador) {
    const tem = new Set([...c.automaticas.flatMap(a => a.obtidos), ...c.concedidas.map(x => x.codigo)]);
    for (const k of tem) total[k] = (total[k] || 0) + 1;
  }
  return total;
}
