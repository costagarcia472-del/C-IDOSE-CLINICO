'use strict';
// Calculadora dialítica (v0.8.0): tabelas NOVAS com UUID. Nada se apaga nem se altera: anula-se com motivo.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS dl_registos (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('calculo','prescricao')), number TEXT UNIQUE, patient_id TEXT NOT NULL, service TEXT, bed TEXT, tipo TEXT NOT NULL, machine TEXT NOT NULL, modo TEXT, weight REAL,
 inputs TEXT NOT NULL, results TEXT NOT NULL, warnings TEXT, justification TEXT, note TEXT, by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'activo' CHECK(status IN ('activo','anulado')), void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_dl_pat ON dl_registos(patient_id, at);
CREATE TABLE IF NOT EXISTS dl_logs (id TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, user_role TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT, detail TEXT);
CREATE TRIGGER IF NOT EXISTS dl_logs_nodel BEFORE DELETE ON dl_logs BEGIN SELECT RAISE(ABORT,'Registos da calculadora dialítica não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS dl_logs_noupd BEFORE UPDATE ON dl_logs BEGIN SELECT RAISE(ABORT,'Registos da calculadora dialítica são imutáveis'); END;
CREATE TRIGGER IF NOT EXISTS dl_r_nodel BEFORE DELETE ON dl_registos BEGIN SELECT RAISE(ABORT,'Registos dialíticos não são apagados: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS dl_r_immut BEFORE UPDATE OF kind, number, patient_id, service, bed, tipo, machine, modo, weight, inputs, results, warnings, justification, note, by_id, at ON dl_registos BEGIN SELECT RAISE(ABORT,'Registo dialítico imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS dl_r_closed BEFORE UPDATE OF status ON dl_registos WHEN OLD.status='anulado' BEGIN SELECT RAISE(ABORT,'Registo já anulado'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { init, SCHEMA };
