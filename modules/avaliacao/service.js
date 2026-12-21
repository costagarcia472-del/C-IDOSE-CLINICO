'use strict';
// Serviço do motor de avaliação clínica (Fase 1: NEWS, NEWS2, Glasgow adulto e pediátrico).
// Apoio à decisão: organiza, calcula e assinala; nunca diagnostica nem prescreve.
const crypto = require('crypto');
const store = require('./store'); const { PARAMS, normalize } = require('./params'); const E = require('./engine');
const NEWS = require('./scores/news'), GCS = require('./scores/gcs'), P2 = require('./scores/fase2');
const uuid = () => crypto.randomUUID();
// Scores calculados pelo motor do v5 (APACHE II e SOFA clássico): o CÉIDOSE não os recalcula, importa o resultado do v5 (só leitura).
const EXT = (id, name, ref) => ({ id, version: 'Classico-v5(scores-v4.0)', name, population: 'adulto/pediátrico conforme o v5', reference: ref, group: 'v5', external: true, trendNote: 'Uma subida da pontuação indica maior gravidade.', applies: () => ({ ok: true }), params: () => [] });
const APACHE = EXT('apache2', 'APACHE II (motor do v5)', 'Knaus WA et al. Crit Care Med 1985;13:818-29 (implementado no v5, scores-v4.0)');
const SOFA = EXT('sofa', 'SOFA clássico (motor do v5)', 'Vincent JL et al. Intensive Care Med 1996;22:707-10 (versão clássica; não é o SOFA-2)');
const REGISTRY = [NEWS.news, NEWS.news2, GCS.adulto, GCS.pediatrico].concat(P2.all, [APACHE, SOFA]);
const ROLES = { record: ['enfermagem', 'medico', 'direcao'], view: ['enfermagem', 'medico', 'direcao', 'chefe_servico'], validate: ['direcao'], scale2: ['medico', 'enfermagem', 'direcao'], audit: ['direcao'] };
const SYSTEM = { id: 'adaptador-v5', name: 'Adaptador v5', role: 'sistema' };
const DEFAULTS = { maxAgeMin: { vitais: 60, glasgow: 60, gasometria: 360, sedacao: 240, delirio: 720, braden: 1440, morse: 1440, nihss: 60, pews: 60 }, morse: { moderado: 25, alto: 45 }, maxDispersaoMin: 30, futuroToleranciaMin: 5, modo: 'producao' };

class AvaliacaoService {
  // opts: { db, now(), patientInfo(patientId)->{age,type}, config }
  constructor(opts) {
    this.db = store.init(opts.db); this.now = opts.now || (() => new Date().toISOString()); this.patientInfo = opts.patientInfo || (() => null);
    this.gasInterpreter = opts.gasInterpreter || null;
    this.cfg = Object.assign({}, DEFAULTS, opts.config || {}); this.cfg.maxAgeMin = Object.assign({}, DEFAULTS.maxAgeMin, (opts.config || {}).maxAgeMin);
  }
  // ---- acesso e auditoria
  _deny(u, what, action) { this._audit(u || { id: '?', role: '?' }, 'acesso-recusado', null, { acao: action || what }); const e = new Error('Sem permissão: ' + what); e.code = 'FORBIDDEN'; return e; }
  _need(u, list, what) { if (!u || list.indexOf(u.role) < 0) throw this._deny(u, what); }
  _audit(u, action, patientId, detail) { this.db.prepare('INSERT INTO av_audit(uuid,ts,user_id,user_role,action,patient_id,detail) VALUES(?,?,?,?,?,?,?)').run(uuid(), this.now(), u.id, u.role, action, patientId || null, detail ? JSON.stringify(detail) : null); }
  audit(u, limit) { this._need(u, ROLES.audit, 'ler o registo de auditoria'); return this.db.prepare('SELECT * FROM av_audit ORDER BY ts DESC, rowid DESC LIMIT ?').all(limit || 300); }
  scores() { return REGISTRY.map(d => { const v = this._validation(d.id, d.version); return { id: d.id, versao: d.version, nome: d.name, populacao: d.population, referencia: d.reference, validado: !!v, validacao: v ? { por: v.validator_name, em: v.validated_at, documento: v.document_ref } : null }; }); }

