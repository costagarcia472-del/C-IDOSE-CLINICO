'use strict';
// Prescrição dialítica guiada (v0.9.0): tabelas NOVAS (UUID). Nada se apaga nem se altera: anula-se com motivo.
// dg_prescricoes: proposta -> aprovada | rejeitada | anulada. O instantâneo (snapshot) dos dados e das versões é imutável.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS dg_labs (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, analito TEXT NOT NULL, valor REAL NOT NULL, unidade TEXT NOT NULL, valor_orig REAL NOT NULL, unidade_orig TEXT NOT NULL, collected_at TEXT NOT NULL, ref TEXT, note TEXT,
 by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activo' CHECK(status IN ('activo','anulado')), void_reason TEXT, voided_by TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_dg_labs ON dg_labs(patient_id, analito, collected_at);
CREATE TABLE IF NOT EXISTS dg_prescricoes (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, patient_id TEXT NOT NULL, service TEXT, bed TEXT, tipo TEXT NOT NULL, machine TEXT NOT NULL, modo TEXT, weight REAL NOT NULL,
 inputs TEXT NOT NULL, results TEXT NOT NULL, warnings TEXT, snapshot TEXT NOT NULL, snapshot_sha256 TEXT NOT NULL, justification TEXT,
 proposed_by TEXT NOT NULL, proposed_by_name TEXT, proposed_by_role TEXT, proposed_at TEXT NOT NULL, expires_at TEXT NOT NULL,
 estado TEXT NOT NULL DEFAULT 'proposta' CHECK(estado IN ('proposta','aprovada','rejeitada','anulada')), decided_by TEXT, decided_by_name TEXT, decided_at TEXT, decision_note TEXT, approval_sha256 TEXT,
 void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_dg_p_pat ON dg_prescricoes(patient_id, proposed_at);
CREATE TABLE IF NOT EXISTS dg_sessoes (id TEXT PRIMARY KEY, prescricao_id TEXT NOT NULL REFERENCES dg_prescricoes(id), patient_id TEXT NOT NULL, service TEXT, inicio TEXT NOT NULL, fim TEXT, entregue TEXT,
 by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, at TEXT NOT NULL, ended_by TEXT, ended_by_name TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_dg_s_pat ON dg_sessoes(patient_id, inicio);
CREATE TABLE IF NOT EXISTS dg_paragens (id TEXT PRIMARY KEY, sessao_id TEXT NOT NULL REFERENCES dg_sessoes(id), inicio TEXT NOT NULL, fim TEXT, motivo TEXT NOT NULL,
 by_id TEXT NOT NULL, by_name TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa','anulada')), void_reason TEXT, voided_by TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_dg_pa ON dg_paragens(sessao_id, inicio);
CREATE TABLE IF NOT EXISTS dg_logs (id TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, user_role TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT, detail TEXT);
CREATE TRIGGER IF NOT EXISTS dg_logs_nodel BEFORE DELETE ON dg_logs BEGIN SELECT RAISE(ABORT,'Registos da prescrição dialítica não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS dg_logs_noupd BEFORE UPDATE ON dg_logs BEGIN SELECT RAISE(ABORT,'Registos da prescrição dialítica são imutáveis'); END;
CREATE TRIGGER IF NOT EXISTS dg_l_nodel BEFORE DELETE ON dg_labs BEGIN SELECT RAISE(ABORT,'Análises não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS dg_l_immut BEFORE UPDATE OF patient_id, analito, valor, unidade, valor_orig, unidade_orig, collected_at, ref, note, by_id, at ON dg_labs BEGIN SELECT RAISE(ABORT,'Análise imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS dg_l_closed BEFORE UPDATE OF status ON dg_labs WHEN OLD.status='anulado' BEGIN SELECT RAISE(ABORT,'Análise já anulada'); END;
CREATE TRIGGER IF NOT EXISTS dg_p_nodel BEFORE DELETE ON dg_prescricoes BEGIN SELECT RAISE(ABORT,'Prescrições não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS dg_p_immut BEFORE UPDATE OF number, patient_id, service, bed, tipo, machine, modo, weight, inputs, results, warnings, snapshot, snapshot_sha256, justification, proposed_by, proposed_at, expires_at ON dg_prescricoes BEGIN SELECT RAISE(ABORT,'Prescrição dialítica imutável: anule e proponha de novo'); END;
CREATE TRIGGER IF NOT EXISTS dg_p_closed BEFORE UPDATE OF estado ON dg_prescricoes WHEN OLD.estado IN ('rejeitada','anulada') OR (OLD.estado='aprovada' AND NEW.estado<>'anulada') BEGIN SELECT RAISE(ABORT,'Estado final: não pode mudar'); END;
CREATE TRIGGER IF NOT EXISTS dg_p_decide BEFORE UPDATE OF decided_by, decided_at, approval_sha256 ON dg_prescricoes WHEN OLD.decided_at IS NOT NULL BEGIN SELECT RAISE(ABORT,'Decisão já registada'); END;
CREATE TRIGGER IF NOT EXISTS dg_s_nodel BEFORE DELETE ON dg_sessoes BEGIN SELECT RAISE(ABORT,'Sessões não são apagadas'); END;
CREATE TRIGGER IF NOT EXISTS dg_s_immut BEFORE UPDATE OF prescricao_id, patient_id, service, inicio, by_id, at ON dg_sessoes BEGIN SELECT RAISE(ABORT,'Sessão imutável'); END;
CREATE TRIGGER IF NOT EXISTS dg_s_closed BEFORE UPDATE OF fim, entregue ON dg_sessoes WHEN OLD.fim IS NOT NULL BEGIN SELECT RAISE(ABORT,'Sessão já terminada'); END;
CREATE TRIGGER IF NOT EXISTS dg_pa_nodel BEFORE DELETE ON dg_paragens BEGIN SELECT RAISE(ABORT,'Paragens não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS dg_pa_immut BEFORE UPDATE OF sessao_id, inicio, motivo, by_id, at ON dg_paragens BEGIN SELECT RAISE(ABORT,'Paragem imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS dg_pa_fim BEFORE UPDATE OF fim ON dg_paragens WHEN OLD.fim IS NOT NULL BEGIN SELECT RAISE(ABORT,'Paragem já encerrada'); END;
CREATE TRIGGER IF NOT EXISTS dg_pa_closed BEFORE UPDATE OF status ON dg_paragens WHEN OLD.status='anulada' BEGIN SELECT RAISE(ABORT,'Paragem já anulada'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { init, SCHEMA };
