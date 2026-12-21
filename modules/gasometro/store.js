'use strict';
// Tabelas NOVAS do módulo gasómetro. Aceita better-sqlite3 (app Windows) ou node:sqlite (testes): ambos têm prepare().run/get/all e exec().
// Nenhuma tabela antiga é tocada. Resultados são imutáveis: triggers impedem apagar e alterar dados.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS gas_config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gas_orders (
  uuid TEXT PRIMARY KEY, sample_id TEXT NOT NULL UNIQUE, patient_id TEXT NOT NULL, patient_name TEXT NOT NULL DEFAULT '',
  tests TEXT NOT NULL DEFAULT 'GASO', priority TEXT NOT NULL DEFAULT 'R', requested_at TEXT NOT NULL, requested_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente', comm_error TEXT, sent_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  sync_state TEXT NOT NULL DEFAULT 'pendente', sync_at TEXT);
CREATE TABLE IF NOT EXISTS gas_results (
  uuid TEXT PRIMARY KEY, order_uuid TEXT, sample_id TEXT, patient_id TEXT, patient_name_raw TEXT,
  link_status TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'recebido',
  collected_at TEXT, resulted_at TEXT, received_at TEXT NOT NULL, sample_type TEXT,
  params_json TEXT NOT NULL, extras_json TEXT NOT NULL DEFAULT '[]', has_critical INTEGER NOT NULL DEFAULT 0,
  raw_message TEXT, message_control_id TEXT UNIQUE, supersedes_uuid TEXT, superseded_by TEXT, correction_reason TEXT,
  created_by TEXT NOT NULL, validated_by TEXT, validated_at TEXT, linked_by TEXT, linked_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pendente', sync_at TEXT);
CREATE INDEX IF NOT EXISTS ix_gas_results_patient ON gas_results(patient_id);
CREATE INDEX IF NOT EXISTS ix_gas_results_link ON gas_results(link_status);
CREATE TABLE IF NOT EXISTS gas_comm_log (
  uuid TEXT PRIMARY KEY, ts TEXT NOT NULL, direction TEXT NOT NULL, command TEXT NOT NULL, request TEXT, response TEXT,
  ok INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 1, error TEXT, user_id TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS gas_audit (
  uuid TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TRIGGER IF NOT EXISTS gas_results_no_delete BEFORE DELETE ON gas_results BEGIN SELECT RAISE(ABORT,'Resultados de gasometria não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS gas_results_immutable BEFORE UPDATE OF uuid, order_uuid, sample_id, patient_name_raw, source, collected_at, resulted_at, received_at, sample_type, params_json, extras_json, has_critical, raw_message, message_control_id, supersedes_uuid, correction_reason, created_by ON gas_results
  BEGIN SELECT RAISE(ABORT,'Dados do resultado são imutáveis: corrija com novo registo'); END;
CREATE TRIGGER IF NOT EXISTS gas_results_validated_lock BEFORE UPDATE OF status, patient_id, link_status ON gas_results WHEN OLD.status='validado' AND (NEW.status<>'validado' OR NEW.patient_id IS NOT OLD.patient_id)
  BEGIN SELECT RAISE(ABORT,'Resultado validado não pode ser alterado'); END;
CREATE TRIGGER IF NOT EXISTS gas_results_superseded_once BEFORE UPDATE OF superseded_by ON gas_results WHEN OLD.superseded_by IS NOT NULL
  BEGIN SELECT RAISE(ABORT,'Resultado já corrigido'); END;
CREATE TRIGGER IF NOT EXISTS gas_comm_no_delete BEFORE DELETE ON gas_comm_log BEGIN SELECT RAISE(ABORT,'Log de comunicação não pode ser apagado'); END;
CREATE TRIGGER IF NOT EXISTS gas_audit_no_delete BEFORE DELETE ON gas_audit BEGIN SELECT RAISE(ABORT,'Auditoria não pode ser apagada'); END;
CREATE TRIGGER IF NOT EXISTS gas_audit_no_update BEFORE UPDATE OF user_id, action, target, detail, ts ON gas_audit BEGIN SELECT RAISE(ABORT,'Auditoria é imutável'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { SCHEMA, init };
