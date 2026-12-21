'use strict';
// Tabelas NOVAS do desempenho. Nenhum nome de doente é guardado: só uma referência pseudonimizada (HMAC).
const SCHEMA = `
CREATE TABLE IF NOT EXISTS perf_professionals (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('medico','enfermeiro','tecnico_laboratorio','recepcionista')), service TEXT NOT NULL, user_role TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS perf_attendances (uuid TEXT PRIMARY KEY, source_ref TEXT NOT NULL UNIQUE, professional_id TEXT NOT NULL, patient_ref TEXT NOT NULL, service TEXT NOT NULL, admitted_at TEXT, started_at TEXT NOT NULL, ended_at TEXT, complete INTEGER, created_at TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE INDEX IF NOT EXISTS ix_perf_att ON perf_attendances(professional_id, started_at);
CREATE INDEX IF NOT EXISTS ix_perf_att_pat ON perf_attendances(patient_ref, service, started_at);
CREATE TABLE IF NOT EXISTS perf_procedures (uuid TEXT PRIMARY KEY, source_ref TEXT NOT NULL UNIQUE, professional_id TEXT NOT NULL, type TEXT NOT NULL, qty REAL NOT NULL DEFAULT 1, at TEXT NOT NULL, service TEXT, created_at TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS perf_shifts (uuid TEXT PRIMARY KEY, professional_id TEXT NOT NULL, day TEXT NOT NULL, scheduled_start TEXT, scheduled_end TEXT, actual_start TEXT, actual_end TEXT, created_at TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente', UNIQUE(professional_id, day));
CREATE TABLE IF NOT EXISTS perf_audit (uuid TEXT PRIMARY KEY, ts TEXT NOT NULL, viewer_id TEXT NOT NULL, viewer_role TEXT NOT NULL, subject TEXT NOT NULL, action TEXT NOT NULL, detail TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TRIGGER IF NOT EXISTS perf_att_no_delete BEFORE DELETE ON perf_attendances BEGIN SELECT RAISE(ABORT,'Registos de desempenho não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS perf_att_immutable BEFORE UPDATE OF source_ref, professional_id, patient_ref, service, admitted_at, started_at ON perf_attendances BEGIN SELECT RAISE(ABORT,'Registo imutável'); END;
CREATE TRIGGER IF NOT EXISTS perf_proc_no_delete BEFORE DELETE ON perf_procedures BEGIN SELECT RAISE(ABORT,'Registos de desempenho não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS perf_proc_no_update BEFORE UPDATE ON perf_procedures BEGIN SELECT RAISE(ABORT,'Registo imutável'); END;
CREATE TRIGGER IF NOT EXISTS perf_shift_no_delete BEFORE DELETE ON perf_shifts BEGIN SELECT RAISE(ABORT,'Registos de assiduidade não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS perf_shift_clock_once BEFORE UPDATE ON perf_shifts WHEN (OLD.actual_start IS NOT NULL AND NEW.actual_start IS NOT OLD.actual_start) OR (OLD.actual_end IS NOT NULL AND NEW.actual_end IS NOT OLD.actual_end) OR NEW.professional_id<>OLD.professional_id OR NEW.day<>OLD.day BEGIN SELECT RAISE(ABORT,'Ponto já registado: não pode ser alterado'); END;
CREATE TRIGGER IF NOT EXISTS perf_audit_no_delete BEFORE DELETE ON perf_audit BEGIN SELECT RAISE(ABORT,'Log de consultas não pode ser apagado'); END;
CREATE TRIGGER IF NOT EXISTS perf_audit_no_update BEFORE UPDATE ON perf_audit BEGIN SELECT RAISE(ABORT,'Log de consultas é imutável'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { SCHEMA, init };
