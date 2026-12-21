'use strict';
// Fase 4: alertas, reavaliação, tendências e ligação a medidas de enfermagem. Instalado no AvaliacaoService (mixin).
// Princípios: alertas só de critérios publicados dos próprios scores (cada alerta cita a fonte); tendências são cálculo do CÉIDOSE e dizem-no;
// intervalos de reavaliação só do RCP (NEWS/NEWS2) ou definidos pela Direcção com referência ao protocolo; medidas são SUGESTÕES, nunca ordens.
const crypto = require('crypto'), fs = require('fs'), path = require('path'); const uuid = () => crypto.randomUUID();
const MIN = 60000, ms = s => new Date(s).getTime();
// Polaridade: o que é "pior" para a tendência. null = sem direcção universal (RASS/Ramsay dependem do alvo prescrito).
const WORSE = { news: 'up', news2: 'up', 'gcs-adulto': 'down', 'gcs-pediatrico': 'down', braden: 'down', morse: 'up', nihss: 'up', pews: 'up', apache2: 'up', sofa: 'up', rass: null, ramsay: null, 'cam-icu': 'up' };
const NEWS_IDS = ['news', 'news2'];
// Frequência mínima de monitorização do RCP (NEWS/NEWS2) por banda de resposta: [mínimo, máximo] em minutos; null = contínua
function newsInterval(total, nivel) { if (nivel === 'alto') return { contínua: true }; if (nivel === 'medio' || nivel === 'baixo-medio') return { min: 60, max: 60 }; if (total === 0) return { min: 720, max: 720 }; return { min: 240, max: 360 }; }
function loadCare(file) { try { return JSON.parse(fs.readFileSync(file || path.join(__dirname, '..', '..', 'config', 'cuidados.json'), 'utf8')); } catch (e) { return { aprovado: false, medidas: {}, erro: e.message }; } }
const install = proto => {
  proto._latest = function (pid, sid) { const r = this.db.prepare('SELECT * FROM av_assessments WHERE patient_id=? AND score_id=? ORDER BY as_of DESC, rowid DESC LIMIT 1').get(String(pid), sid); return r ? Object.assign(JSON.parse(r.result_json), { _uuid: r.uuid, _asOf: r.as_of }) : null; };
  proto._ruleFor = function (sid) { return this.db.prepare('SELECT * FROM av_reassess_rules WHERE score_id=? ORDER BY rowid DESC LIMIT 1').get(sid) || null; };
  // ---- reavaliação configurável (Direcção), com referência ao protocolo
  proto.setReassessment = function (u, o) {
    this._need(u, ['direcao'], 'definir intervalos de reavaliação'); const def = this._def(o.scoreId); const mn = Number(o.minMinutes), mx = Number(o.maxMinutes == null ? o.minMinutes : o.maxMinutes);
    if (!isFinite(mn) || mn < 1 || !isFinite(mx) || mx < mn) throw new Error('Intervalo inválido (mínimo ≥ 1 min e máximo ≥ mínimo)'); if (!String(o.protocolRef || '').trim()) throw new Error('Referência do protocolo clínico obrigatória');
    if (NEWS_IDS.indexOf(def.id) >= 0) throw new Error('NEWS/NEWS2 seguem a frequência mínima do RCP, que não é alterável aqui');
    this.db.prepare('INSERT INTO av_reassess_rules(uuid,score_id,min_minutes,max_minutes,protocol_ref,set_by,set_at) VALUES(?,?,?,?,?,?,?)').run(uuid(), def.id, mn, mx, o.protocolRef.trim(), u.id, this.now()); this._audit(u, 'reavaliacao-definida', null, { score: def.id, min: mn, max: mx, protocolo: o.protocolRef }); };
  // Quando é a próxima reavaliação de cada score do doente + avaliações de rotina pendentes
  proto.reassessments = function (u, patientId, o) {
    this._need(u, this.constructor.ROLES_VIEW || ['enfermagem', 'medico', 'direcao', 'chefe_servico'], 'ver reavaliações'); o = o || {}; const now = ms(o.asOf || this.now()), pid = String(patientId); const out = { doente: pid, asOf: new Date(now).toISOString(), itens: [], pendentes: [] };
    const sids = this.db.prepare('SELECT DISTINCT score_id FROM av_assessments WHERE patient_id=?').all(pid).map(r => r.score_id);
    sids.forEach(sid => { const base = sid.split(':')[0]; if (sid.indexOf(':saida') > 0) return; const a = this._latest(pid, sid); if (!a || a.total == null) return; let iv = null, fonte = null;
      if (NEWS_IDS.indexOf(base) >= 0) { iv = newsInterval(a.total, a.risco && a.risco.nivel); fonte = 'Frequência mínima de monitorização do RCP (NEWS/NEWS2)'; }
      else { const r = this._ruleFor(base); if (r) { iv = { min: r.min_minutes, max: r.max_minutes }; fonte = 'Protocolo local: ' + r.protocol_ref; } }
      const item = { score: sid, nome: a.nome, ultimaEm: a._asOf, total: a.total, avaliacao: a._uuid };
      if (!iv) Object.assign(item, { estado: 'sem-regra', nota: 'Sem intervalo de reavaliação definido (nenhum intervalo universal publicado): a Direcção pode defini-lo com referência ao protocolo.' });
      else if (iv.contínua) Object.assign(item, { estado: 'continua', fonte, nota: 'Monitorização contínua (RCP): sem prazo de reavaliação.' });
      else { const due = ms(a._asOf) + iv.min * MIN, over = ms(a._asOf) + iv.max * MIN; Object.assign(item, { fonte, minimoMin: iv.min, maximoMin: iv.max, devidaEm: new Date(due).toISOString(), limiteEm: new Date(over).toISOString(), estado: now > over ? 'em-atraso' : now >= due ? 'devida' : 'em-dia', minutosParaDevida: Math.round((due - now) / MIN) }); }
      out.itens.push(item); });
    const pi = this.patientInfo(pid) || {}, tipo = pi.age != null && Number(pi.age) < 16 ? 'pediatrico' : pi.age != null ? 'adulto' : null; const rotina = tipo ? ((this.cfg.rotina || {})[tipo] || []) : [];
    if (!tipo && ((this.cfg.rotina || {}).adulto || []).length) out.pendentes.push({ score: null, motivo: 'Idade em falta: não é possível saber que scores de rotina se aplicam.' });
    rotina.forEach(sid => { const a = this._latest(pid, sid); if (!a) out.pendentes.push({ score: sid, motivo: 'Score de rotina sem nenhuma avaliação completa.' }); });
    out.itens.sort((x, y) => (x.minutosParaDevida == null ? 1e9 : x.minutosParaDevida) - (y.minutosParaDevida == null ? 1e9 : y.minutosParaDevida)); this._audit(u, 'consulta-reavaliacoes', pid, { itens: out.itens.length }); return out; };
  // ---- tendências (cálculo do CÉIDOSE)
  proto.trend = function (u, o) {
    this._need(u, ['enfermagem', 'medico', 'direcao', 'chefe_servico'], 'ver tendências'); const base = String(o.scoreId).split(':')[0], pol = WORSE[base]; const h = this.history(u, { patientId: o.patientId, scoreId: o.scoreId, from: o.from, to: o.to }).pontos.filter(p => p.total != null);
    const res = { score: o.scoreId, pontos: h.length, fonte: 'Cálculo do CÉIDOSE sobre o histórico (não é critério publicado)' }; if (h.length < 2) return Object.assign(res, { direccao: 'insuficiente', nota: 'São precisas pelo menos 2 avaliações completas.' });
    const a = h[h.length - 2], b = h[h.length - 1], v = b.total - a.total, tot = h.map(p => p.total); const dir = v > 0 ? 'sobe' : v < 0 ? 'desce' : 'estavel';
    const desf = pol == null ? null : v === 0 ? false : (pol === 'up' ? v > 0 : v < 0); const minV = (this.cfg.tendencia && this.cfg.tendencia.minVariacao) || 1;
    return Object.assign(res, { anterior: { em: a.em, total: a.total }, actual: { em: b.em, total: b.total }, variacao: v, minutos: Math.round((ms(b.em) - ms(a.em)) / MIN), direccao: dir, desfavoravel: desf, significativa: Math.abs(v) >= minV, minimo: Math.min.apply(null, tot), maximo: Math.max.apply(null, tot), nota: pol == null ? 'Sem direcção universal de melhoria/agravamento (depende do alvo prescrito).' : (pol === 'up' ? 'Subida = pior.' : 'Descida = pior.') }); };
  // ---- alertas
  proto._alertKey = (pid, kind, ref) => crypto.createHash('sha256').update([pid, kind, ref].join('|')).digest('hex').slice(0, 24);
  proto.alerts = function (u, patientId, o) {
    this._need(u, ['enfermagem', 'medico', 'direcao', 'chefe_servico'], 'ver alertas'); o = o || {}; const pid = String(patientId), asOf = o.asOf || this.now(), A = [];
    const acks = this.db.prepare('SELECT * FROM av_alert_acks WHERE patient_id=? ORDER BY rowid').all(pid); const ackOf = k => acks.filter(a => a.alert_key === k).map(a => ({ por: a.user_id, funcao: a.user_role, em: a.at, nota: a.note }));
    const push = a => { a.chave = this._alertKey(pid, a.tipo, a.ref); a.reconhecimentos = ackOf(a.chave); delete a.ref; A.push(a); };
    // 1) risco de cada score completo mais recente (critérios publicados do próprio score; cada risco cita a fonte)
    const sids = this.db.prepare('SELECT DISTINCT score_id FROM av_assessments WHERE patient_id=?').all(pid).map(r => r.score_id).filter(s => s.indexOf(':saida') < 0);
    sids.forEach(sid => { const a = this._latest(pid, sid); if (!a || a.total == null || !a.risco) return; const nv = a.risco.nivel; if (!nv || nv === 'baixo' || nv === 'informativo' || (nv === 'indeterminado' && (a.total <= 1 || !(a.risco.nota || a.risco.resposta)))) return;
      const t = NEWS_IDS.indexOf(sid) >= 0 ? ({ 'baixo-medio': 'urgente', medio: 'urgente', alto: 'critico' }[nv] || 'informativo') : ({ 'baixo-medio': 'informativo', medio: 'atencao', alto: 'atencao' }[nv] || 'informativo'); /* só o NEWS tem escalonamento publicado (RCP); nos restantes a gravidade é apenas de apresentação */
      push({ tipo: 'risco', ref: a._uuid, gravidade: t, score: sid, titulo: a.nome + ': ' + (a.risco.classificacao || ('nível ' + nv)) + ' (total ' + a.total + ')', detalhe: a.risco.resposta || a.risco.nota || null, monitorizacao: a.risco.monitorizacao || null, fonte: a.risco.fonte, desde: a._asOf, avaliacao: a._uuid, validado: !!a.validado }); });
    // 2) sinal isolado de NEWS com score incompleto (critério RCP: um 3 isolado) e qualidade dos dados
    NEWS_IDS.forEach(id => { if (!REG(this, id)) return; let r; try { r = this._run(REG(this, id), pid, asOf); } catch (e) { return; }
      if (r.status === 'nao-aplicavel' || r.status === 'nao-validado') return;
      if (r.sinalIsolado && r.status !== 'completo') push({ tipo: 'sinal-isolado', ref: id + r.entradas.map(e => e.obs).join(','), gravidade: 'urgente', score: id, titulo: r.nome + ' incompleto com parâmetro a 3', detalhe: r.sinalIsolado, fonte: 'RCP — critério do parâmetro isolado com 3', desde: r.asOf });
      if (r.status === 'inconsistente' || r.status === 'desatualizado') push({ tipo: 'dados-' + r.status, ref: id + JSON.stringify(r.conflitos.concat(r.invalidos, r.desatualizados)), gravidade: 'atencao', score: id, titulo: r.nome + ': dados ' + r.status + 's — score não calculado', detalhe: [].concat(r.conflitos.map(c => c.reason), r.invalidos.map(c => c.reason), r.desatualizados.map(d => d.param + ' com ' + d.idadeMin + ' min (limite ' + d.limiteMin + ')')).join('; '), fonte: 'Regras de qualidade de dados do CÉIDOSE (não é critério clínico)', desde: r.asOf }); });
    // 3) reavaliações em atraso/devidas
    this.reassessments(u, pid, { asOf }).itens.forEach(i => { if (i.estado === 'em-atraso' || i.estado === 'devida') push({ tipo: 'reavaliacao-' + i.estado, ref: i.avaliacao, gravidade: i.estado === 'em-atraso' ? 'urgente' : 'atencao', score: i.score, titulo: i.nome + ': reavaliação ' + (i.estado === 'em-atraso' ? 'em atraso' : 'devida'), detalhe: 'Última avaliação em ' + i.ultimaEm + '; intervalo ' + i.minimoMin + (i.maximoMin !== i.minimoMin ? '–' + i.maximoMin : '') + ' min.', fonte: i.fonte, desde: i.devidaEm }); });
    // 4) tendência desfavorável (informativo, calculada pelo CÉIDOSE)
    sids.forEach(sid => { if (sid.indexOf(':') >= 0) return; let tr; try { tr = this.trend(u, { patientId: pid, scoreId: sid }); } catch (e) { return; } if (tr.desfavoravel && tr.significativa) push({ tipo: 'tendencia', ref: sid + tr.actual.em, gravidade: 'informativo', score: sid, titulo: sid + ': variação desfavorável de ' + Math.abs(tr.variacao) + ' ponto(s) em ' + tr.minutos + ' min (' + tr.anterior.total + ' → ' + tr.actual.total + ')', detalhe: tr.nota, fonte: tr.fonte, desde: tr.actual.em }); });
    const ord = { critico: 0, urgente: 1, atencao: 2, informativo: 3 }; A.sort((a, b) => ord[a.gravidade] - ord[b.gravidade]);
    this._audit(u, 'consulta-alertas', pid, { n: A.length }); return { doente: pid, asOf, alertas: A, aviso: 'Alertas de apoio à decisão: assinalam, não diagnosticam nem prescrevem. Reconhecer um alerta não o apaga.' }; };
  proto.acknowledgeAlert = function (u, patientId, key, note) {
    this._need(u, ['enfermagem', 'medico', 'direcao'], 'reconhecer alertas'); const pid = String(patientId); this.db.prepare('INSERT INTO av_alert_acks(uuid,patient_id,alert_key,user_id,user_role,at,note) VALUES(?,?,?,?,?,?,?)').run(uuid(), pid, String(key), u.id, u.role, this.now(), note || null); this._audit(u, 'alerta-reconhecido', pid, { chave: key }); };
  // ---- medidas de enfermagem sugeridas (catálogo configurável) e decisão registada
  proto.careSuggestions = function (u, patientId) {
    this._need(u, ['enfermagem', 'medico', 'direcao', 'chefe_servico'], 'ver medidas sugeridas'); const pid = String(patientId), cat = this._care || (this._care = loadCare(this.cfg.cuidadosFile)); const out = [];
    const sids = this.db.prepare('SELECT DISTINCT score_id FROM av_assessments WHERE patient_id=?').all(pid).map(r => r.score_id).filter(s => s.indexOf(':') < 0);
    sids.forEach(sid => { const m = cat.medidas && cat.medidas[sid]; const a = this._latest(pid, sid); if (!m || !a || a.total == null || !a.risco || m.niveis.indexOf(a.risco.nivel) < 0) return;
      const dec = this.db.prepare('SELECT measure,decision,reason,user_id,at FROM av_care_actions WHERE patient_id=? AND assessment_uuid=? ORDER BY rowid').all(pid, a._uuid);
      out.push({ score: sid, nome: a.nome, total: a.total, nivel: a.risco.nivel, avaliacao: a._uuid, medidas: m.itens.map(x => ({ medida: x, decisoes: dec.filter(d => d.measure === x).map(d => ({ decisao: d.decision, motivo: d.reason, por: d.user_id, em: d.at })) })) }); });
    this._audit(u, 'consulta-medidas', pid, { scores: out.length }); return { doente: pid, catalogo: cat.aprovado ? { aprovado: true, por: cat.aprovadoPor, documento: cat.documento } : { aprovado: false, rotulo: 'Catálogo por aprovar pela chefia de enfermagem — sugestões de apoio, não são ordens.' }, sugestoes: out }; };
  proto.recordCareAction = function (u, o) {
    this._need(u, ['enfermagem', 'medico', 'direcao'], 'registar decisão sobre medida'); if (['adoptada', 'nao-aplicavel', 'adiada'].indexOf(o.decision) < 0) throw new Error('Decisão inválida'); if (o.decision !== 'adoptada' && !String(o.reason || '').trim()) throw new Error('Motivo obrigatório quando a medida não é adoptada');
    const a = this.db.prepare('SELECT * FROM av_assessments WHERE uuid=? AND patient_id=?').get(o.assessmentUuid, String(o.patientId)); if (!a) throw new Error('Avaliação inexistente para este doente'); const cat = this._care || (this._care = loadCare(this.cfg.cuidadosFile)); const m = cat.medidas && cat.medidas[a.score_id.split(':')[0]];
    if (!m || m.itens.indexOf(o.measure) < 0) throw new Error('Medida não existe no catálogo para este score');
    this.db.prepare('INSERT INTO av_care_actions(uuid,patient_id,assessment_uuid,measure,decision,reason,user_id,user_role,at) VALUES(?,?,?,?,?,?,?,?,?)').run(uuid(), String(o.patientId), a.uuid, o.measure, o.decision, o.reason || null, u.id, u.role, this.now()); this._audit(u, 'medida-registada', String(o.patientId), { avaliacao: a.uuid, medida: o.measure, decisao: o.decision }); };
};
const REG = (svc, id) => require('./service').REGISTRY.find(d => d.id === id);
module.exports = { install, WORSE, newsInterval };
