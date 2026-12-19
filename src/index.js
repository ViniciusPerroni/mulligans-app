import path from 'node:path';
import { criarApp } from './app.js';
import { garantirAdmin } from './auth.js';
import { agendarBackups } from './backup.js';
import { abrirBanco, importarSeed } from './db.js';

const pastaDados = process.env.DATA_DIR || './data';
const db = abrirBanco(path.join(pastaDados, 'mulligans.db'));

const n = importarSeed(db);
if (n) console.log(`Importados ${n} guias da pasta seed/.`);
if (garantirAdmin(db, { email: process.env.ADMIN_EMAIL, senha: process.env.ADMIN_PASSWORD, nome: process.env.ADMIN_NAME })) {
  console.log(`Admin criado: ${process.env.ADMIN_EMAIL}`);
}
db.prepare(`DELETE FROM sessions WHERE expira_em <= datetime('now')`).run();
agendarBackups(db, path.join(pastaDados, 'backups'), Number(process.env.BACKUP_DIAS || 14));

const app = criarApp(db, { codigoCadastro: process.env.REGISTRATION_CODE || '' });
const porta = Number(process.env.PORT || 3000);
const servidor = app.listen(porta, () => console.log(`Mulligans rodando na porta ${porta}`));

const parar = () => { servidor.close(() => { db.close(); process.exit(0); }); };
process.on('SIGTERM', parar);
process.on('SIGINT', parar);
