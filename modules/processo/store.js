'use strict';
// Processo do paciente (v0.10.0): tabelas NOVAS (UUID). Terapêutica e Gasometria no formato do CEIDOSE V5 DEMO.
// Nada é apagado nem alterado: anula-se com motivo. As tabelas anteriores (rx_*, gas_*) são apenas lidas.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS pp_terapeutica (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, patient_id TEXT NOT NULL, meta TEXT NOT NULL, items TEXT NOT NULL, alerts TEXT,
 by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa','anulada')),
 void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pp_t_pat ON pp_terapeutica(patient_id, at);
CREATE TABLE IF NOT EXISTS pp_gasometria (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, sample_type TEXT NOT NULL, inputs TEXT NOT NULL, pf REAL, interp TEXT NOT NULL, engine TEXT NOT NULL,
 by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activo' CHECK(status IN ('activo','anulado')),
 void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pp_g_pat ON pp_gasometria(patient_id, at);
CREATE TABLE IF NOT EXISTS pp_logs (id TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, user_role TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT, detail TEXT);
CREATE TRIGGER IF NOT EXISTS pp_logs_nodel BEFORE DELETE ON pp_logs BEGIN SELECT RAISE(ABORT,'Registos do processo não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS pp_logs_noupd BEFORE UPDATE ON pp_logs BEGIN SELECT RAISE(ABORT,'Registos do processo são imutáveis'); END;
CREATE TRIGGER IF NOT EXISTS pp_t_nodel BEFORE DELETE ON pp_terapeutica BEGIN SELECT RAISE(ABORT,'Terapêutica não é apagada: anula-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS pp_t_immut BEFORE UPDATE OF number, patient_id, meta, items, alerts, by_id, at ON pp_terapeutica BEGIN SELECT RAISE(ABORT,'Terapêutica imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS pp_t_closed BEFORE UPDATE OF status ON pp_terapeutica WHEN OLD.status='anulada' BEGIN SELECT RAISE(ABORT,'Terapêutica já anulada'); END;
CREATE TRIGGER IF NOT EXISTS pp_g_nodel BEFORE DELETE ON pp_gasometria BEGIN SELECT RAISE(ABORT,'Gasometria não é apagada: anula-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS pp_g_immut BEFORE UPDATE OF patient_id, sample_type, inputs, pf, interp, engine, by_id, at ON pp_gasometria BEGIN SELECT RAISE(ABORT,'Gasometria imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS pp_g_closed BEFORE UPDATE OF status ON pp_gasometria WHEN OLD.status='anulado' BEGIN SELECT RAISE(ABORT,'Gasometria já anulada'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { init, SCHEMA };
