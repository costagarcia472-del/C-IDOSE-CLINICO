'use strict';
// Financeiro: preços versionados, lançamentos automáticos idempotentes, estornos/ajustes, contas de doentes, relatórios.
const crypto = require('crypto');
const { EventEmitter } = require('events');
const store = require('./store');

const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const toMinor = x => Math.round(Number(x) * 100);
const fromMinor = m => m / 100;
const localDay = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };

const TYPES = ['consulta', 'exame', 'gasometria', 'medicacao', 'internamento', 'procedimento', 'dialise', 'outro'];
// Só Facturação, Farmácia e Direcção vêem valores. Escrever: Facturação e Direcção.
const PERMS = {
  'fin.view': ['faturacao', 'farmaceutico', 'direcao'],
  'fin.settle': ['faturacao', 'direcao'], 'fin.reverse': ['faturacao', 'direcao'], 'fin.prices': ['faturacao', 'direcao'], 'fin.payers': ['faturacao', 'direcao'],
};

class FinService extends EventEmitter {
  // opts: { db, patientInfo(id)->{id,name,admittedAt,dischargedAt,payer?}|null (SÓ LEITURA), currency, now() }
  constructor(opts) {
    super();
    this.db = store.init(opts.db); this.patientInfo = opts.patientInfo || (() => null); this.currency = opts.currency || 'AOA'; this.now = opts.now || nowIso;
    if (!this.db.prepare("SELECT 1 FROM fin_payers WHERE name='Particular'").get()) this.db.prepare('INSERT INTO fin_payers(uuid,name,kind,created_at) VALUES(?,?,?,?)').run(uuid(), 'Particular', 'particular', this.now());
  }
  can(u, p) { return !!u && (PERMS[p] || []).includes(u.role); }
  _need(u, p) { if (!this.can(u, p)) { const e = new Error('Sem permissão: só Facturação, Farmácia e Direcção vêem valores'); e.code = 'FORBIDDEN'; throw e; } }
  _audit(u, action, target, detail) { this.db.prepare('INSERT INTO fin_audit(uuid,ts,user_id,action,target,detail) VALUES(?,?,?,?,?,?)').run(uuid(), this.now(), (u && u.id) || 'sistema', action, target || null, detail ? JSON.stringify(detail) : null); }
  audit(u, limit) { this._need(u, 'fin.view'); return this.db.prepare('SELECT * FROM fin_audit ORDER BY ts DESC, rowid DESC LIMIT ?').all(limit || 100); }

  // ---- convénios / seguradoras
  listPayers() { return this.db.prepare('SELECT * FROM fin_payers WHERE active=1 ORDER BY name').all(); }
  addPayer(u, name, kind) {
    this._need(u, 'fin.payers'); name = String(name || '').trim(); if (!name) throw new Error('Indique o nome do convénio ou seguradora');
    if (this.db.prepare('SELECT 1 FROM fin_payers WHERE name=?').get(name)) throw new Error('Já existe: ' + name);
    const id = uuid(); this.db.prepare('INSERT INTO fin_payers(uuid,name,kind,created_at) VALUES(?,?,?,?)').run(id, name, kind === 'seguradora' ? 'seguradora' : 'convenio', this.now()); this._audit(u, 'convenio-criado', id, { name }); return id;
  }

