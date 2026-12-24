'use strict';
// Microbiota (v0.6.0): tabelas NOVAS, todas com UUID (TEXT). `sync_state`/`updated_at` preparam a sincronização sem duplicar (o UUID identifica o registo).
const SCHEMA = `
CREATE TABLE IF NOT EXISTS micro_culturas (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, sample_type TEXT NOT NULL CHECK(sample_type IN ('urina','sangue','fezes','secreção','pus','escarro','líquor')), site TEXT, collected_at TEXT NOT NULL, notes TEXT, service TEXT, bed TEXT,
 status TEXT NOT NULL DEFAULT 'a_semear' CHECK(status IN ('a_semear','em_incubacao','a_validar','validada','anulada')),
 meios TEXT, seeded_at TEXT, seeded_by TEXT, seeded_by_name TEXT, incub_h INTEGER CHECK(incub_h IN (24,48,72)), incub_ext_log TEXT,
 submitted_at TEXT, submitted_by TEXT, validated_at TEXT, validated_by TEXT, validated_by_name TEXT, void_reason TEXT, voided_by TEXT, voided_at TEXT,
 registered_at TEXT NOT NULL, registered_by TEXT NOT NULL, registered_by_name TEXT, registered_role TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_micro_c_pat ON micro_culturas(patient_id, collected_at);
CREATE INDEX IF NOT EXISTS ix_micro_c_st ON micro_culturas(status);
CREATE TABLE IF NOT EXISTS micro_identificacoes (id TEXT PRIMARY KEY, cultura_id TEXT NOT NULL REFERENCES micro_culturas(id), growth TEXT NOT NULL CHECK(growth IN ('positivo','sem_crescimento','contaminacao')), organism TEXT, organism_norm TEXT, method TEXT, ufc_ml REAL, markers TEXT, abg_na INTEGER NOT NULL DEFAULT 0, obs TEXT,
 by_id TEXT NOT NULL, by_name TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activa', void_reason TEXT, voided_by TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_micro_i_c ON micro_identificacoes(cultura_id);
CREATE INDEX IF NOT EXISTS ix_micro_i_org ON micro_identificacoes(organism_norm, status);
CREATE TABLE IF NOT EXISTS micro_antibiogramas (id TEXT PRIMARY KEY, identificacao_id TEXT NOT NULL REFERENCES micro_identificacoes(id), antibiotic TEXT NOT NULL, class TEXT, result TEXT NOT NULL CHECK(result IN ('S','I','R')), mic TEXT, mic_unit TEXT,
 by_id TEXT NOT NULL, by_name TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activa', void_reason TEXT, voided_by TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_micro_a_i ON micro_antibiogramas(identificacao_id, status);
CREATE TABLE IF NOT EXISTS micro_alertas (id TEXT PRIMARY KEY, cultura_id TEXT NOT NULL REFERENCES micro_culturas(id), identificacao_id TEXT, patient_id TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('MRSA','ESBL','KPC','MULTIRRESISTENTE','CLUSTER')), origin TEXT NOT NULL CHECK(origin IN ('regra','confirmado')), detail TEXT, service TEXT, organism TEXT,
 state TEXT NOT NULL DEFAULT 'activo' CHECK(state IN ('activo','reconhecido','anulado')), created_at TEXT NOT NULL, ack_by TEXT, ack_by_name TEXT, ack_at TEXT, ack_note TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_micro_al_pat ON micro_alertas(patient_id, state);
CREATE UNIQUE INDEX IF NOT EXISTS ux_micro_al ON micro_alertas(identificacao_id, type) WHERE state<>'anulado' AND identificacao_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS micro_logs (id TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, user_role TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT, detail TEXT);
CREATE TRIGGER IF NOT EXISTS micro_logs_nodel BEFORE DELETE ON micro_logs BEGIN SELECT RAISE(ABORT,'Registos de microbiota não podem ser apagados'); END;
CREATE TRIGGER IF NOT EXISTS micro_logs_noupd BEFORE UPDATE ON micro_logs BEGIN SELECT RAISE(ABORT,'Registos de microbiota são imutáveis'); END;
CREATE TRIGGER IF NOT EXISTS micro_c_nodel BEFORE DELETE ON micro_culturas BEGIN SELECT RAISE(ABORT,'Culturas não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS micro_c_immut BEFORE UPDATE OF patient_id, sample_type, collected_at, registered_by, registered_at ON micro_culturas BEGIN SELECT RAISE(ABORT,'Dados da amostra são imutáveis'); END;
CREATE TRIGGER IF NOT EXISTS micro_c_closed BEFORE UPDATE OF meios, seeded_at, seeded_by, status ON micro_culturas WHEN OLD.status IN ('validada','anulada') AND NOT (OLD.status='validada' AND NEW.status='anulada') BEGIN SELECT RAISE(ABORT,'Cultura fechada: só se pode anular um laudo validado'); END;
CREATE TRIGGER IF NOT EXISTS micro_i_nodel BEFORE DELETE ON micro_identificacoes BEGIN SELECT RAISE(ABORT,'Identificações não são apagadas: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS micro_i_immut BEFORE UPDATE OF cultura_id, growth, organism, organism_norm, method, ufc_ml, markers, abg_na, by_id, at ON micro_identificacoes BEGIN SELECT RAISE(ABORT,'Identificação imutável: anule e registe de novo'); END;
CREATE TRIGGER IF NOT EXISTS micro_a_nodel BEFORE DELETE ON micro_antibiogramas BEGIN SELECT RAISE(ABORT,'Resultados do antibiograma não são apagados: anulam-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS micro_a_immut BEFORE UPDATE OF identificacao_id, antibiotic, class, result, mic, mic_unit, by_id, at ON micro_antibiogramas BEGIN SELECT RAISE(ABORT,'Resultado imutável: substitua por novo (o anterior fica anulado)'); END;
CREATE TRIGGER IF NOT EXISTS micro_al_nodel BEFORE DELETE ON micro_alertas BEGIN SELECT RAISE(ABORT,'Alertas não são apagados'); END;
CREATE TRIGGER IF NOT EXISTS micro_al_immut BEFORE UPDATE OF cultura_id, identificacao_id, patient_id, type, origin, created_at ON micro_alertas BEGIN SELECT RAISE(ABORT,'Alerta imutável'); END;
`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { SCHEMA, init };