  // ---- validação clínica por score e versão (condição para uso real)
  _validation(scoreId, version) { return this.db.prepare('SELECT * FROM av_validations WHERE score_id=? AND score_version=? ORDER BY rowid DESC LIMIT 1').get(scoreId, version) || null; }
  recordValidation(u, v) {
    this._need(u, ROLES.validate, 'registar validação clínica'); const def = REGISTRY.find(d => d.id === (v && v.scoreId)); if (!def) throw new Error('Score desconhecido'); if (v.version !== def.version) throw new Error('A validação tem de ser da versão actual do critério (' + def.version + ')');
    if (!String(v.validatorName || '').trim() || !String(v.validatorRole || '').trim() || !String(v.documentRef || '').trim()) throw new Error('Validador, função e referência do documento de validação são obrigatórios');
    const id = uuid(); this.db.prepare('INSERT INTO av_validations(uuid,score_id,score_version,validator_name,validator_role,validated_at,document_ref,notes,registered_by) VALUES(?,?,?,?,?,?,?,?,?)').run(id, def.id, def.version, v.validatorName.trim(), v.validatorRole.trim(), v.validatedAt || this.now(), v.documentRef.trim(), v.notes || null, u.id);
    this._audit(u, 'validacao-registada', null, { score: def.id, versao: def.version, documento: v.documentRef }); return id;
  }

