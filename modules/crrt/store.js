'use strict';
// UCI > CRRT: tabelas NOVAS (nada do v0.4.0 é alterado). Sessões, evolução hora a hora e balanço hídrico. Imutáveis: anulam-se com motivo.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS crrt_sessions (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, admission_ref TEXT, machine TEXT NOT NULL, kit TEXT NOT NULL, therapy TEXT NOT NULL CHECK(therapy IN ('CVVH','CVVHD','CVVHDF','SCUF')),
 start_at TEXT NOT NULL, end_at TEXT, planned_min REAL NOT NULL, blood_flow REAL NOT NULL, dialysate REAL NOT NULL DEFAULT 0, pre_repl REAL NOT NULL DEFAULT 0, post_repl REAL NOT NULL DEFAULT 0, fluid_loss REAL NOT NULL DEFAULT 0,
 anticoag TEXT NOT NULL CHECK(anticoag IN ('Sem','Heparina','Citrato')), heparin_rate REAL, heparin_bolus REAL, temp REAL, weight_used REAL, service TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, created_name TEXT, created_role TEXT, status TEXT NOT NULL DEFAULT 'activa', void_reason TEXT, voided_by TEXT, voided_at TEXT);
CREATE INDEX IF NOT EXISTS ix_crrt_s_pat ON crrt_sessions(patient_id, start_at);
CREATE TABLE IF NOT EXISTS crrt_evols (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES crrt_sessions(id), at TEXT NOT NULL, inlet REAL, ret REAL, ptm REAL, dp REAL, loss_acc REAL NOT NULL DEFAULT 0, dial_acc REAL NOT NULL DEFAULT 0, repl_acc REAL NOT NULL DEFAULT 0, note TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, created_name TEXT, created_role TEXT, status TEXT NOT NULL DEFAULT 'activa', void_reason TEXT, voided_by TEXT, voided_at TEXT);
CREATE INDEX IF NOT EXISTS ix_crrt_e_s ON crrt_evols(session_id, at);
CREATE TABLE IF NOT EXISTS crrt_balance (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, at TEXT NOT NULL, dir TEXT NOT NULL CHECK(dir IN ('in','out')), cat TEXT NOT NULL, ml REAL NOT NULL CHECK(ml>0), session_id TEXT, evol_id TEXT, auto INTEGER NOT NULL DEFAULT 0, note TEXT, service TEXT,
 created_at TEXT NOT NULL, created_by TEXT NOT NULL, created_name TEXT, created_role TEXT, status TEXT NOT NULL DEFAULT 'activa', void_reason TEXT, voided_by TEXT, voided_at TEXT);
CREATE INDEX IF NOT EXISTS ix_crrt_b_pat ON crrt_balance(patient_id, at);
CREATE TABLE IF NOT EXISTS crrt_audit (uuid TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, user_role TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT, detail TEXT);
CREATE TRIGGER IF NOT EXISTS crrt_audit_nodel BEFORE DELETE ON crrt_audit BEGIN SELECT RAISE(ABORT,'Auditoria CRRT não pode ser apagada'); END;
CREATE TRIGGER IF NOT EXISTS crrt_audit_noupd BEFORE UPDATE ON crrt_audit BEGIN SELECT RAISE(ABORT,'Auditoria CRRT é imutável'); END;
CREATE TRIGGER IF NOT EXISTS crrt_s_nodel BEFORE DELETE ON crrt_sessions BEGIN SELECT RAISE(ABORT,'Sessões CRRT não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS crrt_s_immut BEFORE UPDATE OF patient_id, machine, kit, therapy, start_at, planned_min, blood_flow, dialysate, pre_repl, post_repl, fluid_loss, anticoag, heparin_rate, heparin_bolus, temp, created_by ON crrt_sessions BEGIN SELECT RAISE(ABORT,'Sessão CRRT imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS crrt_s_end_once BEFORE UPDATE OF end_at ON crrt_sessions WHEN OLD.end_at IS NOT NULL BEGIN SELECT RAISE(ABORT,'O fim da sessão já foi registado'); END;
CREATE TRIGGER IF NOT EXISTS crrt_e_nodel BEFORE DELETE ON crrt_evols BEGIN SELECT RAISE(ABORT,'Evoluções não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS crrt_e_immut BEFORE UPDATE OF session_id, at, inlet, ret, ptm, dp, loss_acc, dial_acc, repl_acc, note, created_by ON crrt_evols BEGIN SELECT RAISE(ABORT,'Evolução imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS crrt_b_nodel BEFORE DELETE ON crrt_balance BEGIN SELECT RAISE(ABORT,'Lançamentos do balanço não são apagados: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS crrt_b_immut BEFORE UPDATE OF patient_id, at, dir, cat, ml, session_id, evol_id, auto, created_by ON crrt_balance BEGIN SELECT RAISE(ABORT,'Lançamento imutável: anule e registe de novo'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { SCHEMA, init };
