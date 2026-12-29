'use strict';
// Terapêutica (v0.7.0): tabelas NOVAS, todas com UUID (TEXT). Nada é apagado nem alterado: anula-se com motivo.
// `sync_state`/`updated_at` preparam a sincronização sem duplicar (o UUID identifica o registo).
const SCHEMA = `
CREATE TABLE IF NOT EXISTS rx_condicoes (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, cond TEXT NOT NULL, note TEXT, by_id TEXT NOT NULL, by_name TEXT, at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa','anulada')), void_reason TEXT, voided_by TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_rx_cond_pat ON rx_condicoes(patient_id, status);
CREATE TABLE IF NOT EXISTS rx_prescricoes (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, patient_id TEXT NOT NULL, service TEXT, bed TEXT, diagnosis TEXT, weight REAL, age_label TEXT, age_years REAL, conditions TEXT, note TEXT,
 status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa','anulada')), by_id TEXT NOT NULL, by_name TEXT, at TEXT NOT NULL, void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_rx_p_pat ON rx_prescricoes(patient_id, at);
CREATE TABLE IF NOT EXISTS rx_itens (id TEXT PRIMARY KEY, prescricao_id TEXT NOT NULL REFERENCES rx_prescricoes(id), seq INTEGER NOT NULL, drug_id TEXT, name TEXT NOT NULL, dose REAL, dose_unit TEXT, conc REAL, conc_unit TEXT, rate_ml_h REAL, volume_ml REAL, zone TEXT,
 via TEXT, freq TEXT, obs TEXT, prep TEXT, warnings TEXT, justification TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_rx_i_p ON rx_itens(prescricao_id);
CREATE TABLE IF NOT EXISTS rx_calculos (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, drug_id TEXT NOT NULL, drug_name TEXT NOT NULL, weight REAL NOT NULL, age_years REAL, dose REAL NOT NULL, dose_unit TEXT, conc REAL, conc_unit TEXT, rate_ml_h REAL, volume_ml REAL, zone TEXT, result TEXT, note TEXT,
 by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activo' CHECK(status IN ('activo','anulado')), void_reason TEXT, voided_by TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_rx_c_pat ON rx_calculos(patient_id, at);
CREATE TABLE IF NOT EXISTS rx_logs (id TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, user_role TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT, detail TEXT);
CREATE TRIGGER IF NOT EXISTS rx_logs_nodel BEFORE DELETE ON rx_logs BEGIN SELECT RAISE(ABORT,'Registos de terapêutica não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS rx_logs_noupd BEFORE UPDATE ON rx_logs BEGIN SELECT RAISE(ABORT,'Registos de terapêutica são imutáveis'); END;
CREATE TRIGGER IF NOT EXISTS rx_cond_nodel BEFORE DELETE ON rx_condicoes BEGIN SELECT RAISE(ABORT,'Condições não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS rx_cond_immut BEFORE UPDATE OF patient_id, cond, note, by_id, at ON rx_condicoes BEGIN SELECT RAISE(ABORT,'Condição imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS rx_cond_closed BEFORE UPDATE OF status ON rx_condicoes WHEN OLD.status='anulada' BEGIN SELECT RAISE(ABORT,'Condição já anulada'); END;
CREATE TRIGGER IF NOT EXISTS rx_p_nodel BEFORE DELETE ON rx_prescricoes BEGIN SELECT RAISE(ABORT,'Prescrições não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS rx_p_immut BEFORE UPDATE OF number, patient_id, service, bed, diagnosis, weight, age_label, age_years, conditions, note, by_id, at ON rx_prescricoes BEGIN SELECT RAISE(ABORT,'Prescrição imutável: anule e prescreva de novo'); END;
CREATE TRIGGER IF NOT EXISTS rx_p_closed BEFORE UPDATE OF status ON rx_prescricoes WHEN OLD.status='anulada' BEGIN SELECT RAISE(ABORT,'Prescrição já anulada'); END;
CREATE TRIGGER IF NOT EXISTS rx_i_nodel BEFORE DELETE ON rx_itens BEGIN SELECT RAISE(ABORT,'Itens de prescrição não são apagados'); END;
CREATE TRIGGER IF NOT EXISTS rx_i_noupd BEFORE UPDATE OF prescricao_id, seq, drug_id, name, dose, dose_unit, conc, conc_unit, rate_ml_h, volume_ml, zone, via, freq, obs, prep, warnings, justification ON rx_itens BEGIN SELECT RAISE(ABORT,'Itens de prescrição são imutáveis'); END;
CREATE TRIGGER IF NOT EXISTS rx_c_nodel BEFORE DELETE ON rx_calculos BEGIN SELECT RAISE(ABORT,'Cálculos não são apagados: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS rx_c_immut BEFORE UPDATE OF patient_id, drug_id, drug_name, weight, age_years, dose, dose_unit, conc, conc_unit, rate_ml_h, volume_ml, zone, result, note, by_id, at ON rx_calculos BEGIN SELECT RAISE(ABORT,'Cálculo imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS rx_c_closed BEFORE UPDATE OF status ON rx_calculos WHEN OLD.status='anulado' BEGIN SELECT RAISE(ABORT,'Cálculo já anulado'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { init, SCHEMA };
