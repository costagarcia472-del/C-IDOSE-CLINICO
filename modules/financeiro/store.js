'use strict';
// Tabelas NOVAS do financeiro (não tocam em nenhuma tabela antiga). Valores em cêntimos (inteiros).
const SCHEMA = `
CREATE TABLE IF NOT EXISTS fin_payers (uuid TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS fin_prices (
  uuid TEXT PRIMARY KEY, code TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, payer TEXT NOT NULL, unit_minor INTEGER NOT NULL CHECK(unit_minor>=0),
  valid_from TEXT NOT NULL, created_by TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE INDEX IF NOT EXISTS ix_fin_prices ON fin_prices(code,payer,valid_from);
CREATE TABLE IF NOT EXISTS fin_charges (
  uuid TEXT PRIMARY KEY, source_ref TEXT UNIQUE, kind TEXT NOT NULL DEFAULT 'cobranca', patient_id TEXT NOT NULL,
  charged_at TEXT NOT NULL, charged_day TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, qty REAL NOT NULL,
  unit_minor INTEGER NOT NULL, total_minor INTEGER NOT NULL, performed_by TEXT, service TEXT, payer TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente','pago','convenio','isento')),
  reverses_uuid TEXT, reason TEXT, paid_at TEXT, settled_by TEXT, method TEXT, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
  sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE INDEX IF NOT EXISTS ix_fin_charges_pat ON fin_charges(patient_id,charged_day);
CREATE UNIQUE INDEX IF NOT EXISTS ux_fin_reverse_once ON fin_charges(reverses_uuid) WHERE kind='estorno';
CREATE TABLE IF NOT EXISTS fin_unpriced (uuid TEXT PRIMARY KEY, source_ref TEXT NOT NULL UNIQUE, event_json TEXT NOT NULL, created_at TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS fin_audit (uuid TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TRIGGER IF NOT EXISTS fin_charges_no_delete BEFORE DELETE ON fin_charges BEGIN SELECT RAISE(ABORT,'Lançamentos não podem ser apagados: crie um estorno'); END;
CREATE TRIGGER IF NOT EXISTS fin_charges_immutable BEFORE UPDATE OF uuid,source_ref,kind,patient_id,charged_at,charged_day,code,name,type,qty,unit_minor,total_minor,performed_by,service,payer,reverses_uuid,reason,created_by,created_at ON fin_charges
  BEGIN SELECT RAISE(ABORT,'Lançamento não pode ser alterado: crie estorno ou ajuste'); END;
CREATE TRIGGER IF NOT EXISTS fin_charges_final BEFORE UPDATE OF status ON fin_charges WHEN OLD.status IN ('pago','isento') OR (OLD.status='convenio' AND NEW.status NOT IN ('convenio','pago'))
  BEGIN SELECT RAISE(ABORT,'Lançamento já liquidado não pode ser alterado'); END;
CREATE TRIGGER IF NOT EXISTS fin_prices_no_update BEFORE UPDATE ON fin_prices BEGIN SELECT RAISE(ABORT,'Preços históricos são imutáveis: crie uma nova versão'); END;
CREATE TRIGGER IF NOT EXISTS fin_prices_no_delete BEFORE DELETE ON fin_prices BEGIN SELECT RAISE(ABORT,'Preços históricos não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_no_delete BEFORE DELETE ON fin_audit BEGIN SELECT RAISE(ABORT,'Auditoria não pode ser apagada'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_no_update BEFORE UPDATE ON fin_audit BEGIN SELECT RAISE(ABORT,'Auditoria é imutável'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { SCHEMA, init };
