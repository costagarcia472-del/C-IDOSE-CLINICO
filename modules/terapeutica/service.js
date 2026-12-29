'use strict';
// Terapêutica (v0.7.0): calculadora farmacológica + elaboração de prescrição com avisos por condição do doente.
// Módulo novo e isolado: lê o doente por `patientInfo`/`patientList` e nunca escreve em tabelas anteriores.
// O sistema SÓ faz aritmética e mostra avisos; não prescreve nem decide. Fármacos, doses e regras vêm de config/farmacos.json
// e estão «por_validar» até a chefia clínica/Farmácia os validar. Nunca se assume peso, idade ou condição em falta.
const crypto = require('crypto'); const store = require('./store'); const { Doc } = require('../microbiota/laudo-pdf');
const uuid = () => crypto.randomUUID(); const err = (m, c, x) => { const e = new Error(m); e.code = c || 'ERRO'; if (x) e.detail = x; return e; };
const PRESC = ['medico'], SAVE = ['medico', 'enfermagem'], CONDW = ['medico', 'enfermagem'], READ = ['medico', 'enfermagem', 'chefe_servico', 'direcao', 'farmaceutico'];
const txt = (v, n) => v == null ? null : (String(v).trim().slice(0, n) || null);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const MASS = { mcg: 1, mg: 1000, g: 1e6, mEq: 1 }; const r2 = v => v == null ? null : Math.round(v * 100) / 100; const r3 = v => v == null ? null : Math.round(v * 1000) / 1000;
const num = (v, n) => { const x = typeof v === 'string' ? Number(String(v).replace(',', '.')) : v; if (typeof x !== 'number' || !isFinite(x)) throw err(n + ' inválido', 'VALIDATION'); return x; };
const pt = (v, d) => v == null ? '-' : Number(v).toFixed(d == null ? 2 : d).replace('.', ',');
const HINT = { asma_dpoc: /asma|dpoc|bpco|broncopneumopatia/, bloqueio_av: /bloqueio (auriculo|av)|\bbav\b/, insuf_renal: /insuficiencia renal|\birc\b|\bira\b|\bdrc\b|lesao renal/, insuf_hepatica: /insuficiencia hepatica|cirrose/, epilepsia: /epileps/, gravidez: /gravidez|gestante|gravida/ };
class TerapeuticaService {
  constructor(o) {
    this.db = store.init(o.db); this.now = o.now || (() => new Date().toISOString()); this.patientInfo = o.patientInfo; this.patientList = o.patientList || (() => []); this.cfg = o.config || {}; this.hospital = o.hospital || 'CÉIDOSE';
    this.drugs = this.cfg.farmacos || []; this.byId = {}; this.drugs.forEach(d => { this.byId[d.id] = d; }); this.rules = this.cfg.regras || []; this.pedAge = this.cfg.idadePediatricaAnos || 16; this.conds = this.cfg.condicoes || []; this.condById = {}; this.conds.forEach(c => { this.condById[c.id] = c; });
  }
  config() { return { classes: this.cfg.classes, vias: this.cfg.vias, condicoes: this.conds, regras: this.rules.map(r => ({ id: r.id, estado: r.estado, acao: r.acao, mensagem: r.mensagem, fonte: r.fonte })), idadePediatricaAnos: this.pedAge, farmacos: this.drugs, aviso: this.cfg._nota }; }
  _log(u, action, entity, id, detail) { this.db.prepare('INSERT INTO rx_logs(id,ts,user_id,user_role,action,entity,entity_id,detail) VALUES(?,?,?,?,?,?,?,?)').run(uuid(), this.now(), u && u.id || null, u && u.role || null, action, entity || null, id || null, detail == null ? null : JSON.stringify(detail)); }
  _need(u, list, what) { if (!u) throw err('Sessão não iniciada', 'AUTH'); if (list.indexOf(u.role) < 0) { this._log(u, 'acesso-recusado', null, null, { accao: what }); throw err('Sem permissão: ' + what, 'FORBIDDEN'); } return u; }
  _pat(id) { let p; try { p = this.patientInfo(String(id)); } catch (e) { p = null; } if (!p) throw err('Doente não encontrado', 'NOT_FOUND'); return p; }
  _scope(u, service) { if (u.role === 'chefe_servico' && (!u.service || u.service !== service)) { this._log(u, 'acesso-recusado', 'doente', null, { accao: 'outro serviço' }); throw err('Doente de outro serviço', 'FORBIDDEN'); } }
  patients(u) { this._need(u, READ, 'listar doentes'); return this.patientList().filter(p => u.role !== 'chefe_servico' || (u.service && p.service === u.service)); }
  // ---------- calculadora (aritmética pura; sem efeitos)
  _ageY(p) { return p && typeof p.age === 'number' && isFinite(p.age) ? p.age : null; }
  _drug(id) { const d = this.byId[String(id)]; if (!d) throw err('Fármaco não existe no catálogo', 'NOT_FOUND'); return d; }
  _limits(d, ageY) { const ped = d.pediatrico; if (ped && ageY == null) throw err('Idade do doente não registada: este fármaco tem limites pediátricos. Registe a idade em Pacientes › Editar', 'VALIDATION'); if (ped && ageY < this.pedAge) { if (ped.contraindicado) throw err(ped.motivo || 'Contraindicado em idade pediátrica', 'CONTRAINDICATED'); return { limites: ped.limites || d.limites, doses: ped.doses || d.doses, modo: 'pediatrico', nota: ped.nota || null }; } return { limites: d.limites, doses: d.doses, modo: 'adulto', nota: null }; }
  _prep(d, conc) { if (!d.calculo || !d.concAmpolaMgMl || d.concentracaoMin === d.concentracaoMax) return null; const cm = (d.unidadeConcentracao || '').split('/')[0]; if (cm !== 'mcg' && cm !== 'mg') return null; const mg = conc * MASS[cm] / 1000 * d.volumePreparacaoMl, ml = mg / d.concAmpolaMgMl; return 'Retirar ' + pt(ml, 2) + ' ml da solução-mãe (' + d.concAmpolaMgMl + ' mg/ml) e completar até ' + d.volumePreparacaoMl + ' ml com ' + (d.diluente || 'diluente') + ' = ' + pt(conc, conc < 1 ? 3 : 1) + ' ' + d.unidadeConcentracao; }
  _zone(v, L) { if (!L || L.seguroAte == null) return null; return v <= L.seguroAte ? 's' : v <= L.atencaoAte ? 'y' : v <= L.atencaoAte * 1.4 ? 'r' : 'c'; }
  _calc(d, W, ageY, dose, conc) {
    if (!d.calculo) throw err('Este fármaco não tem cálculo de débito no catálogo', 'VALIDATION'); const lim = this._limits(d, ageY); dose = num(dose, 'Dose'); if (!(dose > 0)) throw err('A dose tem de ser maior que zero', 'VALIDATION');
    if (conc == null || conc === '') conc = d.concentracaoPadrao; conc = num(conc, 'Concentração'); if (!(conc > 0)) throw err('A concentração tem de ser maior que zero', 'VALIDATION');
    const dm = String(d.unidadeDose).split('/')[0], cm = String(d.unidadeConcentracao).split('/')[0]; if (MASS[dm] == null || MASS[cm] == null) throw err('Unidade do catálogo não suportada', 'ERRO'); const concD = conc * MASS[cm] / MASS[dm];
    let rate = null, vol = null, perHour = null, total = null; if (d.calculo === 'min') { perHour = dose * W * 60; rate = perHour / concD; } else if (d.calculo === 'hr') { perHour = dose * W; rate = perHour / concD; } else { total = dose * W; vol = total / concD; }
    const zone = this._zone(dose, lim.limites), w = []; if (conc < d.concentracaoMin || conc > d.concentracaoMax) w.push('Concentração fora do intervalo do catálogo (' + d.concentracaoMin + ' a ' + d.concentracaoMax + ' ' + d.unidadeConcentracao + ')');
    return { drugId: d.id, nome: d.nome, modo: lim.modo, notaModo: lim.nota, calculo: d.calculo, peso: W, dose, unidadeDose: d.unidadeDose, conc, unidadeConc: d.unidadeConcentracao, debitoMlH: r2(rate), volumeMl: r2(vol), massaPorHora: r3(perHour), unidadeMassa: dm, massaTotal: r3(total), zona: zone, limites: lim.limites, preparacao: this._prep(d, conc), avisosCalculo: w, estadoCatalogo: d.estado };
  }
  _ctx(u, d) {
    let p = null, W, ageY = null; if (d.patientId) { p = this._pat(d.patientId); this._scope(u, p.service); if (!(p.weight > 0)) throw err('Peso do doente não registado: registe-o em Pacientes › Editar. O sistema não assume peso', 'VALIDATION'); W = Number(p.weight); ageY = this._ageY(p); }
    else { W = num(d.weight, 'Peso'); if (!(W >= 1 && W <= 300)) throw err('Peso fora do intervalo (1 a 300 kg)', 'VALIDATION'); if (d.age != null && d.age !== '') { ageY = num(d.age, 'Idade'); if (ageY < 0 || ageY > 120) throw err('Idade inválida', 'VALIDATION'); } }
    return { p, W, ageY };
  }
  calculate(u, d) {
    this._need(u, READ, 'usar a calculadora'); d = d || {}; const dr = this._drug(d.drugId), c = this._ctx(u, d); const r = this._calc(dr, c.W, c.ageY, d.dose, d.conc);
    r.avisosFarmaco = dr.avisos || []; r.bolus = dr.bolus || null; r.pris = !!dr.pris; r.livre = !c.p; return r;
  }
  table(u, d) {
    this._need(u, READ, 'usar a calculadora'); d = d || {}; const dr = this._drug(d.drugId), c = this._ctx(u, d); if (!dr.calculo) return { drug: dr, rows: [], modo: null }; const lim = this._limits(dr, c.ageY);
    return { drugId: dr.id, modo: lim.modo, notaModo: lim.nota, rows: lim.doses.map(x => { const r = this._calc(dr, c.W, c.ageY, x.v, d.conc); return { dose: x.v, nota: x.nota, debitoMlH: r.debitoMlH, volumeMl: r.volumeMl, zona: r.zona }; }), preparacao: this._prep(dr, d.conc != null && d.conc !== '' ? num(d.conc, 'Concentração') : dr.concentracaoPadrao), limites: lim.limites };
  }
  // ---------- condições do doente (avisos)
  conditions(u, patientId) { this._need(u, READ, 'ver condições'); const p = this._pat(patientId); this._scope(u, p.service); return this._conds(p.id).map(c => this._cv(c)); }
  _conds(pid) { return this.db.prepare("SELECT * FROM rx_condicoes WHERE patient_id=? AND status='activa' ORDER BY at, rowid").all(pid); }
  _cv(c) { return { id: c.id, patientId: c.patient_id, cond: c.cond, nome: (this.condById[c.cond] || {}).nome || c.cond, note: c.note, by: c.by_name, at: c.at, status: c.status, voidReason: c.void_reason }; }
  addCondition(u, d) {
    this._need(u, CONDW, 'registar condição do doente'); const p = this._pat(d.patientId); this._scope(u, p.service); const k = String(d.cond || ''), def = this.condById[k]; if (!def) throw err('Condição inválida', 'VALIDATION'); const note = txt(d.note, 200); if (def.exigeNota && (!note || note.length < 2)) throw err('Indique a substância/fármaco', 'VALIDATION');
    const act = this._conds(p.id); if (act.some(c => c.cond === k && (k !== 'alergia' || norm(c.note) === norm(note)))) throw err('Condição já registada', 'CONFLICT'); if (def.exclusiva && act.some(c => c.cond !== 'nenhuma')) throw err('Há condições registadas: não pode confirmar «sem condições»', 'CONFLICT'); if (k !== 'nenhuma' && act.some(c => c.cond === 'nenhuma')) throw err('Anule primeiro «Sem condições relevantes»', 'CONFLICT');
    const id = uuid(), t = this.now(); this.db.prepare('INSERT INTO rx_condicoes(id,patient_id,cond,note,by_id,by_name,at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(id, p.id, k, note, u.id, u.name || u.username || null, t, t); this._log(u, 'condicao-registada', 'doente', p.id, { cond: k, note }); return this._cv(this.db.prepare('SELECT * FROM rx_condicoes WHERE id=?').get(id));
  }
  voidCondition(u, id, reason) {
    this._need(u, CONDW, 'anular condição'); const c = this.db.prepare('SELECT * FROM rx_condicoes WHERE id=?').get(String(id)); if (!c) throw err('Condição não encontrada', 'NOT_FOUND'); const p = this._pat(c.patient_id); this._scope(u, p.service); reason = txt(reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (c.status !== 'activa') throw err('Condição já anulada', 'CONFLICT');
    this.db.prepare("UPDATE rx_condicoes SET status='anulada', void_reason=?, voided_by=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(reason, u.id, this.now(), this.now(), c.id); this._log(u, 'condicao-anulada', 'doente', c.patient_id, { cond: c.cond, reason }); return this._cv(this.db.prepare('SELECT * FROM rx_condicoes WHERE id=?').get(c.id));
  }
  // ---------- avisos de prescrição
  _has(name, terms) { const n = norm(name); return terms.some(t => new RegExp('(^|[^a-z])' + norm(t) + '([^a-z]|$)').test(n)); }
  _warn(p, ageY, conds, items) {
    const dx = norm(p && p.dx), act = {}; conds.forEach(c => { act[c.cond] = true; }); const hint = k => HINT[k] && HINT[k].test(dx); const allergies = conds.filter(c => c.cond === 'alergia' && c.note).map(c => c.note); const out = items.map(() => []); const glob = [];
    if (p && !conds.length) glob.push({ id: 'sem-condicoes', nivel: 'info', acao: 'aviso', msg: 'Condições do doente não registadas', detalhe: 'Os avisos por condição (asma/DPOC, bloqueio AV, insuficiência renal ou hepática, epilepsia, alergias) só funcionam com as condições registadas. Registe-as ou confirme «Sem condições relevantes».' });
    items.forEach((it, i) => {
      const nm = it.nome, dr = it.drugId ? this.byId[it.drugId] : null;
      this.rules.forEach(r => {
        if (!this._has(nm, r.medicamentos || [])) return; const base = { id: r.id, nivel: r.gravidade || 'aviso', acao: r.acao || 'aviso', msg: r.mensagem, detalhe: r.detalhe, fonte: r.fonte, estado: r.estado };
        if (r.idadeMenorQue) { if (ageY == null) { out[i].push({ id: r.id + '-idade', nivel: 'aviso', acao: 'aviso', msg: 'Idade não registada: não foi possível verificar «' + r.mensagem + '»', detalhe: 'Registe a idade em Pacientes › Editar.', fonte: r.fonte, estado: r.estado }); return; } if (ageY < r.idadeMenorQue) out[i].push(base); return; }
        if (r.condicao) { if (act[r.condicao]) out[i].push(base); else if (hint(r.condicao)) out[i].push(Object.assign({}, base, { nivel: 'aviso', acao: 'aviso', msg: base.msg + ' (possível)', detalhe: 'O diagnóstico menciona a condição, mas ela não está registada. Confirme e registe-a. ' + (base.detalhe || '') })); }
      });
      allergies.forEach(a => { const toks = norm(a).split(/[^a-z0-9]+/).filter(x => x.length >= 4); if (toks.some(t => norm(nm).indexOf(t) >= 0)) out[i].push({ id: 'alergia-' + norm(a).replace(/\W+/g, '-'), nivel: 'erro', acao: 'justificar', msg: 'Alergia/intolerância registada: ' + a, detalhe: 'O nome do fármaco coincide com a alergia registada.', fonte: 'Registo do doente' }); });
      if (it.calc) { if (it.calc.zona === 'c') out[i].push({ id: 'dose-perigosa', nivel: 'erro', acao: 'justificar', msg: 'Dose acima da zona crítica do catálogo', detalhe: 'A dose excede 1,4x o limite de atenção (' + it.calc.limites.atencaoAte + ' ' + it.calc.unidadeDose + ').', fonte: dr && dr.fonte, estado: dr && dr.estado }); else if (it.calc.zona === 'r') out[i].push({ id: 'dose-critica', nivel: 'aviso', acao: 'aviso', msg: 'Dose na zona crítica do catálogo', detalhe: 'Acima do limite de atenção (' + it.calc.limites.atencaoAte + ' ' + it.calc.unidadeDose + ').', fonte: dr && dr.fonte, estado: dr && dr.estado }); else if (it.calc.zona === 'y') out[i].push({ id: 'dose-atencao', nivel: 'aviso', acao: 'aviso', msg: 'Dose na zona de atenção do catálogo', detalhe: 'Acima do limite habitual (' + it.calc.limites.seguroAte + ' ' + it.calc.unidadeDose + ').', fonte: dr && dr.fonte, estado: dr && dr.estado }); it.calc.avisosCalculo.forEach((m, k) => out[i].push({ id: 'conc-' + k, nivel: 'aviso', acao: 'aviso', msg: m, detalhe: '', fonte: dr && dr.fonte })); }
      if (dr && dr.estado !== 'validado') out[i].push({ id: 'catalogo-por-validar', nivel: 'info', acao: 'aviso', msg: 'Dados do fármaco por validar clinicamente', detalhe: 'Doses, limites e avisos deste fármaco ainda não foram assinados pela chefia clínica/Farmácia.' });
    });
    return { items: out, geral: glob };
  }
  _items(u, p, ageY, W, arr, lenient) {
    if (!Array.isArray(arr) || !arr.length) throw err('Adicione pelo menos um item', 'VALIDATION'); if (arr.length > 30) throw err('Máximo de 30 itens por prescrição', 'VALIDATION'); const vias = this.cfg.vias || [];
    return arr.map((x, i) => {
      const o = { seq: i + 1, justification: txt(x.justification, 400), obs: txt(x.obs, 300), via: txt(x.via, 30), freq: txt(x.freq, 80) }; const lab = 'Item ' + (i + 1);
      if (x.drugId) { const d = this._drug(x.drugId); o.drugId = d.id; o.nome = d.nome; if (d.calculo) { if (W == null) throw err(lab + ': peso do doente em falta', 'VALIDATION'); try { o.calc = this._calc(d, W, ageY, x.dose, x.conc); } catch (e) { e.message = lab + ' (' + d.nome + '): ' + e.message; throw e; } if (!o.freq) o.freq = d.calculo === 'bolus' ? null : 'Perfusão contínua'; if (!o.via) o.via = d.calculo === 'bolus' ? null : 'IV perfusão'; } else { o.dose = x.dose == null || x.dose === '' ? null : txt(x.dose, 80); } }
      else { o.nome = txt(x.nome, 120); if (!o.nome) throw err(lab + ': indique o fármaco', 'VALIDATION'); o.dose = txt(x.dose, 80); if (!o.dose && !lenient) throw err(lab + ' (' + o.nome + '): indique a dose', 'VALIDATION'); }
      if (lenient && (!o.via || !o.freq)) return o; if (!o.via) throw err(lab + ' (' + o.nome + '): indique a via', 'VALIDATION'); if (vias.length && vias.indexOf(o.via) < 0) throw err(lab + ': via inválida', 'VALIDATION'); if (!o.freq) throw err(lab + ' (' + o.nome + '): indique a frequência', 'VALIDATION'); return o;
    });
  }
  _prepare(u, d, lenient) {
    const p = this._pat(d.patientId); this._scope(u, p.service); const ageY = this._ageY(p), W = p.weight > 0 ? Number(p.weight) : null, conds = this._conds(p.id), items = this._items(u, p, ageY, W, d.items, lenient); const w = this._warn(p, ageY, conds, items);
    items.forEach((it, i) => { it.avisos = w.items[i]; it.precisaJustificar = it.avisos.some(a => a.acao === 'justificar'); it.bloqueado = it.avisos.some(a => a.acao === 'bloquear'); });
    return { p, ageY, W, conds, items, geral: w.geral };
  }
  preview(u, d) { this._need(u, PRESC, 'elaborar prescrição'); const r = this._prepare(u, d || {}, true); return { paciente: { id: r.p.id, nome: r.p.name, peso: r.W, idade: r.p.ageLabel }, geral: r.geral, itens: r.items.map(i => ({ seq: i.seq, nome: i.nome, calc: i.calc || null, avisos: i.avisos, precisaJustificar: i.precisaJustificar, bloqueado: i.bloqueado })) }; }
  // ---------- prescrição
  prescribe(u, d) {
    this._need(u, PRESC, 'prescrever'); d = d || {}; const r = this._prepare(u, d), p = r.p; if (p.status !== 'internado') throw err('Só se prescreve a doentes internados', 'CONFLICT');
    const bl = r.items.filter(i => i.bloqueado); if (bl.length) { throw err(bl[0].avisos.find(a => a.acao === 'bloquear').msg + ' (' + bl[0].nome + '). Não é possível prescrever', 'BLOCKED'); }
    const need = r.items.filter(i => i.precisaJustificar && !(i.justification && i.justification.length >= 10)); if (need.length) throw err('Item ' + need[0].seq + ' (' + need[0].nome + '): ' + need[0].avisos.find(a => a.acao === 'justificar').msg + '. Escreva a justificação clínica (mínimo 10 caracteres)', 'JUSTIFY');
    const id = uuid(), t = this.now(), yr = t.slice(0, 4), n = this.db.prepare("SELECT COUNT(*) c FROM rx_prescricoes WHERE number LIKE ?").get('RX-' + yr + '-%').c + 1, number = 'RX-' + yr + '-' + String(n).padStart(5, '0');
    this.db.prepare('INSERT INTO rx_prescricoes(id,number,patient_id,service,bed,diagnosis,weight,age_label,age_years,conditions,note,by_id,by_name,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, number, p.id, p.service || null, p.bed || null, txt(p.dx, 300), r.W, p.ageLabel || null, r.ageY, JSON.stringify(r.conds.map(c => ({ cond: c.cond, note: c.note }))), txt(d.note, 400), u.id, u.name || u.username || null, t, t);
    const ins = this.db.prepare('INSERT INTO rx_itens(id,prescricao_id,seq,drug_id,name,dose,dose_unit,conc,conc_unit,rate_ml_h,volume_ml,zone,via,freq,obs,prep,warnings,justification,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    r.items.forEach(i => { const c = i.calc; ins.run(uuid(), id, i.seq, i.drugId || null, i.nome, c ? c.dose : null, c ? c.unidadeDose : i.dose, c ? c.conc : null, c ? c.unidadeConc : null, c ? c.debitoMlH : null, c ? c.volumeMl : null, c ? c.zona : null, i.via, i.freq, i.obs, c ? c.preparacao : null, JSON.stringify(i.avisos.concat(i.seq === 1 ? r.geral : [])), i.justification, t); });
    this._log(u, 'prescricao-criada', 'prescricao', id, { number, itens: r.items.length, justificados: r.items.filter(i => i.precisaJustificar).length }); return this.get(u, id);
  }
  _pv(x, full) {
    const o = { id: x.id, number: x.number, patientId: x.patient_id, service: x.service, bed: x.bed, diagnosis: x.diagnosis, weight: x.weight, ageLabel: x.age_label, conditions: x.conditions ? JSON.parse(x.conditions) : [], note: x.note, status: x.status, by: x.by_name, at: x.at, voidReason: x.void_reason, voidedBy: x.voided_by_name, voidedAt: x.voided_at };
    let p = null; try { p = this.patientInfo(x.patient_id); } catch (e) { } o.patient = p ? p.name : null; o.process = p ? p.process : null; const its = this.db.prepare('SELECT * FROM rx_itens WHERE prescricao_id=? ORDER BY seq').all(x.id); o.itemCount = its.length;
    if (full) o.itens = its.map(i => ({ id: i.id, seq: i.seq, drugId: i.drug_id, nome: i.name, dose: i.dose, unidadeDose: i.dose_unit, conc: i.conc, unidadeConc: i.conc_unit, debitoMlH: i.rate_ml_h, volumeMl: i.volume_ml, zona: i.zone, via: i.via, freq: i.freq, obs: i.obs, preparacao: i.prep, avisos: i.warnings ? JSON.parse(i.warnings) : [], justificacao: i.justification })); return o;
  }
  _x(id) { const x = this.db.prepare('SELECT * FROM rx_prescricoes WHERE id=?').get(String(id)); if (!x) throw err('Prescrição não encontrada', 'NOT_FOUND'); return x; }
  get(u, id) { this._need(u, READ, 'ver prescrição'); const x = this._x(id); this._scope(u, x.service); return this._pv(x, true); }
  list(u, f) {
    this._need(u, READ, 'listar prescrições'); f = f || {}; const w = [], a = []; if (f.patientId) { w.push('patient_id=?'); a.push(String(f.patientId)); } if (f.status) { w.push('status=?'); a.push(String(f.status)); } if (u.role === 'chefe_servico') { w.push('service=?'); a.push(u.service || '\u0000'); }
    return this.db.prepare('SELECT * FROM rx_prescricoes' + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' ORDER BY at DESC, rowid DESC LIMIT ?').all(...a, Math.min(Number(f.limit) || 200, 500)).map(x => this._pv(x, false));
  }
  void(u, id, reason) {
    this._need(u, PRESC, 'anular prescrição'); const x = this._x(id); this._scope(u, x.service); reason = txt(reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (x.status !== 'activa') throw err('Prescrição já anulada', 'CONFLICT');
    this.db.prepare("UPDATE rx_prescricoes SET status='anulada', void_reason=?, voided_by=?, voided_by_name=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(reason, u.id, u.name || u.username || null, this.now(), this.now(), x.id); this._log(u, 'prescricao-anulada', 'prescricao', x.id, { number: x.number, reason }); return this.get(u, x.id);
  }
  pdf(u, id) {
    this._need(u, READ, 'emitir folha de prescrição'); const x = this._x(id); this._scope(u, x.service); const v = this._pv(x, true), p = this._pat(x.patient_id), d = new Doc(), fd = s => s ? String(s).replace('T', ' ').slice(0, 16) : '-';
    d.rect(40, 842 - 40 - 4, 515, 2, [0.08, 0.40, 0.66]); d.gap(6); d.line(this.hospital, 15, true); d.line('PRESCRICAO MEDICA - ' + v.number, 12, true); if (v.status === 'anulada') d.line('ANULADA em ' + fd(v.voidedAt) + ' por ' + (v.voidedBy || '-') + ': ' + v.voidReason, 10, true); d.gap(4);
    d.line('Doente: ' + p.name + '   Processo: ' + (p.process || '-') + '   Idade: ' + (v.ageLabel || '-') + (p.sex ? '   Sexo: ' + p.sex : ''), 10); d.line('Servico: ' + (v.service || '-') + '   Cama: ' + (v.bed || '-') + '   Peso: ' + (v.weight ? pt(v.weight, 1) + ' kg' : 'nao registado'), 10); if (v.diagnosis) d.wrap('Diagnostico: ' + v.diagnosis, 10, false, 0); 
    d.line('Condicoes registadas: ' + (v.conditions.length ? v.conditions.map(c => ((this.condById[c.cond] || {}).nome || c.cond) + (c.note ? ' (' + c.note + ')' : '')).join('; ') : 'nenhuma registada'), 9); d.gap(6);
    v.itens.forEach(i => { d.gap(4); d.need(48); d.line(i.seq + '. ' + i.nome, 11, true); const dose = i.debitoMlH != null || i.volumeMl != null ? pt(i.dose, 3).replace(/,?0+$/, '') + ' ' + i.unidadeDose + ' (conc. ' + pt(i.conc, 3).replace(/,?0+$/, '') + ' ' + i.unidadeConc + ')' + (i.debitoMlH != null ? ' = ' + pt(i.debitoMlH, 2) + ' ml/h' : ' = ' + pt(i.volumeMl, 1) + ' ml') : (i.dose != null ? String(i.dose) + (i.unidadeDose ? ' ' + i.unidadeDose : '') : '-'); d.wrap('Dose: ' + dose, 10, false, 12); d.line('Via: ' + (i.via || '-') + '   Frequencia: ' + (i.freq || '-'), 10, false, 12); if (i.preparacao) d.wrap('Preparacao: ' + i.preparacao, 9, false, 12); if (i.obs) d.wrap('Obs.: ' + i.obs, 9, false, 12);
      i.avisos.filter(a => a.nivel !== 'info').forEach(a => d.wrap('AVISO: ' + a.msg, 9, true, 12)); if (i.justificacao) d.wrap('Justificacao do medico: ' + i.justificacao, 9, false, 12); });
    d.gap(10); d.need(60); d.line('Prescrito por: ' + (v.by || '-') + ' em ' + fd(v.at), 10, true); d.gap(14); d.line('Assinatura: ________________________________', 10); d.gap(8); d.wrap('Documento gerado pelo CEIDOSE. O sistema calcula e avisa; nao prescreve nem decide. O conteudo e da responsabilidade do medico prescritor. Doses e avisos do catalogo estao por validar clinicamente ate assinatura da chefia clinica.', 8, false, 0, 110);
    this._log(u, 'folha-emitida', 'prescricao', x.id, null); return { filename: 'prescricao-' + v.number + '.pdf', mime: 'application/pdf', base64: d.build().toString('base64') };
  }
  // ---------- cálculos guardados (registo de dupla verificação)
  saveCalc(u, d) {
    this._need(u, SAVE, 'guardar cálculo'); d = d || {}; if (!d.patientId) throw err('Escolha o doente para guardar o cálculo', 'VALIDATION'); const r = this.calculate(u, d), p = this._pat(d.patientId), id = uuid(), t = this.now();
    this.db.prepare('INSERT INTO rx_calculos(id,patient_id,drug_id,drug_name,weight,age_years,dose,dose_unit,conc,conc_unit,rate_ml_h,volume_ml,zone,result,note,by_id,by_name,by_role,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, p.id, r.drugId, r.nome, r.peso, this._ageY(p), r.dose, r.unidadeDose, r.conc, r.unidadeConc, r.debitoMlH, r.volumeMl, r.zona, JSON.stringify(r), txt(d.note, 300), u.id, u.name || u.username || null, u.role, t, t); this._log(u, 'calculo-guardado', 'calculo', id, { drug: r.drugId, dose: r.dose }); return this._kv(this.db.prepare('SELECT * FROM rx_calculos WHERE id=?').get(id));
  }
  _kv(c) { return { id: c.id, patientId: c.patient_id, drugId: c.drug_id, nome: c.drug_name, peso: c.weight, dose: c.dose, unidadeDose: c.dose_unit, conc: c.conc, unidadeConc: c.conc_unit, debitoMlH: c.rate_ml_h, volumeMl: c.volume_ml, zona: c.zone, note: c.note, by: c.by_name, role: c.by_role, at: c.at, status: c.status, voidReason: c.void_reason }; }
  calcs(u, patientId) { this._need(u, READ, 'ver cálculos'); const p = this._pat(patientId); this._scope(u, p.service); return this.db.prepare('SELECT * FROM rx_calculos WHERE patient_id=? ORDER BY at DESC, rowid DESC LIMIT 200').all(p.id).map(c => this._kv(c)); }
  voidCalc(u, id, reason) { this._need(u, SAVE, 'anular cálculo'); const c = this.db.prepare('SELECT * FROM rx_calculos WHERE id=?').get(String(id)); if (!c) throw err('Cálculo não encontrado', 'NOT_FOUND'); reason = txt(reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (c.status !== 'activo') throw err('Cálculo já anulado', 'CONFLICT'); this.db.prepare("UPDATE rx_calculos SET status='anulado', void_reason=?, voided_by=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(reason, u.id, this.now(), this.now(), c.id); this._log(u, 'calculo-anulado', 'calculo', c.id, { reason }); return this._kv(this.db.prepare('SELECT * FROM rx_calculos WHERE id=?').get(c.id)); }
  logs(u, limit) { this._need(u, ['direcao'], 'ler o registo de terapêutica'); return this.db.prepare('SELECT * FROM rx_logs ORDER BY ts DESC, rowid DESC LIMIT ?').all(limit || 300); }
}
module.exports = { TerapeuticaService };
