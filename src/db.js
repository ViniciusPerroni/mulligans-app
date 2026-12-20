import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nomeOficial } from './nomes.js';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Cada migração roda uma única vez, na ordem. Para mudar o banco, ADICIONE uma nova no fim; nunca edite uma antiga.
export const MIGRACOES = [
  `CREATE TABLE users (
     id INTEGER PRIMARY KEY,
     email TEXT NOT NULL UNIQUE COLLATE NOCASE,
     nome TEXT NOT NULL,
     senha TEXT NOT NULL,
     papel TEXT NOT NULL DEFAULT 'jogador' CHECK (papel IN ('admin','editor','jogador')),
     criado_em TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE sessions (
     token TEXT PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expira_em TEXT NOT NULL
   );
   CREATE TABLE decks (
     id TEXT PRIMARY KEY,
     nome TEXT NOT NULL,
     formato TEXT NOT NULL DEFAULT 'Pauper',
     cores TEXT NOT NULL DEFAULT '',
     cor TEXT NOT NULL DEFAULT '#e3262b',
     resumo TEXT NOT NULL DEFAULT '',
     planos TEXT NOT NULL DEFAULT '[]',
     chave TEXT NOT NULL DEFAULT '[]',
     posturas TEXT NOT NULL DEFAULT '{}',
     lista TEXT NOT NULL DEFAULT '{}',
     lista_fonte TEXT NOT NULL DEFAULT '',
     fonte TEXT NOT NULL DEFAULT '',
     atualizado TEXT NOT NULL DEFAULT '',
     ordem INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE matchups (
     id INTEGER PRIMARY KEY,
     deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
     nome TEXT NOT NULL,
     postura TEXT NOT NULL DEFAULT '',
     entram TEXT NOT NULL DEFAULT '[]',
     saem TEXT NOT NULL DEFAULT '[]',
     dicas TEXT NOT NULL DEFAULT '[]',
     ordem INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX matchups_deck ON matchups(deck_id, ordem);
   CREATE TABLE partidas (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     data TEXT NOT NULL,
     evento TEXT NOT NULL DEFAULT '',
     tipo TEXT NOT NULL DEFAULT 'regular' CHECK (tipo IN ('regular','competitivo','casual','online')),
     deck_id TEXT REFERENCES decks(id) ON DELETE SET NULL,
     matchup_id INTEGER REFERENCES matchups(id) ON DELETE SET NULL,
     oponente TEXT NOT NULL,
     games TEXT NOT NULL DEFAULT '[]',
     resultado TEXT NOT NULL CHECK (resultado IN ('V','D','E')),
     notas TEXT NOT NULL DEFAULT '',
     criado_em TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX partidas_user ON partidas(user_id, data);`,
  // Cadastro aberto com aprovação do admin: quem se cadastra fica com aprovado=0 até o admin liberar.
  // Usuários que já existiam ficam aprovados (DEFAULT 1).
  `ALTER TABLE users ADD COLUMN aprovado INTEGER NOT NULL DEFAULT 1;`,
  // Perfil do jogador (tudo opcional). A foto é guardada como data URL já reduzida pelo navegador.
  `ALTER TABLE users ADD COLUMN nick_mtgo TEXT NOT NULL DEFAULT '';
   ALTER TABLE users ADD COLUMN nick_arena TEXT NOT NULL DEFAULT '';
   ALTER TABLE users ADD COLUMN nick_endstep TEXT NOT NULL DEFAULT '';
   ALTER TABLE users ADD COLUMN nick_melee TEXT NOT NULL DEFAULT '';
   ALTER TABLE users ADD COLUMN equipe TEXT NOT NULL DEFAULT '';
   ALTER TABLE users ADD COLUMN foto TEXT NOT NULL DEFAULT '';`,
  // Eventos: o jogador cria o evento com nome e número de rodadas (data = dia da criação) e registra uma partida por rodada.
  // Partida avulsa continua sendo a que tem evento_id vazio.
  `CREATE TABLE eventos (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     nome TEXT NOT NULL,
     data TEXT NOT NULL,
     rodadas INTEGER NOT NULL CHECK (rodadas BETWEEN 1 AND 30),
     criado_em TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX eventos_user ON eventos(user_id, data);
   ALTER TABLE partidas ADD COLUMN evento_id INTEGER REFERENCES eventos(id) ON DELETE CASCADE;
   ALTER TABLE partidas ADD COLUMN rodada INTEGER;
   CREATE UNIQUE INDEX partidas_rodada ON partidas(evento_id, rodada) WHERE evento_id IS NOT NULL;`,
  // Meu deck em texto livre, para decks que não têm guia de side (quando deck_id é vazio).
  `ALTER TABLE partidas ADD COLUMN meu_deck TEXT NOT NULL DEFAULT '';`,
  // Padroniza nomes de decks repetidos (ex.: Dimir Faeries / UB Faerie) nos matchups e nas partidas já registradas.
  padronizarNomes,
  // Tira o "(mirror)" dos nomes (é o mesmo deck jogado contra si mesmo) e liga as partidas soltas ao matchup do guia.
  // Mesma função da anterior: ela pode rodar de novo sem estragar nada.
  padronizarNomes,
  // Conquistas que o admin concede (as automáticas são calculadas das partidas e não ficam no banco).
  `CREATE TABLE conquistas_concedidas (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     codigo TEXT NOT NULL,
     data TEXT NOT NULL,
     obs TEXT NOT NULL DEFAULT '',
     concedida_por INTEGER REFERENCES users(id) ON DELETE SET NULL,
     criado_em TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX conquistas_user ON conquistas_concedidas(user_id);`,
  // O evento passa a ter o deck do jogador (ele não troca de deck durante o evento). Eventos antigos recebem o deck
  // mais usado nas partidas que já têm; os sem partidas ficam sem deck até o jogador escolher.
  `ALTER TABLE eventos ADD COLUMN deck_id TEXT REFERENCES decks(id) ON DELETE SET NULL;
   ALTER TABLE eventos ADD COLUMN meu_deck TEXT NOT NULL DEFAULT '';
   UPDATE eventos SET deck_id = (SELECT p.deck_id FROM partidas p WHERE p.evento_id=eventos.id AND p.deck_id IS NOT NULL
     GROUP BY p.deck_id ORDER BY COUNT(*) DESC, p.deck_id LIMIT 1);
   UPDATE eventos SET meu_deck = COALESCE((SELECT p.meu_deck FROM partidas p WHERE p.evento_id=eventos.id AND p.meu_deck<>''
     GROUP BY p.meu_deck ORDER BY COUNT(*) DESC, p.meu_deck LIMIT 1), '') WHERE deck_id IS NULL;`,
  // Novo tipo de partida "foguete" (Torneio Foguete). A lista de tipos é uma trava (CHECK) da tabela, e o SQLite não deixa
  // alterá-la: a tabela é refeita igual, com o tipo novo, copiando todas as partidas (mesmos ids) e recriando os índices.
  `CREATE TABLE partidas_nova (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     data TEXT NOT NULL,
     evento TEXT NOT NULL DEFAULT '',
     tipo TEXT NOT NULL DEFAULT 'regular' CHECK (tipo IN ('regular','competitivo','casual','online','foguete')),
     deck_id TEXT REFERENCES decks(id) ON DELETE SET NULL,
     matchup_id INTEGER REFERENCES matchups(id) ON DELETE SET NULL,
     oponente TEXT NOT NULL,
     games TEXT NOT NULL DEFAULT '[]',
     resultado TEXT NOT NULL CHECK (resultado IN ('V','D','E')),
     notas TEXT NOT NULL DEFAULT '',
     criado_em TEXT NOT NULL DEFAULT (datetime('now')),
     evento_id INTEGER REFERENCES eventos(id) ON DELETE CASCADE,
     rodada INTEGER,
     meu_deck TEXT NOT NULL DEFAULT ''
   );
   INSERT INTO partidas_nova (id,user_id,data,evento,tipo,deck_id,matchup_id,oponente,games,resultado,notas,criado_em,evento_id,rodada,meu_deck)
     SELECT id,user_id,data,evento,tipo,deck_id,matchup_id,oponente,games,resultado,notas,criado_em,evento_id,rodada,meu_deck FROM partidas;
   DROP TABLE partidas;
   ALTER TABLE partidas_nova RENAME TO partidas;
   CREATE INDEX partidas_user ON partidas(user_id, data);
   CREATE UNIQUE INDEX partidas_rodada ON partidas(evento_id, rodada) WHERE evento_id IS NOT NULL;`,
  // 10: usuário desativado deixa de aparecer e de entrar no app (ativo=0); os dados dele ficam guardados.
  `ALTER TABLE users ADD COLUMN ativo INTEGER NOT NULL DEFAULT 1;`,
];

