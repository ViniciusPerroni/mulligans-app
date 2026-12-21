// Front do Mulligans: JavaScript puro, uma tela por rota (#/...). Sem build.
// Todo texto vindo da API passa por esc() antes de ir para o HTML.

import { icone } from './icones.js';
import { calcularEstatisticas, semestreDe, nomeDoDeck } from './estatisticas.js';

const $ = (s, el = document) => el.querySelector(s);
const tela = $('#tela');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hojeISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const linhas = (s) => String(s || '').split('\n').map(l => l.trim()).filter(Boolean);
const menos = (x) => esc(x).replace(/^-/, '−');

let eu = null;          // usuário logado (ou null)
const cache = {};

async function api(metodo, url, corpo) {
  const r = await fetch(url, {
    method: metodo,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(json.erro || 'Erro'), { status: r.status, erros: json.erros || [json.erro || 'Algo deu errado.'] });
  return json;
}
const decks = () => (cache.decks ||= api('GET', '/api/decks'));
const deck = (id) => (cache['d:' + id] ||= api('GET', '/api/decks/' + encodeURIComponent(id)));
const limparCache = () => { for (const k of Object.keys(cache)) delete cache[k]; };

function avisar(msg) {
  const a = $('#aviso'); a.textContent = msg; a.hidden = false;
  clearTimeout(avisar.t); avisar.t = setTimeout(() => (a.hidden = true), 2600);
}
const caixaErros = (erros) => `<div class="erros" role="alert"><b>Não foi possível salvar:</b><ul>${erros.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>`;

// Cabeçalho único: menu e voltar à esquerda, título centralizado, logo à direita (na home o logo é o grande do centro).
let tituloAtual = '', voltarAtual = null;
function topo(titulo, voltar = '#/') {
  tituloAtual = titulo || ''; voltarAtual = titulo ? voltar : null;
  renderBarra();
  $('#controles').innerHTML = '';
  if (titulo) document.title = `${titulo} · Mulligans`;
}
const pode = (papel) => eu && ({ jogador: 1, editor: 2, admin: 3 }[eu.papel] >= { jogador: 1, editor: 2, admin: 3 }[papel]);

// ---------------- Rotas ----------------
const rotas = [
  [/^$/, home],
  [/^guias$/, guias],
  [/^deck\/([^/]+)$/, verDeck],
  [/^imprimir\/([^/]+)$/, imprimir],
  [/^entrar$/, entrar],
  [/^cadastro$/, cadastro],
  [/^conta$/, conta],
  [/^partidas$/, partidas],
  [/^estatisticas$/, estatisticas],
  [/^partida\/(nova|\d+)$/, (pid) => editarPartida(pid)],
  [/^conquistas$/, () => conquistas(eu.id)],
  [/^conquistas\/(\d+)$/, conquistas],
  [/^conceder\/(\d+)$/, conceder],
  [/^jogadores$/, jogadores],
  [/^jogador\/(\d+)$/, verJogador],
  [/^evento\/novo$/, novoEvento],
  [/^evento\/(\d+)$/, verEvento],
  [/^evento\/(\d+)\/rodada\/(\d+)$/, rodadaEvento],
  [/^editar\/([^/]+)$/, editarDeck],
  [/^editar\/([^/]+)\/mu\/(novo|\d+)$/, editarMatchup],
  [/^usuarios$/, usuarios],
];
async function rotear() {
  const r = location.hash.replace(/^#\/?/, '');
  // Sem login, só as telas de entrar e cadastro aparecem. Logado, não há por que ver o login.
  if (!eu && !/^(entrar|cadastro)$/.test(r)) { location.hash = '#/entrar'; return; }
  if (eu && r === 'entrar') { location.hash = '#/'; return; }
  renderBarra(); contarPendentes();
  for (const [re, fn] of rotas) {
    const m = re.exec(r);
    if (m) {
      tela.innerHTML = '<p class="mt">Carregando…</p>';
      try { await fn(...m.slice(1).map(decodeURIComponent)); }
      catch (e) {
        if (e.status === 401) { location.hash = '#/entrar'; return; }
        tela.innerHTML = `<p class="mt">${esc(e.message || 'Não foi possível carregar.')}</p>`;
      }
      scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/';
}

// ---------------- Barra do usuário ----------------
const COR_AV = ['#e3262b', '#ff5a1f', '#c2185b', '#7b1fa2', '#1565c0', '#00838f', '#2e7d32', '#b8860b'];
// Avatar: a foto do jogador ou, sem foto, um círculo colorido com as iniciais (a cor vem do nome).
function avatarHTML(nome, foto, px = 40) {
  const t = `width:${px}px;height:${px}px`;
  if (foto) return `<img class="avt" src="${esc(foto)}" alt="" style="${t}">`;
  const partes = String(nome || '?').trim().split(/\s+/);
  const ini = ((partes[0][0] || '?') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
  let h = 0; for (const ch of String(nome || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `<span class="avt" style="${t};background:${COR_AV[h % COR_AV.length]};font-size:${Math.round(px * 0.4)}px" aria-hidden="true">${esc(ini)}</span>`;
}
let pendentes = 0;      // cadastros aguardando aprovação (só o admin vê)
async function sair() { await api('POST', '/api/sair', {}); eu = null; pendentes = 0; limparCache(); renderBarra(); location.hash = '#/entrar'; }
function renderBarra() {
  const rota = location.hash.replace(/^#\/?/, '');
  const item = (href, rotulo, extra = '') => `<a class="mi${('#/' + rota) === href ? ' ativo' : ''}" href="${href}">${rotulo}${extra}</a>`;
  const badge = pendentes ? `<span class="nb" aria-label="${pendentes} pendentes">${pendentes}</span>` : '';
  const menu = eu ? `<button class="mn" id="mn" aria-label="Abrir menu" aria-haspopup="true" aria-expanded="false">☰${badge}</button>` : '';
  const voltar = eu && voltarAtual ? '<button class="mn" id="voltar" aria-label="Voltar">←</button>' : '';
  const logo = tituloAtual ? '<img class="lg" src="logo.webp" alt="Mulligans">' : '';
  $('#barra').innerHTML = `<div class="lado">${menu}${voltar}</div><h1 id="titulo">${esc(tituloAtual)}</h1><div class="lado dir">${logo}</div>` + (eu ? `
    <nav id="menu" hidden aria-label="Menu">
      <a class="mi mi-perfil" href="#/conta">${avatarHTML(eu.nome, eu.foto, 40)}<span style="min-width:0"><b>${esc(eu.nome)}</b><small>Editar perfil</small></span></a><hr>
      ${item('#/', 'Início')}${item('#/guias', 'Guias de side')}${item('#/partidas', 'Registro de partidas')}${item('#/conquistas', 'Conquistas')}${item('#/jogadores', 'Jogadores')}
      ${pode('admin') ? item('#/usuarios', 'Gerenciar usuários', badge) : ''}<hr><button class="mi" id="sair-menu">Sair</button>
    </nav>` : '');
}
function fecharMenu() { const m = $('#menu'); if (m && !m.hidden) { m.hidden = true; $('#mn').setAttribute('aria-expanded', 'false'); } }
$('#barra').addEventListener('click', (e) => {
  if (e.target.closest('#sair-menu')) { sair(); return; }
  if (e.target.closest('#voltar')) { location.hash = voltarAtual; return; }
  if (e.target.closest('#mn')) {
    const m = $('#menu'); m.hidden = !m.hidden; $('#mn').setAttribute('aria-expanded', String(!m.hidden)); return;
  }
  if (e.target.closest('a')) fecharMenu();
});
document.addEventListener('click', (e) => { if (!e.target.closest('#barra')) fecharMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharMenu(); });
async function contarPendentes() {
  if (!pode('admin')) return;   // admin vê os cadastros pendentes
  try {
    const n = (await api('GET', '/api/usuarios')).filter(u => !u.aprovado).length;
    if (n !== pendentes) { pendentes = n; renderBarra(); if (!location.hash.replace(/^#\/?/, '')) home(); }
  } catch { /* sem aviso de pendentes */ }
}

// ---------------- Home: três botões grandes ----------------
function home() {
  topo(null);
  document.title = 'Mulligans';
  tela.innerHTML = `
    <div class="hero"><img src="logo.webp" alt="Mulligans · Magic: The Gathering" width="480" height="502"></div>
    <p class="mt" style="text-align:center;margin:0">Olá, <b>${esc(eu.nome)}</b></p>
    <nav class="hub" aria-label="Menu principal">
      <a class="grande" href="#/guias"><span class="ic" aria-hidden="true">📖</span><b>Guias de side</b><span>O que entra e o que sai em cada matchup</span></a>
      <a class="grande" href="#/partidas"><span class="ic" aria-hidden="true">🎴</span><b>Registro de partidas</b><span>Seus resultados e estatísticas</span></a>
      <a class="grande" href="#/conquistas"><span class="ic" aria-hidden="true">🏆</span><b>Conquistas</b><span>Seus selos e o que falta para o próximo</span></a>
      <a class="grande" href="#/conta"><span class="ic" aria-hidden="true">👤</span><b>Perfil do jogador</b><span>Nicks, foto e equipe</span></a>
      <a class="grande" href="#/jogadores"><span class="ic" aria-hidden="true">👥</span><b>Jogadores</b><span>Veja o perfil dos outros jogadores</span></a>
      ${pode('admin') ? `<a class="grande" href="#/usuarios"><span class="ic" aria-hidden="true">🛡️</span><b>Gerenciar usuários</b><span>Aprovar cadastros${eu.gerencia ? ' e definir papéis' : ''}${pendentes ? ` · ${pendentes} aguardando` : ''}</span></a>` : ''}
    </nav>`;
}

// ---------------- Guias de side ----------------
async function guias() {
  topo('Guias de side');
  document.title = 'Guias de Sideboard · Mulligans';
  const ds = await decks();
  tela.innerHTML = `
    <section class="av"><h2>Como usar</h2>
      <p class="cp"><b>Torneio competitivo:</b> baixe e imprima o PDF de side do deck, que traz só o que entra e o que sai, sem anotações extras. Não consulte este app durante o evento.</p>
      <p><b>Este app</b> (dicas, posturas e listas) é para eventos regulares (REL Regular), jogos casuais e partidas online.</p>
      <p class="mt">Toque em um deck, busque o oponente ou filtre pela postura. Na dúvida sobre o que é permitido, confirme com o juiz ou organizador.</p>
    </section>
    ${ds.map(d => `<a class="dk" href="#/deck/${esc(d.id)}" style="border-left-color:${esc(d.cor)}">
      <b>${esc(d.nome)}</b><span>${esc(d.formato)} · ${esc(d.cores)} · ${d.n} matchups</span>
      <span class="up">Atualizado em ${esc(d.atualizado)}</span></a>`).join('')}
    <p class="mt" style="text-align:center;margin-top:22px"><a href="/api/como-contribuir" download>Como contribuir com um guia (PDF)</a></p>`;
}

// ---------------- Deck ----------------
async function verDeck(id) {
  const D = await deck(id);
  topo(D.nome, '#/guias');
  let stats = {};
  if (eu) {
    try {
      const s = await api('GET', '/api/estatisticas?deck=' + encodeURIComponent(id));
      for (const m of s.porMatchup) if (m.matchup_id) stats[m.matchup_id] = m;
    } catch { stats = {}; }
  }
  let filtro = '';
  $('#controles').innerHTML = `<input id="q" type="search" placeholder="Buscar matchup…" autocomplete="off" aria-label="Buscar matchup">
    <div class="fs" id="fs"><button class="f" data-p="" aria-pressed="true">Todos</button>${Object.entries(D.posturas).map(([k, [n, c]]) =>
      `<button class="f" data-p="${esc(k)}" style="--k:${esc(c)}" aria-pressed="false">${esc(n)}</button>`).join('')}</div>`;
  const nGrupo = (c) => c.reduce((s, [q]) => s + q, 0);
  const topoDeck = `
    <p class="up">Atualizado em ${esc(D.atualizado)}</p>
    <div class="bar">
      <a class="btn" href="#/imprimir/${esc(D.id)}">⬇ Side em PDF (A4)</a>
      ${eu.gerencia ? `<a class="btn sec" href="#/editar/${esc(D.id)}">Editar guia</a>` : ''}
      <span class="mt" style="flex-basis:100%;margin:0">Competitivo: imprima o PDF e não use o app durante o evento.</span>
    </div>
    <details class="sum"><summary>Sobre o deck</summary><p>${esc(D.resumo)}</p>
      <h3>Como vence</h3><ul>${D.planos.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <h3>Cartas-chave</h3><div class="ch">${D.chave.map(x => `<span>${esc(x)}</span>`).join('')}</div></details>
    <details class="sum"><summary>Lista do deck</summary><div class="bar"><button class="btn" id="exp" type="button">⬇ Exportar lista (.txt)</button></div><div class="dl">${Object.entries(D.lista).map(([g, c]) =>
      `<div><h3>${esc(g)} (${nGrupo(c)})</h3>${c.map(([q, n]) => `<div class="cr"><b>${q}</b> ${esc(n)}</div>`).join('')}</div>`).join('')}</div></details>`;
  const cor = (p) => D.posturas[p]?.[1] || '#666';
  const nomeP = (p) => D.posturas[p]?.[0] || p;
  const desenhar = () => {
    const s = ($('#q')?.value || '').trim().toLowerCase();
    const r = D.matchups.filter(m => (!filtro || m.postura === filtro) && m.nome.toLowerCase().includes(s));
    tela.innerHTML = (s || filtro ? '' : topoDeck) + (r.map(m => {
      const st = stats[m.id];
      return `<details class="mu" style="--k:${esc(cor(m.postura))}"${r.length === 1 ? ' open' : ''}>
        <summary><span class="n">${esc(m.nome)}</span>${st ? `<span class="rec" title="Seu histórico">${st.v}-${st.d}${st.e ? '-' + st.e : ''}</span>` : ''}<span class="t">${esc(nomeP(m.postura))}</span></summary>
        <div class="b"><div class="io"><div class="in"><b>Entram</b>${m.entram.map(esc).join('<br>') || '—'}</div>
        <div class="out"><b>Saem</b>${m.saem.map(menos).join('<br>') || '—'}</div></div>
        <ul>${m.dicas.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></details>`;
    }).join('') || '<p class="mt">Nenhum matchup encontrado.</p>');
  };
  $('#fs').onclick = (e) => {
    const b = e.target.closest('.f'); if (!b) return;
    filtro = b.dataset.p;
    for (const x of $('#fs').children) x.setAttribute('aria-pressed', String(x === b));
    desenhar();
  };
  $('#q').oninput = desenhar;
  desenhar();
  // Exporta a lista em texto (cartas em inglês): Main Deck e Sideboard.
  tela.onclick = (e) => {
    if (!e.target.closest('#exp')) return;
    const linhas = (c) => c.map(([q, n]) => q + ' ' + n);
    const main = Object.entries(D.lista).filter(([g]) => g !== 'Sideboard').flatMap(([, c]) => linhas(c));
    const side = linhas(D.lista.Sideboard || []);
    const txt = ['Main Deck', ...main, '', 'Sideboard', ...side, ''].join('\r\n');
    const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = D.nome.replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') + '.txt';
    document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };
}

// ---------------- Impressão (PDF A4, só entram e saem) ----------------
async function imprimir(id) {
  const D = await deck(id);
  topo('Side em PDF', '#/deck/' + id);
  const pes = (m) => Math.max(m.entram.length, m.saem.length, 1 + Math.floor(m.nome.length / 15)) + 0.6;
  const tot = D.matchups.reduce((s, m) => s + pes(m), 0);
  let acc = 0, corte = D.matchups.length;
  for (let i = 0; i < D.matchups.length; i++) { acc += pes(D.matchups[i]); if (acc >= tot / 2) { corte = acc - tot / 2 < pes(D.matchups[i]) / 2 ? i + 1 : i; break; } }
  const item = (x, sinal) => `<span>${(sinal ? menos(x) : esc(x)).replace(/ \/ /g, ' /<wbr> ')}</span>`;
  const linha = (m) => `<tr><td class="d">${esc(m.nome)}</td><td class="i">${m.entram.map(x => item(x)).join('<br>') || '—'}</td><td class="o">${m.saem.map(x => item(x, 1)).join('<br>') || '—'}</td></tr>`;
  const tab = (ms) => `<table><tr><th>Deck</th><th>Entram</th><th>Saem</th></tr>${ms.map(linha).join('')}</table>`;
  tela.innerHTML = `
    <div class="imp-bar"><button class="btn" id="pr">Imprimir / salvar PDF</button>
      <span class="mt" style="margin:0;align-self:center">Na janela de impressão, escolha A4 e "Salvar como PDF" se quiser o arquivo.</span></div>
    <div id="folha"><h1>${esc(D.nome)} · Guia de Sideboard</h1>
      <div class="cols">${tab(D.matchups.slice(0, corte))}${tab(D.matchups.slice(corte))}</div></div>`;
  // Reduz a letra até caber numa folha A4 (283 mm úteis de altura).
  const folha = $('#folha');
  const alturaMax = 283 * 96 / 25.4;
  folha.style.width = '196mm';
  for (let fs = 8.6; fs >= 5.8; fs -= 0.2) {
    folha.style.fontSize = fs + 'pt';
    if (folha.scrollHeight <= alturaMax) break;
  }
  folha.style.width = '';
  $('#pr').onclick = () => window.print();
}

// ---------------- Login ----------------
function formAuth(titulo, campos, botao, enviar, rodape = '') {
  topo(titulo);
  tela.innerHTML = `<form class="form" id="fm">${campos}<div id="er"></div>
    <div class="acoes"><button class="btn" type="submit">${botao}</button></div></form>${rodape}`;
  $('#fm').onsubmit = async (e) => {
    e.preventDefault();
    const dados = Object.fromEntries(new FormData(e.target));
    const b = e.target.querySelector('button[type=submit]'); b.disabled = true;
    try { await enviar(dados); }
    catch (err) { $('#er').innerHTML = `<div class="erros" role="alert">${err.erros.map(esc).join('<br>')}</div>`; }
    finally { b.disabled = false; }
  };
}
function entrar() {
  formAuth('Entrar', `
    <label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" required>
    <label for="senha">Senha</label><input id="senha" name="senha" type="password" autocomplete="current-password" required>`,
  'Entrar', async (d) => {
    eu = (await api('POST', '/api/entrar', d)).user;
    limparCache(); location.hash = '#/';
  }, '<p class="mt">Ainda não tem conta? <a href="#/cadastro">Pedir acesso</a>. Um admin precisa aprovar o cadastro.</p>');
}
function cadastro() {
  formAuth('Criar conta', `
    <label for="nome">Nome</label><input id="nome" name="nome" autocomplete="name" required>
    <label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" required>
    <label for="senha">Senha (mínimo 8 caracteres)</label><input id="senha" name="senha" type="password" autocomplete="new-password" minlength="8" required>`,
  'Pedir acesso', async (d) => {
    await api('POST', '/api/cadastro', d);
    tela.innerHTML = '<p class="mt">Pedido enviado! Assim que um admin aprovar, você já pode entrar com seu e-mail e senha.</p><div class="acoes"><a class="btn" href="#/entrar">Ir para o login</a></div>';
  }, '<p class="mt">Já tem conta? <a href="#/entrar">Entrar</a>.</p>');
}
// Reduz a foto no navegador (quadrado de 256 px, JPEG) para ela ficar leve no banco.
function reduzirFoto(arquivo) {
  return new Promise((ok, erro) => {
    const img = new Image(), url = URL.createObjectURL(arquivo);
    img.onload = () => {
      const t = 256, lado = Math.min(img.width, img.height), c = document.createElement('canvas');
      c.width = c.height = t;
      c.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, t, t);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro(Object.assign(new Error('Imagem inválida'), { erros: ['Não consegui ler essa imagem.'] })); };
    img.src = url;
  });
}
const CAMPOS_PERFIL = [['nick_mtgo', 'Nick Magic Online'], ['nick_arena', 'Nick Magic Arena'], ['nick_endstep', 'Nick End Step'], ['nick_melee', 'Nick Melee']];

async function conta() {
  if (!eu) { location.hash = '#/entrar'; return; }
  topo('Meu perfil');
  const p = await api('GET', '/api/perfil');
  let foto = p.foto;       // '' = sem foto
  let fotoMudou = false;
  tela.innerHTML = `<form class="form" id="fp">
    <p id="quem">${esc(eu.email)} · <b>${esc(eu.papel)}</b></p>
    <label for="nome">Nome</label><input id="nome" name="nome" maxlength="60" autocomplete="name" value="${esc(p.nome)}" required>
    <label>Foto</label>
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <span id="foto"></span>
      <div><input id="arq" type="file" accept="image/*" hidden>
        <button class="btn peq sec" type="button" id="esc">Escolher foto</button>
        <button class="btn peq sec" type="button" id="rm" hidden>Remover</button></div>
    </div>
    ${CAMPOS_PERFIL.map(([k, r]) => `<label for="${k}">${r}</label><input id="${k}" name="${k}" maxlength="60" autocomplete="off" value="${esc(p[k])}">`).join('')}
    <label for="equipe">Equipe que joga</label><input id="equipe" name="equipe" maxlength="60" autocomplete="off" value="${esc(p.equipe)}">
    <div id="er"></div>
    <div class="acoes"><button class="btn" type="submit">Salvar perfil</button></div></form>
    <form class="form" id="fs"><label for="atual">Senha atual</label><input id="atual" name="atual" type="password" autocomplete="current-password" required>
    <label for="nova">Nova senha</label><input id="nova" name="nova" type="password" autocomplete="new-password" minlength="8" required>
    <div id="er2"></div><div class="acoes"><button class="btn" type="submit">Trocar senha</button></div></form>
    `;
  const mostrar = () => { $('#foto').innerHTML = avatarHTML(eu.nome, foto, 96); $('#rm').hidden = !foto; };
  mostrar();
  $('#esc').onclick = () => $('#arq').click();
  $('#rm').onclick = () => { foto = ''; fotoMudou = true; mostrar(); };
  $('#arq').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { foto = await reduzirFoto(f); fotoMudou = true; mostrar(); }
    catch (err) { $('#er').innerHTML = `<div class="erros" role="alert">${err.erros.map(esc).join('<br>')}</div>`; }
  };
  const enviar = (form, caixa, fn) => (form.onsubmit = async (e) => {
    e.preventDefault();
    const b = form.querySelector('button[type=submit]'); b.disabled = true;
    try { await fn(Object.fromEntries(new FormData(form))); $(caixa).innerHTML = ''; }
    catch (err) { $(caixa).innerHTML = `<div class="erros" role="alert">${err.erros.map(esc).join('<br>')}</div>`; }
    finally { b.disabled = false; }
  });
  enviar($('#fp'), '#er', async (d) => {
    if (fotoMudou) d.foto = foto;
    const salvo = await api('PUT', '/api/perfil', d);
    fotoMudou = false; eu.foto = foto; eu.nome = salvo.nome; $('#nome').value = salvo.nome; mostrar(); renderBarra(); avisar('Perfil salvo.');
  });
  enviar($('#fs'), '#er2', async (d) => { await api('PUT', '/api/eu/senha', d); avisar('Senha alterada.'); $('#fs').reset(); });
}

// ---------------- Partidas ----------------
const TIPOS = { regular: 'Regular', competitivo: 'Competitivo', casual: 'Casual', online: 'Online', foguete: 'Torneio Foguete' };
const COR_RES = { V: 'var(--ok)', D: 'var(--red)', E: '#888' };
const dataBR = (d) => String(d).split('-').reverse().join('/');
const pct = (s) => (s.n ? Math.round(100 * s.v / s.n) : 0) + '%';

const EVENTOS_POR_PAGINA = 10;
let pagEventos = 1;

async function partidas() {
  if (!eu) { location.hash = '#/entrar'; return; }
  topo('Registro de partidas');
  const [todas, st, evs] = await Promise.all([api('GET', '/api/partidas'), api('GET', '/api/estatisticas'), api('GET', '/api/eventos')]);
  const ps = todas.filter(p => !p.evento_id);   // avulsas; as de evento aparecem dentro do evento
  const g = st.geral;
  tela.innerHTML = `
    <div class="hub" style="margin-top:4px">
      <a class="grande" href="#/evento/novo"><span class="ic" aria-hidden="true">🏆</span><b>Criar evento</b><span>Nome, rodadas e uma partida por rodada</span></a>
      <a class="grande" href="#/partida/nova"><span class="ic" aria-hidden="true">⚔️</span><b>Partida avulsa</b><span>Registrar uma partida solta</span></a>
    </div>
    <div class="st"><div><b>${g.n || 0}</b><span>partidas</span></div><div><b>${g.v || 0}</b><span>vitórias</span></div>
      <div><b>${g.d || 0}</b><span>derrotas</span></div><div><b>${pct(g)}</b><span>de vitórias</span></div></div>
    ${st.porDeck.length ? `<details class="sum" open><summary>Por deck</summary><table class="tb">
      <tr><th>Deck</th><th>V-D-E</th><th>%</th></tr>${st.porDeck.map(d => `<tr><td>${esc(d.nome || 'Sem deck')}</td><td>${d.v}-${d.d}-${d.e}</td><td>${pct(d)}</td></tr>`).join('')}</table>
      <p class="mt">O histórico contra cada oponente aparece no cartão do matchup, dentro do guia do deck.</p></details>` : ''}
    ${todas.length ? '<div class="bar"><a class="btn" href="#/estatisticas">📊 Minhas estatísticas</a><button class="btn sec" id="csv" type="button">⬇ Exportar tudo (.csv)</button></div>' : ''}
    ${evs.length ? '<h2 style="margin:16px 0 8px">Eventos</h2><div id="evl"></div>' : ''}
    ${ps.length ? '<h2 style="margin:16px 0 8px">Partidas avulsas</h2>' : ''}
    ${ps.map(p => `<a class="pt" href="#/partida/${p.id}" style="--k:${COR_RES[p.resultado]}">
      <span class="r" style="color:${COR_RES[p.resultado]}">${p.resultado}</span>
      <span><b>${esc(p.deck_nome || 'Sem deck')} × ${esc(p.oponente)}</b>
      <small>${esc(dataBR(p.data))} · ${esc(TIPOS[p.tipo])}${p.evento ? ' · ' + esc(p.evento) : ''} · ${p.games.map(x => x.res).join(' ')}</small></span></a>`).join('')
      || (evs.length ? '' : '<p class="mt">Nenhum evento nem partida registrados ainda.</p>')}`;
  const botao = $('#csv');
  if (botao) botao.onclick = () => explicarCSV(todas);

  // Eventos paginados (os mais recentes primeiro); a página escolhida é lembrada ao voltar de um evento.
  const caixa = $('#evl');
  if (caixa) {
    const paginas = Math.ceil(evs.length / EVENTOS_POR_PAGINA);
    const mostrar = () => {
      pagEventos = Math.min(Math.max(pagEventos, 1), paginas);
      const ini = (pagEventos - 1) * EVENTOS_POR_PAGINA;
      caixa.innerHTML = evs.slice(ini, ini + EVENTOS_POR_PAGINA).map(ev => `<a class="pt" href="#/evento/${ev.id}" style="--k:var(--red)">
        <span class="r" style="width:auto;min-width:44px">${ev.jogadas}/${ev.rodadas}</span>
        <span><b>${esc(ev.nome)}</b><small>${dataBR(ev.data)} · ${esc(ev.deck_nome || 'sem deck')} · ${ev.v}-${ev.d}-${ev.e}</small></span></a>`).join('')
        + (paginas > 1 ? `<nav class="pag" aria-label="Páginas de eventos">
          <button class="btn sec" data-pag="-1" type="button"${pagEventos === 1 ? ' disabled' : ''}>‹ Anterior</button>
          <span>Página ${pagEventos} de ${paginas}<small>${evs.length} eventos</small></span>
          <button class="btn sec" data-pag="1" type="button"${pagEventos === paginas ? ' disabled' : ''}>Próxima ›</button></nav>` : '');
    };
    caixa.onclick = (e) => {
      const b = e.target.closest('button[data-pag]'); if (!b || b.disabled) return;
      pagEventos += Number(b.dataset.pag);
      mostrar();
    };
    mostrar();
  }
}

// Janela com a explicação de como abrir o CSV; o download só começa ao confirmar.
function explicarCSV(todas) {
  const dlg = document.createElement('dialog');
  dlg.className = 'md';
  dlg.setAttribute('aria-labelledby', 'md_t');
  dlg.innerHTML = `<h2 id="md_t">Exportar partidas (.csv)</h2>
    <p>Baixa um arquivo só com as <b>suas</b> partidas (avulsas e de eventos), para abrir depois em uma planilha.</p>
    <h3>Como abrir</h3>
    <p>O arquivo usa <b>ponto e vírgula (;)</b> para separar as colunas e a codificação <b>UTF-8 com BOM</b>. Por isso o Excel em português abre direto, com os acentos corretos. Google Sheets e LibreOffice também abrem.</p>
    <p>Se algum campo ficar tudo na mesma coluna, escolha o ponto e vírgula como separador ao importar.</p>
    <h3>Textos protegidos</h3>
    <p>Se um texto (como o nome do oponente ou uma nota) começar com <b>=</b>, <b>+</b>, <b>-</b> ou <b>@</b>, o arquivo coloca um apóstrofo (') na frente. Assim a planilha não tenta tratar o texto como fórmula.</p>
    <div class="bar"><button class="btn" id="md_ok" type="button">⬇ Baixar</button><button class="btn sec" id="md_no" type="button">Cancelar</button></div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('#md_no').onclick = () => dlg.close();
  dlg.querySelector('#md_ok').onclick = () => { baixarCSV(todas); dlg.close(); };
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.showModal();
}

// Exporta todas as partidas do jogador em CSV (separador ";" e UTF-8 com BOM, que o Excel em português abre direto).
function baixarCSV(todas) {
  // Evita que a planilha trate texto como fórmula (= + - @).
  const cel = (v) => {
    let t = String(v ?? '').replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t]/.test(t)) t = "'" + t;
    return /[;"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  const cab = ['Data', 'Tipo', 'Evento', 'Rodada', 'Meu deck', 'Oponente', 'Resultado',
    'Game 1 início', 'Game 1', 'Game 2 início', 'Game 2', 'Game 3 início', 'Game 3', 'Notas'];
  const ini = { play: 'Play', draw: 'Draw' };
  const linhas = [...todas].sort((x, y) => x.data.localeCompare(y.data) || x.id - y.id).map(p => {
    const gs = [0, 1, 2].flatMap(i => { const g = p.games[i]; return g && g.res ? [ini[g.inicio] || '', g.res] : ['', '']; });
    return [dataBR(p.data), TIPOS[p.tipo] || p.tipo, p.evento, p.rodada ?? '', p.deck_nome || '', p.oponente, p.resultado, ...gs, p.notas];
  });
  const txt = '\ufeff' + [cab, ...linhas].map(l => l.map(cel).join(';')).join('\r\n') + '\r\n';
  const url = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'mulligans-partidas-' + hojeISO() + '.csv';
  document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

// ---------------- Estatísticas do jogador ----------------
async function estatisticas() {
  if (!eu) { location.hash = '#/entrar'; return; }
  topo('Minhas estatísticas', '#/partidas');
  const todas = await api('GET', '/api/partidas');
  const sem = semestreDe(hojeISO());
  tela.innerHTML = `
    <div class="fil">
      <div class="fl">
        <div><label for="de">Data inicial</label><input id="de" type="date" value="${sem.de}"></div>
        <div><label for="ate">Data final</label><input id="ate" type="date" value="${sem.ate}"></div>
        <button class="btn sec" id="sem" type="button">Semestre</button>
        <button class="btn sec" id="tudo" type="button">Tudo</button>
      </div>
      <div class="fdk"><label for="dk">Deck</label><select id="dk"><option value="">Todos os decks</option>${[...new Set(todas.map(nomeDoDeck))].sort((a, b) => a.localeCompare(b)).map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></div>
    </div>
    <div id="est"></div>`;
  const pc = (v, d) => (v + d ? Math.round(100 * v / (v + d)) : 0);
  const linha = (nome, o) => `<tr><td>${esc(nome)}</td><td>${o.n}</td><td>${o.v}-${o.d}-${o.e}</td><td>${pct(o)}</td></tr>`;
  const tabela = (cab, itens) => `<table class="tb"><tr><th>${cab}</th><th>Jogos</th><th>V-D-E</th><th>%</th></tr>${itens.join('')}</table>`;
  const barra = (rot, v, d) => {
    const n = v + d, p = pc(v, d);
    return `<div class="hr"><span class="hl">${rot}</span>
      <span class="ht" role="img" aria-label="${esc(rot)}: ${p}% de vitórias em ${n} games"><i style="width:${p}%;background:${p >= 50 ? 'var(--ok)' : 'var(--red)'}"></i><u></u></span>
      <span class="hv"><b>${n ? p + '%' : '—'}</b><small>${v}V ${d}D</small></span></div>`;
  };
  const desenhar = () => {
    const s = calcularEstatisticas(todas, $('#de').value, $('#ate').value, $('#dk').value);
    const g = s.geral;
    if (!g.n) { $('#est').innerHTML = '<p class="mt">Nenhuma partida com esses filtros.</p>'; return; }
    const maxMes = Math.max(...s.porMes.map(m => m.n), 1);
    const seq = s.sequencia;
    const mus = s.porMatchup.filter(m => m.n >= 3);
    $('#est').innerHTML = `
      <div class="st"><div><b>${g.n}</b><span>partidas</span></div><div><b>${g.v}</b><span>vitórias</span></div>
        <div><b>${g.d}</b><span>derrotas</span></div><div><b>${pct(g)}</b><span>de vitórias</span></div></div>
      <div class="st"><div><b>${s.games.v}-${s.games.d}</b><span>games (V-D)</span></div><div><b>${pc(s.games.v, s.games.d)}%</b><span>games ganhos</span></div>
        <div><b>${seq.atual && seq.sinal ? seq.atual + seq.sinal : '—'}</b><span>sequência atual</span></div><div><b>${seq.melhorVitorias}</b><span>melhor sequência de vitórias</span></div></div>
      <h2 class="eh">Últimas ${s.ultimas.length} partidas</h2>
      <div class="ul" role="img" aria-label="Últimas partidas: ${s.ultimas.join(' ')}">${s.ultimas.map(r => `<span style="background:${COR_RES[r]}">${r}</span>`).join('')}</div>
      <h2 class="eh">Partidas por mês</h2>
      <div class="gmes" role="img" aria-label="Partidas por mês, vitórias e derrotas">${s.porMes.map(m => `<div class="gc">
        <small>${m.n ? pct(m) : ''}</small>
        <div class="gw"><div class="gb" style="height:${Math.round(100 * m.n / maxMes)}%">${m.n ? `<i style="flex:${m.v};background:var(--ok)"></i><i style="flex:${m.e};background:#888"></i><i style="flex:${m.d};background:var(--red)"></i>` : ''}</div></div>
        <span>${esc(m.rotulo)}</span><small>${m.n || ''}</small></div>`).join('')}</div>
      <p class="mt"><span class="lgd" style="background:var(--ok)"></span>vitórias <span class="lgd" style="background:var(--red)"></span>derrotas <span class="lgd" style="background:#888"></span>empates. O número no topo é o % de vitórias; embaixo, o total de partidas.</p>
      <h2 class="eh">% de games ganhos</h2>
      <div class="hbs">${barra('Play', s.playDraw.play.v, s.playDraw.play.d)}${barra('Draw', s.playDraw.draw.v, s.playDraw.draw.d)}
        ${barra('Game 1', s.g1.v, s.g1.d)}${barra('Pós-side (G2 e G3)', s.pos.v, s.pos.d)}</div>
      <p class="mt">A linha branca marca 50%. Se o seu pós-side rende menos que o Game 1, vale revisar o plano de side.</p>
      <h2 class="eh">Por deck</h2>${tabela('Deck', s.porDeck.map(d => linha(d.nome, d)))}
      <h2 class="eh">Por matchup</h2>${mus.length ? tabela('Oponente', mus.map(m => linha(m.nome, m))) + '<p class="mt">Só oponentes com 3 partidas ou mais.</p>' : '<p class="mt">Ainda não há oponentes com 3 partidas ou mais nesse período.</p>'}
      <h2 class="eh">Por tipo de partida</h2>${tabela('Tipo', s.porTipo.map(t => linha(TIPOS[t.nome] || t.nome, t)))}`;
  };
  $('#de').onchange = $('#ate').onchange = $('#dk').onchange = desenhar;
  $('#sem').onclick = () => { const x = semestreDe(hojeISO()); $('#de').value = x.de; $('#ate').value = x.ate; desenhar(); };
  $('#tudo').onclick = () => { $('#de').value = ''; $('#ate').value = ''; $('#dk').value = ''; desenhar(); };
  desenhar();
}

async function editarPartida(pid, ctx = null) {
  if (!eu) { location.hash = '#/entrar'; return; }
  const nova = pid === 'nova';
  const volta = ctx ? '#/evento/' + ctx.evento.id : '#/partidas';
  topo(ctx ? `Rodada ${ctx.rodada}` : nova ? 'Partida avulsa' : 'Editar partida', volta);
  const [ds, nomes] = await Promise.all([decks(), api('GET', '/api/nomes-decks')]);
  let p = { data: hojeISO(), tipo: 'regular', evento: '', meu_deck: '', deck_id: '', matchup_id: null, oponente: '', games: [{ inicio: 'play', res: null }, { inicio: 'draw', res: null }, { inicio: 'play', res: null }], notas: '' };
  if (!nova) {
    const achada = (await api('GET', '/api/partidas')).find(x => x.id === Number(pid));
    if (!achada) throw new Error('Partida não encontrada.');
    p = { ...achada, games: [...achada.games, ...Array(3).fill(null).map(() => ({ inicio: 'play', res: null }))].slice(0, 3) };
  }
  // A mesma lista (todos os decks conhecidos) serve para o meu deck e para o do oponente; 'Outro' abre um campo de texto.
  const meuNome = p.deck_id ? (ds.find(d => d.id === p.deck_id)?.nome || '') : p.meu_deck;
  const fixo = ctx && (ctx.evento.deck_id || ctx.evento.meu_deck) ? ctx.evento : null; // deck definido no evento: não muda por rodada
  const lista = [...new Set([...nomes, ...ds.map(d => d.nome), meuNome, p.oponente].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en'));
  const opcoesDeck = (sel, filtro = '') => `<option value="">Selecione…</option>${lista.filter(n => n.toLowerCase().includes(filtro.toLowerCase())).map(n => `<option value="${esc(n)}"${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('')}<option value="__outro">Outro (digitar)…</option>`;
  tela.innerHTML = `<form class="form" id="fm">
    ${ctx ? `<p style="margin:0 0 4px"><b>${esc(ctx.evento.nome)}</b><br><span class="mt" style="margin:0">Rodada ${ctx.rodada} de ${ctx.evento.rodadas} · ${dataBR(ctx.evento.data)}</span></p>
    <input type="hidden" name="data" value="${esc(ctx.evento.data)}"><input type="hidden" name="evento" value="${esc(ctx.evento.nome)}">
    <label for="tipo">Tipo</label><select id="tipo" name="tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}"${p.tipo === k ? ' selected' : ''}>${v}</option>`).join('')}</select>` : `<div class="lin"><div><label for="data">Data</label><input id="data" name="data" type="date" value="${esc(p.data)}" required></div>
      <div><label for="tipo">Tipo</label><select id="tipo" name="tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}"${p.tipo === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div></div>
    <label for="evento">Evento ou local (opcional)</label><input id="evento" name="evento" value="${esc(p.evento)}" placeholder="Ex.: Liga da loja">`}
    ${fixo ? `<label>Meu deck</label><div style="font-size:16px"><b>${esc(fixo.deck_nome)}</b> <span class="mt" style="margin:0">· definido no evento</span></div>`
      : `<label for="meu_sel">Meu deck</label><input id="meu_f" type="search" autocomplete="off" placeholder="Filtrar pelo nome do deck…" aria-label="Filtrar meu deck" style="margin-bottom:6px"><select id="meu_sel">${opcoesDeck(meuNome)}</select>
    <input id="meu_txt" maxlength="60" autocomplete="off" placeholder="Nome do seu deck" style="margin-top:6px" hidden>`}
    <label for="op_sel">Deck do oponente</label><input id="op_f" type="search" autocomplete="off" placeholder="Filtrar pelo nome do deck…" aria-label="Filtrar deck do oponente" style="margin-bottom:6px"><select id="op_sel">${opcoesDeck(p.oponente)}</select>
    <input id="op_txt" maxlength="60" autocomplete="off" placeholder="Nome do deck do oponente" style="margin-top:6px" hidden>
    <label>Games</label>
    ${p.games.map((g, i) => `<div class="gm" data-i="${i}"><b>G${i + 1}</b>
      <div class="seg" data-k="inicio"><button type="button" data-v="play" aria-pressed="${g.inicio === 'play'}">Play</button><button type="button" data-v="draw" aria-pressed="${g.inicio === 'draw'}">Draw</button></div>
      <div class="seg" data-k="res">${['V', 'D', 'E'].map(r => `<button type="button" data-v="${r}" aria-pressed="${g.res === r}">${r}</button>`).join('')}</div></div>`).join('')}
    <p class="mt">V = vitória, D = derrota, E = empate. Deixe o G3 em branco se não houve.</p>
    <label for="notas">Notas (opcional)</label><textarea id="notas" name="notas">${esc(p.notas)}</textarea>
    <div id="er"></div>
    <div class="acoes"><button class="btn" type="submit">Salvar</button>${nova ? '' : '<button class="btn sec" type="button" id="del">Excluir</button>'}</div></form>`;
  const games = p.games.map(g => ({ ...g }));
  tela.querySelectorAll('.gm').forEach(el => el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const seg = b.parentElement, k = seg.dataset.k, i = Number(el.dataset.i);
    const ativo = b.getAttribute('aria-pressed') === 'true' && k === 'res';
    games[i][k] = ativo ? null : b.dataset.v;
    for (const x of seg.children) x.setAttribute('aria-pressed', String(!ativo && x === b));
  }));
  const alternar = (sel, txt) => { $(txt).hidden = $(sel).value !== '__outro'; if (!$(txt).hidden) $(txt).focus(); };
  if (!fixo) $('#meu_sel').onchange = () => alternar('#meu_sel', '#meu_txt');
  $('#op_sel').onchange = () => alternar('#op_sel', '#op_txt');
  // Filtro por texto: recria as opções só com os decks que contêm o texto e já seleciona o primeiro resultado.
  const filtrar = (campo, sel, txt) => {
    $(campo).oninput = () => {
      const f = $(campo).value.trim(), atual = $(sel).value;
      $(sel).innerHTML = opcoesDeck(atual, f);
      if (f && $(sel).value !== atual) $(sel).selectedIndex = $(sel).options.length > 2 ? 1 : 0;
      $(txt).hidden = $(sel).value !== '__outro';
    };
  };
  if (!fixo) filtrar('#meu_f', '#meu_sel', '#meu_txt');
  filtrar('#op_f', '#op_sel', '#op_txt');
  const valor = (sel, txt) => ($(sel).value === '__outro' ? $(txt).value : $(sel).value).trim();
  $('#fm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const meu = fixo ? fixo.deck_nome : valor('#meu_sel', '#meu_txt'), op = valor('#op_sel', '#op_txt');
    // Se o meu deck tem guia, o adversário que existe nesse guia fica ligado ao matchup (histórico no guia).
    const dk = fixo ? ds.find(d => d.id === fixo.deck_id) : ds.find(d => d.nome.toLowerCase() === meu.toLowerCase());
    const mu = dk && (await deck(dk.id)).matchups.find(m => m.nome.toLowerCase() === op.toLowerCase());
    const corpo = { ...f, deck_id: dk ? dk.id : '', meu_deck: dk ? '' : meu, matchup_id: mu ? mu.id : null, oponente: mu ? '' : op,
      games: games.filter(g => g.res), ...(ctx ? { evento_id: ctx.evento.id, rodada: ctx.rodada } : {}) };
    try {
      await api(nova ? 'POST' : 'PUT', nova ? '/api/partidas' : '/api/partidas/' + pid, corpo);
      avisar('Partida salva.'); location.hash = volta;
    } catch (err) { $('#er').innerHTML = caixaErros(err.erros); }
  };
  if (!nova) $('#del').onclick = async () => {
    if ($('#del').dataset.conf !== '1') { $('#del').dataset.conf = '1'; $('#del').textContent = 'Confirmar exclusão'; return; }
    await api('DELETE', '/api/partidas/' + pid); avisar('Partida excluída.'); location.hash = volta;
  };
}

// ---------------- Jogadores (só leitura) ----------------
async function jogadores() {
  if (!eu) { location.hash = '#/entrar'; return; }
  topo('Jogadores');
  const js = await api('GET', '/api/jogadores');
  tela.innerHTML = js.map(j => `<div class="pt jg" style="--k:var(--red)">
    <a class="jl" href="#/jogador/${j.id}">${avatarHTML(j.nome, j.foto, 48)}<span><b>${esc(j.nome)}</b>${j.id === eu.id ? '<small>Você</small>' : ''}</span></a>
    ${pode('admin') ? `<a class="btn sec peq" href="#/conceder/${j.id}">🏅 Conceder</a>` : ''}
    ${pode('admin') && j.id !== eu.id && (eu.gerencia || j.papel !== 'admin') ? `<button class="btn sec peq" data-senha="${j.id}" type="button">🔑 Senha</button>` : ''}
    ${selos(j.conquistas, 6)}</div>`).join('') || '<p class="mt">Nenhum jogador ainda.</p>';
  tela.onclick = (e) => {
    const b = e.target.closest('button[data-senha]'); if (!b) return;
    senhaJogador(js.find(x => x.id === Number(b.dataset.senha)));
  };
}
// Janela para o admin cadastrar uma senha nova para um jogador (a pessoa perde as sessões abertas e entra com a nova).
function senhaJogador(j) {
  const dlg = document.createElement('dialog');
  dlg.className = 'md';
  dlg.setAttribute('aria-labelledby', 'sn_t');
  dlg.innerHTML = `<h2 id="sn_t">Nova senha</h2>
    <p>Defina uma senha nova para <b>${esc(j.nome)}</b>. Ela vale na hora e as sessões abertas dele são encerradas.</p>
    <p>Passe a senha ao jogador por um canal seguro e peça para trocar no próprio perfil.</p>
    <label for="sn_v">Senha nova (mínimo 8 caracteres)</label>
    <input id="sn_v" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" minlength="8" maxlength="72" style="width:100%;min-height:44px;font-size:16px;box-sizing:border-box">
    <p id="sn_e" class="mt" role="alert" style="color:var(--red)"></p>
    <div class="bar"><button class="btn" id="sn_ok" type="button">Salvar senha</button><button class="btn sec" id="sn_gera" type="button">Gerar</button><button class="btn sec" id="sn_no" type="button">Cancelar</button></div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('#sn_no').onclick = () => dlg.close();
  dlg.querySelector('#sn_gera').onclick = () => {
    const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(12));
    dlg.querySelector('#sn_v').value = [...b].map(x => letras[x % letras.length]).join('');
  };
  dlg.querySelector('#sn_ok').onclick = async (e) => {
    const campo = dlg.querySelector('#sn_v');
    if (campo.value.length < 8) { dlg.querySelector('#sn_e').textContent = 'A senha precisa ter pelo menos 8 caracteres.'; return; }
    e.target.disabled = true;
    try { await api('POST', `/api/usuarios/${j.id}/senha`, { senha: campo.value }); avisar('Senha alterada. Passe a nova senha ao jogador.'); dlg.close(); }
    catch (err) { dlg.querySelector('#sn_e').textContent = err.erros[0]; e.target.disabled = false; }
  };
  dlg.showModal();
  dlg.querySelector('#sn_v').focus();
}

async function verJogador(id) {
  if (!eu) { location.hash = '#/entrar'; return; }
  const [j, cq] = await Promise.all([api('GET', '/api/jogadores/' + id), api('GET', `/api/jogadores/${id}/conquistas`)]);
  topo('Jogador', '#/jogadores');
  const campos = [...CAMPOS_PERFIL, ['equipe', 'Equipe que joga']].filter(([k]) => j[k]);
  tela.innerHTML = `<div class="form" style="text-align:center">${avatarHTML(j.nome, j.foto, 120)}
    <h2 style="margin:12px 0 0">${esc(j.nome)}</h2></div>
    ${campos.length ? `<div class="form">${campos.map(([k, r]) => `<label>${r}</label><div style="font-size:16px">${esc(j[k])}</div>`).join('')}</div>`
      : '<p class="mt">Este jogador ainda não preencheu o perfil.</p>'}
    ${conquistadas(cq) || '<h2>Conquistas</h2><p class="mt">Nenhuma conquista ainda.</p>'}
    <div class="bar" style="margin-top:12px">${j.id === eu.id ? '<a class="btn sec" href="#/conquistas">Ver o que falta conquistar</a>' : ''}
      ${pode('admin') ? `<a class="btn" href="#/conceder/${j.id}">🏅 Conceder conquista</a>` : ''}
      ${j.id === eu.id ? '<a class="btn" href="#/conta">Editar meu perfil</a>' : ''}</div>`;
}

// ---------------- Conquistas ----------------
// Fileira de selos pequenos (com o nome ao tocar/passar o mouse). `max` limita e mostra "+N".
function selos(lista, max) {
  if (!lista?.length) return '';
  const vis = lista.slice(0, max);
  return `<div class="selos">${vis.map(c => `<span role="img" aria-label="${esc(c.nome)}" title="${esc(c.nome)}">${icone(c.icone, c.nivel, c.rotulo, 34)}</span>`).join('')}${lista.length > max ? `<span class="mais">+${lista.length - max}</span>` : ''}</div>`;
}
// "3 jogadores já têm" (só o número, sem nomes).
const quantos = (n) => (n ? `${n} jogador${n === 1 ? '' : 'es'} já ${n === 1 ? 'tem' : 'têm'}` : 'Ninguém tem ainda');
function cartaoAuto(a, contagem = {}) {
  const pct = a.meta ? Math.min(100, Math.round(a.atual / a.meta * 100)) : 100;
  const maximo = a.ganha && !a.proximo;
  const prog = maximo ? '<small class="okc">Nível máximo</small>'
    : `<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${a.meta}" aria-valuenow="${Math.min(a.atual, a.meta)}"><i style="width:${pct}%"></i></div>
       <small>${a.proximo ? esc(a.proximo) + ': ' : ''}${a.atual}/${a.meta}</small>`;
  return `<div class="cq${a.ganha ? '' : ' off'}">${icone(a.icone, a.nivel, a.rotulo, 56)}
    <div><b>${esc(a.nome)}</b>${a.deck ? ` <span class="tag">${esc(a.deck)}</span>` : ''}<p>${esc(a.desc)}</p>${prog}<small>${quantos(contagem[a.codigo])}</small></div></div>`;
}
function cartaoConcedida(x, contagem = {}) {
  return `<div class="cq">${icone(x.icone, x.nivel, x.rotulo, 56)}
    <div><b>${esc(x.nome)}</b><p>${esc(x.desc)}</p><small>${esc(dataBR(x.data))}${x.obs ? ' · ' + esc(x.obs) : ''}</small><small>${quantos(contagem[x.codigo])}</small></div></div>`;
}
// Só o que o jogador já tem: as concedidas e as automáticas já conquistadas (texto vazio se não tem nenhuma).
function conquistadas(c) {
  const ganhas = c.automaticas.filter(a => a.ganha);
  return (c.concedidas.length ? `<h2>Concedidas</h2>${c.concedidas.map(x => cartaoConcedida(x, c.contagem)).join('')}` : '')
    + (ganhas.length ? `<h2>Conquistadas</h2>${ganhas.map(a => cartaoAuto(a, c.contagem)).join('')}` : '');
}
async function conquistas(id) {
  const c = await api('GET', `/api/jogadores/${id}/conquistas`);
  const meu = c.jogador.id === eu.id;
  topo(meu ? 'Conquistas' : 'Conquistas', meu ? '#/' : '#/jogadores');
  const ganhas = c.automaticas.filter(a => a.ganha);   // só para contar no resumo
  const faltam = c.automaticas.filter(a => !a.ganha);
  const especiais = c.especiais.filter(m => !m.vezes);   // as concedidas que o jogador ainda não tem
  tela.innerHTML = `<p class="mt" style="margin:0 2px 10px"><b>${esc(c.jogador.nome)}</b> · ${c.concedidas.length + ganhas.length} conquista${c.concedidas.length + ganhas.length === 1 ? '' : 's'}</p>
    ${conquistadas(c)}
    <h2>Para conquistar</h2>${faltam.map(a => cartaoAuto(a, c.contagem)).join('') || '<p class="mt">Você já tem todas as conquistas automáticas. 🔥</p>'}
    ${especiais.length ? `<h2>Conquistas especiais</h2><p class="mt" style="margin:0 2px 10px">${esc(c.obsRegistro)}</p>${especiais.map(m => `<div class="cq off">${icone(m.icone, m.nivel, m.rotulo, 56)}
      <div><b>${esc(m.nome)}</b><p><b>Como obter:</b> ${esc(m.como)}${m.link ? ` <a href="${esc(m.link.href)}" download>${esc(m.link.texto)}</a>` : ''}</p><small>${quantos(c.contagem[m.codigo])}</small></div></div>`).join('')}` : ''}
    ${meu ? '' : '<p class="mt">As conquistas automáticas vêm das partidas registradas pelo jogador.</p>'}`;
}

// Conceder (ou remover) conquistas que não são automáticas: só admin.
async function conceder(id) {
  if (!pode('admin')) { location.hash = '#/'; return; }
  const [cat, c] = await Promise.all([api('GET', '/api/conquistas/manuais'), api('GET', `/api/jogadores/${id}/conquistas`)]);
  topo('Conceder conquista', '#/jogadores');
  tela.innerHTML = `<form class="form" id="fm"><p style="margin:0"><b>${esc(c.jogador.nome)}</b></p>
    <label for="cod">Conquista</label><select id="cod" name="codigo" required>${cat.map(m => `<option value="${esc(m.codigo)}">${esc(m.nome)}</option>`).join('')}</select>
    <div class="lin"><div><label for="dt">Data</label><input id="dt" name="data" type="date" value="${hojeISO()}" required></div>
    <div><label for="obs">Observação (opcional)</label><input id="obs" name="obs" maxlength="80" placeholder="Ex.: etapa de Pelotas" autocomplete="off"></div></div>
    <div id="er"></div><div class="acoes"><button class="btn" type="submit">Conceder</button></div></form>
    <h2>Já concedidas</h2>
    ${c.concedidas.map(x => `<div class="cq">${icone(x.icone, x.nivel, x.rotulo, 48)}<div><b>${esc(x.nome)}</b><small>${esc(dataBR(x.data))}${x.obs ? ' · ' + esc(x.obs) : ''}</small></div>
      <button type="button" class="btn sec peq" data-rm="${x.id}">Remover</button></div>`).join('') || '<p class="mt">Este jogador ainda não tem conquistas concedidas.</p>'}`;
  $('#fm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await api('POST', `/api/jogadores/${id}/conquistas`, f); avisar('Conquista concedida.'); await conceder(id); }
    catch (err) { $('#er').innerHTML = caixaErros(err.erros); }
  };
  tela.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
    if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Confirmar remoção'; return; }
    try { await api('DELETE', `/api/jogadores/${id}/conquistas/${b.dataset.rm}`); avisar('Conquista removida.'); await conceder(id); }
    catch (err) { avisar(err.message); }
  });
}

// ---------------- Eventos ----------------
// Seletor de deck: decks com guia e nomes já usados, mais "Outro (digitar)". valor() devolve { deck_id, meu_deck }.
async function seletorDeck(id, rotulo, atual = '') {
  const [ds, nomes] = await Promise.all([decks(), api('GET', '/api/nomes-decks')]);
  const lista = [...new Set([...nomes, ...ds.map(d => d.nome), atual].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en'));
  const txt = $.bind(null, '#' + id + '_txt'), sel = $.bind(null, '#' + id + '_sel');
  return {
    html: `<label for="${id}_sel">${rotulo}</label><select id="${id}_sel" required><option value="">Selecione…</option>${lista.map(n => `<option value="${esc(n)}"${n === atual ? ' selected' : ''}>${esc(n)}</option>`).join('')}<option value="__outro">Outro (digitar)…</option></select>
      <input id="${id}_txt" maxlength="60" autocomplete="off" placeholder="Nome do deck" style="margin-top:6px" hidden>`,
    ligar() { sel().onchange = () => { txt().hidden = sel().value !== '__outro'; if (!txt().hidden) txt().focus(); }; },
    valor() {
      const nome = (sel().value === '__outro' ? txt().value : sel().value).trim();
      const dk = ds.find(d => d.nome.toLowerCase() === nome.toLowerCase());
      return { deck_id: dk ? dk.id : '', meu_deck: dk ? '' : nome };
    },
  };
}

async function novoEvento() {
  if (!eu) { location.hash = '#/entrar'; return; }
  topo('Novo evento', '#/partidas');
  const sd = await seletorDeck('dk', 'Seu deck no evento');
  tela.innerHTML = `<form class="form" id="fm">
    <label for="nome">Nome do evento</label><input id="nome" name="nome" maxlength="80" placeholder="Ex.: Liga da loja" autocomplete="off" required>
    <div class="lin"><div><label for="data">Data do evento</label><input id="data" name="data" type="date" value="${hojeISO()}" required></div>
      <div><label for="rodadas">Quantidade de rodadas</label><input id="rodadas" name="rodadas" type="number" inputmode="numeric" min="1" max="30" placeholder="Ex.: 4" required></div></div>
    ${sd.html}
    <p class="mt">Você joga o evento inteiro com esse deck, então ele vale para todas as rodadas. A data e o deck podem ser mudados depois. Depois de criar, você registra uma partida por rodada.</p>
    <div id="er"></div><div class="acoes"><button class="btn" type="submit">Criar evento</button></div></form>`;
  sd.ligar();
  $('#fm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { const r = await api('POST', '/api/eventos', { nome: f.nome, rodadas: Number(f.rodadas), data: f.data, ...sd.valor() }); location.hash = '#/evento/' + r.id; }
    catch (err) { $('#er').innerHTML = caixaErros(err.erros); }
  };
}

async function verEvento(id) {
  if (!eu) { location.hash = '#/entrar'; return; }
  const ev = await api('GET', '/api/eventos/' + id);
  topo(ev.nome, '#/partidas');
  const sd = await seletorDeck('dk', 'Deck do evento', ev.deck_nome || '');
  const porRodada = Object.fromEntries(ev.partidas.map(p => [p.rodada, p]));
  tela.innerHTML = `<p class="mt" style="margin:0 0 10px">${dataBR(ev.data)} · <b>${esc(ev.deck_nome || 'sem deck definido')}</b> · ${ev.jogadas} de ${ev.rodadas} rodadas registradas</p>
    ${ev.deck_nome ? '' : '<p class="mt" style="margin:0 0 10px;color:var(--fire)">Este evento ainda não tem deck. Escolha em "Editar evento".</p>'}
    <div class="st"><div><b>${ev.v}</b><span>vitórias</span></div><div><b>${ev.d}</b><span>derrotas</span></div>
      <div><b>${ev.e}</b><span>empates</span></div><div><b>${pct({ n: ev.jogadas, v: ev.v })}</b><span>de vitórias</span></div></div>
    ${Array.from({ length: ev.rodadas }, (_, i) => {
      const n = i + 1, p = porRodada[n];
      return p ? `<a class="pt" href="#/evento/${ev.id}/rodada/${n}" style="--k:${COR_RES[p.resultado]}"><span class="r" style="color:${COR_RES[p.resultado]}">${p.resultado}</span>
        <span><b>R${n} · ${esc(p.deck_nome || 'Sem deck')} × ${esc(p.oponente)}</b><small>${p.games.map(x => x.res).join(' ')}</small></span></a>`
        : `<a class="pt" href="#/evento/${ev.id}/rodada/${n}" style="--k:var(--ln)"><span class="r" style="color:var(--mut)">${n}</span>
        <span><b>Rodada ${n}</b><small>Toque para registrar a partida</small></span></a>`;
    }).join('')}
    <details class="sum"${ev.deck_nome ? '' : ' open'}><summary>Editar evento</summary><form id="fe">
      <label for="nome">Nome</label><input id="nome" name="nome" maxlength="80" value="${esc(ev.nome)}" required>
      <div class="lin"><div><label for="data">Data</label><input id="data" name="data" type="date" value="${esc(ev.data)}" required></div>
      <div><label for="rodadas">Rodadas</label><input id="rodadas" name="rodadas" type="number" inputmode="numeric" min="1" max="30" value="${ev.rodadas}" required></div></div>
      ${sd.html}
      <p class="mt">Mudar a data ou o deck vale para todas as rodadas do evento.</p>
      <div id="er"></div><div class="acoes" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" type="submit">Salvar</button>
      <button class="btn sec" type="button" id="del">Excluir evento</button></div></form></details>`;
  sd.ligar();
  $('#fe').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await api('PUT', '/api/eventos/' + id, { nome: f.nome, rodadas: Number(f.rodadas), data: f.data, ...sd.valor() }); avisar('Evento salvo.'); rotear(); }
    catch (err) { $('#er').innerHTML = caixaErros(err.erros); }
  };
  $('#del').onclick = async () => {
    if ($('#del').dataset.conf !== '1') { $('#del').dataset.conf = '1'; $('#del').textContent = 'Confirmar: apagar evento e suas partidas'; return; }
    await api('DELETE', '/api/eventos/' + id); avisar('Evento excluído.'); location.hash = '#/partidas';
  };
}

async function rodadaEvento(eid, n) {
  if (!eu) { location.hash = '#/entrar'; return; }
  const ev = await api('GET', '/api/eventos/' + eid);
  const rodada = Number(n);
  if (rodada < 1 || rodada > ev.rodadas) throw new Error('Essa rodada não existe neste evento.');
  const existente = ev.partidas.find(p => p.rodada === rodada);
  return editarPartida(existente ? String(existente.id) : 'nova', { evento: ev, rodada });
}

// ---------------- Editor de guias ----------------
const listaTexto = (lista) => Object.entries(lista || {}).map(([g, cs]) => `# ${g}\n` + cs.map(([q, n]) => `${q} ${n}`).join('\n')).join('\n\n');
function textoLista(t) {
  const lista = {}; let g = 'Main';
  for (const l of linhas(t)) {
    if (l.startsWith('#')) { g = l.replace(/^#+/, '').trim() || 'Main'; lista[g] ||= []; continue; }
    const m = /^(\d+)x?\s+(.+)$/.exec(l);
    (lista[g] ||= []).push(m ? [Number(m[1]), m[2].trim()] : [0, l]);
  }
  for (const k of Object.keys(lista)) if (!lista[k].length) delete lista[k];
  return lista;
}

async function editarDeck(id) {
  if (!eu?.gerencia) { location.hash = eu ? '#/' : '#/entrar'; return; }   // editar guias e decks: só o dono
  const novo = id === 'novo';
  const D = novo
    ? { nome: '', formato: 'Pauper', cores: '', cor: '#e3262b', resumo: '', planos: [], chave: [], posturas: { A: ['Agressor', '#e4002b'], K: ['Controle', '#1f6fd1'] }, lista: { Criaturas: [], Mágicas: [], Terrenos: [], Sideboard: [] }, lista_fonte: '', fonte: '', matchups: [] }
    : await deck(id);
  topo(novo ? 'Novo deck' : 'Editar ' + D.nome, novo ? '#/guias' : '#/deck/' + id);
  const linhaPostura = (k = '', n = '', c = '#888888') => `<div class="pst"><input value="${esc(k)}" maxlength="1" aria-label="Letra" placeholder="A"><input value="${esc(n)}" aria-label="Nome da postura" placeholder="Nome"><input type="color" value="${esc(c)}" aria-label="Cor"><button type="button" class="btn sec peq" aria-label="Remover">×</button></div>`;
  tela.innerHTML = `<form class="form" id="fm">
    <div class="lin"><div><label for="nome">Nome do deck</label><input id="nome" value="${esc(D.nome)}" required></div>
      <div><label for="cor">Cor do cartão</label><input id="cor" type="color" value="${esc(D.cor)}" style="height:46px"></div></div>
    <div class="lin"><div><label for="formato">Formato</label><input id="formato" value="${esc(D.formato)}"></div>
      <div><label for="cores">Cores</label><input id="cores" value="${esc(D.cores)}" placeholder="Ex.: Golgari"></div></div>
    <label for="resumo">Sobre o deck</label><textarea id="resumo">${esc(D.resumo)}</textarea>
    <label for="planos">Como vence (uma por linha)</label><textarea id="planos">${esc(D.planos.join('\n'))}</textarea>
    <label for="chave">Cartas-chave (uma por linha)</label><textarea id="chave">${esc(D.chave.join('\n'))}</textarea>
    <label for="lista">Lista do deck — grupos com "# Nome" e cartas como "4 Nome". O grupo do side precisa se chamar "# Sideboard".</label>
    <textarea id="lista" style="min-height:260px;font-family:ui-monospace,monospace;font-size:14px">${esc(listaTexto(D.lista))}</textarea>
    <label>Posturas (letra, nome e cor)</label><div id="pst">${Object.entries(D.posturas).map(([k, [n, c]]) => linhaPostura(k, n, c)).join('')}</div>
    <button type="button" class="btn sec peq" id="addp">+ Postura</button>
    <div id="er"></div>
    <div class="acoes"><button class="btn" type="submit">Salvar deck</button>${!novo && eu.gerencia ? '<button type="button" class="btn sec" id="del">Excluir deck</button>' : ''}</div>
  </form>
  ${novo ? '' : `<h2>Matchups</h2><div class="bar"><a class="btn" href="#/editar/${esc(id)}/mu/novo">+ Novo matchup</a></div>
    <div id="mus">${D.matchups.map((m, i) => `<div class="mul" style="--k:${esc(D.posturas[m.postura]?.[1] || '#666')}" data-id="${m.id}">
      <span>${esc(m.nome)}</span>
      <button type="button" class="btn sec peq" data-mv="-1" aria-label="Subir"${i ? '' : ' disabled'}>↑</button>
      <button type="button" class="btn sec peq" data-mv="1" aria-label="Descer"${i < D.matchups.length - 1 ? '' : ' disabled'}>↓</button>
      <a class="btn peq" href="#/editar/${esc(id)}/mu/${m.id}">Editar</a></div>`).join('')}</div>`}`;
  $('#addp').onclick = () => $('#pst').insertAdjacentHTML('beforeend', linhaPostura());
  $('#pst').onclick = (e) => { if (e.target.closest('button')) e.target.closest('.pst').remove(); };
  $('#fm').onsubmit = async (e) => {
    e.preventDefault();
    const posturas = {};
    for (const r of tela.querySelectorAll('.pst')) {
      const [k, n, c] = r.querySelectorAll('input');
      if (k.value.trim()) posturas[k.value.trim().toUpperCase()] = [n.value.trim(), c.value];
    }
    const corpo = { nome: $('#nome').value, cor: $('#cor').value, formato: $('#formato').value, cores: $('#cores').value, resumo: $('#resumo').value,
      planos: linhas($('#planos').value), chave: linhas($('#chave').value), lista: textoLista($('#lista').value),
      posturas };
    try {
      const r = await api(novo ? 'POST' : 'PUT', novo ? '/api/decks' : '/api/decks/' + id, corpo);
      limparCache(); avisar('Deck salvo.'); location.hash = '#/editar/' + r.id;
      if (!novo) rotear();
    } catch (err) { $('#er').innerHTML = caixaErros(err.erros); }
  };
  if ($('#del')) $('#del').onclick = async () => {
    if ($('#del').dataset.conf !== '1') { $('#del').dataset.conf = '1'; $('#del').textContent = 'Confirmar: apagar deck e matchups'; return; }
    await api('DELETE', '/api/decks/' + id); limparCache(); avisar('Deck excluído.'); location.hash = '#/guias';
  };
  if (!novo) $('#mus').onclick = async (e) => {
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const ids = D.matchups.map(m => m.id);
    const i = ids.indexOf(Number(b.closest('.mul').dataset.id)), j = i + Number(b.dataset.mv);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await api('PUT', `/api/decks/${encodeURIComponent(id)}/ordem`, { ids });
    limparCache(); rotear();
  };
}

async function editarMatchup(id, mid) {
  if (!eu?.gerencia) { location.hash = eu ? '#/' : '#/entrar'; return; }   // editar guias: só o dono
  const D = await deck(id);
  const novo = mid === 'novo';
  const m = novo ? { nome: '', postura: Object.keys(D.posturas)[0], entram: [], saem: [], dicas: [] } : D.matchups.find(x => x.id === Number(mid));
  if (!m) throw new Error('Matchup não encontrado.');
  topo(novo ? 'Novo matchup' : m.nome, '#/editar/' + id);
  const side = (D.lista.Sideboard || []).map(([q, n]) => `${q} ${n}`).join(' · ');
  tela.innerHTML = `<form class="form" id="fm">
    <label for="nome">Deck do oponente</label><input id="nome" value="${esc(m.nome)}" required>
    <label for="postura">Postura</label><select id="postura">${Object.entries(D.posturas).map(([k, [n]]) => `<option value="${esc(k)}"${m.postura === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <div class="lin"><div><label for="entram">Entram (uma por linha, ex.: +2 Annul)</label><textarea id="entram">${esc(m.entram.join('\n'))}</textarea></div>
      <div><label for="saem">Saem (uma por linha, ex.: -2 Dispel)</label><textarea id="saem">${esc(m.saem.join('\n'))}</textarea></div></div>
    <p class="mt">Sideboard: ${esc(side) || '—'}. Para alternativas, use " / " (ex.: +3 Blue Elemental Blast / Hydroblast).</p>
    <label for="dicas">Dicas (uma por linha)</label><textarea id="dicas" style="min-height:140px">${esc(m.dicas.join('\n'))}</textarea>
    <div id="er"></div>
    <div class="acoes"><button class="btn" type="submit">Salvar matchup</button>${novo ? '' : '<button type="button" class="btn sec" id="del">Excluir</button>'}</div></form>`;
  const sinal = (s, c) => linhas(s).map(l => /^[+-]/.test(l) ? l : c + l);
  $('#fm').onsubmit = async (e) => {
    e.preventDefault();
    const corpo = { nome: $('#nome').value, postura: $('#postura').value, entram: sinal($('#entram').value, '+'), saem: sinal($('#saem').value, '-'), dicas: linhas($('#dicas').value) };
    try {
      await api(novo ? 'POST' : 'PUT', `/api/decks/${encodeURIComponent(id)}/matchups${novo ? '' : '/' + mid}`, corpo);
      limparCache(); avisar('Matchup salvo.'); location.hash = '#/editar/' + id;
    } catch (err) { $('#er').innerHTML = caixaErros(err.erros); }
  };
  if (!novo) $('#del').onclick = async () => {
    if ($('#del').dataset.conf !== '1') { $('#del').dataset.conf = '1'; $('#del').textContent = 'Confirmar exclusão'; return; }
    await api('DELETE', `/api/decks/${encodeURIComponent(id)}/matchups/${mid}`); limparCache(); avisar('Matchup excluído.'); location.hash = '#/editar/' + id;
  };
}

// ---------------- Usuários (admin) ----------------
async function usuarios() {
  if (!pode('admin')) { location.hash = '#/'; return; }
  topo('Gerenciar usuários');
  const todos = await api('GET', '/api/usuarios');
  const pend = todos.filter(u => !u.aprovado), us = todos.filter(u => u.aprovado && u.ativo), off = todos.filter(u => u.aprovado && !u.ativo);
  // Qualquer admin cuida de jogadores; outro admin só o dono. Ninguém mexe na própria conta.
  const podeMexer = (u) => u.id !== eu.id && (eu.gerencia || u.papel !== 'admin');
  tela.innerHTML = `${pend.length ? `<h2 class="mt" style="margin:0 0 6px">Aguardando aprovação (${pend.length})</h2>
    <table class="tb">${pend.map(u => `<tr><td>${esc(u.nome)}<br><small class="mt">${esc(u.email)}</small></td>
    <td style="white-space:nowrap"><button class="btn peq" data-aprovar="${u.id}">Aprovar</button>
    <button class="btn peq sec" data-reprovar="${u.id}">Reprovar</button></td></tr>`).join('')}</table><br>` : '<p class="mt">Nenhum cadastro aguardando aprovação.</p>'}
    <p class="mt" style="margin-bottom:10px">Qualquer admin aprova cadastros e registra conquistas. Editar guias, criar e excluir decks e trocar papéis é só do dono do app.</p>
    <table class="tb"><tr><th>Nome</th><th>Papel</th><th></th></tr>${us.map(u => `<tr><td>${esc(u.nome)}<br><small class="mt">${esc(u.email)}</small></td>
    <td>${eu.gerencia ? `<select data-id="${u.id}" aria-label="Papel de ${esc(u.nome)}">${['jogador', 'editor', 'admin'].map(p => `<option${u.papel === p ? ' selected' : ''}>${p}</option>`).join('')}</select>` : esc(u.papel)}</td>
    <td>${podeMexer(u) ? `<button class="btn peq sec" data-desativar="${u.id}" type="button">Desativar</button>` : ''}</td></tr>`).join('')}</table>
    ${off.length ? `<h2 class="mt" style="margin:18px 0 6px">Desativados (${off.length})</h2><p class="mt">Não aparecem nas listas e não entram no app. Os dados ficam guardados.</p>
    <table class="tb">${off.map(u => `<tr><td>${esc(u.nome)}<br><small class="mt">${esc(u.email)}</small></td><td>${esc(u.papel)}</td>
    <td>${podeMexer(u) ? `<button class="btn peq" data-reativar="${u.id}" type="button">Reativar</button>` : ''}</td></tr>`).join('')}</table>` : ''}`;
  tela.onchange = async (e) => {
    const s = e.target.closest('select[data-id]'); if (!s) return;
    try { await api('PUT', '/api/usuarios/' + s.dataset.id, { papel: s.value }); avisar('Papel atualizado.'); }
    catch (err) { avisar(err.erros[0]); rotear(); }
  };
  tela.onclick = async (e) => {
    const b = e.target.closest('button[data-aprovar],button[data-reprovar],button[data-desativar],button[data-reativar]'); if (!b) return;
    const acao = ['aprovar', 'reprovar', 'desativar', 'reativar'].find(a => a in b.dataset), id = b.dataset[acao];
    if (acao === 'desativar') {
      const u = todos.find(x => x.id === Number(id));
      if (!confirm(`Desativar ${u.nome}? Ele some das listas e perde o acesso ao app na hora. Os dados ficam guardados e dá para reativar.`)) return;
    }
    b.disabled = true;
    const msg = { aprovar: 'Usuário aprovado.', reprovar: 'Pedido reprovado.', desativar: 'Usuário desativado.', reativar: 'Usuário reativado.' };
    try { await api('POST', `/api/usuarios/${id}/${acao}`, {}); avisar(msg[acao]); }
    catch (err) { avisar(err.erros[0]); }
    rotear();
  };
}

// ---------------- Início ----------------
(async () => {
  try { const r = await api('GET', '/api/eu'); eu = r.user; } catch { eu = null; }
  addEventListener('hashchange', () => { tela.onchange = null; tela.onclick = null; fecharMenu(); rotear(); });
  rotear();
})();
