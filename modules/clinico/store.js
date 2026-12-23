'use strict';
// Tabelas do CÉIDOSE como sistema principal: doentes, internamentos, actos, dispositivos, farmácia. Ids sempre únicos (PK + UUID).
// Nada é apagado: anula-se com motivo; o log de auditoria é imutável.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS cl_patients (id TEXT PRIMARY KEY, source_ref TEXT UNIQUE, process TEXT UNIQUE, name TEXT NOT NULL, sex TEXT, birth_date TEXT, age REAL, weight REAL, diagnosis TEXT, service TEXT, payer TEXT, type TEXT, v5_doc TEXT, created_at TEXT NOT NULL, created_by TEXT, updated_at TEXT, updated_by TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE INDEX IF NOT EXISTS ix_cl_pat_name ON cl_patients(name);
CREATE TABLE IF NOT EXISTS cl_admissions (id TEXT PRIMARY KEY, source_ref TEXT UNIQUE, patient_id TEXT NOT NULL REFERENCES cl_patients(id), bed TEXT, service TEXT, diagnosis TEXT, admitted_at TEXT NOT NULL, discharged_at TEXT, outcome TEXT, destination TEXT, created_at TEXT NOT NULL, created_by TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE UNIQUE INDEX IF NOT EXISTS ux_cl_adm_open ON cl_admissions(patient_id) WHERE discharged_at IS NULL;
CREATE TABLE IF NOT EXISTS cl_act_types (code TEXT PRIMARY KEY, label TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'procedimento', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS cl_acts (id TEXT PRIMARY KEY, source_ref TEXT UNIQUE, patient_id TEXT NOT NULL REFERENCES cl_patients(id), kind TEXT NOT NULL, code TEXT NOT NULL, label TEXT NOT NULL, at TEXT NOT NULL, ended_at TEXT, duration_min REAL, performer_id TEXT, performer_name TEXT, performer_category TEXT, service TEXT, status TEXT NOT NULL DEFAULT 'realizado', notes TEXT, void_reason TEXT, voided_by TEXT, voided_at TEXT, created_at TEXT NOT NULL, created_by TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE INDEX IF NOT EXISTS ix_cl_acts_pat ON cl_acts(patient_id, at);
CREATE TABLE IF NOT EXISTS cl_devices (id TEXT PRIMARY KEY, source_ref TEXT UNIQUE, patient_id TEXT NOT NULL REFERENCES cl_patients(id), type TEXT NOT NULL, site TEXT, inserted_at TEXT NOT NULL, removed_at TEXT, status TEXT NOT NULL DEFAULT 'activo', notes TEXT, created_at TEXT NOT NULL, created_by TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS cl_meds (id TEXT PRIMARY KEY, source_ref TEXT UNIQUE, name TEXT NOT NULL, strength TEXT, form TEXT, unit TEXT, qty REAL NOT NULL DEFAULT 0 CHECK(qty >= 0), min_stock REAL, expiry TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, created_by TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS cl_stock (id TEXT PRIMARY KEY, source_ref TEXT UNIQUE, med_id TEXT NOT NULL REFERENCES cl_meds(id), type TEXT NOT NULL, qty REAL NOT NULL, balance_after REAL, at TEXT NOT NULL, by_id TEXT, by_name TEXT, note TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS cl_admins (id TEXT PRIMARY KEY, source_ref TEXT UNIQUE, patient_id TEXT NOT NULL REFERENCES cl_patients(id), med_id TEXT, med_name TEXT NOT NULL, dose TEXT, route TEXT, qty_used REAL, at TEXT NOT NULL, by_id TEXT, by_name TEXT, voided INTEGER NOT NULL DEFAULT 0, void_reason TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS cl_audit (uuid TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, user_role TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT, detail TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TRIGGER IF NOT EXISTS cl_audit_nodel BEFORE DELETE ON cl_audit BEGIN SELECT RAISE(ABORT,'Auditoria não pode ser apagada'); END;
CREATE TRIGGER IF NOT EXISTS cl_audit_noupd BEFORE UPDATE ON cl_audit BEGIN SELECT RAISE(ABORT,'Auditoria é imutável'); END;
CREATE TRIGGER IF NOT EXISTS cl_pat_nodel BEFORE DELETE ON cl_patients BEGIN SELECT RAISE(ABORT,'Doentes não são apagados'); END;
CREATE TRIGGER IF NOT EXISTS cl_adm_nodel BEFORE DELETE ON cl_admissions BEGIN SELECT RAISE(ABORT,'Internamentos não são apagados'); END;
CREATE TRIGGER IF NOT EXISTS cl_acts_nodel BEFORE DELETE ON cl_acts BEGIN SELECT RAISE(ABORT,'Actos não são apagados: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS cl_acts_immut BEFORE UPDATE OF patient_id, code, at, performer_id, source_ref ON cl_acts BEGIN SELECT RAISE(ABORT,'Acto imutável: anule e registe de novo'); END;
CREATE TABLE IF NOT EXISTS cl_notes (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES cl_patients(id), admission_id TEXT, format TEXT NOT NULL CHECK(format IN ('SOAP','DARP')), f1 TEXT, f2 TEXT NOT NULL DEFAULT '', f3 TEXT NOT NULL DEFAULT '', f4 TEXT NOT NULL DEFAULT '', at TEXT NOT NULL, author_id TEXT NOT NULL, author_name TEXT, author_role TEXT, service TEXT, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activa', void_reason TEXT, voided_by TEXT, voided_at TEXT);
CREATE INDEX IF NOT EXISTS ix_cl_notes_pat ON cl_notes(patient_id, at);
CREATE TRIGGER IF NOT EXISTS cl_notes_nodel BEFORE DELETE ON cl_notes BEGIN SELECT RAISE(ABORT,'Notas clínicas não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS cl_notes_immut BEFORE UPDATE OF patient_id, format, f1, f2, f3, f4, at, author_id ON cl_notes BEGIN SELECT RAISE(ABORT,'Nota imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS cl_stock_nodel BEFORE DELETE ON cl_stock BEGIN SELECT RAISE(ABORT,'Movimentos de stock não são apagados'); END;
CREATE TRIGGER IF NOT EXISTS cl_stock_noupd BEFORE UPDATE ON cl_stock BEGIN SELECT RAISE(ABORT,'Movimentos de stock são imutáveis'); END;
CREATE TRIGGER IF NOT EXISTS cl_admins_nodel BEFORE DELETE ON cl_admins BEGIN SELECT RAISE(ABORT,'Administrações não são apagadas: anulam-se com motivo'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { SCHEMA, init };
