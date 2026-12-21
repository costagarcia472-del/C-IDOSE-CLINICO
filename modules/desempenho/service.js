'use strict';
// Controlo de desempenho: registo de eventos (idempotente), indicadores, séries, comparativos, exportação e log de consultas.
const crypto = require('crypto');
const store = require('./store');
const K = require('./kpi');
const exp = require('../financeiro/export');

const uuid = () => crypto.randomUUID();
const ROLES = ['medico', 'enfermeiro', 'tecnico_laboratorio', 'recepcionista'];
const ROLE_LABEL = { medico: 'Médico', enfermeiro: 'Enfermeiro', tecnico_laboratorio: 'Técnico de laboratório', recepcionista: 'Recepcionista' };
// Direcção vê todos. Chefe de Serviço vê só o SEU serviço (u.service). Os restantes só vêem o seu próprio desempenho.
const SEE_ALL = ['direcao', 'chefe_servico']; // quem pode usar o comparativo; o âmbito do Chefe é limitado em _canSee

class PerfService {
  // opts: { db, secret (para pseudonimizar doentes), now(), lateToleranceMin, chefeScope: 'service' (por omissão: o Chefe só vê o SEU serviço, u.service) | 'all', serviceOfUser(u) }
  constructor(opts) {
    this.db = store.init(opts.db); this.secret = opts.secret || 'ceidose-perf'; this.now = opts.now || (() => new Date().toISOString());
    this.tol = opts.lateToleranceMin == null ? 10 : opts.lateToleranceMin; this.chefeScope = opts.chefeScope || 'service'; this.serviceOf = opts.serviceOfUser || (u => u && u.service) || (() => null);
  }
  ref(patientId) { return crypto.createHmac('sha256', this.secret).update(String(patientId)).digest('hex').slice(0, 16); }
  // ---- acesso
  _err(m) { const e = new Error(m); e.code = 'FORBIDDEN'; return e; }
  _isAll(u) { return !!u && SEE_ALL.includes(u.role); }
  _canSee(u, profId) {
    if (!u) return false;
    if (u.role === 'direcao') return true;
    if (u.role === 'chefe_servico') { if (this.chefeScope === 'all') return true; const p = this.db.prepare('SELECT service FROM perf_professionals WHERE id=?').get(profId); return !!p && p.service === this.serviceOf(u); }
    return !!u.professionalId && u.professionalId === profId;
  }
  _log(u, subject, action, detail) { this.db.prepare('INSERT INTO perf_audit(uuid,ts,viewer_id,viewer_role,subject,action,detail) VALUES(?,?,?,?,?,?,?)').run(uuid(), this.now(), u.id, u.role, subject, action, detail ? JSON.stringify(detail) : null); }
  audit(u, limit) { if (!u || u.role !== 'direcao') throw this._err('Só a Direcção consulta o log de acessos ao desempenho'); return this.db.prepare('SELECT * FROM perf_audit ORDER BY ts DESC, rowid DESC LIMIT ?').all(limit || 200); }

