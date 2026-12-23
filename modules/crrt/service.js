'use strict';
// UCI > CRRT (v0.5.0). Módulo NOVO e isolado: só lê o doente através de `patientInfo` e nunca escreve em tabelas existentes.
// Não diagnostica nem prescreve: guarda o que o profissional regista e calcula somas (objectivo, dose informativa, balanço).
const crypto = require('crypto'); const store = require('./store');
const uuid = () => crypto.randomUUID(); const err = (m, c) => { const e = new Error(m); e.code = c || 'ERRO'; return e; };
const WRITE = ['medico', 'enfermagem'], READ = ['medico', 'enfermagem', 'chefe_servico', 'direcao'], VOID = ['medico', 'enfermagem', 'chefe_servico', 'direcao'];
const THERAPIES = ['CVVH', 'CVVHD', 'CVVHDF', 'SCUF'], ANTI = ['Sem', 'Heparina', 'Citrato'];
const CATS = { in: { soro: 'Soro', medicacao: 'Medicação', dieta: 'Dieta', sangue: 'Sangue', reposicao_crrt: 'Reposição CRRT' }, out: { urina: 'Urina', perda_crrt: 'Perda CRRT', drenos: 'Drenos', fezes: 'Fezes' } };
const AUTO_CATS = ['reposicao_crrt', 'perda_crrt'];
const txt = (v, n) => v == null ? null : (String(v).trim().slice(0, n) || null);
const hash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
const min16 = s => String(s).slice(0, 16);
class CrrtService {
  constructor(o) {
    this.db = store.init(o.db); this.now = o.now || (() => new Date().toISOString()); this.patientInfo = o.patientInfo; this.cfg = o.config || {};
    this.tz = o.tzOffsetMin != null ? o.tzOffsetMin : -new Date().getTimezoneOffset();
    this.ptmLimit = this.cfg.ptmAlerta || 150; this.H0 = this.cfg.inicioDia24h == null ? 7 : this.cfg.inicioDia24h;
    this.turnos = (this.cfg.turnos && this.cfg.turnos.length === 3 ? this.cfg.turnos : [{ nome: 'Manhã', de: 7 }, { nome: 'Tarde', de: 15 }, { nome: 'Noite', de: 23 }]);
    this.machines = this.cfg.maquinas || [];
  }
  config() { return { maquinas: this.machines, terapias: THERAPIES, anticoagulacao: ANTI, categorias: CATS, ptmAlerta: this.ptmLimit, turnos: this.turnos }; }
  _audit(u, action, entity, id, detail) { this.db.prepare('INSERT INTO crrt_audit(uuid,ts,user_id,user_role,action,entity,entity_id,detail) VALUES(?,?,?,?,?,?,?,?)').run(uuid(), this.now(), u && u.id || null, u && u.role || null, action, entity || null, id || null, detail == null ? null : JSON.stringify(detail)); }
  _need(u, list, what) { if (!u) throw err('Sessão não iniciada', 'AUTH'); if (list.indexOf(u.role) < 0) { this._audit(u, 'acesso-recusado', null, null, { accao: what }); throw err('Sem permissão: ' + what, 'FORBIDDEN'); } return u; }
  // Cada gravação exige o PIN do utilizador com sessão (assinatura). 5 falhas em 10 min bloqueiam novas tentativas.
  _pin(u, pin) {
    const since = new Date(Date.parse(this.now()) - 600000).toISOString(); const fails = this.db.prepare("SELECT COUNT(*) c FROM crrt_audit WHERE user_id=? AND action='pin-recusado' AND ts>=?").get(u.id, since).c;
    if (fails >= 5) throw err('PIN bloqueado por tentativas falhadas. Aguarde 10 minutos.', 'PIN');
    const r = this.db.prepare('SELECT pin_salt,pin_hash FROM app_users WHERE id=? AND active=1').get(u.id); let okp = false;
    if (r && pin != null && String(pin) !== '') { try { okp = crypto.timingSafeEqual(Buffer.from(hash(pin, r.pin_salt), 'hex'), Buffer.from(r.pin_hash, 'hex')); } catch (e) { okp = false; } }
    if (!okp) { this._audit(u, 'pin-recusado', null, null, null); throw err('PIN incorrecto: nada foi gravado', 'PIN'); }
  }
  verifyPin(u, pin) { if (!u) throw err('Sessão não iniciada', 'AUTH'); return this._pin(u, pin); }
  _num(v, nome, min, max, req) { if (v === '' || v == null) { if (req) throw err('Indique ' + nome, 'VALIDATION'); return null; } const n = Number(v); if (isNaN(n) || n < min || n > max) throw err(nome + ' inválido(a) (' + min + ' a ' + max + ')', 'VALIDATION'); return n; }
  _pat(id) { let p; try { p = this.patientInfo(String(id)); } catch (e) { p = null; } if (!p) throw err('Doente não encontrado', 'NOT_FOUND'); return p; }
  _scope(u, service) { if (u.role === 'chefe_servico' && (!u.service || u.service !== service)) { this._audit(u, 'acesso-recusado', 'sessao', null, { accao: 'outro serviço' }); throw err('Doente de outro serviço', 'FORBIDDEN'); } }
  _chk(at, label, now) { if (isNaN(Date.parse(at))) throw err(label + ' inválida', 'VALIDATION'); if (min16(at) > min16(now)) throw err(label + ' no futuro', 'VALIDATION'); }
  // ---------- sessões
  _sv(s) {
    const e = this.db.prepare("SELECT * FROM crrt_evols WHERE session_id=? AND status='activa' ORDER BY at, rowid").all(s.id); const last = e[e.length - 1] || null;
    const tot = (s.dialysate || 0) + (s.pre_repl || 0) + (s.post_repl || 0) + (s.fluid_loss || 0), dose = s.weight_used ? Math.round(tot / s.weight_used * 10) / 10 : null;
    const p = (() => { try { return this.patientInfo(s.patient_id); } catch (x) { return null; } })();
    return { id: s.id, patientId: s.patient_id, patient: p ? p.name : null, bed: p ? p.bed : null, machine: s.machine, kit: s.kit, therapy: s.therapy, start: s.start_at, end: s.end_at, plannedMin: s.planned_min, bloodFlow: s.blood_flow, dialysate: s.dialysate, pre: s.pre_repl, post: s.post_repl, fluidLoss: s.fluid_loss,
      goalTotalMl: Math.round(s.fluid_loss * s.planned_min / 60 * 10) / 10, doseMlKgH: dose, doseNote: dose == null ? 'Sem peso registado: dose não calculada' : 'Informativa (não é prescrição)', weightUsed: s.weight_used,
      anticoag: s.anticoag, heparinRate: s.heparin_rate, heparinBolus: s.heparin_bolus, temp: s.temp, service: s.service, by: s.created_name, role: s.created_role, status: s.status, voidReason: s.void_reason, em_curso: s.status === 'activa' && !s.end_at,
      evolCount: e.length, ultima: last ? this._ev(last) : null, alertaPTM: !!(last && last.ptm != null && last.ptm > this.ptmLimit) };
  }
  _ev(e) { return { id: e.id, sessionId: e.session_id, at: e.at, inlet: e.inlet, ret: e.ret, ptm: e.ptm, dp: e.dp, lossAcc: e.loss_acc, dialAcc: e.dial_acc, replAcc: e.repl_acc, note: e.note, by: e.created_name, status: e.status, voidReason: e.void_reason, alerta: e.ptm != null && e.ptm > this.ptmLimit ? 'Verificar filtro' : null }; }
  createSession(u, d) {
    this._need(u, WRITE, 'registar sessão CRRT'); this._pin(u, d.pin); const pat = this._pat(d.patientId); this._scope(u, pat.service);
    if (pat.status !== 'internado') throw err('O doente tem de estar internado', 'VALIDATION');
    const m = this.machines.find(x => x.id === d.machine || x.nome === d.machine); if (!m) throw err('Máquina inválida', 'VALIDATION'); let kit = txt(d.kit, 80); if (!kit) throw err('Indique o kit', 'VALIDATION');
    if (kit.toLowerCase().indexOf('outro:') === 0) kit = txt(kit.slice(6), 80); else if (m.kits.indexOf(kit) < 0) throw err('Kit não consta do catálogo da máquina; use «Outro kit» e descreva-o', 'VALIDATION'); if (!kit) throw err('Descreva o kit', 'VALIDATION');
    if (THERAPIES.indexOf(d.therapy) < 0) throw err('Terapia inválida', 'VALIDATION'); if (ANTI.indexOf(d.anticoag) < 0) throw err('Anticoagulação inválida', 'VALIDATION');
    const start = d.start ? String(d.start) : this.now(); this._chk(start, 'Hora de início', this.now()); if (pat.adm && min16(start) < min16(pat.adm)) throw err('O início não pode ser anterior à admissão', 'VALIDATION');
    const planned = this._num(d.plannedMin, 'Tempo programado (min)', 1, 10080, true), bf = this._num(d.bloodFlow, 'Fluxo de sangue (ml/min)', 1, 600, true), dia = this._num(d.dialysate, 'Dializado (ml/h)', 0, 20000) || 0, pre = this._num(d.pre, 'Reposição pré (ml/h)', 0, 20000) || 0, post = this._num(d.post, 'Reposição pós (ml/h)', 0, 20000) || 0, fl = this._num(d.fluidLoss, 'Perda de fluido (ml/h)', 0, 5000) || 0;
    let hr = null, hb = null; if (d.anticoag === 'Heparina') { hr = this._num(d.heparinRate, 'Heparina (ml/h)', 0, 100, true); hb = this._num(d.heparinBolus, 'Bolo de heparina (ml)', 0, 100) || 0; } else if ((d.heparinRate !== '' && d.heparinRate != null) || (d.heparinBolus !== '' && d.heparinBolus != null)) throw err('Heparina (ml/h e bolo) só com anticoagulação «Heparina»', 'VALIDATION');
    const temp = this._num(d.temp, 'Temperatura (°C)', 30, 43); if (d.end && min16(d.end) < min16(start)) throw err('O fim não pode ser anterior ao início', 'VALIDATION');
    if (this.db.prepare("SELECT 1 FROM crrt_sessions WHERE patient_id=? AND status='activa' AND end_at IS NULL").get(pat.id)) throw err('Este doente já tem uma sessão CRRT em curso: termine-a primeiro', 'CONFLICT');
    const id = uuid(), now = this.now();
    this.db.prepare('INSERT INTO crrt_sessions(id,patient_id,machine,kit,therapy,start_at,end_at,planned_min,blood_flow,dialysate,pre_repl,post_repl,fluid_loss,anticoag,heparin_rate,heparin_bolus,temp,weight_used,service,created_at,created_by,created_name,created_role) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, pat.id, m.nome, kit, d.therapy, start, d.end || null, planned, bf, dia, pre, post, fl, d.anticoag, hr, hb, temp, pat.weight || null, pat.service || null, now, u.id, u.name, u.role);
    this._audit(u, 'sessao-criada', 'sessao', id, { patient: pat.id, machine: m.nome, therapy: d.therapy }); return this._sv(this.db.prepare('SELECT * FROM crrt_sessions WHERE id=?').get(id));
  }
  _sess(id) { const s = this.db.prepare('SELECT * FROM crrt_sessions WHERE id=?').get(String(id)); if (!s) throw err('Sessão não encontrada', 'NOT_FOUND'); return s; }
  closeSession(u, id, d) {
    this._need(u, WRITE, 'terminar sessão CRRT'); this._pin(u, d && d.pin); const s = this._sess(id); this._scope(u, s.service); if (s.status !== 'activa') throw err('Sessão anulada', 'CONFLICT'); if (s.end_at) throw err('Sessão já terminada', 'CONFLICT');
    const at = d && d.at ? String(d.at) : this.now(); this._chk(at, 'Hora de fim', this.now()); if (min16(at) < min16(s.start_at)) throw err('O fim não pode ser anterior ao início', 'VALIDATION');
    const lastEv = this.db.prepare("SELECT MAX(at) m FROM crrt_evols WHERE session_id=? AND status='activa'").get(s.id).m; if (lastEv && min16(at) < min16(lastEv)) throw err('O fim não pode ser anterior à última evolução', 'VALIDATION');
    this.db.prepare('UPDATE crrt_sessions SET end_at=? WHERE id=?').run(at, s.id); this._audit(u, 'sessao-terminada', 'sessao', s.id, { at }); return this._sv(this._sess(s.id));
  }
  listSessions(u, f) {
    this._need(u, READ, 'ver sessões CRRT'); f = f || {}; return this.db.prepare('SELECT * FROM crrt_sessions ORDER BY start_at DESC, rowid DESC').all().filter(s => (u.role !== 'chefe_servico' || (u.service && s.service === u.service)) && (!f.patientId || s.patient_id === f.patientId) && (!f.activas || (s.status === 'activa' && !s.end_at))).slice(0, f.limit || 300).map(s => this._sv(s));
  }
  session(u, id) { this._need(u, READ, 'ver sessão CRRT'); const s = this._sess(id); if (u.role === 'chefe_servico' && s.service !== u.service) { this._audit(u, 'acesso-recusado', 'sessao', id, null); throw err('Sessão de outro serviço', 'FORBIDDEN'); } return Object.assign(this._sv(s), { evolucoes: this.db.prepare('SELECT * FROM crrt_evols WHERE session_id=? ORDER BY at, rowid').all(s.id).map(e => this._ev(e)) }); }
  // ---------- evolução hora a hora
  addEvol(u, d) {
    this._need(u, WRITE, 'registar evolução CRRT'); this._pin(u, d.pin); const s = this._sess(d.sessionId); this._scope(u, s.service); if (s.status !== 'activa') throw err('Sessão anulada', 'CONFLICT'); if (s.end_at) throw err('Sessão já terminada', 'CONFLICT');
    const at = d.at ? String(d.at) : this.now(); this._chk(at, 'Hora da evolução', this.now()); if (min16(at) < min16(s.start_at)) throw err('A evolução não pode ser anterior ao início da sessão', 'VALIDATION');
    const R = [-500, 800], inlet = this._num(d.inlet, 'Pressão de entrada (mmHg)', R[0], R[1]), ret = this._num(d.ret, 'Pressão de retorno (mmHg)', R[0], R[1]), ptm = this._num(d.ptm, 'PTM (mmHg)', R[0], R[1]), dp = this._num(d.dp, 'Queda de pressão (mmHg)', R[0], R[1]);
    if (inlet == null && ret == null && ptm == null && dp == null) throw err('Registe pelo menos uma pressão (entrada, retorno, PTM ou queda)', 'VALIDATION');
    const la = this._num(d.lossAcc, 'Perda acumulada (ml)', 0, 100000, true), da = this._num(d.dialAcc, 'Dializado acumulado (ml)', 0, 1000000, true), ra = this._num(d.replAcc, 'Reposição acumulada (ml)', 0, 1000000, true);
    const prev = this.db.prepare("SELECT * FROM crrt_evols WHERE session_id=? AND status='activa' ORDER BY at DESC, rowid DESC LIMIT 1").get(s.id);
    if (prev) { if (min16(at) < min16(prev.at)) throw err('A evolução não pode ser anterior à anterior (' + prev.at.slice(11, 16) + ')', 'VALIDATION'); if (la < prev.loss_acc || da < prev.dial_acc || ra < prev.repl_acc) throw err('Os acumulados não podem diminuir. Se o anterior está errado, anule-o.', 'VALIDATION'); }
    const id = uuid(), now = this.now(), tx = fn => { this.db.exec('SAVEPOINT crrt_ev'); try { fn(); this.db.exec('RELEASE crrt_ev'); } catch (e) { this.db.exec('ROLLBACK TO crrt_ev'); this.db.exec('RELEASE crrt_ev'); throw e; } };
    tx(() => {
      this.db.prepare('INSERT INTO crrt_evols(id,session_id,at,inlet,ret,ptm,dp,loss_acc,dial_acc,repl_acc,note,created_at,created_by,created_name,created_role) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, s.id, at, inlet, ret, ptm, dp, la, da, ra, txt(d.note, 500), now, u.id, u.name, u.role);
      // lançamentos automáticos no balanço: só a diferença desde a evolução anterior
      const dl = la - (prev ? prev.loss_acc : 0), dr = ra - (prev ? prev.repl_acc : 0);
      const put = (dir, cat, ml) => { if (ml > 0) this.db.prepare('INSERT INTO crrt_balance(id,patient_id,at,dir,cat,ml,session_id,evol_id,auto,note,service,created_at,created_by,created_name,created_role) VALUES(?,?,?,?,?,?,?,?,1,?,?,?,?,?,?)').run(uuid(), s.patient_id, at, dir, cat, ml, s.id, id, 'Automático (evolução CRRT)', s.service, now, u.id, u.name, u.role); };
      put('out', 'perda_crrt', dl); put('in', 'reposicao_crrt', dr);
    });
    const ev = this.db.prepare('SELECT * FROM crrt_evols WHERE id=?').get(id); this._audit(u, 'evolucao-registada', 'evolucao', id, { session: s.id, ptm, alerta: ptm != null && ptm > this.ptmLimit }); return this._ev(ev);
  }
  // ---------- balanço hídrico
  addBalance(u, d) {
    this._need(u, WRITE, 'registar balanço hídrico'); this._pin(u, d.pin); const pat = this._pat(d.patientId); this._scope(u, pat.service); if (pat.status !== 'internado') throw err('O doente tem de estar internado', 'VALIDATION');
    if (d.dir !== 'in' && d.dir !== 'out') throw err('Indique entrada ou saída', 'VALIDATION'); if (!CATS[d.dir][d.cat]) throw err('Categoria inválida para ' + (d.dir === 'in' ? 'entradas' : 'saídas'), 'VALIDATION');
    if (AUTO_CATS.indexOf(d.cat) >= 0) throw err('«' + CATS[d.dir][d.cat] + '» é lançada automaticamente a partir das evoluções da sessão CRRT', 'VALIDATION');
    const ml = this._num(d.ml, 'Volume (ml)', 0.1, 20000, true); const at = d.at ? String(d.at) : this.now(); this._chk(at, 'Hora do lançamento', this.now()); if (pat.adm && min16(at) < min16(pat.adm)) throw err('O lançamento não pode ser anterior à admissão', 'VALIDATION');
    const id = uuid(); this.db.prepare('INSERT INTO crrt_balance(id,patient_id,at,dir,cat,ml,note,service,created_at,created_by,created_name,created_role) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, pat.id, at, d.dir, d.cat, ml, txt(d.note, 200), pat.service || null, this.now(), u.id, u.name, u.role);
    this._audit(u, 'balanco-lancado', 'balanco', id, { patient: pat.id, dir: d.dir, cat: d.cat, ml }); return this._bv(this.db.prepare('SELECT * FROM crrt_balance WHERE id=?').get(id));
  }
  _bv(b) { return { id: b.id, patientId: b.patient_id, at: b.at, dir: b.dir, cat: b.cat, catNome: (CATS[b.dir] || {})[b.cat] || b.cat, ml: b.ml, auto: !!b.auto, note: b.note, by: b.created_name, status: b.status, voidReason: b.void_reason }; }
  listBalance(u, f) { this._need(u, READ, 'ver balanço hídrico'); f = f || {}; if (!f.patientId) throw err('Indique o doente', 'VALIDATION'); const p = this._pat(f.patientId); this._scope(u, p.service); return this.db.prepare('SELECT * FROM crrt_balance WHERE patient_id=? ORDER BY at DESC, rowid DESC').all(p.id).map(b => this._bv(b)); }
  _dayStart(day) { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d, this.H0) - this.tz * 60000; }
  _curDay() { const l = new Date(Date.parse(this.now()) + this.tz * 60000), x = new Date(l.getTime() - this.H0 * 3600000); return x.toISOString().slice(0, 10); }
  // total por turno (8 h) e 24 h; o «dia» começa às 07:00 locais. Só lançamentos activos.
  balance(u, f) {
    this._need(u, READ, 'ver balanço hídrico'); f = f || {}; if (!f.patientId) throw err('Indique o doente', 'VALIDATION'); const p = this._pat(f.patientId); this._scope(u, p.service);
    const day = f.day || this._curDay(); if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw err('Dia inválido', 'VALIDATION'); const t0 = this._dayStart(day), H = 3600000;
    const rows = this.db.prepare("SELECT * FROM crrt_balance WHERE patient_id=? AND status='activa'").all(p.id).map(b => ({ b, t: Date.parse(b.at) }));
    const mk = (nome, a, z) => { const o = { nome, de: new Date(a).toISOString(), ate: new Date(z).toISOString(), entradas: {}, saidas: {}, totalEntradas: 0, totalSaidas: 0 };
      Object.keys(CATS.in).forEach(k => { o.entradas[k] = 0; }); Object.keys(CATS.out).forEach(k => { o.saidas[k] = 0; });
      rows.forEach(r => { if (r.t >= a && r.t < z) { const side = r.b.dir === 'in' ? o.entradas : o.saidas; side[r.b.cat] = Math.round((side[r.b.cat] + r.b.ml) * 10) / 10; } });
      o.totalEntradas = Math.round(Object.keys(o.entradas).reduce((s, k) => s + o.entradas[k], 0) * 10) / 10; o.totalSaidas = Math.round(Object.keys(o.saidas).reduce((s, k) => s + o.saidas[k], 0) * 10) / 10; o.balanco = Math.round((o.totalEntradas - o.totalSaidas) * 10) / 10; return o; };
    const names = this.turnos.map(x => x.nome); const turnos = [0, 1, 2].map(i => mk(names[i], t0 + i * 8 * H, t0 + (i + 1) * 8 * H));
    return { patientId: p.id, patient: p.name, dia: day, turnos, total24h: mk('24 h', t0, t0 + 24 * H), nota: 'O dia começa às ' + String(this.H0).padStart(2, '0') + ':00 (hora local). Só lançamentos não anulados.' };
  }
  // ---------- anulações (motivo obrigatório + PIN)
  _voidCommon(u, reason, pin) { this._need(u, VOID, 'anular registos CRRT'); this._pin(u, pin); reason = txt(reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo da anulação (mín. 5 caracteres)', 'VALIDATION'); return reason; }
  _canVoid(u, author, service, what) { if (author !== u.id && ['direcao', 'chefe_servico'].indexOf(u.role) < 0) { this._audit(u, 'acesso-recusado', what, null, { accao: 'anular' }); throw err('Só quem registou, o Chefe de Serviço ou a Direcção anulam este registo', 'FORBIDDEN'); } if (u.role === 'chefe_servico' && service !== u.service) throw err('Registo de outro serviço', 'FORBIDDEN'); }
  voidSession(u, id, reason, pin) {
    reason = this._voidCommon(u, reason, pin); const s = this._sess(id); this._canVoid(u, s.created_by, s.service, 'sessao'); if (s.status === 'anulada') throw err('Sessão já anulada', 'CONFLICT'); const now = this.now();
    this.db.exec('SAVEPOINT crrt_v'); try {
      const cas = (t, w, a) => this.db.prepare("UPDATE " + t + " SET status='anulada', void_reason=?, voided_by=?, voided_at=? WHERE " + w + " AND status='activa'").run('Sessão anulada: ' + reason, u.id, now, ...a);
      cas('crrt_balance', 'session_id=?', [s.id]); cas('crrt_evols', 'session_id=?', [s.id]); this.db.prepare("UPDATE crrt_sessions SET status='anulada', void_reason=?, voided_by=?, voided_at=? WHERE id=?").run(reason, u.id, now, s.id); this.db.exec('RELEASE crrt_v');
    } catch (e) { this.db.exec('ROLLBACK TO crrt_v'); this.db.exec('RELEASE crrt_v'); throw e; }
    this._audit(u, 'sessao-anulada', 'sessao', s.id, { reason }); return this._sv(this._sess(s.id));
  }
  voidEvol(u, id, reason, pin) {
    reason = this._voidCommon(u, reason, pin); const e = this.db.prepare('SELECT * FROM crrt_evols WHERE id=?').get(String(id)); if (!e) throw err('Evolução não encontrada', 'NOT_FOUND'); const s = this._sess(e.session_id); this._canVoid(u, e.created_by, s.service, 'evolucao'); if (e.status === 'anulada') throw err('Evolução já anulada', 'CONFLICT');
    const last = this.db.prepare("SELECT id FROM crrt_evols WHERE session_id=? AND status='activa' ORDER BY at DESC, rowid DESC LIMIT 1").get(s.id); if (!last || last.id !== e.id) throw err('Só se pode anular a última evolução da sessão (os acumulados seguintes dependem dela)', 'CONFLICT'); const now = this.now();
    this.db.exec('SAVEPOINT crrt_v'); try {
      this.db.prepare("UPDATE crrt_balance SET status='anulada', void_reason=?, voided_by=?, voided_at=? WHERE evol_id=? AND status='activa'").run('Evolução anulada: ' + reason, u.id, now, e.id);
      this.db.prepare("UPDATE crrt_evols SET status='anulada', void_reason=?, voided_by=?, voided_at=? WHERE id=?").run(reason, u.id, now, e.id); this.db.exec('RELEASE crrt_v');
    } catch (x) { this.db.exec('ROLLBACK TO crrt_v'); this.db.exec('RELEASE crrt_v'); throw x; }
    this._audit(u, 'evolucao-anulada', 'evolucao', e.id, { reason }); return this._ev(this.db.prepare('SELECT * FROM crrt_evols WHERE id=?').get(e.id));
  }
  voidBalance(u, id, reason, pin) {
    reason = this._voidCommon(u, reason, pin); const b = this.db.prepare('SELECT * FROM crrt_balance WHERE id=?').get(String(id)); if (!b) throw err('Lançamento não encontrado', 'NOT_FOUND'); if (b.auto) throw err('Lançamento automático: anule a evolução que o originou', 'CONFLICT'); this._canVoid(u, b.created_by, b.service, 'balanco'); if (b.status === 'anulada') throw err('Lançamento já anulado', 'CONFLICT');
    this.db.prepare("UPDATE crrt_balance SET status='anulada', void_reason=?, voided_by=?, voided_at=? WHERE id=?").run(reason, u.id, this.now(), b.id); this._audit(u, 'balanco-anulado', 'balanco', b.id, { reason }); return this._bv(this.db.prepare('SELECT * FROM crrt_balance WHERE id=?').get(b.id));
  }
  auditLog(u, limit) { this._need(u, ['direcao'], 'ler a auditoria CRRT'); return this.db.prepare('SELECT * FROM crrt_audit ORDER BY ts DESC, rowid DESC LIMIT ?').all(limit || 300); }
}
module.exports = { CrrtService, CATS };
