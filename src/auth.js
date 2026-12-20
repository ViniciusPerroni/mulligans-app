import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

const DIAS_SESSAO = 30;
export const COOKIE = 'mulligans_sessao';

export const hashSenha = (s) => bcrypt.hashSync(s, 10);
export const conferirSenha = (s, h) => bcrypt.compareSync(s, h);

export function criarSessao(db, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare(`INSERT INTO sessions (token,user_id,expira_em) VALUES (?,?,datetime('now','+${DIAS_SESSAO} days'))`).run(token, userId);
  return token;
}

export function opcoesCookie(req) {
  return { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: DIAS_SESSAO * 864e5, path: '/' };
}

function lerCookie(req, nome) {
  for (const parte of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}

// Coloca req.user (ou null) em toda requisição.
export function carregarUsuario(db) {
  const q = db.prepare(`SELECT u.id,u.email,u.nome,u.papel FROM sessions s JOIN users u ON u.id=s.user_id
                        WHERE s.token=? AND s.expira_em > datetime('now') AND u.ativo=1`);
  return (req, _res, next) => {
    const t = lerCookie(req, COOKIE);
    req.sessao = t;
    req.user = t ? q.get(t) || null : null;
    next();
  };
}

const NIVEL = { jogador: 1, editor: 2, admin: 3 };
export const exigir = (papel = 'jogador') => (req, res, next) => {
  if (!req.user) return res.status(401).json({ erro: 'Faça login para continuar.' });
  if (NIVEL[req.user.papel] < NIVEL[papel]) return res.status(403).json({ erro: 'Você não tem permissão para isso.' });
  next();
};

// Limite simples de tentativas por IP (login e cadastro).
export function limitarTentativas(max = 10, janelaMs = 60_000) {
  const hits = new Map();
  return (req, res, next) => {
    const agora = Date.now();
    const lista = (hits.get(req.ip) || []).filter(t => agora - t < janelaMs);
    if (lista.length >= max) return res.status(429).json({ erro: 'Muitas tentativas. Espere um minuto.' });
    lista.push(agora);
    hits.set(req.ip, lista);
    next();
  };
}

// Cria o primeiro admin a partir das variáveis de ambiente, se ainda não existir nenhum usuário.
export function garantirAdmin(db, { email, senha, nome = 'Admin' }) {
  if (!email || !senha) return false;
  if (db.prepare('SELECT COUNT(*) n FROM users').get().n > 0) return false;
  db.prepare(`INSERT INTO users (email,nome,senha,papel) VALUES (?,?,?,'admin')`).run(email, nome, hashSenha(senha));
  return true;
}
