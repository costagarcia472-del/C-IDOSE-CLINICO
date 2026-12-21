'use strict';
// Abertura da base de dados LOCAL da aplicação (a do CÉIDOSE Windows; a do v5 é só lida pelo adaptador).
// Produção: better-sqlite3 (Electron 22 / Node 16). Testes: node:sqlite (Node >= 22.5) como alternativa.
function openDb(file) {
  let BS = null; try { BS = require('better-sqlite3'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  if (BS) { const db = new BS(file); db.pragma('journal_mode = WAL'); db.pragma('synchronous = NORMAL'); db.pragma('foreign_keys = ON'); return { driver: 'better-sqlite3', db }; }
  const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode=WAL'); db.exec('PRAGMA foreign_keys=ON'); return { driver: 'node:sqlite', db };
}
// Transacção: várias gravações de um pedido são atómicas (tudo ou nada). Excepção: um erro FORBIDDEN confirma (só gravou a auditoria da recusa).
const depth = new WeakMap();
function tx(db, fn) {
  const d = depth.get(db) || 0; if (d > 0) return fn();
  db.exec('BEGIN IMMEDIATE'); depth.set(db, 1);
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec(e && e.code === 'FORBIDDEN' ? 'COMMIT' : 'ROLLBACK'); } catch (_) { } throw e; }
  finally { depth.set(db, 0); }
}
module.exports = { openDb, tx };