  // ---- observações (histórico append-only)
  recordObservations(u, o) {
    this._need(u, ROLES.record, 'registar observações'); return this._record(u, o, 'registo');
  }
  _record(u, o, source, sourceRef) {
    if (!o || !o.patientId || !o.values || !Object.keys(o.values).length) throw new Error('Doente e pelo menos um valor são obrigatórios');
    const at = o.at || this.now(); if (isNaN(new Date(at).getTime())) throw new Error('Data/hora inválida'); if (new Date(at).getTime() > new Date(this.now()).getTime() + this.cfg.futuroToleranciaMin * 60000) throw new Error('Data/hora no futuro');
    const items = [], errs = []; Object.keys(o.values).forEach(p => { const n = normalize(p, o.values[p]); if (n.ok) items.push([p, n]); else errs.push(n.reason); });
    if (errs.length) { const e = new Error('Observação recusada: ' + errs.join('; ')); e.code = 'INVALID'; e.details = errs; throw e; } // tudo-ou-nada
    const set = uuid(), ids = []; const ins = this.db.prepare('INSERT INTO av_observations(uuid,patient_id,param,value,num,at,recorded_at,recorded_by,recorded_role,source,source_ref,set_uuid,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
    items.forEach(it => { const id = uuid(); ins.run(id, String(o.patientId), it[0], it[1].value, it[1].num, at, this.now(), u.id, u.role, source, sourceRef ? sourceRef + ':' + it[0] : null, set, o.note || null); ids.push(id); });
    this._audit(u, 'observacao-registada', String(o.patientId), { set, parametros: items.map(i => i[0]), origem: source });
    let avaliacoes = []; try { avaliacoes = this.calculateAll(u, String(o.patientId), { trigger: 'auto', _internal: true }).filter(r => r.status === 'completo'); } catch (e) { }
    return { set, observacoes: ids, avaliacoes };
  }
  voidObservation(u, obsUuid, reason) {
    this._need(u, ROLES.record, 'anular observações'); if (!String(reason || '').trim()) throw new Error('Motivo da anulação obrigatório');
    const o = this.db.prepare('SELECT * FROM av_observations WHERE uuid=?').get(obsUuid); if (!o) throw new Error('Observação inexistente'); if (this.db.prepare('SELECT 1 FROM av_observation_voids WHERE obs_uuid=?').get(obsUuid)) throw new Error('Observação já anulada');
    this.db.prepare('INSERT INTO av_observation_voids(uuid,obs_uuid,reason,voided_by,voided_role,voided_at) VALUES(?,?,?,?,?,?)').run(uuid(), obsUuid, reason.trim(), u.id, u.role, this.now()); this._audit(u, 'observacao-anulada', o.patient_id, { obs: obsUuid, param: o.param, motivo: reason });
  }
  observations(u, patientId, f) {
    this._need(u, ROLES.view, 'ver observações'); f = f || {}; this._audit(u, 'consulta-observacoes', patientId, f);
    let rows = this.db.prepare('SELECT o.*, v.reason AS void_reason FROM av_observations o LEFT JOIN av_observation_voids v ON v.obs_uuid=o.uuid WHERE o.patient_id=? ORDER BY o.at DESC, o.rowid DESC').all(String(patientId));
    if (f.param) rows = rows.filter(r => r.param === f.param); if (f.from) rows = rows.filter(r => r.at >= f.from); if (f.to) rows = rows.filter(r => r.at <= f.to);
    return rows.map(r => ({ uuid: r.uuid, param: r.param, nome: PARAMS[r.param] ? PARAMS[r.param].label : r.param, valor: r.value, em: r.at, registadoEm: r.recorded_at, por: r.recorded_by, funcao: r.recorded_role, origem: r.source, anulada: !!r.void_reason, motivoAnulacao: r.void_reason || null, nota: r.note }));
  }
  _getObs() { const q = this.db.prepare('SELECT o.* FROM av_observations o WHERE o.patient_id=? AND o.param=? AND NOT EXISTS (SELECT 1 FROM av_observation_voids v WHERE v.obs_uuid=o.uuid) ORDER BY o.at DESC, o.rowid DESC'); return (pid, p) => q.all(String(pid), p); }

  // ---- importação do v5 (só leitura do v5; escreve só aqui). rows = V5Reader.vitals()
  importFromV5(rows) {
    const rep = { lidos: rows.length, criados: 0, duplicados: 0, rejeitados: [], doentes: [] }; const touched = {};
    rows.forEach(r => {
      const ref = r.sourceRef + ''; if (this.db.prepare('SELECT 1 FROM av_observations WHERE source_ref=?').get(ref + ':' + r.param)) { rep.duplicados++; return; }
      try { this._recordQuiet(SYSTEM, { patientId: r.patientId, at: r.at, values: { [r.param]: r.value }, note: 'Importado do exame físico do v5' }, 'v5', ref); rep.criados++; touched[r.patientId] = 1; } catch (e) { rep.rejeitados.push({ ref, param: r.param, valor: r.value, motivo: e.message }); }
    });
    rep.doentes = Object.keys(touched); rep.doentes.forEach(pid => { try { this.calculateAll(SYSTEM, pid, { trigger: 'auto', _internal: true }); } catch (e) { } });
    this._audit(SYSTEM, 'importacao-v5', null, { lidos: rep.lidos, criados: rep.criados, duplicados: rep.duplicados, rejeitados: rep.rejeitados.length }); return rep;
  }
  _recordQuiet(u, o, source, ref) { // como _record mas sem recalcular a cada linha (recalcula no fim)
    const at = o.at; if (isNaN(new Date(at).getTime())) throw new Error('Data/hora inválida'); if (new Date(at).getTime() > new Date(this.now()).getTime() + this.cfg.futuroToleranciaMin * 60000) throw new Error('Data/hora no futuro');
    const p = Object.keys(o.values)[0], n = normalize(p, o.values[p]); if (!n.ok) throw new Error(n.reason);
    this.db.prepare('INSERT INTO av_observations(uuid,patient_id,param,value,num,at,recorded_at,recorded_by,recorded_role,source,source_ref,set_uuid,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(uuid(), String(o.patientId), p, n.value, n.num, at, this.now(), u.id, u.role, source, ref + ':' + p, null, o.note || null);
  }

  // ---- NEWS2 escala 2 de SpO2: só por indicação médica, com responsável registado
  scale2Status(patientId, asOf) { const e = this.db.prepare('SELECT * FROM av_scale2_events WHERE patient_id=? AND at<=? ORDER BY at DESC, rowid DESC LIMIT 1').get(String(patientId), asOf || this.now()); return e && e.kind === 'activate' ? { ativa: true, evento: e.uuid, prescritor: e.prescriber_name, prescritorId: e.prescriber_id, registadoPor: e.registered_by, desde: e.at, gasometria: e.abg_ref, alvo: [e.target_min, e.target_max] } : { ativa: false }; }
  activateScale2(u, o) {
    this._need(u, ROLES.scale2, 'activar a escala 2 de SpO₂'); if (!o || !o.patientId) throw new Error('Doente obrigatório');
    const prescriber = u.role === 'medico' ? (o.prescriberName || u.name) : o.prescriberName; if (!String(prescriber || '').trim()) throw new Error('A escala 2 exige indicação médica: indique o médico responsável');
    if (!String(o.abgRef || '').trim()) throw new Error('A escala 2 exige insuficiência respiratória hipercápnica confirmada em gasometria: indique a referência da gasometria');
    if (Number(o.targetMin) !== 88 || Number(o.targetMax) !== 92) throw new Error('A escala 2 só se aplica com alvo de SpO₂ prescrito de 88–92 %');
    if (this.scale2Status(o.patientId).ativa) throw new Error('A escala 2 já está activa para este doente');
    const id = uuid(); this.db.prepare('INSERT INTO av_scale2_events(uuid,patient_id,kind,at,registered_by,registered_role,prescriber_name,prescriber_id,abg_ref,target_min,target_max,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, String(o.patientId), 'activate', this.now(), u.id, u.role, String(prescriber).trim(), u.role === 'medico' ? u.id : (o.prescriberId || null), o.abgRef.trim(), 88, 92, o.note || null);
    this._audit(u, 'escala2-activada', String(o.patientId), { prescritor: prescriber, gasometria: o.abgRef }); return id;
  }
  deactivateScale2(u, o) {
    this._need(u, ROLES.scale2, 'desactivar a escala 2 de SpO₂'); if (!this.scale2Status(o.patientId).ativa) throw new Error('A escala 2 não está activa'); if (!String(o.reason || '').trim()) throw new Error('Motivo obrigatório');
    const id = uuid(); this.db.prepare('INSERT INTO av_scale2_events(uuid,patient_id,kind,at,registered_by,registered_role,prescriber_name,prescriber_id,note) VALUES(?,?,?,?,?,?,?,?,?)').run(id, String(o.patientId), 'deactivate', this.now(), u.id, u.role, o.prescriberName || null, null, o.reason.trim()); this._audit(u, 'escala2-desactivada', String(o.patientId), { motivo: o.reason }); return id;
  }

  // ---- cálculo
  _ctx(patientId, asOf, def) { const pi = this.patientInfo(String(patientId)) || {}; const age = pi.age == null || pi.age === '' ? null : Number(pi.age); const s2 = def.usesScale2 ? this.scale2Status(patientId, asOf) : { ativa: false }; return { age: isFinite(age) ? age : null, type: pi.type || null, scale2: s2.ativa, scale2Info: s2, cfg: this.cfg }; }
  _run(def, patientId, asOf) {
    const ctx = this._ctx(patientId, asOf, def); const validation = this._validation(def.id, def.version);
    const r = E.evaluate(def, this._getObs(), patientId, ctx, { asOf, cfg: this.cfg, validation, mode: this.cfg.modo });
    if (def.usesScale2 && r.status === 'completo') { r.escala2 = ctx.scale2Info; } return r;
  }
  _def(scoreId) { const d = REGISTRY.find(x => x.id === String(scoreId).split(':')[0]); if (!d) throw new Error('Score desconhecido: ' + scoreId); return d; }
  evaluate(u, patientId, scoreId, o) { // consulta: não grava avaliação
    this._need(u, ROLES.view, 'consultar avaliações'); o = o || {}; const asOf = o.asOf || this.now(); const def0 = this._def(scoreId); if (def0.external) throw new Error(def0.name + ': calculado pelo v5; consulte o histórico/panorama (importado do v5)'); const r = this._run(def0, patientId, asOf); this._audit(u, 'consulta-avaliacao', String(patientId), { score: scoreId, estado: r.status }); return r;
  }
  _persist(u, r, trigger) {
    if (r.status !== 'completo') return r; const last = this.db.prepare('SELECT * FROM av_assessments WHERE patient_id=? AND score_id=? ORDER BY as_of DESC, rowid DESC LIMIT 1').get(String(r.doente), r.score);
    if (last && last.inputs_hash === r.inputsHash) { return Object.assign(r, { avaliacao: last.uuid, nova: false }); }
    const id = uuid(); this.db.prepare('INSERT INTO av_assessments(uuid,patient_id,score_id,score_version,status,total,result_json,inputs_hash,as_of,calculated_at,calculated_by,trigger,engine,validation_uuid) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, String(r.doente), r.score, r.versao, r.status, r.total, JSON.stringify(r), r.inputsHash, r.asOf, this.now(), u.id, trigger, E.ENGINE, r.validacao ? r.validacao.uuid : null);
    this._audit(u, 'avaliacao-calculada', String(r.doente), { score: r.score, total: r.total, avaliacao: id, trigger }); return Object.assign(r, { avaliacao: id, nova: true });
  }
  calculate(u, patientId, scoreId, o) { this._need(u, ROLES.record, 'calcular e gravar avaliações'); o = o || {}; if (this._def(scoreId).external) throw new Error('Score calculado pelo v5: use a importação'); return this._persist(u, this._run(this._def(scoreId), patientId, o.asOf || this.now()), o.trigger || 'manual'); }
  // todos os scores aplicáveis ao doente (e grava os completos)
  calculateAll(u, patientId, o) {
    o = o || {}; if (!o._internal) this._need(u, ROLES.record, 'calcular avaliações'); const asOf = o.asOf || this.now();
    return REGISTRY.filter(d => !d.external).map(d => this._run(d, patientId, asOf)).filter(r => r.status !== 'nao-aplicavel').map(r => this._persist(u, r, o.trigger || 'manual'));
  }

  // ---- Fase 3: APACHE II e SOFA clássico vêm do motor do v5 (leitura). items = [{patientId, stage, bridge:V5Clinical.scores(...) }]
  importV5Scores(items) {
    const rep = { lidos: 0, criados: 0, iguais: 0, incompletos: [], naoValidados: [], semResultado: [] };
    (items || []).forEach(it => {
      const b = it.bridge || {}; const stage = it.stage || b.stage || 'entrada';
      ['apache2', 'sofa'].forEach(k => {
        const r = b.resultados && b.resultados[k]; if (!r) { rep.semResultado.push({ doente: it.patientId, score: k, estagio: stage, motivo: b.motivo || 'sem resultado' }); return; }
        rep.lidos++; const def = k === 'apache2' ? APACHE : SOFA, sid = stage === 'saida' ? k + ':saida' : k;
        if (r.estado !== 'complete') { rep.incompletos.push({ doente: it.patientId, score: sid, parcial: r.parcial, emFalta: r.emFalta }); return; }
        if (this.cfg.modo !== 'validacao' && !this._validation(def.id, def.version)) { rep.naoValidados.push({ doente: it.patientId, score: sid }); return; }
        const validation = this._validation(def.id, def.version), asOf = b.congeladoEm || it.at || this.now();
        const comps = r.componentes.map((c, i) => ({ param: 'v5_' + k + '_' + i, nome: c.label, valor: c.val, pontos: c.pts, descricao: c.note || null, fonte: 'v5' }));
        const inputsHash = E.hash({ s: sid, v: def.version, c: r.componentes, t: r.total, f: !!b.congelado });
        const last = this.db.prepare('SELECT inputs_hash FROM av_assessments WHERE patient_id=? AND score_id=? ORDER BY as_of DESC, rowid DESC LIMIT 1').get(String(it.patientId), sid);
        if (last && last.inputs_hash === inputsHash) { rep.iguais++; return; }
        const res = { score: sid, versao: def.version, nome: def.name, populacao: def.population, referencia: def.reference, motor: E.ENGINE, asOf, doente: String(it.patientId), status: 'completo', total: r.total, componentes: comps, entradas: [], inputsHash,
          origem: { sistema: 'v5', motorV5: b.motor, appHtmlSha256: b.appHtmlSha256, estagio: stage, congelado: !!b.congelado, modo: b.mode }, avisos: (b.avisos || []).concat(r.notas || []),
          risco: { fonte: 'Tabela de mortalidade do próprio v5 (estimativa, não validada localmente)', nivel: 'informativo', classificacao: r.mortalidadeV5 ? 'Mortalidade prevista pelo v5: ' + r.mortalidadeV5 : null, nota: 'Estimativa populacional; não substitui o julgamento clínico.' },
          validado: !!validation, validacao: validation ? { uuid: validation.uuid, por: validation.validator_name, em: validation.validated_at, documento: validation.document_ref } : null, rotulo: validation ? null : 'NÃO VALIDADO CLINICAMENTE — apenas teste' };
        const id = uuid(); this.db.prepare('INSERT INTO av_assessments(uuid,patient_id,score_id,score_version,status,total,result_json,inputs_hash,as_of,calculated_at,calculated_by,trigger,engine,validation_uuid) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, String(it.patientId), sid, def.version, 'completo', r.total, JSON.stringify(res), inputsHash, asOf, this.now(), SYSTEM.id, 'importacao-v5', (b.motor || 'v5') + '/' + E.ENGINE, validation ? validation.uuid : null);
        this._audit(SYSTEM, 'avaliacao-importada-v5', String(it.patientId), { score: sid, total: r.total, avaliacao: id, motorV5: b.motor }); rep.criados++;
      });
    });
    this._audit(SYSTEM, 'importacao-scores-v5', null, { lidos: rep.lidos, criados: rep.criados, iguais: rep.iguais, incompletos: rep.incompletos.length, naoValidados: rep.naoValidados.length }); return rep;
  }
  // ---- Gasometria: usa a interpretação EXISTENTE (injectada); este método só escolhe a amostra, avalia a idade e lista limitações
  gasPanel(u, patientId, records, o) {
    this._need(u, ROLES.view, 'ver gasometria'); o = o || {}; const asOf = o.asOf || this.now(); if (!this.gasInterpreter) throw new Error('Interpretação de gasometria não ligada (injectar a do v5)');
    const list = (records || []).filter(r => r && r.ts && !isNaN(new Date(r.ts))).sort((a, b) => new Date(b.ts) - new Date(a.ts)); const max = (this.cfg.maxAgeMin && this.cfg.maxAgeMin.gasometria) || 360;
    const view = r => { if (!r) return null; const idade = Math.round((new Date(asOf) - new Date(r.ts)) / 60000); const it = this.gasInterpreter(r.g); const lim = [];
      if (it === null) lim.push('Sem interpretação: faltam pH, PaCO₂ ou HCO₃⁻ (nada é assumido).'); else if (it.preAnalytic && it.preAnalytic.block) lim.push('Interpretação BLOQUEADA pela validação pré-analítica do v5.'); else if (it.preAnalytic && it.preAnalytic.beError) lim.push('Incoerência pH/BE assinalada pelo v5: amostra possivelmente inválida.');
      if (r.sampleType !== 'venous' && r.g.po2 != null && r.g.fio2 == null) lim.push('FiO₂ não informada nesta amostra: relação PaO₂/FiO₂ e gradiente A–a não utilizáveis (não se assume ar ambiente).');
      if (idade > max) lim.push('Gasometria com ' + idade + ' min (limite configurado ' + max + ' min): desactualizada para uso em scores.'); if (idade < -5) lim.push('Data/hora da amostra no futuro: verificar.');
      return { ref: r.ref, fonte: r.fonte, ts: r.ts, idadeMin: idade, desatualizada: idade > max, tipo: r.sampleType, valores: r.g, interpretacao: it ? { resumo: it.summary, disturbioPrimario: it.primaryDisorder, compensacao: it.compensation, disturbiosMistos: it.mixedDisorders, hiatoAnionico: it.ag, hiatoCorrigido: it.corrAG, deltaDelta: it.deltaDelta, pf: it.pf, pfEstado: it.pfStatus, gradienteAa: it.aaGrad, lactato: it.lactateStatus, alertas: it.preAnalytic ? it.preAnalytic.alerts : [] } : null, interpretacaoPor: 'função de interpretação existente do v5 (Boston Rules), sem alterações', limitacoes: lim }; };
    const out = { doente: String(patientId), asOf, ultimaArterial: view(list.find(r => r.sampleType !== 'venous')), ultimaVenosa: view(list.find(r => r.sampleType === 'venous')), total: list.length };
    this._audit(u, 'consulta-gasometria', String(patientId), { amostras: list.length }); return out;
  }
  // ---- Panorama integrado: última avaliação de cada score + gasometria + relações/lacunas (apoio à decisão: nada é prescrito)
  panorama(u, patientId, o) {
    this._need(u, ROLES.view, 'ver panorama'); o = o || {}; const asOf = o.asOf || this.now(); const pid = String(patientId);
    const scores = REGISTRY.map(d => {
      if (d.external) { const rows = ['', ':saida'].map(sfx => this.db.prepare('SELECT * FROM av_assessments WHERE patient_id=? AND score_id=? ORDER BY as_of DESC, rowid DESC LIMIT 1').get(pid, d.id + sfx)); const r = rows[0]; return { id: d.id, nome: d.name, estado: r ? 'completo' : 'sem-resultado-importado', total: r ? r.total : null, em: r ? r.as_of : null, origem: 'v5', avaliacao: r ? r.uuid : null, saida: rows[1] ? { total: rows[1].total, em: rows[1].as_of, avaliacao: rows[1].uuid } : null }; }
      const r = this._run(d, pid, asOf); return { id: d.id, nome: d.name, estado: r.status, total: r.total, em: r.asOf, origem: 'motor', risco: r.risco ? r.risco.nivel : null, emFalta: (r.emFalta || []).map(x => x.nome), motivo: r.motivo || null };
    }).filter(x => x.estado !== 'nao-aplicavel');
    const gas = o.gasRecords ? this.gasPanel(u, pid, o.gasRecords, { asOf }) : null; const relacoes = [], lacunas = [];
    const g = id => scores.find(x => x.id === id), n2 = g('news2'), sofa = g('sofa'), ap = g('apache2');
    if (n2 && n2.total != null && sofa && sofa.total != null) relacoes.push('NEWS2 ' + n2.total + ' (' + n2.em + ') e SOFA ' + sofa.total + ' (' + sofa.em + ') medem coisas diferentes (alerta de deterioração à cabeceira vs disfunção de órgão); instantes diferentes não são directamente comparáveis.');
    if (sofa && sofa.total != null && ap && ap.total != null) relacoes.push('APACHE II e SOFA vêm ambos do motor do v5: a mesma gasometria/laboratório alimenta os dois; se um dado estiver errado, afecta ambos.');
    // lacunas cruzadas: dado em falta num score que já existe noutro (o motor nunca escreve no v5: só sugere)
    const gl = g('gcs-adulto') && g('gcs-adulto').estado === 'completo' ? g('gcs-adulto') : g('gcs-pediatrico') && g('gcs-pediatrico').estado === 'completo' ? g('gcs-pediatrico') : null;
    (o.v5EmFalta || []).forEach(lbl => { if (/glasgow/i.test(lbl) && gl) lacunas.push({ item: lbl, sugestao: 'Glasgow ' + gl.total + ' registado no motor às ' + gl.em + ': pode ser introduzido no score do v5 (o motor não escreve no v5).' }); else lacunas.push({ item: lbl, sugestao: 'Em falta no v5: não é assumido normal.' }); });
    if (gas && gas.ultimaArterial && gas.ultimaArterial.desatualizada) lacunas.push({ item: 'Gasometria arterial', sugestao: 'Última amostra com ' + gas.ultimaArterial.idadeMin + ' min: componentes de oxigenação dos scores podem estar desactualizados.' });
    this._audit(u, 'consulta-panorama', pid, { scores: scores.length }); return { doente: pid, asOf, scores, gasometria: gas, relacoes, lacunas, aviso: 'Apoio à decisão: o panorama organiza e assinala; não diagnostica nem prescreve.' };
  }
  // ---- histórico, tendências, comparação
  history(u, o) {
    this._need(u, ROLES.view, 'ver histórico'); this._audit(u, 'consulta-historico', String(o.patientId), { score: o.scoreId });
    let rows = this.db.prepare('SELECT * FROM av_assessments WHERE patient_id=? AND score_id=? ORDER BY as_of ASC, rowid ASC').all(String(o.patientId), o.scoreId);
    if (o.from) rows = rows.filter(r => r.as_of >= o.from); if (o.to) rows = rows.filter(r => r.as_of <= o.to);
    let prev = null; const out = rows.map(r => { const j = JSON.parse(r.result_json); const x = { avaliacao: r.uuid, em: r.as_of, total: r.total, risco: j.risco ? j.risco.nivel : null, classificacao: j.risco && j.risco.classificacao || null, versao: r.score_version, validado: !!r.validation_uuid, calculadoPor: r.calculated_by, origem: r.trigger, variacao: prev == null ? null : r.total - prev.total, tendencia: prev == null ? null : (r.total > prev.total ? 'sobe' : r.total < prev.total ? 'desce' : 'estavel'), minutosDesdeAnterior: prev == null ? null : Math.round((new Date(r.as_of) - new Date(prev.as_of)) / 60000) }; prev = r; return x; });
    return { score: o.scoreId, pontos: out, nota: (this._def(o.scoreId).trendNote) || '' };
  }
  compare(u, a, b) {
    this._need(u, ROLES.view, 'comparar avaliações'); const get = id => { const r = this.db.prepare('SELECT * FROM av_assessments WHERE uuid=?').get(id); if (!r) throw new Error('Avaliação inexistente'); return Object.assign(JSON.parse(r.result_json), { _row: r }); };
    const A = get(a), B = get(b); if (A.score !== B.score) throw new Error('Só se comparam avaliações do mesmo score'); if (A.doente !== B.doente) throw new Error('Só se comparam avaliações do mesmo doente'); this._audit(u, 'comparacao', A.doente, { a, b });
    const idx = r => { const m = {}; (r.componentes || []).forEach(c => { m[c.param] = c; }); return m; }, ia = idx(A), ib = idx(B);
    const params = Array.from(new Set(Object.keys(ia).concat(Object.keys(ib)))); const first = A.asOf <= B.asOf ? [A, B] : [B, A], ia2 = first[0] === A ? ia : ib, ib2 = first[0] === A ? ib : ia;
    return { score: A.score, de: first[0].asOf, para: first[1].asOf, totalDe: first[0].total, totalPara: first[1].total, variacao: first[1].total - first[0].total, componentes: params.map(p => ({ param: p, valorDe: ia2[p] ? ia2[p].valor : null, valorPara: ib2[p] ? ib2[p].valor : null, pontosDe: ia2[p] ? ia2[p].pontos : null, pontosPara: ib2[p] ? ib2[p].pontos : null, variacaoPontos: ia2[p] && ib2[p] && ia2[p].pontos != null && ib2[p].pontos != null ? ib2[p].pontos - ia2[p].pontos : null })) };
  }
  assessment(u, id) { this._need(u, ROLES.view, 'ver avaliação'); const r = this.db.prepare('SELECT * FROM av_assessments WHERE uuid=?').get(id); if (!r) throw new Error('Avaliação inexistente'); this._audit(u, 'consulta-avaliacao-gravada', r.patient_id, { avaliacao: id }); return JSON.parse(r.result_json); }
}
require('./fase4').install(AvaliacaoService.prototype);
require('./fase5').install(AvaliacaoService.prototype);
module.exports = { AvaliacaoService, REGISTRY, ROLES, SYSTEM };