  // ---- tabela de preços (versionada: nunca se altera um preço antigo)
  setPrice(u, p) {
    this._need(u, 'fin.prices');
    const code = String(p.code || '').trim().toUpperCase(), name = String(p.name || '').trim(), payer = p.payer || 'Particular';
    if (!code) throw new Error('Código em falta'); if (!name) throw new Error('Nome em falta'); if (!TYPES.includes(p.type)) throw new Error('Tipo inválido');
    const v = Number(p.unitPrice); if (!(v >= 0) || isNaN(v)) throw new Error('Preço inválido');
    if (!this.db.prepare('SELECT 1 FROM fin_payers WHERE name=?').get(payer)) throw new Error('Convénio/Particular desconhecido: ' + payer);
    let from = this.now(); if (p.validFrom) { const d = new Date(p.validFrom); if (isNaN(d)) throw new Error('Data de início inválida'); from = d.toISOString(); }
    const id = uuid(); this.db.prepare('INSERT INTO fin_prices(uuid,code,name,type,payer,unit_minor,valid_from,created_by) VALUES(?,?,?,?,?,?,?,?)').run(id, code, name, p.type, payer, toMinor(v), from, u.id);
    this._audit(u, 'preco', id, { code, payer, unit: v, validFrom: from });
    this.resolveUnpriced();
    return id;
  }
  currentPrice(code, payer, at) {
    at = at || this.now(); code = String(code).toUpperCase();
    const q = 'SELECT * FROM fin_prices WHERE code=? AND payer=? AND valid_from<=? ORDER BY valid_from DESC, rowid DESC LIMIT 1';
    return this.db.prepare(q).get(code, payer, at) || (payer !== 'Particular' ? null : null);
  }
  listPrices(u, all) {
    this._need(u, 'fin.view');
    const rows = this.db.prepare('SELECT * FROM fin_prices ORDER BY code, payer, valid_from DESC, rowid DESC').all();
    if (all) return rows;
    const seen = new Set(); return rows.filter(r => { const k = r.code + '|' + r.payer; if (seen.has(k)) return false; seen.add(k); return true; });
  }