// Migração em código (as demais são SQL). Se o nome oficial já existe no mesmo guia, o matchup mantém o nome antigo.
export function padronizarNomes(db) {
  const mus = db.prepare('SELECT id, deck_id, nome FROM matchups ORDER BY deck_id, ordem, id').all();
  for (const m of mus) {
    const novo = nomeOficial(m.nome);
    if (novo !== m.nome && !mus.some(o => o !== m && o.deck_id === m.deck_id && o.nome.toLowerCase() === novo.toLowerCase())) {
      db.prepare('UPDATE matchups SET nome=? WHERE id=?').run(novo, m.id);
      m.nome = novo;
    }
  }
  const porNome = db.prepare('SELECT id FROM matchups WHERE deck_id=? AND lower(nome)=lower(?)');
  for (const p of db.prepare('SELECT id, deck_id, matchup_id, oponente, meu_deck FROM partidas').all()) {
    const op = nomeOficial(p.oponente);
    let mid = p.matchup_id;
    if (!mid && p.deck_id) mid = porNome.get(p.deck_id, op)?.id ?? null; // liga ao matchup do guia, se existir
    db.prepare('UPDATE partidas SET oponente=?, meu_deck=?, matchup_id=? WHERE id=?').run(op, nomeOficial(p.meu_deck), mid, p.id);
  }
}

