'use strict';
// Tabelas NOVAS do motor de avaliação clínica. Tudo append-only (triggers): nada se apaga nem se sobrescreve; correcções = anulação registada.
// O v5 nunca é escrito: os dados do v5 só entram por leitura (adaptador) e ficam copiados aqui como observações com origem "v5".
const SCHEMA = `
CREATE TABLE IF NOT EXISTS av_observations (uuid TEXT PRIMARY KEY, patient_id TEXT NOT NULL, param TEXT NOT NULL, value TEXT NOT NULL, num REAL, at TEXT NOT NULL, recorded_at TEXT NOT NULL, recorded_by TEXT NOT NULL, recorded_role TEXT NOT NULL, source TEXT NOT NULL, source_ref TEXT UNIQUE, set_uuid TEXT, note TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE INDEX IF NOT EXISTS ix_av_obs ON av_observations(patient_id, param, at);
CREATE TABLE IF NOT EXISTS av_observation_voids (uuid TEXT PRIMARY KEY, obs_uuid TEXT NOT NULL UNIQUE, reason TEXT NOT NULL, voided_by TEXT NOT NULL, voided_role TEXT NOT NULL, voided_at TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS av_assessments (uuid TEXT PRIMARY KEY, patient_id TEXT NOT NULL, score_id TEXT NOT NULL, score_version TEXT NOT NULL, status TEXT NOT NULL, total REAL, result_json TEXT NOT NULL, inputs_hash TEXT NOT NULL, as_of TEXT NOT NULL, calculated_at TEXT NOT NULL, calculated_by TEXT NOT NULL, trigger TEXT NOT NULL, engine TEXT NOT NULL, validation_uuid TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE INDEX IF NOT EXISTS ix_av_ass ON av_assessments(patient_id, score_id, as_of);
CREATE TABLE IF NOT EXISTS av_scale2_events (uuid TEXT PRIMARY KEY, patient_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('activate','deactivate')), at TEXT NOT NULL, registered_by TEXT NOT NULL, registered_role TEXT NOT NULL, prescriber_name TEXT, prescriber_id TEXT, abg_ref TEXT, target_min REAL, target_max REAL, note TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS av_validations (uuid TEXT PRIMARY KEY, score_id TEXT NOT NULL, score_version TEXT NOT NULL, validator_name TEXT NOT NULL, validator_role TEXT NOT NULL, validated_at TEXT NOT NULL, document_ref TEXT NOT NULL, notes TEXT, registered_by TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS av_audit (uuid TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT NOT NULL, user_role TEXT NOT NULL, action TEXT NOT NULL, patient_id TEXT, detail TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS av_alert_acks (uuid TEXT PRIMARY KEY, patient_id TEXT NOT NULL, alert_key TEXT NOT NULL, user_id TEXT NOT NULL, user_role TEXT NOT NULL, at TEXT NOT NULL, note TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS av_reassess_rules (uuid TEXT PRIMARY KEY, score_id TEXT NOT NULL, min_minutes INTEGER NOT NULL, max_minutes INTEGER NOT NULL, protocol_ref TEXT NOT NULL, set_by TEXT NOT NULL, set_at TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
CREATE TABLE IF NOT EXISTS av_care_actions (uuid TEXT PRIMARY KEY, patient_id TEXT NOT NULL, assessment_uuid TEXT NOT NULL, measure TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('adoptada','nao-aplicavel','adiada')), reason TEXT, user_id TEXT NOT NULL, user_role TEXT NOT NULL, at TEXT NOT NULL, sync_state TEXT NOT NULL DEFAULT 'pendente');
`;
const IMMUTABLE = ['av_observations', 'av_observation_voids', 'av_assessments', 'av_scale2_events', 'av_validations', 'av_audit', 'av_alert_acks', 'av_reassess_rules', 'av_care_actions'];
// Só a coluna sync_state pode mudar (para o sincronismo futuro); qualquer outra coluna é imutável.
function triggers(db) {
  return IMMUTABLE.map(t => { const cols = db.prepare('SELECT name FROM pragma_table_info(?)').all(t).map(c => c.name).filter(n => n !== 'sync_state');
    return 'CREATE TRIGGER IF NOT EXISTS ' + t + "_no_delete BEFORE DELETE ON " + t + " BEGIN SELECT RAISE(ABORT,'Registo clínico não pode ser apagado'); END;\nCREATE TRIGGER IF NOT EXISTS " + t + '_no_update BEFORE UPDATE OF ' + cols.join(',') + ' ON ' + t + " BEGIN SELECT RAISE(ABORT,'Registo clínico é imutável'); END;"; }).join('\n');
}
function init(db) { db.exec(SCHEMA); db.exec(triggers(db)); return db; }
module.exports = { init, IMMUTABLE };