  // ---- lançamento automático: chamado pelo CEIDOSE quando um procedimento é registado. Idempotente por sourceRef.
  registerCharge(e) {
    if (!e || !e.sourceRef || !e.patientId || !e.code) throw new Error('Evento financeiro incompleto (sourceRef, patientId, code)');
    const dup = this.db.prepare('SELECT * FROM fin_charges WHERE source_ref=? OR source_ref=?').get(e.sourceRef, e.sourceRef + '#p');
    if (dup) return { status: 'duplicado', charge: dup };
    const info = this.patientInfo(e.patientId) || {}; const payer = e.payer || info.payer || 'Particular';
    const at = e.at || this.now();
    const pr = this.currentPrice(e.code, payer, at) || (payer !== 'Particular' ? null : null);
    if (!pr) {
      if (!this.db.prepare('SELECT 1 FROM fin_unpriced WHERE source_ref=?').get(e.sourceRef)) this.db.prepare('INSERT INTO fin_unpriced(uuid,source_ref,event_json,created_at) VALUES(?,?,?,?)').run(uuid(), e.sourceRef, JSON.stringify(Object.assign({}, e, { at })), this.now());
      this.emit('unpriced', e); return { status: 'sem-preco' };
    }
    const qty = e.qty == null ? 1 : Number(e.qty); if (!(qty > 0)) throw new Error('Quantidade inválida');
    const id = uuid(); const total = Math.round(pr.unit_minor * qty);
    const status = payer !== 'Particular' ? 'convenio' : 'pendente';
    this.db.prepare(`INSERT INTO fin_charges(uuid,source_ref,kind,patient_id,charged_at,charged_day,code,name,type,qty,unit_minor,total_minor,performed_by,service,payer,status,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, e.sourceRef, 'cobranca', String(e.patientId), at, localDay(at), pr.code, pr.name, pr.type, qty, pr.unit_minor, total, e.performedBy || null, e.service || null, payer, status, 'sistema', this.now());
    this._audit(null, 'lancamento-automatico', id, { code: pr.code, total });
    const ch = this.db.prepare('SELECT * FROM fin_charges WHERE uuid=?').get(id); this.emit('charge', ch); return { status: 'criado', charge: ch };
  }
  // usados pelo CÉIDOSE quando um acto é anulado (sem passar por permissões de utilizador)
  chargeBySource(ref) { return this.db.prepare("SELECT uuid FROM fin_charges WHERE (source_ref=? OR source_ref=?) AND kind='cobranca'").get(ref, ref + '#p') || null; }
  dropUnpriced(ref) { return this.db.prepare('UPDATE fin_unpriced SET resolved=1 WHERE source_ref=? AND resolved=0').run(ref).changes; }
  listUnpriced(u) { this._need(u, 'fin.view'); return this.db.prepare('SELECT * FROM fin_unpriced WHERE resolved=0 ORDER BY created_at').all().map(r => Object.assign({}, r, { event: JSON.parse(r.event_json) })); }
  resolveUnpriced() {
    let n = 0;
    for (const r of this.db.prepare('SELECT * FROM fin_unpriced WHERE resolved=0 ORDER BY created_at').all()) {
      const e = JSON.parse(r.event_json); const info = this.patientInfo(e.patientId) || {}; const payer = e.payer || info.payer || 'Particular';
      if (!this.currentPrice(e.code, payer, this.now())) continue;
      // o preço aplicado é o vigente agora (o do momento do procedimento não existia)
      const res = this.registerCharge(Object.assign({}, e, { at: this.now(), sourceRef: e.sourceRef + '#p' }));
      if (res.status === 'criado') { this.db.prepare('UPDATE fin_unpriced SET resolved=1 WHERE uuid=?').run(r.uuid); n++; }
    }
    return n;
  }

  // ---- liquidação, estorno, ajuste
  _get(id) { const c = this.db.prepare('SELECT * FROM fin_charges WHERE uuid=?').get(id); if (!c) throw new Error('Lançamento inexistente'); return c; }
  _isReversed(id) { return !!this.db.prepare("SELECT 1 FROM fin_charges WHERE kind='estorno' AND reverses_uuid=?").get(id); }
  settle(u, ids, status, o) {
    this._need(u, 'fin.settle'); o = o || {};
    if (!['pago', 'convenio', 'isento'].includes(status)) throw new Error('Estado inválido');
    if (status === 'isento' && !(o.reason && String(o.reason).trim())) throw new Error('Isenção exige motivo');
    const rows = ids.map(i => this._get(i));
    rows.forEach(c => {
      if (c.kind === 'estorno') throw new Error('Um estorno não se liquida');
      if (this._isReversed(c.uuid)) throw new Error('Lançamento já estornado');
      if (c.status === 'pago' || c.status === 'isento') throw new Error('Lançamento já liquidado: não pode ser alterado (use estorno)');
    });
    const up = this.db.prepare('UPDATE fin_charges SET status=?, paid_at=?, settled_by=?, method=?, sync_state=? WHERE uuid=?');
    rows.forEach(c => up.run(status, this.now(), u.id, o.method || null, 'pendente', c.uuid));
    this._audit(u, 'liquidacao', ids.join(','), { status, method: o.method, reason: o.reason }); return ids.length;
  }
  reverse(u, id, reason) {
    this._need(u, 'fin.reverse'); if (!reason || !String(reason).trim()) throw new Error('Indique o motivo do estorno');
    const c = this._get(id); if (c.kind !== 'cobranca' && c.kind !== 'ajuste') throw new Error('Só se estornam cobranças ou ajustes');
    if (this._isReversed(id)) throw new Error('Lançamento já estornado');
    const eid = uuid();
    this.db.prepare(`INSERT INTO fin_charges(uuid,source_ref,kind,patient_id,charged_at,charged_day,code,name,type,qty,unit_minor,total_minor,performed_by,service,payer,status,reverses_uuid,reason,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(eid, 'estorno:' + id, 'estorno', c.patient_id, this.now(), localDay(this.now()), c.code, c.name, c.type, c.qty, c.unit_minor, -c.total_minor, c.performed_by, c.service, c.payer, c.status, id, String(reason), u.id, this.now());
    this._audit(u, 'estorno', eid, { original: id, reason }); return eid;
  }
  adjust(u, id, deltaAmount, reason) {
    this._need(u, 'fin.reverse'); if (!reason || !String(reason).trim()) throw new Error('Indique o motivo do ajuste');
    const d = toMinor(deltaAmount); if (!d || isNaN(d)) throw new Error('Valor do ajuste inválido');
    const c = this._get(id); if (this._isReversed(id)) throw new Error('Lançamento já estornado');
    const aid = uuid();
    this.db.prepare(`INSERT INTO fin_charges(uuid,source_ref,kind,patient_id,charged_at,charged_day,code,name,type,qty,unit_minor,total_minor,performed_by,service,payer,status,reverses_uuid,reason,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(aid, 'ajuste:' + aid, 'ajuste', c.patient_id, this.now(), localDay(this.now()), c.code, 'Ajuste: ' + c.name, c.type, 1, d, d, c.performed_by, c.service, c.payer, c.payer !== 'Particular' ? 'convenio' : 'pendente', id, String(reason), u.id, this.now());
    this._audit(u, 'ajuste', aid, { original: id, delta: deltaAmount, reason }); return aid;
  }

  // ---- consultas
  list(u, f) {
    this._need(u, 'fin.view'); f = f || {}; const w = [], a = [];
    if (f.patientId) { w.push('patient_id=?'); a.push(String(f.patientId)); } if (f.status) { w.push('status=?'); a.push(f.status); }
    if (f.service) { w.push('service=?'); a.push(f.service); } if (f.payer) { w.push('payer=?'); a.push(f.payer); } if (f.performedBy) { w.push('performed_by=?'); a.push(f.performedBy); }
    if (f.from) { w.push('charged_day>=?'); a.push(f.from); } if (f.to) { w.push('charged_day<=?'); a.push(f.to); }
    return this.db.prepare('SELECT * FROM fin_charges' + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' ORDER BY charged_at DESC, rowid DESC LIMIT ?').all(...a, f.limit || 1000);
  }
  _sum(rows) {
    const s = { total: 0, pago: 0, convenio: 0, isento: 0, divida: 0, count: rows.filter(r => r.kind === 'cobranca').length };
    rows.forEach(r => { s.total += r.total_minor; if (r.status === 'pago') s.pago += r.total_minor; else if (r.status === 'convenio') s.convenio += r.total_minor; else if (r.status === 'isento') s.isento += r.total_minor; else s.divida += r.total_minor; });
    return s;
  }
  // Conta do doente: por procedimento, por dia de internamento e totais. Isentos e convénio não entram em "dívida" do doente.
  patientAccount(u, patientId) {
    this._need(u, 'fin.view');
    const rows = this.db.prepare('SELECT * FROM fin_charges WHERE patient_id=? ORDER BY charged_at, rowid').all(String(patientId));
    const info = this.patientInfo(patientId) || {};
    const byProc = {}; rows.forEach(r => { const k = r.code; (byProc[k] = byProc[k] || { code: r.code, name: r.name, type: r.type, qty: 0, total: 0 }); if (r.kind === 'cobranca') byProc[k].qty += r.qty; else if (r.kind === 'estorno') byProc[k].qty -= r.qty; byProc[k].total += r.total_minor; });
    const days = {}; rows.forEach(r => { days[r.charged_day] = (days[r.charged_day] || 0) + r.total_minor; });
    const startDay = info.admittedAt ? localDay(info.admittedAt) : (rows[0] ? rows[0].charged_day : null);
    const endDay = info.dischargedAt ? localDay(info.dischargedAt) : localDay(this.now());
    const byDay = []; if (startDay) { for (let d = new Date(startDay + 'T00:00:00'); localDay(d.toISOString()) <= endDay && byDay.length < 4000; d.setDate(d.getDate() + 1)) { const k = localDay(d.toISOString()); byDay.push({ day: k, total: days[k] || 0 }); } }
    Object.keys(days).forEach(k => { if (!byDay.find(x => x.day === k)) byDay.push({ day: k, total: days[k] }); });
    byDay.sort((a, b) => a.day < b.day ? -1 : 1);
    return { patientId: String(patientId), name: info.name || null, period: { from: startDay, to: endDay, days: byDay.filter(x => x.day >= (startDay || '') && x.day <= endDay).length }, byProcedure: Object.values(byProc), byDay, totals: this._sum(rows), currency: this.currency };
  }
  report(u, o) {
    this._need(u, 'fin.view'); o = o || {};
    const rows = this.list(u, { from: o.from, to: o.to, limit: 100000 });
    const key = { paciente: r => r.patient_id, servico: r => r.service || '(sem serviço)', profissional: r => r.performed_by || '(sem profissional)', convenio: r => r.payer, periodo: r => (o.granularity === 'dia' ? r.charged_day : r.charged_day.slice(0, 7)) }[o.by || 'paciente'];
    if (!key) throw new Error('Tipo de relatório inválido');
    const g = {}; rows.forEach(r => { const k = key(r); (g[k] = g[k] || []).push(r); });
    const out = Object.keys(g).sort().map(k => Object.assign({ key: k }, this._sum(g[k])));
    this._audit(u, 'relatorio', null, { by: o.by, from: o.from, to: o.to });
    return { by: o.by || 'paciente', from: o.from || null, to: o.to || null, rows: out, totals: this._sum(rows), currency: this.currency };
  }

  // Exporta o relatório em .xlsx ou PDF (Buffer). Regista na auditoria.
  exportReport(u, o, format) {
    const exp = require('./export'); const r = this.report(u, o); const lab = { paciente: 'Doente', servico: 'Serviço', profissional: 'Profissional', convenio: 'Convénio', periodo: 'Período' }[r.by];
    const m = v => fromMinor(v);
    const head = [lab, 'Lançamentos', 'Total', 'Pago', 'Convénio', 'Isento', 'Em dívida'];
    const body = r.rows.map(x => [x.key, x.count, m(x.total), m(x.pago), m(x.convenio), m(x.isento), m(x.divida)]).concat([['TOTAL', r.totals.count, m(r.totals.total), m(r.totals.pago), m(r.totals.convenio), m(r.totals.isento), m(r.totals.divida)]]);
    this._audit(u, 'exportacao', null, { by: r.by, format, from: r.from, to: r.to });
    if (format === 'xlsx') return exp.xlsx('Relatório financeiro', [['Relatório financeiro por ' + lab.toLowerCase() + ' (' + r.currency + ')'], ['Período', r.from || 'início', r.to || 'hoje'], []].concat([head], body));
    const P = exp.pad; const fmt = v => v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const lines = ['Período: ' + (r.from || 'início') + ' a ' + (r.to || 'hoje') + '   Moeda: ' + r.currency, '', P(lab, 28) + P('Lanç.', 7, 1) + P('Total', 14, 1) + P('Pago', 14, 1) + P('Convénio', 14, 1) + P('Isento', 12, 1) + P('Em dívida', 14, 1), '-'.repeat(103)]
      .concat(body.map(x => P(x[0], 28) + P(x[1], 7, 1) + P(fmt(x[2]), 14, 1) + P(fmt(x[3]), 14, 1) + P(fmt(x[4]), 14, 1) + P(fmt(x[5]), 12, 1) + P(fmt(x[6]), 14, 1)));
    return exp.pdf('Relatório financeiro por ' + lab.toLowerCase(), lines, true);
  }

  // Ligação ao módulo do gasómetro: cada gasometria registada gera UM lançamento (correcções não geram outro).
  attachGas(gas, code) {
    code = code || 'GASO';
    gas.on('result', ev => {
      try {
        const r = gas.getResult(ev.uuid); if (!r || r.supersedes_uuid || !r.patient_id) return;
        this.registerCharge({ sourceRef: 'gaso:' + (r.order_uuid || r.uuid), patientId: r.patient_id, code, qty: 1, at: r.resulted_at || r.received_at, performedBy: r.created_by, service: 'Laboratório' });
      } catch (e) { this.emit('error-soft', e); }
    });
  }
}
module.exports = { FinService, PERMS, TYPES, toMinor, fromMinor };