  // ---- profissionais (tabela nova; não toca no módulo de utilizadores)
  addProfessional(u, p) {
    if (!u || u.role !== 'direcao') throw this._err('Só a Direcção regista profissionais no módulo de desempenho');
    if (!p || !p.id || !String(p.name || '').trim()) throw new Error('Identificador e nome são obrigatórios'); if (!ROLES.includes(p.role)) throw new Error('Função inválida'); if (!String(p.service || '').trim()) throw new Error('Serviço em falta');
    this.db.prepare('INSERT INTO perf_professionals(id,name,role,service,user_role,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, role=excluded.role, service=excluded.service').run(String(p.id), p.name.trim(), p.role, p.service.trim(), p.userRole || null, this.now());
  }
  listProfessionals(u, f) {
    if (!u) throw this._err('Sem sessão'); f = f || {};
    let rows = this.db.prepare('SELECT id,name,role,service FROM perf_professionals WHERE active=1 ORDER BY name').all().filter(p => this._canSee(u, p.id));
    if (f.role) rows = rows.filter(p => p.role === f.role); if (f.service) rows = rows.filter(p => p.service === f.service);
    return rows;
  }
  // ---- eventos (chamados pelo CEIDOSE; idempotentes por sourceRef)
  recordAttendance(e) {
    if (!e || !e.sourceRef || !e.professionalId || !e.patientId || !e.startedAt || !e.service) throw new Error('Atendimento incompleto (sourceRef, professionalId, patientId, service, startedAt)');
    if (this.db.prepare('SELECT 1 FROM perf_attendances WHERE source_ref=?').get(e.sourceRef)) return 'duplicado';
    this.db.prepare('INSERT INTO perf_attendances(uuid,source_ref,professional_id,patient_ref,service,admitted_at,started_at,ended_at,complete,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(uuid(), e.sourceRef, String(e.professionalId), this.ref(e.patientId), e.service, e.admittedAt || null, e.startedAt, e.endedAt || null, e.complete == null ? null : (e.complete ? 1 : 0), this.now()); return 'criado';
  }
  closeAttendance(sourceRef, endedAt, complete) { // só preenche o fim e a completude uma vez
    const r = this.db.prepare('SELECT ended_at FROM perf_attendances WHERE source_ref=?').get(sourceRef); if (!r) throw new Error('Atendimento inexistente'); if (r.ended_at) throw new Error('Atendimento já encerrado');
    this.db.prepare('UPDATE perf_attendances SET ended_at=?, complete=? WHERE source_ref=?').run(endedAt, complete == null ? null : (complete ? 1 : 0), sourceRef);
  }
  recordProcedure(e) {
    if (!e || !e.sourceRef || !e.professionalId || !e.type || !e.at) throw new Error('Procedimento incompleto'); if (this.db.prepare('SELECT 1 FROM perf_procedures WHERE source_ref=?').get(e.sourceRef)) return 'duplicado';
    this.db.prepare('INSERT INTO perf_procedures(uuid,source_ref,professional_id,type,qty,at,service,created_at) VALUES(?,?,?,?,?,?,?,?)').run(uuid(), e.sourceRef, String(e.professionalId), e.type, e.qty == null ? 1 : e.qty, e.at, e.service || null, this.now()); return 'criado';
  }
  recordShift(e) { // escala e/ou ponto. O ponto só pode ser registado uma vez.
    if (!e || !e.professionalId || !e.day) throw new Error('Turno incompleto');
    const cur = this.db.prepare('SELECT * FROM perf_shifts WHERE professional_id=? AND day=?').get(String(e.professionalId), e.day);
    if (!cur) { this.db.prepare('INSERT INTO perf_shifts(uuid,professional_id,day,scheduled_start,scheduled_end,actual_start,actual_end,created_at) VALUES(?,?,?,?,?,?,?,?)').run(uuid(), String(e.professionalId), e.day, e.scheduledStart || null, e.scheduledEnd || null, e.actualStart || null, e.actualEnd || null, this.now()); return 'criado'; }
    this.db.prepare('UPDATE perf_shifts SET scheduled_start=COALESCE(scheduled_start,?), scheduled_end=COALESCE(scheduled_end,?), actual_start=COALESCE(actual_start,?), actual_end=COALESCE(actual_end,?), sync_state=? WHERE uuid=?').run(e.scheduledStart || null, e.scheduledEnd || null, e.actualStart || null, e.actualEnd || null, 'pendente', cur.uuid); return 'actualizado';
  }

  // ---- consultas (todas validam o acesso e ficam no log)
  _data(profIds) {
    const q = (tbl, col) => this.db.prepare('SELECT * FROM ' + tbl + ' WHERE ' + col + ' IN (' + profIds.map(() => '?').join(',') + ')').all(...profIds);
    if (!profIds.length) return { attendances: [], procedures: [], shifts: [] };
    return {
      attendances: q('perf_attendances', 'professional_id').map(r => ({ professionalId: r.professional_id, patientRef: r.patient_ref, service: r.service, admittedAt: r.admitted_at, startedAt: r.started_at, endedAt: r.ended_at, complete: r.complete == null ? null : !!r.complete })),
      procedures: q('perf_procedures', 'professional_id').map(r => ({ professionalId: r.professional_id, type: r.type, qty: r.qty, at: r.at })),
      shifts: q('perf_shifts', 'professional_id').map(r => ({ professionalId: r.professional_id, day: r.day, scheduledStart: r.scheduled_start, scheduledEnd: r.scheduled_end, actualStart: r.actual_start, actualEnd: r.actual_end })),
    };
  }
  _allAtt() { return this.db.prepare('SELECT patient_ref, service, started_at, ended_at FROM perf_attendances').all().map(r => ({ patientRef: r.patient_ref, service: r.service, startedAt: r.started_at, endedAt: r.ended_at })); }
  _opts(o) { return { from: o.from, to: o.to, asOf: this.now(), lateToleranceMin: this.tol }; }
  _prof(id) { const p = this.db.prepare('SELECT id,name,role,service FROM perf_professionals WHERE id=?').get(String(id)); if (!p) throw new Error('Profissional inexistente'); return p; }
  individual(u, o) {
    o = o || {}; if (!u) throw this._err('Sem sessão'); const p = this._prof(o.professionalId);
    if (!this._canSee(u, p.id)) { this._log(u, p.id, 'consulta-recusada', null); throw this._err('Só pode ver o seu próprio desempenho'); }
    this._log(u, p.id, 'consulta-individual', { from: o.from, to: o.to });
    const d = this._data([p.id]);
    return { profissional: { id: p.id, nome: p.name, funcao: p.role, funcaoNome: ROLE_LABEL[p.role], servico: p.service }, periodo: { from: o.from || null, to: o.to || null }, kpis: K.kpis(d, this._allAtt(), this._opts(o)), serie: K.series(d, o.granularity || 'dia', this._opts(o)), granularidade: o.granularidade || 'dia' };
  }
  // comparativo por servico | funcao | profissional (só para quem vê todos)
  compare(u, o) {
    o = o || {}; if (!this._isAll(u)) { if (u) this._log(u, '*', 'comparativo-recusado', null); throw this._err('Só a Direcção e os Chefes de Serviço vêem o comparativo'); }
    let profs = this.listProfessionals(u, { role: o.role, service: o.service }); if (o.professionalId) profs = profs.filter(p => p.id === o.professionalId);
    const by = o.by || 'servico'; const key = { servico: p => p.service, funcao: p => ROLE_LABEL[p.role], profissional: p => p.name }[by]; if (!key) throw new Error('Tipo de comparativo inválido');
    this._log(u, '*', 'comparativo', { by, role: o.role, service: o.service, from: o.from, to: o.to, profissionais: profs.length });
    const all = this._allAtt(), groups = {}; profs.forEach(p => { (groups[key(p)] = groups[key(p)] || []).push(p.id); });
    const rows = Object.keys(groups).sort().map(k => { const ids = groups[k]; const kp = K.kpis(this._data(ids), all, this._opts(o)); return { grupo: k, profissionais: ids.length, kpis: kp }; });
    return { by, periodo: { from: o.from || null, to: o.to || null }, rows };
  }
  export(u, o, format) {
    const lines = []; let title, rows;
    const L = (k, v) => v == null ? '—' : v;
    if (o.by) { const r = this.compare(u, o); title = 'Desempenho: comparativo por ' + r.by; rows = [['Grupo', 'Profissionais', 'Atendimentos', 'Pacientes', 'Procedimentos', 'Tempo médio (min)', 'Espera média (min)', 'Produtividade (pac/h)', 'Eficiência (%)', 'Retorno 24h (%)', 'Retorno 48h (%)', 'Protocolos (%)', 'Faltas', 'Atrasos', 'Horas extra (min)']]
      .concat(r.rows.map(x => [x.grupo, x.profissionais, x.kpis.atendimentos, x.kpis.pacientes, x.kpis.procedimentos, x.kpis.tempoMedioAtendimentoMin, x.kpis.tempoMedioAdmissaoPrimeiroAtendimentoMin, x.kpis.produtividadePorHora, x.kpis.eficienciaPct, x.kpis.retorno24h.rate, x.kpis.retorno48h.rate, x.kpis.protocolosPct, x.kpis.assiduidade.faltas, x.kpis.assiduidade.atrasos, x.kpis.assiduidade.horaExtraMin == null ? x.kpis.assiduidade.horasExtraMin : x.kpis.assiduidade.horaExtraMin])); }
    else { const r = this.individual(u, o); const k = r.kpis; title = 'Desempenho: ' + r.profissional.nome; rows = [['Indicador', 'Valor'], ['Profissional', r.profissional.nome], ['Função', r.profissional.funcaoNome], ['Serviço', r.profissional.servico], ['Período', (r.periodo.from || 'início') + ' a ' + (r.periodo.to || 'hoje')], ['Atendimentos', k.atendimentos], ['Pacientes distintos', k.pacientes], ['Procedimentos', k.procedimentos], ['Tempo médio por atendimento (min)', k.tempoMedioAtendimentoMin], ['Espera média admissão a 1.º atendimento (min)', k.tempoMedioAdmissaoPrimeiroAtendimentoMin], ['Produtividade (pacientes/hora)', k.produtividadePorHora], ['Eficiência (%)', k.eficienciaPct], ['Retorno 24h (%)', k.retorno24h.rate], ['Retorno 48h (%)', k.retorno48h.rate], ['Cumprimento de protocolos (%)', k.protocolosPct], ['Faltas', k.assiduidade.faltas], ['Atrasos', k.assiduidade.atrasos], ['Horas extra (min)', k.assiduidade.horasExtraMin]].concat(Object.keys(k.procedimentosPorTipo).map(t => ['Procedimento: ' + t, k.procedimentosPorTipo[t]])); }
    this._log(u, o.professionalId || '*', 'exportacao', { format, by: o.by });
    if (format === 'xlsx') return exp.xlsx('Desempenho', [[title]].concat([[]], rows.map(r => r.map(v => v == null ? '' : v))));
    const P = exp.pad; const wide = rows[0].length > 4;
    const text = rows.map((r, i) => wide ? r.map((v, j) => P(v == null ? '—' : v, j === 0 ? 22 : 11, j > 0)).join('') : P(r[0], 48) + P(r[1] == null ? '—' : r[1], 28));
    return exp.pdf(title, text, wide);
  }
}
module.exports = { PerfService, ROLES, ROLE_LABEL, SEE_ALL };
