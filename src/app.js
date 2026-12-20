import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COOKIE, carregarUsuario, conferirSenha, criarSessao, exigir, hashSenha, limitarTentativas, opcoesCookie } from './auth.js';
import { MANUAIS, MANUAL_POR_CODIGO, OBS_REGISTRO, calcularAutomaticas, concedidaParaJson, contarConquistas, resumoGanhas } from './conquistas.js';
import { nomeOficial } from './nomes.js';
import { resultadoPartida, validarLista, validarMatchup } from './validate.js';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const J = (s, padrao) => { try { return JSON.parse(s); } catch { return padrao; } };
const hoje = () => new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function deckParaJson(d) {
  return {
    id: d.id, nome: d.nome, formato: d.formato, cores: d.cores, cor: d.cor, resumo: d.resumo,
    planos: J(d.planos, []), chave: J(d.chave, []), posturas: J(d.posturas, {}), lista: J(d.lista, {}),
    lista_fonte: d.lista_fonte, fonte: d.fonte, atualizado: d.atualizado, ordem: d.ordem,
  };
}
const muParaJson = (m) => ({ id: m.id, nome: m.nome, postura: m.postura, entram: J(m.entram, []), saem: J(m.saem, []), dicas: J(m.dicas, []), ordem: m.ordem });

