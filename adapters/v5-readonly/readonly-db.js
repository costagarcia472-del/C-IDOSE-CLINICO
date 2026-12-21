'use strict';
// Ligação SÓ DE LEITURA à base de dados do v5. Três barreiras:
//  1) o ficheiro abre-se em modo só-de-leitura (flag do motor SQLite);
//  2) PRAGMA query_only=1;
//  3) esta classe só aceita uma única instrução SELECT/WITH (qualquer outra é recusada antes de chegar ao motor).
// Compatível com Node 16 / Electron 22 (better-sqlite3). O node:sqlite (Node >= 22.5) só é usado como alternativa nos testes.
const fs = require('fs');

function openDriver(file) {
  let BS = null;
  try { BS = require('better-sqlite3'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  if (BS) { const db = new BS(file, { readonly: true, fileMustExist: true }); return { driver: 'better-sqlite3', db }; }
  const { DatabaseSync } = require('node:sqlite'); // só existe a partir do Node 22.5
  return { driver: 'node:sqlite', db: new DatabaseSync(file, { readOnly: true }) };
}
const OK_SQL = /^\s*(select|with)\b/i;
class ReadOnlyDb {
  constructor(file) {
    if (!fs.existsSync(file)) throw new Error('Base de dados do v5 não encontrada: ' + file);
    const d = openDriver(file); this.driver = d.driver; this.db = d.db; this.db.exec('PRAGMA query_only=1');
  }
  all(sql, params) {
    if (!OK_SQL.test(sql) || /;\s*\S/.test(sql)) throw new Error('Adaptador só-de-leitura: instrução recusada (apenas SELECT)');
    const st = this.db.prepare(sql); return st.all.apply(st, params || []);
  }
  close() { try { this.db.close(); } catch (e) { } }
}
module.exports = { ReadOnlyDb };
