'use strict';
// Controlo da Microbiota (v0.6.0): Amostra > Sementeira > Incubação > Identificação > Antibiograma > Validação > Laudo PDF.
// Módulo novo e isolado: lê o doente por `patientInfo`/`patientList` e nunca escreve em tabelas anteriores.
// Regras de alerta = critérios de triagem (suspeita) definidos em config/microbiota.json; o sistema não calcula S/I/R nem diagnostica.
const crypto = require('crypto'); const store = require('./store'); const { laudoPdf } = require('./laudo-pdf');
const uuid = () => crypto.randomUUID(); const err = (m, c) => { const e = new Error(m); e.code = c || 'ERRO'; return e; };
const REG = ['laboratorio', 'enfermagem', 'direcao'], LAB = ['laboratorio', 'direcao'], READ = ['laboratorio', 'enfermagem', 'medico', 'chefe_servico', 'direcao'], ACK = ['laboratorio', 'enfermagem', 'chefe_servico', 'direcao'];
const txt = (v, n) => v == null ? null : (String(v).trim().slice(0, n) || null);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const m16 = s => String(s).slice(0, 16), HMS = 3600000;
class MicrobiotaService {
  constructor(o) {
    this.db = store.init(o.db); this.now = o.now || (() => new Date().toISOString()); this.patientInfo = o.patientInfo; this.patientList = o.patientList || (() => []); this.cfg = o.config || {}; this.hospital = o.hospital || 'CÉIDOSE';
    this.R = Object.assign({ mrsa: { organismo: 'staphylococcus aureus', antibioticos: ['Oxacilina', 'Cefoxitina'] }, esbl: { antibioticos: ['Ceftriaxona', 'Cefotaxima', 'Ceftazidima'] }, kpc: { antibioticos: ['Meropenem', 'Imipenem', 'Ertapenem'] }, mdr: { minClasses: 3, naoSensivel: ['I', 'R'] }, cluster: { dias: 7, minDoentes: 2 } }, this.cfg.regras || {});
    this.abx = this.cfg.antibioticos || []; this.abxMap = {}; this.abx.forEach(a => { this.abxMap[norm(a.nome)] = a; });
  }
  config() { return { amostras: this.cfg.amostras, meios: this.cfg.meios, incubacaoHoras: this.cfg.incubacaoHoras, metodos: this.cfg.metodosIdentificacao, microrganismos: this.cfg.microrganismos, antibioticos: this.abx, marcadores: this.cfg.marcadores, regras: this.R }; }
  _log(u, action, entity, id, detail) { this.db.prepare('INSERT INTO micro_logs(id,ts,user_id,user_role,action,entity,entity_id,detail) VALUES(?,?,?,?,?,?,?,?)').run(uuid(), this.now(), u && u.id || null, u && u.role || null, action, entity || null, id || null, detail == null ? null : JSON.stringify(detail)); }
  _need(u, list, what) { if (!u) throw err('Sessão não iniciada', 'AUTH'); if (list.indexOf(u.role) < 0) { this._log(u, 'acesso-recusado', null, null, { accao: what }); throw err('Sem permissão: ' + what, 'FORBIDDEN'); } return u; }
  _pat(id) { let p; try { p = this.patientInfo(String(id)); } catch (e) { p = null; } if (!p) throw err('Doente não encontrado', 'NOT_FOUND'); return p; }
  _scope(u, service) { if (u.role === 'chefe_servico' && (!u.service || u.service !== service)) { this._log(u, 'acesso-recusado', 'cultura', null, { accao: 'outro serviço' }); throw err('Doente de outro serviço', 'FORBIDDEN'); } }
  _chk(at, label) { if (isNaN(Date.parse(at))) throw err(label + ' inválida', 'VALIDATION'); if (m16(at) > m16(this.now())) throw err(label + ' no futuro', 'VALIDATION'); }
  _c(id) { const c = this.db.prepare('SELECT * FROM micro_culturas WHERE id=?').get(String(id)); if (!c) throw err('Cultura não encontrada', 'NOT_FOUND'); return c; }
  _touch(c) { this.db.prepare("UPDATE micro_culturas SET updated_at=?, sync_state='pendente' WHERE id=?").run(this.now(), c); }
  patients(u) { this._need(u, REG.concat(['medico', 'chefe_servico']), 'listar doentes'); return this.patientList().filter(p => u.role !== 'chefe_servico' || (u.service && p.service === u.service)); }
  // ---------- vista
  _incub(c) { if (c.status !== 'em_incubacao' || !c.seeded_at) return null; const el = Math.max(0, (Date.parse(this.now()) - Date.parse(c.seeded_at)) / HMS); return { horasDecorridas: Math.round(el * 10) / 10, horasAlvo: c.incub_h, horasRestantes: Math.max(0, Math.round((c.incub_h - el) * 10) / 10), pronta: el >= c.incub_h }; }
  _cv(c, full) {
    const o = { id: c.id, patientId: c.patient_id, sampleType: c.sample_type, site: c.site, collectedAt: c.collected_at, notes: c.notes, service: c.service, bed: c.bed, status: c.status, meios: c.meios ? JSON.parse(c.meios) : [], seededAt: c.seeded_at, seededBy: c.seeded_by_name, incubH: c.incub_h, incub: this._incub(c), submittedAt: c.submitted_at, validatedAt: c.validated_at, validatedBy: c.validated_by_name, voidReason: c.void_reason, registeredBy: c.registered_by_name, registeredAt: c.registered_at, syncState: c.sync_state };
    let p = null; try { p = this.patientInfo(c.patient_id); } catch (e) { } o.patient = p ? p.name : null; o.process = p ? p.process : null; o.bedNow = p ? p.bed : null;
    const al = this.db.prepare("SELECT * FROM micro_alertas WHERE cultura_id=? AND state<>'anulado'").all(c.id); o.alertTypes = al.map(a => a.type).filter((x, i, a) => a.indexOf(x) === i); o.alertCount = al.length;
    const ids = this.db.prepare("SELECT * FROM micro_identificacoes WHERE cultura_id=? AND status='activa' ORDER BY at, rowid").all(c.id); o.idCount = ids.length; o.organisms = ids.filter(i => i.growth === 'positivo').map(i => i.organism);
    if (full) { o.identificacoes = ids.map(i => this._iv(i)); o.alertas = al.map(a => this._av(a)); }
    return o;
  }
  _iv(i) { const ab = this.db.prepare("SELECT * FROM micro_antibiogramas WHERE identificacao_id=? AND status='activa' ORDER BY antibiotic").all(i.id); return { id: i.id, culturaId: i.cultura_id, growth: i.growth, organism: i.organism, method: i.method, ufc: i.ufc_ml, markers: i.markers ? JSON.parse(i.markers) : [], abgNa: !!i.abg_na, obs: i.obs, by: i.by_name, at: i.at, antibiograma: ab.map(a => ({ id: a.id, antibiotic: a.antibiotic, class: a.class, result: a.result, mic: a.mic, unit: a.mic_unit })) }; }
  _av(a) { return { id: a.id, culturaId: a.cultura_id, identificacaoId: a.identificacao_id, patientId: a.patient_id, type: a.type, origin: a.origin, detail: a.detail, service: a.service, organism: a.organism, state: a.state, createdAt: a.created_at, ackBy: a.ack_by_name, ackAt: a.ack_at, ackNote: a.ack_note }; }
  // ---------- 1. amostra
  register(u, d) {
    this._need(u, REG, 'registar amostra de microbiologia'); const p = this._pat(d.patientId); this._scope(u, p.service); const st = String(d.sampleType || '').toLowerCase(); if ((this.cfg.amostras || []).indexOf(st) < 0) throw err('Tipo de amostra inválido', 'VALIDATION');
    const at = d.collectedAt ? String(d.collectedAt) : this.now(); this._chk(at, 'Hora de colheita'); const id = uuid(), now = this.now();
    this.db.prepare('INSERT INTO micro_culturas(id,patient_id,sample_type,site,collected_at,notes,service,bed,registered_at,registered_by,registered_by_name,registered_role,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, p.id, st, txt(d.site, 100), at, txt(d.notes, 300), p.service || null, p.status === 'internado' ? p.bed : null, now, u.id, u.name, u.role, now);
    this._log(u, 'amostra-registada', 'cultura', id, { patient: p.id, sampleType: st }); return this._cv(this._c(id), true);
  }
  // ---------- 2. sementeira
  seed(u, id, d) {
    this._need(u, LAB, 'registar sementeira'); const c = this._c(id); this._scope(u, c.service); if (c.status !== 'a_semear') throw err('A cultura não está a aguardar sementeira', 'CONFLICT'); const media = this.cfg.meios || [];
    const meios = (Array.isArray(d.meios) ? d.meios : []).map(String).filter((x, i, a) => a.indexOf(x) === i); if (!meios.length) throw err('Escolha pelo menos um meio de cultura', 'VALIDATION'); if (meios.some(m => media.indexOf(m) < 0)) throw err('Meio de cultura inválido', 'VALIDATION');
    const h = Number(d.incubH || 24); if ((this.cfg.incubacaoHoras || [24, 48, 72]).indexOf(h) < 0) throw err('Incubação: 24, 48 ou 72 horas', 'VALIDATION'); const at = d.seededAt ? String(d.seededAt) : this.now(); this._chk(at, 'Hora da sementeira'); if (m16(at) < m16(c.collected_at)) throw err('A sementeira não pode ser anterior à colheita', 'VALIDATION');
    this.db.prepare("UPDATE micro_culturas SET status='em_incubacao', meios=?, seeded_at=?, seeded_by=?, seeded_by_name=?, incub_h=? WHERE id=?").run(JSON.stringify(meios), at, u.id, u.name, h, c.id); this._touch(c.id); this._log(u, 'sementeira', 'cultura', c.id, { meios, incubH: h, at }); return this._cv(this._c(c.id), true);
  }
  extend(u, id, h) {
    this._need(u, LAB, 'prolongar incubação'); const c = this._c(id); this._scope(u, c.service); if (c.status !== 'em_incubacao') throw err('Só se prolonga a incubação em curso', 'CONFLICT'); h = Number(h); if ((this.cfg.incubacaoHoras || [24, 48, 72]).indexOf(h) < 0 || h <= c.incub_h) throw err('Escolha um tempo de incubação maior (48 ou 72 h)', 'VALIDATION');
    const lg = c.incub_ext_log ? JSON.parse(c.incub_ext_log) : []; lg.push({ de: c.incub_h, para: h, por: u.name, em: this.now() }); this.db.prepare('UPDATE micro_culturas SET incub_h=?, incub_ext_log=? WHERE id=?').run(h, JSON.stringify(lg), c.id); this._touch(c.id); this._log(u, 'incubacao-prolongada', 'cultura', c.id, { de: c.incub_h, para: h }); return this._cv(this._c(c.id), true);
  }
  // ---------- 3/4. leitura: identificação
  addIdent(u, id, d) {
    this._need(u, LAB, 'registar identificação'); const c = this._c(id); this._scope(u, c.service); if (c.status !== 'em_incubacao' && c.status !== 'a_validar') throw err('A cultura tem de estar em incubação (ou a validar) para registar a identificação', 'CONFLICT');
    const g = d.growth; if (['positivo', 'sem_crescimento', 'contaminacao'].indexOf(g) < 0) throw err('Indique o resultado: positivo, sem crescimento ou contaminação', 'VALIDATION'); const cur = this.db.prepare("SELECT * FROM micro_identificacoes WHERE cultura_id=? AND status='activa'").all(c.id);
    if (g === 'sem_crescimento' && cur.length) throw err('Já há identificações: anule-as antes de registar «sem crescimento»', 'CONFLICT'); if (cur.some(i => i.growth === 'sem_crescimento')) throw err('Está registado «sem crescimento»: anule-o para acrescentar microrganismos', 'CONFLICT');
    let org = null, method = null, ufc = null, mk = []; const obs = txt(d.obs, 300);
    if (g !== 'sem_crescimento') { org = txt(d.organism, 120); if (!org) throw err('Indique o microrganismo', 'VALIDATION'); method = txt(d.method, 120); if (!method) throw err('Indique o método de identificação', 'VALIDATION'); if (d.ufc !== '' && d.ufc != null) { ufc = Number(d.ufc); if (isNaN(ufc) || ufc < 0 || ufc > 1e12) throw err('UFC/mL inválido', 'VALIDATION'); }
      mk = (Array.isArray(d.markers) ? d.markers : []).map(String); if (mk.some(x => (this.cfg.marcadores || []).indexOf(x) < 0)) throw err('Marcador inválido', 'VALIDATION'); if (cur.some(i => i.organism_norm === norm(org))) throw err('Este microrganismo já está registado nesta cultura', 'CONFLICT'); }
    const abgNa = d.abgNa ? 1 : 0; if (abgNa && !obs) throw err('Antibiograma não aplicável: explique o motivo na observação', 'VALIDATION'); const iid = uuid(), now = this.now();
    this.db.prepare('INSERT INTO micro_identificacoes(id,cultura_id,growth,organism,organism_norm,method,ufc_ml,markers,abg_na,obs,by_id,by_name,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(iid, c.id, g, org, org ? norm(org) : null, method, ufc, mk.length ? JSON.stringify(mk) : null, abgNa, obs, u.id, u.name, now, now);
    this._touch(c.id); this._log(u, 'identificacao', 'identificacao', iid, { cultura: c.id, growth: g, organism: org }); if (g === 'positivo') this._alerts(u, this.db.prepare('SELECT * FROM micro_identificacoes WHERE id=?').get(iid), c); return this._cv(this._c(c.id), true);
  }
  voidIdent(u, iid, reason) {
    this._need(u, LAB, 'anular identificação'); const i = this.db.prepare('SELECT * FROM micro_identificacoes WHERE id=?').get(String(iid)); if (!i) throw err('Identificação não encontrada', 'NOT_FOUND'); const c = this._c(i.cultura_id); this._scope(u, c.service); if (c.status === 'validada' || c.status === 'anulada') throw err('Cultura fechada', 'CONFLICT'); if (i.status === 'anulada') throw err('Já anulada', 'CONFLICT');
    reason = txt(reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo da anulação (mín. 5 caracteres)', 'VALIDATION'); const now = this.now();
    this.db.prepare("UPDATE micro_antibiogramas SET status='anulada', void_reason=?, voided_by=?, voided_at=? WHERE identificacao_id=? AND status='activa'").run('Identificação anulada: ' + reason, u.id, now, i.id);
    this.db.prepare("UPDATE micro_alertas SET state='anulado', updated_at=? WHERE identificacao_id=? AND state<>'anulado'").run(now, i.id); this.db.prepare("UPDATE micro_identificacoes SET status='anulada', void_reason=?, voided_by=?, voided_at=? WHERE id=?").run(reason, u.id, now, i.id);
    if (c.status === 'a_validar' && !this.db.prepare("SELECT 1 FROM micro_identificacoes WHERE cultura_id=? AND status='activa'").get(c.id)) this.db.prepare("UPDATE micro_culturas SET status='em_incubacao' WHERE id=?").run(c.id);
    this._touch(c.id); this._log(u, 'identificacao-anulada', 'identificacao', i.id, { reason }); return this._cv(this._c(c.id), true);
  }
  // ---------- 5. antibiograma (grelha S/I/R + CIM). Substituir = anular o anterior e inserir novo.
  saveAbg(u, iid, rows) {
    this._need(u, LAB, 'registar antibiograma'); const i = this.db.prepare('SELECT * FROM micro_identificacoes WHERE id=?').get(String(iid)); if (!i || i.status !== 'activa') throw err('Identificação não encontrada', 'NOT_FOUND'); const c = this._c(i.cultura_id); this._scope(u, c.service); if (c.status !== 'em_incubacao' && c.status !== 'a_validar') throw err('Cultura fechada', 'CONFLICT'); if (i.growth !== 'positivo') throw err('Só há antibiograma para crescimento positivo', 'VALIDATION');
    if (!Array.isArray(rows) || !rows.length) throw err('Indique pelo menos um antibiótico', 'VALIDATION'); const seen = {}; const now = this.now();
    rows.forEach(r => { const a = this.abxMap[norm(r.antibiotic)]; if (!a) throw err('Antibiótico fora do catálogo: ' + r.antibiotic, 'VALIDATION'); if (['S', 'I', 'R'].indexOf(r.result) < 0) throw err('Resultado de ' + a.nome + ' tem de ser S, I ou R', 'VALIDATION'); if (seen[a.nome]) throw err('Antibiótico repetido: ' + a.nome, 'VALIDATION'); seen[a.nome] = 1; if (r.mic != null && r.mic !== '' && !/^[<>≤≥=]{0,2}\s?\d+([.,]\d+)?(\s?\/\s?\d+([.,]\d+)?)?$/.test(String(r.mic).trim())) throw err('CIM inválida em ' + a.nome + ' (ex.: 0,5 ou >=32)', 'VALIDATION'); });
    this.db.exec('SAVEPOINT micro_abg'); try {
      rows.forEach(r => { const a = this.abxMap[norm(r.antibiotic)], mic = r.mic == null || r.mic === '' ? null : String(r.mic).trim(), un = mic ? txt(r.unit || 'mg/L', 10) : null; const old = this.db.prepare("SELECT * FROM micro_antibiogramas WHERE identificacao_id=? AND antibiotic=? AND status='activa'").get(i.id, a.nome);
        if (old && old.result === r.result && (old.mic || null) === mic) return; if (old) this.db.prepare("UPDATE micro_antibiogramas SET status='anulada', void_reason='Substituído por novo resultado', voided_by=?, voided_at=? WHERE id=?").run(u.id, now, old.id);
        this.db.prepare('INSERT INTO micro_antibiogramas(id,identificacao_id,antibiotic,class,result,mic,mic_unit,by_id,by_name,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(uuid(), i.id, a.nome, a.classe, r.result, mic, un, u.id, u.name, now, now); });
      this.db.exec('RELEASE micro_abg'); } catch (e) { this.db.exec('ROLLBACK TO micro_abg'); this.db.exec('RELEASE micro_abg'); throw e; }
    this._touch(c.id); this._log(u, 'antibiograma', 'identificacao', i.id, { n: rows.length }); this._alerts(u, i, c); return this._cv(this._c(c.id), true);
  }
  // ---------- alertas (triagem por critério documentado)
  _alerts(u, ident, c) {
    const R = this.R, org = ident.organism_norm || '', now = this.now(), want = []; const ab = this.db.prepare("SELECT * FROM micro_antibiogramas WHERE identificacao_id=? AND status='activa'").all(ident.id); const res = n => { const x = ab.find(a => norm(a.antibiotic) === norm(n)); return x ? x.result : null; };
    const mk = ident.markers ? JSON.parse(ident.markers) : []; const entero = (this.cfg.enterobacterales || []).some(g => org.indexOf(g) === 0), saur = org.indexOf(norm(R.mrsa.organismo)) === 0 || org.indexOf('s. aureus') === 0;
    const rs = (list, set) => list.filter(n => set.indexOf(res(n)) >= 0);
    if (saur) { const r = rs(R.mrsa.antibioticos, ['R']); if (r.length) want.push(['MRSA', 'regra', 'S. aureus resistente a ' + r.join(' e ') + ' (suspeita de MRSA; confirmar)']); }
    if (mk.indexOf('MRSA') >= 0) want.push(['MRSA', 'confirmado', 'Marcador MRSA confirmado pelo laboratório']);
    if (entero) { const e = rs(R.esbl.antibioticos, ['R']); if (e.length) want.push(['ESBL', 'regra', 'Enterobacterales resistente a ' + e.join(', ') + ' (suspeita de ESBL; confirmar com teste fenotípico)']); const k = rs(R.kpc.antibioticos, ['R']); if (k.length) want.push(['KPC', 'regra', 'Enterobacterales resistente a ' + k.join(', ') + ' (suspeita de carbapenemase/KPC; confirmar)']); }
    if (mk.indexOf('ESBL') >= 0) want.push(['ESBL', 'confirmado', 'Marcador ESBL confirmado pelo laboratório']); if (mk.indexOf('KPC') >= 0) want.push(['KPC', 'confirmado', 'Marcador KPC confirmado pelo laboratório']);
    const cls = {}; ab.forEach(a => { if (R.mdr.naoSensivel.indexOf(a.result) >= 0 && a.class) cls[a.class] = (cls[a.class] || []).concat(a.antibiotic); }); const nc = Object.keys(cls).length; if (nc >= R.mdr.minClasses) want.push(['MULTIRRESISTENTE', 'regra', 'Não sensível (I/R) em ' + nc + ' classes: ' + Object.keys(cls).join('; ')]);
    // sincronizar: criar em falta; anular as de regra que já não se verificam; confirmados mantêm-se
    const have = this.db.prepare("SELECT * FROM micro_alertas WHERE identificacao_id=? AND state<>'anulado'").all(ident.id);
    have.forEach(a => { if (a.type !== 'CLUSTER' && !want.some(w => w[0] === a.type)) { this.db.prepare("UPDATE micro_alertas SET state='anulado', updated_at=?, detail=detail||' [critério deixou de se verificar]' WHERE id=?").run(now, a.id); this._log(u, 'alerta-anulado', 'alerta', a.id, { motivo: 'critério deixou de se verificar' }); } });
    const ins = (type, origin, detail, cultura, ident_id, pid, service, organism) => { this.db.prepare('INSERT INTO micro_alertas(id,cultura_id,identificacao_id,patient_id,type,origin,detail,service,organism,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(uuid(), cultura, ident_id, pid, type, origin, detail, service, organism, now, now); };
    want.forEach(w => { const ex = this.db.prepare("SELECT * FROM micro_alertas WHERE identificacao_id=? AND type=? AND state<>'anulado'").get(ident.id, w[0]); if (ex) { if (ex.origin === 'regra' && w[1] === 'confirmado') this.db.prepare("UPDATE micro_alertas SET detail=?, updated_at=? WHERE id=?").run(w[2], now, ex.id); return; } ins(w[0], w[1], w[2], c.id, ident.id, c.patient_id, c.service, ident.organism); this._log(u, 'alerta-criado', 'alerta', ident.id, { type: w[0], origin: w[1] }); });
    this._cluster(u, ident, c);
  }
  // mesma bactéria em 2+ doentes na mesma enfermaria (serviço) em 7 dias (por data de colheita)
  _cluster(u, ident, c) {
    if (!c.service || !ident.organism_norm) return; const dias = this.R.cluster.dias, t = Date.parse(c.collected_at), now = this.now();
    const others = this.db.prepare("SELECT i.id iid, i.organism, k.id cid, k.patient_id pid, k.collected_at ca FROM micro_identificacoes i JOIN micro_culturas k ON k.id=i.cultura_id WHERE i.status='activa' AND i.growth='positivo' AND i.organism_norm=? AND k.status<>'anulada' AND k.service=? AND k.patient_id<>?").all(ident.organism_norm, c.service, c.patient_id).filter(o => Math.abs(Date.parse(o.ca) - t) <= dias * 86400000);
    const pats = {}; others.forEach(o => { pats[o.pid] = 1; }); if (Object.keys(pats).length + 1 < this.R.cluster.minDoentes) return;
    const ins = (cid, iid, pid, detail) => { if (this.db.prepare("SELECT 1 FROM micro_alertas WHERE identificacao_id=? AND type='CLUSTER' AND state<>'anulado'").get(iid)) return; this.db.prepare("INSERT INTO micro_alertas(id,cultura_id,identificacao_id,patient_id,type,origin,detail,service,organism,created_at,updated_at) VALUES(?,?,?,?,'CLUSTER','regra',?,?,?,?,?)").run(uuid(), cid, iid, pid, detail, c.service, ident.organism, now, now); this._log(u, 'alerta-criado', 'alerta', iid, { type: 'CLUSTER' }); };
    const n = Object.keys(pats).length + 1, det = n + ' doentes com ' + ident.organism + ' em ' + c.service + ' nos últimos ' + dias + ' dias (possível transmissão cruzada; avaliar com a Prevenção e Controlo de Infecção)';
    ins(c.id, ident.id, c.patient_id, det); others.forEach(o => ins(o.cid, o.iid, o.pid, det));
  }
  alerts(u, f) {
    this._need(u, READ, 'ver alertas de microbiologia'); f = f || {}; const rows = this.db.prepare('SELECT * FROM micro_alertas ORDER BY created_at DESC, rowid DESC').all().filter(a => a.state !== 'anulado' && (u.role !== 'chefe_servico' || (u.service && a.service === u.service)) && (!f.patientId || a.patient_id === f.patientId) && (!f.state || a.state === f.state));
    const names = {}; return rows.slice(0, f.limit || 300).map(a => { const v = this._av(a); if (!(a.patient_id in names)) { try { names[a.patient_id] = this.patientInfo(a.patient_id).name; } catch (e) { names[a.patient_id] = null; } } v.patient = names[a.patient_id]; return v; });
  }
  ack(u, id, note) { this._need(u, ACK, 'reconhecer alerta'); const a = this.db.prepare('SELECT * FROM micro_alertas WHERE id=?').get(String(id)); if (!a) throw err('Alerta não encontrado', 'NOT_FOUND'); this._scope(u, a.service); if (a.state !== 'activo') throw err('Alerta já tratado', 'CONFLICT'); this.db.prepare("UPDATE micro_alertas SET state='reconhecido', ack_by=?, ack_by_name=?, ack_at=?, ack_note=?, updated_at=? WHERE id=?").run(u.id, u.name, this.now(), txt(note, 200), this.now(), a.id); this._log(u, 'alerta-reconhecido', 'alerta', a.id, null); return this._av(this.db.prepare('SELECT * FROM micro_alertas WHERE id=?').get(a.id)); }
  // ---------- 6. validação
  submit(u, id) {
    this._need(u, LAB, 'enviar para validação'); const c = this._c(id); this._scope(u, c.service); if (c.status !== 'em_incubacao') throw err('A cultura não está em incubação', 'CONFLICT'); const ids = this.db.prepare("SELECT * FROM micro_identificacoes WHERE cultura_id=? AND status='activa'").all(c.id); if (!ids.length) throw err('Registe a identificação (ou «sem crescimento») antes de enviar para validação', 'VALIDATION');
    ids.filter(i => i.growth === 'positivo' && !i.abg_na).forEach(i => { if (!this.db.prepare("SELECT 1 FROM micro_antibiogramas WHERE identificacao_id=? AND status='activa'").get(i.id)) throw err('Falta o antibiograma de ' + i.organism + ' (ou marque «não aplicável» com motivo)', 'VALIDATION'); });
    this.db.prepare("UPDATE micro_culturas SET status='a_validar', submitted_at=?, submitted_by=? WHERE id=?").run(this.now(), u.id, c.id); this._touch(c.id); this._log(u, 'enviada-validacao', 'cultura', c.id, null); return this._cv(this._c(c.id), true);
  }
  reopen(u, id, reason) { this._need(u, LAB, 'devolver à incubação'); const c = this._c(id); this._scope(u, c.service); if (c.status !== 'a_validar') throw err('A cultura não está a aguardar validação', 'CONFLICT'); reason = txt(reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo (mín. 5 caracteres)', 'VALIDATION'); this.db.prepare("UPDATE micro_culturas SET status='em_incubacao', submitted_at=NULL WHERE id=?").run(c.id); this._touch(c.id); this._log(u, 'devolvida-incubacao', 'cultura', c.id, { reason }); return this._cv(this._c(c.id), true); }
  validate(u, id) {
    this._need(u, LAB, 'validar resultado'); const c = this._c(id); this._scope(u, c.service); if (c.status !== 'a_validar') throw err('A cultura não está a aguardar validação', 'CONFLICT'); if (c.submitted_by === u.id && u.role !== 'direcao') throw err('A validação tem de ser feita por outra pessoa (dupla verificação)', 'FORBIDDEN');
    this.db.prepare("UPDATE micro_culturas SET status='validada', validated_at=?, validated_by=?, validated_by_name=? WHERE id=?").run(this.now(), u.id, u.name, c.id); this._touch(c.id); this._log(u, 'validada', 'cultura', c.id, null); return this._cv(this._c(c.id), true);
  }
  void(u, id, reason) {
    this._need(u, LAB, 'anular cultura/laudo'); const c = this._c(id); this._scope(u, c.service); if (c.status === 'anulada') throw err('Já anulada', 'CONFLICT'); reason = txt(reason, 300); if (!reason || reason.length < 5) throw err('Indique o motivo da anulação (mín. 5 caracteres)', 'VALIDATION'); const now = this.now();
    this.db.exec('SAVEPOINT micro_v'); try { this.db.prepare("UPDATE micro_alertas SET state='anulado', updated_at=? WHERE cultura_id=? AND state<>'anulado'").run(now, c.id); this.db.prepare("UPDATE micro_culturas SET status='anulada', void_reason=?, voided_by=?, voided_at=? WHERE id=?").run(reason, u.id, now, c.id); this.db.exec('RELEASE micro_v'); } catch (e) { this.db.exec('ROLLBACK TO micro_v'); this.db.exec('RELEASE micro_v'); throw e; }
    this._touch(c.id); this._log(u, 'anulada', 'cultura', c.id, { reason, estavaValidada: c.status === 'validada' }); return this._cv(this._c(c.id), true);
  }
  // ---------- consultas
  get(u, id) { this._need(u, READ, 'ver cultura'); const c = this._c(id); this._scope(u, c.service); return this._cv(c, true); }
  list(u, f) {
    this._need(u, READ, 'ver culturas'); f = f || {}; return this.db.prepare('SELECT * FROM micro_culturas ORDER BY collected_at DESC, rowid DESC').all().filter(c => (u.role !== 'chefe_servico' || (u.service && c.service === u.service)) && (!f.patientId || c.patient_id === f.patientId) && (!f.status || c.status === f.status) && (f.status || !f.semFechadas || (c.status !== 'anulada'))).slice(0, f.limit || 500).map(c => this._cv(c));
  }
  board(u) { const all = this.list(u, { limit: 1000 }); const col = s => all.filter(c => c.status === s); return { a_semear: col('a_semear'), em_incubacao: col('em_incubacao'), a_validar: col('a_validar'), validadasRecentes: col('validada').slice(0, 20) }; }
  history(u, patientId) { this._need(u, READ, 'ver histórico do doente'); const p = this._pat(patientId); this._scope(u, p.service); return this.db.prepare('SELECT * FROM micro_culturas WHERE patient_id=? ORDER BY collected_at DESC, rowid DESC').all(p.id).map(c => this._cv(c, true)); }
  // ---------- laudo PDF (só cultura validada)
  laudo(u, id) {
    this._need(u, READ.filter(r => r !== 'medico' || true), 'emitir laudo'); const c = this._c(id); this._scope(u, c.service); if (c.status !== 'validada') throw err('Só se emite laudo de culturas validadas', 'CONFLICT'); const v = this._cv(c, true), p = this._pat(c.patient_id);
    const buf = laudoPdf({ hospital: this.hospital, patient: p, culture: v, alerts: v.alertas, validatedBy: v.validatedBy, validatedAt: v.validatedAt, idents: v.identificacoes.map(i => ({ growth: i.growth, organism: i.organism, method: i.method, ufc: i.ufc, markers: i.markers, obs: i.obs, abgNa: i.abgNa, abg: i.antibiograma.map(a => ({ antibiotic: a.antibiotic, result: a.result, mic: a.mic, unit: a.unit })) })) });
    this._log(u, 'laudo-emitido', 'cultura', c.id, null); return { filename: 'laudo-microbiologia-' + String(p.process || p.name).replace(/[^\w-]+/g, '_') + '-' + c.collected_at.slice(0, 10) + '.pdf', mime: 'application/pdf', base64: buf.toString('base64') };
  }
  logs(u, limit) { this._need(u, ['direcao'], 'ler o registo de microbiologia'); return this.db.prepare('SELECT * FROM micro_logs ORDER BY ts DESC, rowid DESC LIMIT ?').all(limit || 300); }
}
module.exports = { MicrobiotaService };
