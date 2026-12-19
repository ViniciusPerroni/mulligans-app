// Regras de negócio dos guias. Tudo que salva deck ou matchup passa por aqui.
// Mantenha estas regras cobertas por test/validate.test.js.

export const GRUPO_SIDE = 'Sideboard';

// Conta as cópias de cada carta no main deck e no sideboard.
export function contarLista(lista) {
  const main = {};
  const side = {};
  for (const [grupo, cartas] of Object.entries(lista || {})) {
    const alvo = grupo === GRUPO_SIDE ? side : main;
    for (const [qtd, nome] of cartas) alvo[nome] = (alvo[nome] || 0) + qtd;
  }
  return { main, side };
}

// "+4 Annul" -> { sinal: '+', qtd: 4, nomes: ['Annul'] }
// "-1 Brainstorm / Plunder the Trollshaws" -> nomes com as alternativas
export function lerItem(texto) {
  const m = /^([+-])(\d+) (.+)$/.exec(String(texto).trim());
  if (!m) return null;
  return { sinal: m[1], qtd: Number(m[2]), nomes: m[3].split(' / ').map(s => s.trim()) };
}

// Valida a lista: main com 60+ cartas e sideboard com no máximo 15.
export function validarLista(lista) {
  const erros = [];
  if (!lista || typeof lista !== 'object') return ['Lista do deck ausente.'];
  for (const [grupo, cartas] of Object.entries(lista)) {
    if (!Array.isArray(cartas)) { erros.push(`Grupo "${grupo}" inválido.`); continue; }
    for (const c of cartas) {
      if (!Array.isArray(c) || !Number.isInteger(c[0]) || c[0] < 1 || typeof c[1] !== 'string' || !c[1].trim()) {
        erros.push(`Linha inválida em "${grupo}".`);
      }
    }
  }
  if (erros.length) return erros;
  const { main, side } = contarLista(lista);
  const nMain = Object.values(main).reduce((a, b) => a + b, 0);
  const nSide = Object.values(side).reduce((a, b) => a + b, 0);
  if (nMain < 60) erros.push(`O main deck tem ${nMain} cartas; precisa de pelo menos 60.`);
  if (nSide > 15) erros.push(`O sideboard tem ${nSide} cartas; o máximo é 15.`);
  return erros;
}

// Valida um plano de side contra a lista do deck.
// Regras: entram = saem; toda carta existe; nenhum plano usa mais cópias do que a lista tem.
export function validarMatchup(m, lista) {
  const erros = [];
  if (!m || !String(m.nome || '').trim()) erros.push('O matchup precisa de um nome.');
  const { main, side } = contarLista(lista);
  const somar = (itens, sinal, onde, rotulo) => {
    let total = 0;
    const porCarta = {};
    for (const t of itens || []) {
      const it = lerItem(t);
      if (!it || it.sinal !== sinal) { erros.push(`${rotulo}: "${t}" não está no formato "${sinal}4 Nome da carta".`); continue; }
      total += it.qtd;
      for (const n of it.nomes) {
        if (!(n in onde)) erros.push(`${rotulo}: "${n}" não está ${sinal === '+' ? 'no sideboard' : 'no main deck'}.`);
      }
      if (it.nomes.length === 1) porCarta[it.nomes[0]] = (porCarta[it.nomes[0]] || 0) + it.qtd;
      else {
        const disp = it.nomes.reduce((a, n) => a + (onde[n] || 0), 0);
        if (it.qtd > disp) erros.push(`${rotulo}: "${t}" usa mais cópias do que existem.`);
      }
    }
    for (const [n, q] of Object.entries(porCarta)) {
      if (n in onde && q > onde[n]) erros.push(`${rotulo}: ${q}× ${n}, mas a lista só tem ${onde[n]}.`);
    }
    return total;
  };
  const entram = somar(m?.entram, '+', side, 'Entram');
  const saem = somar(m?.saem, '-', main, 'Saem');
  if (entram !== saem) erros.push(`Entram ${entram} cartas e saem ${saem}; os números precisam ser iguais.`);
  return erros;
}

// Converte o texto do editor ("# Criaturas" / "4 Nome") em lista.
export function textoParaLista(texto) {
  const lista = {};
  let grupo = 'Main';
  for (const linha of String(texto).split('\n').map(l => l.trim()).filter(Boolean)) {
    if (linha.startsWith('#')) { grupo = linha.replace(/^#+/, '').trim() || 'Main'; lista[grupo] ||= []; continue; }
    const m = /^(\d+)x?\s+(.+)$/.exec(linha);
    (lista[grupo] ||= []).push(m ? [Number(m[1]), m[2].trim()] : [0, linha]);
  }
  for (const g of Object.keys(lista)) if (!lista[g].length) delete lista[g];
  return lista;
}

export function listaParaTexto(lista) {
  return Object.entries(lista || {}).map(([g, cs]) => `# ${g}\n` + cs.map(([q, n]) => `${q} ${n}`).join('\n')).join('\n\n');
}

// Resultado de uma partida a partir dos games: V (vitória), D (derrota) ou E (empate).
export function resultadoPartida(games) {
  const v = games.filter(g => g.res === 'V').length;
  const d = games.filter(g => g.res === 'D').length;
  return v > d ? 'V' : d > v ? 'D' : 'E';
}
