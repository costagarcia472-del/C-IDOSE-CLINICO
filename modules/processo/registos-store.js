'use strict';
// v0.11.0: tabelas NOVAS do processo (História Clínica, Exame Físico, Exames, Terapêutica marcada, Balanço hídrico, CURB-65).
// Nada se apaga; correcções por anulação com motivo. Registos clínicos imutáveis (cada gravação é uma nova versão).
const ver = n => `
CREATE TABLE IF NOT EXISTS ${n} (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, tipo TEXT NOT NULL CHECK(tipo IN ('adult','peds')), dados TEXT NOT NULL,
 by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa','anulada')),
 void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_${n}_p ON ${n}(patient_id, at);
CREATE TRIGGER IF NOT EXISTS ${n}_nodel BEFORE DELETE ON ${n} BEGIN SELECT RAISE(ABORT,'Registo clínico não é apagado: anula-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS ${n}_immut BEFORE UPDATE OF patient_id, tipo, dados, by_id, at ON ${n} BEGIN SELECT RAISE(ABORT,'Registo imutável: grave uma nova versão'); END;
CREATE TRIGGER IF NOT EXISTS ${n}_closed BEFORE UPDATE OF status ON ${n} WHEN OLD.status='anulada' BEGIN SELECT RAISE(ABORT,'Registo já anulado'); END;`;
const SCHEMA = ver('pp_historia') + ver('pp_exame_fisico') + `
CREATE TABLE IF NOT EXISTS pp_exames (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, categoria TEXT NOT NULL, exame TEXT NOT NULL, prioridade TEXT NOT NULL CHECK(prioridade IN ('rotina','urgente')), indicacao TEXT,
 estado TEXT NOT NULL DEFAULT 'pedido' CHECK(estado IN ('pedido','colhido','resultado','anulado')), pedido_by TEXT NOT NULL, pedido_by_name TEXT, pedido_at TEXT NOT NULL,
 colheita_by TEXT, colheita_by_name TEXT, colheita_at TEXT, resultado TEXT, resultado_by TEXT, resultado_by_name TEXT, resultado_at TEXT,
 void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pp_exames_p ON pp_exames(patient_id, pedido_at);
CREATE TRIGGER IF NOT EXISTS pp_exames_nodel BEFORE DELETE ON pp_exames BEGIN SELECT RAISE(ABORT,'Exame não é apagado: anula-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS pp_exames_immut BEFORE UPDATE OF patient_id, categoria, exame, prioridade, indicacao, pedido_by, pedido_at ON pp_exames BEGIN SELECT RAISE(ABORT,'Pedido imutável'); END;
CREATE TRIGGER IF NOT EXISTS pp_exames_closed BEFORE UPDATE ON pp_exames WHEN OLD.estado='anulado' BEGIN SELECT RAISE(ABORT,'Exame já anulado'); END;
CREATE TRIGGER IF NOT EXISTS pp_exames_res BEFORE UPDATE OF resultado ON pp_exames WHEN OLD.resultado IS NOT NULL BEGIN SELECT RAISE(ABORT,'Resultado já registado: anule e peça de novo'); END;
CREATE TABLE IF NOT EXISTS pp_terap_marcas (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, rx_id TEXT NOT NULL, rx_origem TEXT NOT NULL, item_idx INTEGER NOT NULL, item_texto TEXT NOT NULL, volume_ml REAL NOT NULL CHECK(volume_ml > 0),
 at TEXT NOT NULL, dia TEXT NOT NULL, by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa','anulada')), bh_id TEXT,
 void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pp_marcas_p ON pp_terap_marcas(patient_id, dia);
CREATE TRIGGER IF NOT EXISTS pp_marcas_nodel BEFORE DELETE ON pp_terap_marcas BEGIN SELECT RAISE(ABORT,'Marca não é apagada: anula-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS pp_marcas_immut BEFORE UPDATE OF patient_id, rx_id, rx_origem, item_idx, item_texto, volume_ml, at, dia, by_id ON pp_terap_marcas BEGIN SELECT RAISE(ABORT,'Marca imutável'); END;
CREATE TRIGGER IF NOT EXISTS pp_marcas_closed BEFORE UPDATE OF status ON pp_terap_marcas WHEN OLD.status='anulada' BEGIN SELECT RAISE(ABORT,'Marca já anulada'); END;
CREATE TABLE IF NOT EXISTS pp_bh (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, dia TEXT NOT NULL, at TEXT NOT NULL, sentido TEXT NOT NULL CHECK(sentido IN ('entrada','saida')), categoria TEXT NOT NULL, descricao TEXT,
 volume_ml REAL NOT NULL CHECK(volume_ml > 0), origem TEXT NOT NULL CHECK(origem IN ('manual','terapeutica')), marca_id TEXT, by_id TEXT NOT NULL, by_name TEXT, by_role TEXT,
 status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa','anulada')), void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pp_bh_p ON pp_bh(patient_id, dia);
CREATE TRIGGER IF NOT EXISTS pp_bh_nodel BEFORE DELETE ON pp_bh BEGIN SELECT RAISE(ABORT,'Lançamento não é apagado: anula-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS pp_bh_immut BEFORE UPDATE OF patient_id, dia, at, sentido, categoria, descricao, volume_ml, origem, marca_id, by_id ON pp_bh BEGIN SELECT RAISE(ABORT,'Lançamento imutável'); END;
CREATE TRIGGER IF NOT EXISTS pp_bh_closed BEFORE UPDATE OF status ON pp_bh WHEN OLD.status='anulada' BEGIN SELECT RAISE(ABORT,'Lançamento já anulado'); END;
CREATE TABLE IF NOT EXISTS pp_curb65 (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, dados TEXT NOT NULL, total INTEGER NOT NULL, risco TEXT NOT NULL, by_id TEXT NOT NULL, by_name TEXT, by_role TEXT, at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa','anulada')), void_reason TEXT, voided_by TEXT, voided_by_name TEXT, voided_at TEXT, sync_state TEXT NOT NULL DEFAULT 'pendente', updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pp_curb_p ON pp_curb65(patient_id, at);
CREATE TRIGGER IF NOT EXISTS pp_curb_nodel BEFORE DELETE ON pp_curb65 BEGIN SELECT RAISE(ABORT,'CURB-65 não é apagado: anula-se com motivo'); END;
CREATE TRIGGER IF NOT EXISTS pp_curb_immut BEFORE UPDATE OF patient_id, dados, total, risco, by_id, at ON pp_curb65 BEGIN SELECT RAISE(ABORT,'CURB-65 imutável'); END;
CREATE TRIGGER IF NOT EXISTS pp_curb_closed BEFORE UPDATE OF status ON pp_curb65 WHEN OLD.status='anulada' BEGIN SELECT RAISE(ABORT,'CURB-65 já anulado'); END;`;
function init(db) { db.exec(SCHEMA); return db; }
module.exports = { init };
