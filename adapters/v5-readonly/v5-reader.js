'use strict';
// Lê do v5 (só leitura) e devolve objectos simples. Não conhece o módulo de desempenho nem o financeiro.
// O v5 NÃO tem tabela de turnos/ponto: por isso não há leitura de turnos (ver docs/05-adaptador-v5.md).
const { ReadOnlyDb } = require('./readonly-db');
const J = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const addMin = (iso, m) => iso && m != null && isFinite(m) ? new Date(new Date(iso).getTime() + m * 60000).toISOString() : null;

class V5Reader {
  constructor(file) { this.ro = new ReadOnlyDb(file); }
  close() { this.ro.close(); }
  services() { const m = {}; this.ro.all('SELECT id, name FROM services').forEach(s => { m[s.id] = s.name; }); return m; }
  users() {
    const svc = this.services();
    return this.ro.all('SELECT id, name, category, role, status, unit_text, services FROM users').map(u => {
      const ids = J(u.services) || []; return { id: u.id, name: u.name, category: u.category, role: u.role, status: u.status, service: ids.indexOf('*') >= 0 ? null : (ids.map(i => svc[i]).filter(Boolean)[0] || u.unit_text || null) };
    });
  }
  _col(c) { return this.ro.all('SELECT id, data, patient_id, service_id FROM docs WHERE collection = ?', [c]).map(r => Object.assign({ _id: r.id, _service_id: r.service_id }, J(r.data) || {})); }
  patients() { const m = {}; this._col('patients').forEach(p => { m[p._id] = { id: p._id, name: p.name, admittedAt: p.admissionDate || null, dischargedAt: p.dischargeDate || null, serviceId: p._service_id || p.serviceId || null, unit: p.unit || null }; }); return m; }
  // Último valor de cada sinal vital do exame físico do v5 (o v5 só guarda o último; o motor de avaliação guarda o histórico).
  vitals() {
    const MAP = [['fc', 'hr'], ['fr', 'rr'], ['ta_s', 'sbp'], ['ta_d', 'dbp'], ['temp', 'temp'], ['spo2', 'spo2']], out = [];
    this._col('patients').forEach(p => { const ef = p.exameFisico || {}; MAP.forEach(m => { const v = ef[m[0]], ts = ef['_ts_' + m[0]]; if (v !== undefined && v !== null && String(v).trim() !== '' && ts) out.push({ patientId: p._id, param: m[1], value: v, at: ts, sourceRef: 'v5:ef:' + p._id + ':' + m[0] + ':' + ts }); }); });
    return out;
  }
  // Documentos completos dos doentes (cópia lida; usada pela ponte clínica). Só leitura.
  patientDocs() { return this._col('patients'); }
  patientInfo() { const m = {}, svc = this.services(); this._col('patients').forEach(p => { const sid = p._service_id || p.serviceId || null; m[p._id] = { age: p.age == null ? null : p.age, type: p.type || null, service: sid ? (svc[sid] || null) : null }; }); return m; }
  // Eventos clínicos com executante: procedimentos e sessões de diálise.
  events() {
    const svc = this.services(), pts = this.patients(), out = [];
    const base = (kind, r, at, endAt, typeId, typeLabel) => {
      const pt = pts[r.patientId] || {}; const perf = r.performer || null;
      return { kind, v5Id: r._id, ref: 'v5:' + kind + ':' + r._id, patientId: r.patientId, typeId, typeLabel, at, endAt, performerId: perf && perf.id, performerName: perf && perf.name, performerCategory: perf && perf.category, service: r.unit || svc[pt.serviceId] || pt.unit || 'Sem serviço', voided: r.voided === true, status: r.status || null };
    };
    this._col('procedures').forEach(r => out.push(base('proc', r, r.at, null, r.typeId, r.typeLabel || r.typeId)));
    this._col('dialysis').forEach(r => out.push(base('dial', r, r.startAt, addMin(r.startAt, r.durationMin), 'hemodialise', 'Sessão de hemodiálise / TSFR')));
    return out.filter(e => e.at && e.patientId).sort((a, b) => a.at < b.at ? -1 : 1);
  }
}
module.exports = { V5Reader };
