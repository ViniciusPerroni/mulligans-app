import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fazerBackup } from '../src/backup.js';
import { abrirBanco, importarSeed } from '../src/db.js';

test('backup gera uma cópia legível do banco e apaga os antigos', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mull-'));
  const db = abrirBanco(path.join(pasta, 'mulligans.db'));
  importarSeed(db);
  const bk = path.join(pasta, 'backups');
  fs.mkdirSync(bk);
  for (const d of ['2020-01-01', '2020-01-02', '2020-01-03']) fs.writeFileSync(path.join(bk, `mulligans-${d}.db`), '');
  const destino = await fazerBackup(db, bk, 2);
  const copia = new DatabaseSync(destino, { readOnly: true });
  assert.equal(copia.prepare('SELECT COUNT(*) n FROM decks').get().n, 4);
  assert.equal(fs.readdirSync(bk).length, 2);
});