export function abrirBanco(arquivo) {
  if (arquivo !== ':memory:') fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo);
  // Ajuda para rodar várias operações como uma só (tudo ou nada).
  db.transaction = (fn) => (...args) => {
    db.exec('BEGIN');
    try { const r = fn(...args); db.exec('COMMIT'); return r; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  if (arquivo !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  const versao = db.prepare('PRAGMA user_version').get().user_version;
  for (let i = versao; i < MIGRACOES.length; i++) {
    db.transaction(() => { const m = MIGRACOES[i]; if (typeof m === 'function') m(db); else db.exec(m); db.exec(`PRAGMA user_version = ${i + 1}`); })();
  }
  return db;
}

// Importa os guias de seed/ quando o banco ainda não tem nenhum deck.
export function importarSeed(db, pasta = path.join(raiz, 'seed')) {
  if (db.prepare('SELECT COUNT(*) n FROM decks').get().n > 0) return 0;
  const arquivos = fs.readdirSync(pasta).filter(f => f.endsWith('.json')).sort();
  const insDeck = db.prepare(`INSERT INTO decks (id,nome,formato,cores,cor,resumo,planos,chave,posturas,lista,lista_fonte,fonte,atualizado,ordem)
    VALUES (@id,@nome,@formato,@cores,@cor,@resumo,@planos,@chave,@posturas,@lista,@lista_fonte,@fonte,@atualizado,@ordem)`);
  const insMu = db.prepare(`INSERT INTO matchups (deck_id,nome,postura,entram,saem,dicas,ordem) VALUES (?,?,?,?,?,?,?)`);
  const ordemSeed = ['spy-walls', 'mono-red-madness', 'grixis-affinity', 'dimir-faeries'];
  db.transaction(() => {
    for (const f of arquivos) {
      const d = JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8'));
      const ordem = ordemSeed.indexOf(d.id) >= 0 ? ordemSeed.indexOf(d.id) : 99;
      insDeck.run({
        id: d.id, nome: d.nome, formato: d.formato || 'Pauper', cores: d.cores || '', cor: d.cor || '#e3262b',
        resumo: d.resumo || '', planos: JSON.stringify(d.planos || []), chave: JSON.stringify(d.chave || []),
        posturas: JSON.stringify(d.posturas || {}), lista: JSON.stringify(d.lista || {}),
        lista_fonte: d.lista_fonte || '', fonte: d.fonte || '', atualizado: d.atualizado || '', ordem,
      });
      d.matchups.forEach((m, i) => insMu.run(d.id, nomeOficial(m.d), m.p, JSON.stringify(m.i), JSON.stringify(m.o), JSON.stringify(m.t || []), i));
    }
  })();
  return arquivos.length;
}
