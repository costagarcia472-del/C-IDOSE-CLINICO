'use strict';
// Processo do paciente (v0.10.0): Terapêutica e Gasometria no formato do CEIDOSE V5 DEMO + histórico completo
// (inclui prescrições estruturadas anteriores e resultados do i15, só leitura). Nunca assume valores em falta.
const crypto = require('crypto'); const store = require('./store');
const uuid = () => crypto.randomUUID(); const err = (m, c) => { const e = new Error(m); e.code = c || 'ERRO'; return e; };
const READ = ['medico', 'enfermagem', 'chefe_servico', 'direcao', 'farmaceutico', 'laboratorio'];
const RXW = ['medico'], GASW = ['medico', 'enfermagem', 'laboratorio'];
const txt = (v, n) => v == null ? null : (String(v).trim().slice(0, n) || null);
const ENGINE = 'v5-demo/boston-rules@1 (por_validar)';
const KEYS = { ph: 'pH', pco2: 'pCO2', po2: 'pO2', hco3: 'HCO3', be: 'BE', sao2: 'SO2', na: 'Na', cl: 'Cl', k: 'K', lac: 'Lac' };
class ProcessoService {
  constructor(o) {
    this.db = store.init(o.db); this.now = o.now || (() => new Date().toISOString()); this.patientInfo = o.patientInfo; this.terap = o.terap || null; this.gas = o.gas || null;
  }
  _log(u, action, entity, id, detail) { this.db.prepare('INSERT INTO pp_logs(id,ts,user_id,user_role,action,entity,entity_id,detail) VALUES(?,?,?,?,?,?,?,?)').run(uuid(), this.now(), u && u.id || null, u && u.role || null, action, entity || null, id || null, detail ? JSON.stringify(detail) : null); }
  _need(u, list, what) { if (!u) throw err('Sessão não iniciada', 'AUTH'); if (list.indexOf(u.role) < 0) { this._log(u, 'acesso-recusado', null, null, { accao: what }); throw err('Sem permissão: ' + what, 'FORBIDDEN'); } }
  _pat(u, id) {
    let p; try { p = this.patientInfo(String(id)); } catch (e) { p = null; } if (!p) throw err('Doente não encontrado', 'NOT_FOUND');
    if (u.role === 'chefe_servico' && (!u.service || u.service !== p.service)) { this._log(u, 'acesso-recusado', 'doente', String(id), { accao: 'outro serviço' }); throw err('Doente de outro serviço', 'FORBIDDEN'); } return p;
  }
  // ---------- Terapêutica (V5) ----------
  rxSave(u, a) {
    this._need(u, RXW, 'gravar Terapêutica (só Médico)'); const p = this._pat(u, a.patientId); const m = a.meta || {};
    const items = (Array.isArray(a.items) ? a.items : []).map(x => txt(x, 300)).filter(Boolean); if (!items.length) throw err('Adicione pelo menos um item à terapêutica', 'VALIDATION');
    const meta = { nome: txt(m.nome, 120) || p.name, processo: txt(m.processo, 40) || p.process, idade: txt(m.idade, 30), unidade: txt(m.unidade, 80), cama: txt(m.cama, 30), data: txt(m.data, 30), diagnostico: txt(m.diagnostico, 300), medico: txt(m.medico, 120) || u.name || u.username };
    const alerts = (Array.isArray(a.alerts) ? a.alerts : []).map(x => txt(x, 300)).filter(Boolean); const id = uuid();
    const n = this.db.prepare('SELECT COUNT(*) c FROM pp_terapeutica').get().c + 1; const number = 'TP-' + this.now().slice(0, 4) + '-' + String(n).padStart(5, '0');
    this.db.prepare('INSERT INTO pp_terapeutica(id,number,patient_id,meta,items,alerts,by_id,by_name,by_role,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id, number, p.id, JSON.stringify(meta), JSON.stringify(items), JSON.stringify(alerts), u.id, u.name || u.username || null, u.role, this.now(), this.now());
    this._log(u, 'terapeutica-guardada', 'terapeutica', id, { number, itens: items.length, avisos: alerts.length }); return this._rx(this.db.prepare('SELECT * FROM pp_terapeutica WHERE id=?').get(id));
  }
  _rx(x) { return { id: x.id, origem: 'v5', number: x.number, patientId: x.patient_id, meta: JSON.parse(x.meta), items: JSON.parse(x.items), alerts: x.alerts ? JSON.parse(x.alerts) : [], by: x.by_name, role: x.by_role, at: x.at, status: x.status === 'activa' ? 'activa' : 'anulada', voidReason: x.void_reason, voidedBy: x.voided_by_name, voidedAt: x.voided_at }; }
  rxList(u, patientId) {
    this._need(u, READ, 'ver Terapêutica'); const p = this._pat(u, patientId); const out = this.db.prepare('SELECT * FROM pp_terapeutica WHERE patient_id=? ORDER BY at DESC, rowid DESC LIMIT 300').all(p.id).map(x => this._rx(x));
    if (this.terap) { let old = []; try { old = this.terap.list(u, { patientId: p.id, limit: 200 }); } catch (e) { old = []; }
      old.forEach(o => { let f = null; try { f = this.terap.get(u, o.id); } catch (e) { } if (!f) return; out.push({ id: f.id, origem: 'estruturada', number: f.number, patientId: f.patientId, meta: { nome: p.name, processo: p.process, unidade: f.service, cama: f.bed, diagnostico: f.diagnosis, medico: f.by, data: f.at }, items: (f.itens || []).map(i => [i.nome, i.dose != null ? i.dose + ' ' + (i.unidadeDose || '') : '', i.via, i.freq, i.obs].filter(Boolean).join(' · ')), alerts: [].concat.apply([], (f.itens || []).map(i => (i.avisos || []).map(w => typeof w === 'string' ? w : (w.mensagem || w.texto || JSON.stringify(w))))), by: f.by, role: 'medico', at: f.at, status: f.status, voidReason: f.voidReason, voidedBy: f.voidedBy, voidedAt: f.voidedAt }); }); }
    return out.sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  }
  rxVoid(u, a) {
    this._need(u, RXW, 'anular Terapêutica'); const x = this.db.prepare('SELECT * FROM pp_terapeutica WHERE id=?').get(String(a.id)); if (!x) throw err('Terapêutica não encontrada (só as do formato V5 se anulam aqui)', 'NOT_FOUND'); this._pat(u, x.patient_id);
    const reason = txt(a.reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (x.status !== 'activa') throw err('Terapêutica já anulada', 'CONFLICT');
    this.db.prepare("UPDATE pp_terapeutica SET status='anulada', void_reason=?, voided_by=?, voided_by_name=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(reason, u.id, u.name || u.username || null, this.now(), this.now(), x.id); this._log(u, 'terapeutica-anulada', 'terapeutica', x.id, { number: x.number, reason });
    return this._rx(this.db.prepare('SELECT * FROM pp_terapeutica WHERE id=?').get(x.id));
  }
  // ---------- Gasometria (V5) ----------
  gasSave(u, a) {
    this._need(u, GASW, 'gravar Gasometria'); const p = this._pat(u, a.patientId); const inp = a.inputs || {}; const clean = {};
    Object.keys(inp).forEach(k => { const v = inp[k]; if (v === '' || v == null) return; const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v; if (typeof n !== 'number' || !isFinite(n)) throw err('Valor inválido em ' + k, 'VALIDATION'); clean[k] = n; });
    if (clean.ph == null || clean.pco2 == null || clean.hco3 == null) throw err('pH, pCO₂ e HCO₃⁻ são obrigatórios (não se assume valor normal)', 'VALIDATION');
    if (!a.interp || typeof a.interp !== 'object') throw err('Interpretação em falta', 'VALIDATION'); const st = a.sampleType === 'venosa' ? 'venosa' : 'arterial'; const id = uuid();
    this.db.prepare('INSERT INTO pp_gasometria(id,patient_id,sample_type,inputs,pf,interp,engine,by_id,by_name,by_role,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, p.id, st, JSON.stringify(clean), a.pf == null ? null : Number(a.pf), JSON.stringify(a.interp), ENGINE, u.id, u.name || u.username || null, u.role, this.now(), this.now());
    this._log(u, 'gasometria-guardada', 'gasometria', id, { sample: st }); return this._g(this.db.prepare('SELECT * FROM pp_gasometria WHERE id=?').get(id));
  }
  _g(x) { return { id: x.id, origem: 'v5', patientId: x.patient_id, sampleType: x.sample_type, inputs: JSON.parse(x.inputs), pf: x.pf, interp: JSON.parse(x.interp), engine: x.engine, by: x.by_name, role: x.by_role, at: x.at, status: x.status === 'activo' ? 'activo' : 'anulado', voidReason: x.void_reason, voidedBy: x.voided_by_name, voidedAt: x.voided_at }; }
  _fromI15(r) {
    const inputs = {}; Object.keys(KEYS).forEach(k => { const q = r.params && r.params[KEYS[k]]; if (q && q.value != null && isFinite(Number(q.value))) inputs[k] = Number(q.value); });
    return { id: r.uuid, origem: 'i15', patientId: r.patient_id, sampleType: /ven/i.test(r.sample_type || '') ? 'venosa' : 'arterial', inputs, at: r.collected_at || r.received_at, by: r.validated_by || r.created_by, role: 'i15', status: r.status === 'anulado' ? 'anulado' : 'activo', i15Status: r.status, validated: !!r.validated_by };
  }
  gasList(u, patientId) {
    this._need(u, READ, 'ver Gasometria'); const p = this._pat(u, patientId); const out = this.db.prepare('SELECT * FROM pp_gasometria WHERE patient_id=? ORDER BY at DESC, rowid DESC LIMIT 300').all(p.id).map(x => this._g(x));
    if (this.gas) { let l = []; try { l = this.gas.listResults({ patientId: p.id, limit: 100 }); } catch (e) { l = []; } l.forEach(r => out.push(this._fromI15(r))); }
    return out.sort((a, b) => String(a.at) < String(b.at) ? 1 : -1);
  }
  gasVoid(u, a) {
    this._need(u, GASW, 'anular Gasometria'); const x = this.db.prepare('SELECT * FROM pp_gasometria WHERE id=?').get(String(a.id)); if (!x) throw err('Gasometria não encontrada (os resultados do i15 corrigem-se no Laboratório)', 'NOT_FOUND'); this._pat(u, x.patient_id);
    const reason = txt(a.reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (x.status !== 'activo') throw err('Gasometria já anulada', 'CONFLICT');
    this.db.prepare("UPDATE pp_gasometria SET status='anulado', void_reason=?, voided_by=?, voided_by_name=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(reason, u.id, u.name || u.username || null, this.now(), this.now(), x.id); this._log(u, 'gasometria-anulada', 'gasometria', x.id, { reason });
    return this._g(this.db.prepare('SELECT * FROM pp_gasometria WHERE id=?').get(x.id));
  }
  // dados do doente para o processo (condições registadas vêm do módulo Terapêutica v0.7, só leitura)
  context(u, patientId) {
    this._need(u, READ, 'ver processo'); const p = this._pat(u, patientId); let conds = []; try { conds = this.terap && u.role !== 'laboratorio' ? this.terap.conditions(u, p.id).filter(c => c.status === 'activa').map(c => c.cond) : []; } catch (e) { }
    let lastGas = null; try { const l = this.gas ? this.gas.listResults({ patientId: p.id, limit: 1 }) : []; if (l[0]) lastGas = this._fromI15(l[0]); } catch (e) { }
    return { patient: p, conditions: conds, lastI15: lastGas };
  }
  logs(u, f) { this._need(u, ['direcao'], 'ver registo do processo'); return this.db.prepare('SELECT * FROM pp_logs ORDER BY ts DESC, rowid DESC LIMIT ?').all(Math.min((f && f.limit) || 200, 1000)); }
}
module.exports = { ProcessoService, ENGINE };