export function criarApp(db, { limiteLogin = 10, emailDono = '' } = {}) {
  const app = express();
  // Gerenciar usuários é só do dono do app (e-mail do ADMIN_EMAIL). Sem dono configurado, vale qualquer admin.
  const ehDono = (u) => Boolean(u) && u.papel === 'admin' && (!emailDono || u.email.toLowerCase() === emailDono.toLowerCase());
  const exigirDono = (req, res, next) => {
    if (!req.user) return res.status(401).json({ erro: 'Faça login para continuar.' });
    if (!ehDono(req.user)) return res.status(403).json({ erro: 'Você não tem permissão para isso.' });
    next();
  };
  app.set('trust proxy', 'loopback, uniquelocal');
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(carregarUsuario(db));

  // Pedidos que alteram dados precisam ser JSON: bloqueia formulários de outros sites (CSRF).
  // DELETE fica de fora porque formulários HTML não conseguem enviá-lo.
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      return res.status(415).json({ erro: 'Envie os dados como JSON.' });
    }
    next();
  });

  // ---------- Autenticação ----------
  app.get('/api/eu', (req, res) => {
    const foto = req.user ? db.prepare('SELECT foto FROM users WHERE id=?').get(req.user.id).foto : '';
    res.json({ user: req.user && { ...req.user, foto, gerencia: ehDono(req.user) } });
  });

  app.post('/api/entrar', limitarTentativas(limiteLogin), (req, res) => {
    const { email = '', senha = '' } = req.body || {};
    const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(email).trim());
    if (!u || !conferirSenha(String(senha), u.senha)) return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
    if (!u.aprovado) return res.status(403).json({ erro: 'Seu cadastro ainda aguarda a aprovação de um admin.' });
    if (!u.ativo) return res.status(403).json({ erro: 'Sua conta foi desativada. Fale com um admin.' });
    res.cookie(COOKIE, criarSessao(db, u.id), opcoesCookie(req));
    res.json({ user: { id: u.id, email: u.email, nome: u.nome, papel: u.papel, foto: u.foto, gerencia: ehDono(u) } });
  });

  app.post('/api/cadastro', limitarTentativas(5), (req, res) => {
    const { email = '', nome = '', senha = '' } = req.body || {};
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ erro: 'Informe um e-mail válido.' });
    if (!String(nome).trim()) return res.status(400).json({ erro: 'Informe seu nome.' });
    if (String(senha).length < 8) return res.status(400).json({ erro: 'A senha precisa ter pelo menos 8 caracteres.' });
    try {
      // Qualquer pessoa pode pedir acesso, mas só entra depois que um admin aprovar. Não abre sessão.
      db.prepare(`INSERT INTO users (email,nome,senha,aprovado) VALUES (?,?,?,0)`).run(email.trim(), nome.trim(), hashSenha(senha));
      res.status(201).json({ pendente: true });
    } catch {
      res.status(409).json({ erro: 'Esse e-mail já tem cadastro.' });
    }
  });

  app.post('/api/sair', (req, res) => {
    if (req.sessao) db.prepare('DELETE FROM sessions WHERE token=?').run(req.sessao);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.put('/api/eu/senha', exigir(), (req, res) => {
    const { atual = '', nova = '' } = req.body || {};
    const u = db.prepare('SELECT senha FROM users WHERE id=?').get(req.user.id);
    if (!conferirSenha(String(atual), u.senha)) return res.status(400).json({ erro: 'Senha atual incorreta.' });
    if (String(nova).length < 8) return res.status(400).json({ erro: 'A nova senha precisa ter pelo menos 8 caracteres.' });
    db.prepare('UPDATE users SET senha=? WHERE id=?').run(hashSenha(nova), req.user.id);
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(req.user.id, req.sessao);
    res.json({ ok: true });
  });

  // ---------- Perfil (cada pessoa vê e edita só o próprio; todos os campos são opcionais) ----------
  const CAMPOS_PERFIL = ['nick_mtgo', 'nick_arena', 'nick_endstep', 'nick_melee', 'equipe'];
  const FOTO_OK = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
  const lerPerfil = (id) => db.prepare(`SELECT nome,${CAMPOS_PERFIL.join(',')},foto FROM users WHERE id=?`).get(id);
  app.get('/api/perfil', exigir(), (req, res) => res.json(lerPerfil(req.user.id)));
  app.put('/api/perfil', exigir(), (req, res) => {
    const corpo = req.body || {};
    const novo = {};
    // O nome é obrigatório; se o pedido não trouxer o nome, o atual é mantido.
    if (corpo.nome === undefined) novo.nome = lerPerfil(req.user.id).nome;
    else {
      novo.nome = String(corpo.nome).replace(/\s+/g, ' ').trim();
      if (!novo.nome) return res.status(400).json({ erro: 'Informe seu nome.' });
      if (novo.nome.length > 60) return res.status(400).json({ erro: 'O nome aceita no máximo 60 caracteres.' });
    }
    for (const c of CAMPOS_PERFIL) {
      const v = String(corpo[c] ?? '').trim();
      if (v.length > 60) return res.status(400).json({ erro: 'Cada campo aceita no máximo 60 caracteres.' });
      novo[c] = v;
    }
    if (corpo.foto === undefined) novo.foto = lerPerfil(req.user.id).foto; // não mexe na foto
    else if (!corpo.foto) novo.foto = '';
    else if (typeof corpo.foto !== 'string' || corpo.foto.length > 300_000 || !FOTO_OK.test(corpo.foto)) {
      return res.status(400).json({ erro: 'Foto inválida. Envie uma imagem JPG, PNG ou WebP pequena.' });
    } else novo.foto = corpo.foto;
    db.prepare(`UPDATE users SET ${['nome', ...CAMPOS_PERFIL, 'foto'].map(c => c + '=@' + c).join(',')} WHERE id=@id`).run({ ...novo, id: req.user.id });
    res.json(lerPerfil(req.user.id));
  });

  // ---------- Jogadores (todo logado vê o perfil dos outros, só leitura; sem e-mail) ----------
  // Conquistas: as automáticas saem das partidas do jogador; as concedidas são dadas pelo admin. Todo logado vê as de todos.
  function conquistasDe(userId) {
    const partidas = db.prepare(`SELECT p.id,p.data,p.tipo,p.deck_id,p.evento_id,p.resultado,p.games,p.oponente,COALESCE(d.nome, NULLIF(p.meu_deck,'')) deck_nome
      FROM partidas p LEFT JOIN decks d ON d.id=p.deck_id WHERE p.user_id=?`).all(userId);
    const eventos = db.prepare('SELECT id,rodadas FROM eventos WHERE user_id=?').all(userId);
    const automaticas = calcularAutomaticas(partidas, eventos);
    const concedidas = db.prepare('SELECT id,codigo,data,obs FROM conquistas_concedidas WHERE user_id=? ORDER BY data DESC, id DESC').all(userId)
      .map(concedidaParaJson).filter(Boolean);
    return { automaticas, concedidas };
  }
  app.get('/api/jogadores', exigir(), (req, res) => {
    const js = db.prepare('SELECT id,nome,foto,papel FROM users WHERE aprovado=1 AND ativo=1 ORDER BY nome COLLATE NOCASE').all();
    // O papel só vai para admins (a tela usa para esconder ações que o servidor recusaria).
    res.json(js.map(({ papel, ...j }) => { const c = conquistasDe(j.id); return { ...j, ...(req.user.papel === 'admin' && { papel }), conquistas: resumoGanhas(c.automaticas, c.concedidas) }; }));
  });
  app.get('/api/jogadores/:id/conquistas', exigir(), (req, res) => {
    const u = db.prepare('SELECT id,nome FROM users WHERE id=? AND aprovado=1 AND ativo=1').get(req.params.id);
    if (!u) return res.status(404).json({ erro: 'Jogador não encontrado.' });
    const c = conquistasDe(u.id);
    const contagem = contarConquistas(db.prepare('SELECT id FROM users WHERE aprovado=1 AND ativo=1').all().map(x => conquistasDe(x.id)));
    // As especiais mostram como obter; "vezes" diz quantas vezes este jogador já recebeu cada uma.
    const especiais = MANUAIS.map(m => ({ ...m, vezes: c.concedidas.filter(x => x.codigo === m.codigo).length }));
    res.json({ jogador: u, ...c, especiais, contagem, obsRegistro: OBS_REGISTRO });
  });
  // Conceder e remover conquistas (só admin). O catálogo serve para o formulário de conceder.
  app.get('/api/conquistas/manuais', exigir('admin'), (_req, res) => res.json(MANUAIS));
  app.post('/api/jogadores/:id/conquistas', exigir('admin'), (req, res) => {
    const u = db.prepare('SELECT id FROM users WHERE id=? AND aprovado=1 AND ativo=1').get(req.params.id);
    if (!u) return res.status(404).json({ erro: 'Jogador não encontrado.' });
    const b = req.body || {};
    const erros = [];
    if (!MANUAL_POR_CODIGO.has(b.codigo)) erros.push('Escolha uma conquista da lista.');
    const data = String(b.data || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) erros.push('Informe a data.');
    const obs = String(b.obs || '').trim();
    if (obs.length > 80) erros.push('A observação aceita no máximo 80 caracteres.');
    if (erros.length) return res.status(400).json({ erros });
    const r = db.prepare('INSERT INTO conquistas_concedidas (user_id,codigo,data,obs,concedida_por) VALUES (?,?,?,?,?)').run(u.id, b.codigo, data, obs, req.user.id);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });
  app.delete('/api/jogadores/:id/conquistas/:cid', exigir('admin'), (req, res) => {
    const r = db.prepare('DELETE FROM conquistas_concedidas WHERE id=? AND user_id=?').run(req.params.cid, req.params.id);
    if (!r.changes) return res.status(404).json({ erro: 'Conquista não encontrada.' });
    res.json({ ok: true });
  });
  app.get('/api/jogadores/:id', exigir(), (req, res) => {
    const u = db.prepare(`SELECT id,nome,foto,${CAMPOS_PERFIL.join(',')} FROM users WHERE id=? AND aprovado=1 AND ativo=1`).get(req.params.id);
    if (!u) return res.status(404).json({ erro: 'Jogador não encontrado.' });
    res.json(u);
  });

  // ---------- Usuários (admin) ----------
  app.get('/api/usuarios', exigir('admin'), (_req, res) => {
    res.json(db.prepare('SELECT id,email,nome,papel,aprovado,ativo,criado_em FROM users ORDER BY aprovado, ativo DESC, nome').all());
  });
  // Aprovar: a pessoa passa a poder entrar. Reprovar: o pedido some da lista (a pessoa pode pedir de novo).
  app.post('/api/usuarios/:id/aprovar', exigir('admin'), (req, res) => {
    const r = db.prepare('UPDATE users SET aprovado=1 WHERE id=? AND aprovado=0').run(req.params.id);
    if (!r.changes) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    res.json({ ok: true });
  });
  app.post('/api/usuarios/:id/reprovar', exigir('admin'), (req, res) => {
    const r = db.prepare('DELETE FROM users WHERE id=? AND aprovado=0').run(req.params.id);
    if (!r.changes) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    res.json({ ok: true });
  });
  // Desativar: a pessoa some das listas e perde o acesso na hora (as sessões abertas caem); os dados ficam guardados e dá para reativar.
  // Qualquer admin cuida de jogadores; mexer em outro admin é só do dono do app. Ninguém desativa a si mesmo.
  function alvoGerenciavel(req, res) {
    const u = db.prepare('SELECT id,papel FROM users WHERE id=? AND aprovado=1').get(req.params.id);
    if (!u) { res.status(404).json({ erro: 'Usuário não encontrado.' }); return null; }
    if (u.id === req.user.id) { res.status(400).json({ erro: 'Você não pode fazer isso com a sua própria conta.' }); return null; }
    if (u.papel === 'admin' && !ehDono(req.user)) { res.status(403).json({ erro: 'Só o dono do app mexe em outro admin.' }); return null; }
    return u;
  }
  app.post('/api/usuarios/:id/desativar', exigir('admin'), (req, res) => {
    const u = alvoGerenciavel(req, res); if (!u) return;
    db.prepare('UPDATE users SET ativo=0 WHERE id=?').run(u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    res.json({ ok: true });
  });
  app.post('/api/usuarios/:id/reativar', exigir('admin'), (req, res) => {
    const u = alvoGerenciavel(req, res); if (!u) return;
    db.prepare('UPDATE users SET ativo=1 WHERE id=?').run(u.id);
    res.json({ ok: true });
  });
  // Admin define uma senha nova para o jogador (que perde as sessões abertas e passa a entrar com a nova).
  app.post('/api/usuarios/:id/senha', exigir('admin'), (req, res) => {
    const u = alvoGerenciavel(req, res); if (!u) return;
    const senha = String((req.body || {}).senha || '');
    if (senha.length < 8) return res.status(400).json({ erro: 'A senha precisa ter pelo menos 8 caracteres.' });
    if (senha.length > 72) return res.status(400).json({ erro: 'A senha aceita no máximo 72 caracteres.' });
    db.prepare('UPDATE users SET senha=? WHERE id=?').run(hashSenha(senha), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    res.json({ ok: true });
  });
  app.put('/api/usuarios/:id', exigirDono, (req, res) => {
    const { papel } = req.body || {};
    if (!['admin', 'editor', 'jogador'].includes(papel)) return res.status(400).json({ erro: 'Papel inválido.' });
    if (Number(req.params.id) === req.user.id && papel !== 'admin') return res.status(400).json({ erro: 'Você não pode tirar o próprio papel de admin.' });
    const r = db.prepare('UPDATE users SET papel=? WHERE id=?').run(papel, req.params.id);
    if (!r.changes) return res.status(404).json({ erro: 'Usuário não encontrado.' });
    res.json({ ok: true });
  });

  // ---------- Decks (só para quem está logado) ----------
  app.get('/api/decks', exigir(), (_req, res) => {
    const rows = db.prepare(`SELECT d.id,d.nome,d.formato,d.cores,d.cor,d.atualizado,d.ordem,
      (SELECT COUNT(*) FROM matchups m WHERE m.deck_id=d.id) n FROM decks d ORDER BY d.ordem, d.nome`).all();
    res.json(rows);
  });

  app.get('/api/decks/:id', exigir(), (req, res) => {
    const d = db.prepare('SELECT * FROM decks WHERE id=?').get(req.params.id);
    if (!d) return res.status(404).json({ erro: 'Deck não encontrado.' });
    const mus = db.prepare('SELECT * FROM matchups WHERE deck_id=? ORDER BY ordem, id').all(d.id).map(muParaJson);
    res.json({ ...deckParaJson(d), matchups: mus });
  });

  const camposDeck = (b, atual = {}) => ({
    nome: String(b.nome ?? atual.nome ?? '').trim(),
    formato: String(b.formato ?? atual.formato ?? 'Pauper').trim(),
    cores: String(b.cores ?? atual.cores ?? '').trim(),
    cor: /^#[0-9a-f]{6}$/i.test(b.cor ?? '') ? b.cor : (atual.cor || '#e3262b'),
    resumo: String(b.resumo ?? atual.resumo ?? '').trim(),
    planos: JSON.stringify((b.planos ?? J(atual.planos, [])).map(String).filter(Boolean)),
    chave: JSON.stringify((b.chave ?? J(atual.chave, [])).map(String).filter(Boolean)),
    posturas: JSON.stringify(b.posturas ?? J(atual.posturas, {})),
    lista: JSON.stringify(b.lista ?? J(atual.lista, {})),
    // Os guias não indicam a origem (autor, site ou link): estes campos ficam sempre vazios, mesmo que o pedido mande algo.
    lista_fonte: '',
    fonte: '',
    atualizado: hoje(),
  });

  function errosDeck(c, deckId) {
    const erros = [];
    if (!c.nome) erros.push('O deck precisa de um nome.');
    const posturas = J(c.posturas, {});
    if (!Object.keys(posturas).length) erros.push('Cadastre pelo menos uma postura.');
    for (const [k, v] of Object.entries(posturas)) {
      if (!/^[A-Z]$/.test(k) || !Array.isArray(v) || !String(v[0] || '').trim() || !/^#[0-9a-f]{6}$/i.test(v[1] || '')) erros.push(`Postura "${k}" inválida.`);
    }
    const lista = J(c.lista, {});
    erros.push(...validarLista(lista));
    // Os matchups já salvos continuam válidos com a nova lista?
    if (deckId) {
      for (const m of db.prepare('SELECT * FROM matchups WHERE deck_id=?').all(deckId).map(muParaJson)) {
        for (const e of validarMatchup(m, lista)) erros.push(`${m.nome}: ${e}`);
        if (!(m.postura in posturas)) erros.push(`${m.nome}: a postura "${m.postura}" não existe mais.`);
      }
    }
    return erros;
  }

  app.post('/api/decks', exigirDono, (req, res) => {
    const c = camposDeck(req.body || {});
    const id = slug(req.body?.id || c.nome);
    if (!id) return res.status(400).json({ erros: ['O deck precisa de um nome.'] });
    if (db.prepare('SELECT 1 FROM decks WHERE id=?').get(id)) return res.status(409).json({ erros: ['Já existe um deck com esse nome.'] });
    const erros = errosDeck(c);
    if (erros.length) return res.status(400).json({ erros });
    const ordem = db.prepare('SELECT COALESCE(MAX(ordem),0)+1 o FROM decks').get().o;
    db.prepare(`INSERT INTO decks (id,nome,formato,cores,cor,resumo,planos,chave,posturas,lista,lista_fonte,fonte,atualizado,ordem)
      VALUES (@id,@nome,@formato,@cores,@cor,@resumo,@planos,@chave,@posturas,@lista,@lista_fonte,@fonte,@atualizado,@ordem)`).run({ ...c, id, ordem });
    res.status(201).json({ id });
  });

  app.put('/api/decks/:id', exigirDono, (req, res) => {
    const atual = db.prepare('SELECT * FROM decks WHERE id=?').get(req.params.id);
    if (!atual) return res.status(404).json({ erros: ['Deck não encontrado.'] });
    const c = camposDeck(req.body || {}, atual);
    const erros = errosDeck(c, atual.id);
    if (erros.length) return res.status(400).json({ erros });
    db.prepare(`UPDATE decks SET nome=@nome,formato=@formato,cores=@cores,cor=@cor,resumo=@resumo,planos=@planos,chave=@chave,
      posturas=@posturas,lista=@lista,lista_fonte=@lista_fonte,fonte=@fonte,atualizado=@atualizado WHERE id=@id`).run({ ...c, id: atual.id });
    res.json({ id: atual.id });
  });

  app.delete('/api/decks/:id', exigirDono, (req, res) => {
    const r = db.prepare('DELETE FROM decks WHERE id=?').run(req.params.id);
    if (!r.changes) return res.status(404).json({ erro: 'Deck não encontrado.' });
    res.json({ ok: true });
  });

  // ---------- Matchups ----------
  function salvarMatchup(req, res, existente) {
    const deck = db.prepare('SELECT * FROM decks WHERE id=?').get(req.params.id);
    if (!deck) return res.status(404).json({ erros: ['Deck não encontrado.'] });
    const b = req.body || {};
    const m = {
      nome: String(b.nome ?? '').trim(),
      postura: String(b.postura ?? ''),
      entram: (b.entram || []).map(s => String(s).trim()).filter(Boolean),
      saem: (b.saem || []).map(s => String(s).trim()).filter(Boolean),
      dicas: (b.dicas || []).map(s => String(s).trim()).filter(Boolean),
    };
    const erros = validarMatchup(m, J(deck.lista, {}));
    if (!(m.postura in J(deck.posturas, {}))) erros.push('Escolha uma postura deste deck.');
    if (erros.length) return res.status(400).json({ erros });
    const vals = [m.nome, m.postura, JSON.stringify(m.entram), JSON.stringify(m.saem), JSON.stringify(m.dicas)];
    let id;
    if (existente) {
      db.prepare('UPDATE matchups SET nome=?,postura=?,entram=?,saem=?,dicas=? WHERE id=?').run(...vals, existente.id);
      id = existente.id;
    } else {
      const ordem = db.prepare('SELECT COALESCE(MAX(ordem),-1)+1 o FROM matchups WHERE deck_id=?').get(deck.id).o;
      id = Number(db.prepare('INSERT INTO matchups (deck_id,nome,postura,entram,saem,dicas,ordem) VALUES (?,?,?,?,?,?,?)').run(deck.id, ...vals, ordem).lastInsertRowid);
    }
    db.prepare('UPDATE decks SET atualizado=? WHERE id=?').run(hoje(), deck.id);
    res.status(existente ? 200 : 201).json({ id });
  }
  const acharMu = (req) => db.prepare('SELECT * FROM matchups WHERE id=? AND deck_id=?').get(req.params.mid, req.params.id);

  app.post('/api/decks/:id/matchups', exigirDono, (req, res) => salvarMatchup(req, res, null));
  app.put('/api/decks/:id/matchups/:mid', exigirDono, (req, res) => {
    const mu = acharMu(req);
    if (!mu) return res.status(404).json({ erros: ['Matchup não encontrado.'] });
    salvarMatchup(req, res, mu);
  });
  app.delete('/api/decks/:id/matchups/:mid', exigirDono, (req, res) => {
    const mu = acharMu(req);
    if (!mu) return res.status(404).json({ erro: 'Matchup não encontrado.' });
    db.prepare('DELETE FROM matchups WHERE id=?').run(mu.id);
    db.prepare('UPDATE decks SET atualizado=? WHERE id=?').run(hoje(), req.params.id);
    res.json({ ok: true });
  });
  app.put('/api/decks/:id/ordem', exigirDono, (req, res) => {
    const ids = (req.body?.ids || []).map(Number);
    const upd = db.prepare('UPDATE matchups SET ordem=? WHERE id=? AND deck_id=?');
    db.transaction(() => ids.forEach((mid, i) => upd.run(i, mid, req.params.id)))();
    res.json({ ok: true });
  });

  // ---------- Partidas (cada jogador vê só as suas) ----------
  const partidaJson = (p) => ({ ...p, games: J(p.games, []) });
  app.get('/api/partidas', exigir(), (req, res) => {
    const rows = db.prepare(`SELECT p.*, COALESCE(d.nome, NULLIF(p.meu_deck,'')) deck_nome FROM partidas p LEFT JOIN decks d ON d.id=p.deck_id
      WHERE p.user_id=? ORDER BY p.data DESC, p.id DESC LIMIT 500`).all(req.user.id);
    res.json(rows.map(partidaJson));
  });

  function lerPartida(b, userId) {
    const erros = [];
    const games = (Array.isArray(b.games) ? b.games : [])
      .map(g => ({ inicio: g.inicio === 'draw' ? 'draw' : 'play', res: ['V', 'D', 'E'].includes(g.res) ? g.res : null }))
      .filter(g => g.res);
    if (!games.length || games.length > 3) erros.push('Registre de 1 a 3 games.');
    // Partida de evento: nome e data vêm do evento, e a rodada precisa existir nele.
    let data = b.data, evento = String(b.evento || '').trim(), evento_id = null, rodada = null, deckDoEvento = null;
    if (b.evento_id) {
      const ev = db.prepare('SELECT * FROM eventos WHERE id=? AND user_id=?').get(Number(b.evento_id), userId);
      rodada = Number(b.rodada);
      if (!ev) erros.push('Evento não encontrado.');
      else if (!Number.isInteger(rodada) || rodada < 1 || rodada > ev.rodadas) erros.push('Rodada inválida.');
      else { evento_id = ev.id; evento = ev.nome; data = ev.data; if (ev.deck_id || ev.meu_deck) deckDoEvento = ev; } // o deck é o do evento
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) erros.push('Informe a data.');
    const tipo = ['regular', 'competitivo', 'casual', 'online', 'foguete'].includes(b.tipo) ? b.tipo : 'regular';
    const deck_id = deckDoEvento ? deckDoEvento.deck_id : b.deck_id ? String(b.deck_id) : null;
    const meu_deck = deck_id ? '' : deckDoEvento ? deckDoEvento.meu_deck : nomeOficial(String(b.meu_deck || '').slice(0, 60));
    if (deck_id && !db.prepare('SELECT 1 FROM decks WHERE id=?').get(deck_id)) erros.push('Deck não encontrado.');
    let matchup_id = b.matchup_id ? Number(b.matchup_id) : null;
    let oponente = nomeOficial(b.oponente);
    if (matchup_id) {
      const mu = db.prepare('SELECT nome FROM matchups WHERE id=? AND deck_id=?').get(matchup_id, deck_id);
      if (!mu) erros.push('O matchup não pertence a esse deck.');
      else if (!oponente) oponente = mu.nome;
    }
    if (!oponente) erros.push('Informe o deck do oponente.');
    return { erros, p: { data, evento, evento_id, rodada, tipo, deck_id, meu_deck, matchup_id, oponente, games: JSON.stringify(games), resultado: resultadoPartida(games), notas: String(b.notas || '').trim() } };
  }

  app.post('/api/partidas', exigir(), (req, res) => {
    const { erros, p } = lerPartida(req.body || {}, req.user.id);
    if (erros.length) return res.status(400).json({ erros });
    try {
      const r = db.prepare(`INSERT INTO partidas (user_id,data,evento,evento_id,rodada,tipo,deck_id,meu_deck,matchup_id,oponente,games,resultado,notas)
        VALUES (@user_id,@data,@evento,@evento_id,@rodada,@tipo,@deck_id,@meu_deck,@matchup_id,@oponente,@games,@resultado,@notas)`).run({ ...p, user_id: req.user.id });
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch { res.status(409).json({ erros: ['Essa rodada já tem uma partida registrada.'] }); }
  });
  app.put('/api/partidas/:pid', exigir(), (req, res) => {
    const { erros, p } = lerPartida(req.body || {}, req.user.id);
    if (erros.length) return res.status(400).json({ erros });
    try {
      const r = db.prepare(`UPDATE partidas SET data=@data,evento=@evento,evento_id=@evento_id,rodada=@rodada,tipo=@tipo,deck_id=@deck_id,meu_deck=@meu_deck,matchup_id=@matchup_id,oponente=@oponente,
        games=@games,resultado=@resultado,notas=@notas WHERE id=@id AND user_id=@user_id`).run({ ...p, id: req.params.pid, user_id: req.user.id });
      if (!r.changes) return res.status(404).json({ erros: ['Partida não encontrada.'] });
      res.json({ ok: true });
    } catch { res.status(409).json({ erros: ['Essa rodada já tem uma partida registrada.'] }); }
  });
  app.delete('/api/partidas/:pid', exigir(), (req, res) => {
    const r = db.prepare('DELETE FROM partidas WHERE id=? AND user_id=?').run(req.params.pid, req.user.id);
    if (!r.changes) return res.status(404).json({ erro: 'Partida não encontrada.' });
    res.json({ ok: true });
  });

  // Sugestões de nomes de deck para o registro: decks com guia, oponentes de todos os guias e o que o próprio jogador já digitou.
  app.get('/api/nomes-decks', exigir(), (req, res) => {
    const nomes = db.prepare(`SELECT nome n FROM decks UNION SELECT nome FROM matchups
      UNION SELECT oponente FROM partidas WHERE user_id=@u UNION SELECT meu_deck FROM partidas WHERE user_id=@u`).all({ u: req.user.id })
      .map(r => r.n).filter(Boolean);
    res.json([...new Set(nomes)].sort((a, b) => a.localeCompare(b, 'en')));
  });

  // ---------- Eventos (cada jogador vê só os seus) ----------
  function lerEvento(b) {
    const erros = [];
    const nome = String(b.nome || '').trim();
    if (!nome) erros.push('Informe o nome do evento.');
    if (nome.length > 80) erros.push('O nome do evento aceita no máximo 80 caracteres.');
    const rodadas = Number(b.rodadas);
    if (!Number.isInteger(rodadas) || rodadas < 1 || rodadas > 30) erros.push('Informe a quantidade de rodadas, de 1 a 30.');
    const data = String(b.data || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) erros.push('Informe a data do evento.');
    const deck_id = b.deck_id ? String(b.deck_id) : null;
    const meu_deck = deck_id ? '' : nomeOficial(String(b.meu_deck || '').slice(0, 60));
    if (deck_id && !db.prepare('SELECT 1 FROM decks WHERE id=?').get(deck_id)) erros.push('Deck não encontrado.');
    else if (!deck_id && !meu_deck) erros.push('Escolha o deck que você vai jogar no evento.');
    return { erros, nome, rodadas, data, deck_id, meu_deck };
  }
  const SOMA_EV = `COUNT(p.id) jogadas, COALESCE(SUM(p.resultado='V'),0) v, COALESCE(SUM(p.resultado='D'),0) d, COALESCE(SUM(p.resultado='E'),0) e`;
  app.get('/api/eventos', exigir(), (req, res) => {
    res.json(db.prepare(`SELECT ev.*, COALESCE(d.nome, NULLIF(ev.meu_deck,'')) deck_nome, ${SOMA_EV} FROM eventos ev LEFT JOIN decks d ON d.id=ev.deck_id LEFT JOIN partidas p ON p.evento_id=ev.id
      WHERE ev.user_id=? GROUP BY ev.id ORDER BY ev.data DESC, ev.id DESC LIMIT 200`).all(req.user.id));
  });
  app.post('/api/eventos', exigir(), (req, res) => {
    const { erros, nome, rodadas, data, deck_id, meu_deck } = lerEvento(req.body || {});
    if (erros.length) return res.status(400).json({ erros });
    const r = db.prepare('INSERT INTO eventos (user_id,nome,data,rodadas,deck_id,meu_deck) VALUES (?,?,?,?,?,?)').run(req.user.id, nome, data, rodadas, deck_id, meu_deck);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });
  app.get('/api/eventos/:id', exigir(), (req, res) => {
    const ev = db.prepare(`SELECT ev.*, COALESCE(d.nome, NULLIF(ev.meu_deck,'')) deck_nome, ${SOMA_EV} FROM eventos ev LEFT JOIN decks d ON d.id=ev.deck_id LEFT JOIN partidas p ON p.evento_id=ev.id
      WHERE ev.id=? AND ev.user_id=? GROUP BY ev.id`).get(req.params.id, req.user.id);
    if (!ev) return res.status(404).json({ erro: 'Evento não encontrado.' });
    const partidas = db.prepare(`SELECT p.*, COALESCE(d.nome, NULLIF(p.meu_deck,'')) deck_nome FROM partidas p LEFT JOIN decks d ON d.id=p.deck_id
      WHERE p.evento_id=? ORDER BY p.rodada`).all(ev.id).map(partidaJson);
    res.json({ ...ev, partidas });
  });
  app.put('/api/eventos/:id', exigir(), (req, res) => {
    const { erros, nome, rodadas, data, deck_id, meu_deck } = lerEvento(req.body || {});
    const ev = db.prepare('SELECT id, deck_id, meu_deck FROM eventos WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
    if (!ev) return res.status(404).json({ erros: ['Evento não encontrado.'] });
    const maior = db.prepare('SELECT COALESCE(MAX(rodada),0) m FROM partidas WHERE evento_id=?').get(ev.id).m;
    if (!erros.length && rodadas < maior) erros.push(`Já existe partida registrada na rodada ${maior}. Apague-a antes de diminuir as rodadas.`);
    if (erros.length) return res.status(400).json({ erros });
    // Nome, data e deck do evento valem para todas as partidas dele. Mudou o deck: as partidas passam para o novo e
    // voltam a ser ligadas ao matchup do guia do novo deck (quando o oponente existe lá).
    db.transaction(() => {
      db.prepare('UPDATE eventos SET nome=?, rodadas=?, data=?, deck_id=?, meu_deck=? WHERE id=?').run(nome, rodadas, data, deck_id, meu_deck, ev.id);
      db.prepare('UPDATE partidas SET evento=?, data=?, deck_id=?, meu_deck=? WHERE evento_id=?').run(nome, data, deck_id, meu_deck, ev.id);
      if (deck_id !== ev.deck_id) {
        const acha = db.prepare('SELECT id FROM matchups WHERE deck_id=? AND lower(nome)=lower(?)');
        const liga = db.prepare('UPDATE partidas SET matchup_id=? WHERE id=?');
        for (const p of db.prepare('SELECT id, oponente FROM partidas WHERE evento_id=?').all(ev.id)) liga.run(deck_id ? acha.get(deck_id, p.oponente)?.id ?? null : null, p.id);
      }
    })();
    res.json({ ok: true });
  });
  app.delete('/api/eventos/:id', exigir(), (req, res) => {
    const r = db.prepare('DELETE FROM eventos WHERE id=? AND user_id=?').run(req.params.id, req.user.id); // apaga as partidas dele também
    if (!r.changes) return res.status(404).json({ erro: 'Evento não encontrado.' });
    res.json({ ok: true });
  });

  // Estatísticas do jogador: por deck e, dentro de um deck, por matchup.
  app.get('/api/estatisticas', exigir(), (req, res) => {
    const soma = `SUM(resultado='V') v, SUM(resultado='D') d, SUM(resultado='E') e, COUNT(*) n`;
    const geral = db.prepare(`SELECT ${soma} FROM partidas WHERE user_id=?`).get(req.user.id);
    const porDeck = db.prepare(`SELECT p.deck_id, COALESCE(d.nome, NULLIF(p.meu_deck,'')) nome, ${soma} FROM partidas p LEFT JOIN decks d ON d.id=p.deck_id
      WHERE p.user_id=? GROUP BY COALESCE(p.deck_id, 'x:' || lower(p.meu_deck)) ORDER BY n DESC`).all(req.user.id);
    let porMatchup = [];
    if (req.query.deck) {
      porMatchup = db.prepare(`SELECT matchup_id, oponente, ${soma} FROM partidas WHERE user_id=? AND deck_id=?
        GROUP BY COALESCE(matchup_id, 'x:' || lower(oponente)) ORDER BY n DESC`).all(req.user.id, String(req.query.deck));
    }
    res.json({ geral, porDeck, porMatchup });
  });

  // Tutorial "Como escrever um guia de side": fica fora de public/ para só baixar quem está logado.
  app.get('/api/como-contribuir', exigir(), (_req, res) => {
    res.download(path.join(raiz, 'docs', 'como-escrever-um-guia-de-side.pdf'), 'Como escrever um guia de side - Mulligans.pdf');
  });

  app.use('/api', (_req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

  // ---------- Front ----------
  app.get('/saude', (_req, res) => res.json({ ok: true }));
  app.use(express.static(path.join(raiz, 'public'), { index: 'index.html', maxAge: 0 }));
  app.use((_req, res) => res.sendFile(path.join(raiz, 'public', 'index.html')));

  // Erros inesperados: resposta genérica, detalhe só no log.
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'JSON inválido.' });
    console.error(err);
    res.status(500).json({ erro: 'Erro inesperado no servidor.' });
  });
  return app;
}
