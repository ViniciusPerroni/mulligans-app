import fs from 'node:fs';
import path from 'node:path';

// Backup diário do banco: uma cópia por dia em <pasta>, mantendo as últimas `manter`.
export async function fazerBackup(db, pasta, manter = 14) {
  fs.mkdirSync(pasta, { recursive: true });
  const dia = new Date().toISOString().slice(0, 10);
  const destino = path.join(pasta, `mulligans-${dia}.db`);
  if (!fs.existsSync(destino)) db.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
  const antigos = fs.readdirSync(pasta).filter(f => /^mulligans-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort().slice(0, -manter);
  for (const f of antigos) fs.rmSync(path.join(pasta, f));
  return destino;
}

export function agendarBackups(db, pasta, manter) {
  const rodar = () => fazerBackup(db, pasta, manter).catch(e => console.error('Falha no backup:', e));
  rodar();
  return setInterval(rodar, 6 * 3600_000).unref(); // confere a cada 6 h; grava no máximo um por dia
}
