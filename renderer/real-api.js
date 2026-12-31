'use strict';
// API REAL da interface: fala com o processo principal (Electron) por IPC. Sem dados fictícios.
// Implementa os mesmos contratos que as páginas usam na demonstração, mas sobre os módulos reais.
const RealApi = (() => {
  const C = window.ceidose; let me = null, perms = {}; const cache = {}, L = {}, subs = {};
  const bad = r => { if (r.code === 'AUTH' && me) { me = null; window.dispatchEvent(new CustomEvent('ceidose:auth-lost')); } const e = new Error(r.error); e.code = r.code; return e; };
  const call = (ch, a) => { const r = C.callSync(ch, a); if (!r.ok) throw bad(r); return r.data; };
  const acall = async (ch, a) => { const r = await C.call(ch, a); if (!r.ok) throw bad(r); return r.data; };
  const svc = (m, ...args) => call(m, { args });
  const asvc = (m, ...args) => acall(m, { args });
  const dl = (name, type, body) => { const b = new Blob([body], { type }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  const memo = (k, ms, fn) => { const c = L[k]; if (c && Date.now() - c.t < ms) return c.v; const v = fn(); L[k] = { t: Date.now(), v }; return v; };
  const forget = () => { Object.keys(L).forEach(k => delete L[k]); };
  const REC = ['enfermagem', 'medico', 'direcao'];
  const aval = { demo: false, meta: () => call('aval:meta'), asOf: () => call('aval:estado').asOf, canRecord: () => !!me && REC.indexOf(me.role) >= 0,
    patients: () => call('aval:patients'), patient(id) { const p = call('aval:patient', { id }); cache[id] = p; return p; },
    assessment(id, scoreId) { const p = cache[id] || this.patient(id); return (p.detalhe || {})[scoreId] || null; },
    acknowledge: (id, key) => call('aval:acknowledge', { id, key }), careAction: (id, avaliacao, medida, decisao, motivo) => call('aval:careAction', { id, avaliacao, medida, decisao, motivo }),
    record(id, values) { call('aval:record', { id, values }); return 'Observação registada; as avaliações aplicáveis foram recalculadas.'; },
    exportPatient(id, fmt) { const x = call('aval:export', { id, format: fmt }); dl(x.nomeSugerido, x.tipo, x.conteudo); } };
  const can = p => !!perms[p];
  const patList = () => memo('pac', 4000, () => { try { return call('pac:list'); } catch (e) { return []; } });
  // ---- gasómetro
  const rng = () => memo('rng', 60000, () => { const r = call('gas:ranges'), o = {}; Object.keys(r).forEach(k => { const x = r[k]; o[k] = [x.ref[0], x.ref[1], x.crit[0], x.crit[1], x.unit || '']; }); return o; });
  const gas = {
    device: () => call('gas:device'), config: () => svc('gas:getConfig'), setConfig: p => { const c = svc('gas:setConfig', p); forget(); return c; }, connect: () => acall('gas:connect'),
    results: f => svc('gas:listResults', f || {}), pending: () => svc('gas:pendingLink'), orders: () => svc('gas:listOrders'), log: () => svc('gas:commLog', 200),
    async createOrder(pid) { const o = await asvc('gas:createOrder', { patientId: pid }); return o; }, async cancelOrder(id) { return asvc('gas:cancelOrder', id); },
    async command(c) { try { const r = await asvc('gas:command', c); return r; } catch (e) { return { ok: false, error: e.message }; } },
    async testConnection() { return asvc('gas:testConnection'); },
    addManual: (pid, params) => svc('gas:addManual', { patientId: pid, params }), link: (id, pid) => svc('gas:linkResult', id, pid), validate: id => svc('gas:validate', id), correct: (id, params, reason) => svc('gas:correct', id, params, reason),
  };
  // ---- financeiro
  const fcan = p => can(p);
  const charges = f => { f = f || {}; return svc('fin:list', { patientId: f.pid, status: f.status, from: f.from, to: f.to, limit: 100000 }); };
  const fin = {
    can: fcan, currency: 'Kz', payers: () => svc('fin:listPayers').map(r => r.name),
    prices: all => svc('fin:listPrices', !!all), setPrice(p) { const v = Number(String(p.unitPrice).replace(',', '.')); return svc('fin:setPrice', { code: p.code, name: p.name, type: p.type, payer: p.payer || 'Particular', unitPrice: v }); },
    addPayer: n => svc('fin:addPayer', n, 'convenio'), unpriced: () => svc('fin:listUnpriced').map(r => ({ at: (r.event && r.event.at) || r.created_at, pid: r.event && r.event.patientId, code: r.event && r.event.code, by: r.event && r.event.performedBy, qty: r.event && r.event.qty, ref: r.event && r.event.sourceRef })),
    charges, account(pid) { const a = svc('fin:patientAccount', pid), p = patList().find(x => x.id === pid) || { id: pid }; const td = new Date().toISOString().slice(0, 10); a.period = Object.assign({}, a.period); a.period.from = a.period.from || p.adm || td; a.period.to = a.period.to || p.dis || td; if (a.period.days == null) a.period.days = (a.byDay || []).length; return Object.assign({ patient: p, rows: charges({ pid }) }, a); },
    report(by, from, to) { const r = svc('fin:report', { by, from, to }); if (by === 'paciente') { const m = {}; patList().forEach(p => { m[p.id] = p.name; }); r.rows.forEach(x => { x.key = m[x.key] || x.key; }); } return r; },
    settle: (ids, status, o) => svc('fin:settle', ids, status, o || {}), reverse: (id, reason) => svc('fin:reverse', id, reason), adjust: (id, delta, reason) => svc('fin:adjust', id, Number(String(delta).replace(',', '.')), reason),
    reversedBy: id => svc('fin:list', { limit: 100000 }).some(c => c.reverses_uuid === id && c.kind === 'estorno'), audit: () => svc('fin:audit', 100).map(r => ({ ts: r.ts, user: r.user_id, action: r.action, detail: r.detail || r.target || '' })),
  };
  // ---- desempenho
  const ROLE = { medico: 'Médico', enfermeiro: 'Enfermeiro', tecnico_laboratorio: 'Técnico de laboratório', recepcionista: 'Recepcionista' };
  const perf = { ROLE, professionals: f => svc('perf:listProfessionals', f || {}), services() { return Array.from(new Set(this.professionals().map(p => p.service))).sort(); },
    canCompare: () => !!me && ['direcao', 'chefe_servico'].indexOf(me.role) >= 0, canAudit: () => !!me && me.role === 'direcao',
    individual: o => svc('perf:individual', o), compare: o => svc('perf:compare', o), audit: () => svc('perf:audit', 200).map(r => Object.assign({ viewer: r.viewer_id }, r)), logExport: (subject, fmt) => call('perf:logExport', { subject, fmt }) };
  // ---- CÉIDOSE como sistema principal (leitura e gravação; o servidor aplica permissões e auditoria)
  const W = (ch, a) => { const r = call(ch, a); forget(); return r; };
  // Microbiota (v0.6.0)
  const micro = { config: () => call('micro:config'), doentes: () => call('micro:patients').rows, quadro: () => call('micro:board'), lista: f => call('micro:list', f || {}).rows, get: id => call('micro:get', { id }), historico: patientId => call('micro:history', { patientId }).rows,
    registar: d => W('micro:register', d), semear: d => W('micro:seed', d), prolongar: (id, hours) => W('micro:extend', { id, hours }), ident: d => W('micro:ident', d), anularIdent: (id, reason) => W('micro:identVoid', { id, reason }), antibiograma: (identId, rows) => W('micro:abg', { identId, rows }),
    enviar: id => W('micro:submit', { id }), devolver: (id, reason) => W('micro:reopen', { id, reason }), validar: id => W('micro:validate', { id }), anular: (id, reason) => W('micro:void', { id, reason }), alertas: f => call('micro:alerts', f || {}).rows, reconhecer: (id, note) => W('micro:ack', { id, note }), laudo: id => call('micro:laudo', { id }) };
  // UCI > CRRT (v0.5.0)
  const crrt = { config: () => call('crrt:config'), sessoes: f => call('crrt:sessions', f || {}).rows, sessao: id => call('crrt:session', { id }), criar: d => W('crrt:create', d), terminar: d => W('crrt:close', d), evol: d => W('crrt:evol', d), anularSessao: d => W('crrt:voidSession', d), anularEvol: d => W('crrt:voidEvol', d),
    balAdd: d => W('crrt:balAdd', d), balLista: f => call('crrt:balList', f).rows, balanco: f => call('crrt:balance', f), balAnular: d => W('crrt:balVoid', d) };
  const cl = { pacientes: f => call('pac:list', f || {}), ficha: id => call('pac:ficha', { id }), criar: d => W('pac:create', d), atualizar: (id, patch) => W('pac:update', { id, patch }), admitir: d => W('pac:admit', d), transferir: (id, d) => W('pac:transfer', Object.assign({ id }, d)), alta: (id, d) => W('pac:discharge', Object.assign({ id }, d)),
    actos: f => call('at:list', f || {}).rows, tipos: () => call('at:types'), registar: d => W('at:register', d), anular: (id, reason) => W('at:void', { id, reason }), novoTipo: d => W('at:addType', d),
    internamento: () => call('int:resumo'), addDisp: d => W('dev:add', d), remDisp: (id, d) => W('dev:remove', Object.assign({ id }, d || {})),
    notas: f => call('nota:list', f || {}).rows, notaFormatos: () => call('nota:formats'), notaSugestao: id => call('nota:suggest', { id }).texto, notaAdd: d => W('nota:add', d), notaAnular: (id, reason) => W('nota:void', { id, reason }),
    farmacia: () => call('farm:resumo'), addMed: d => W('farm:addMed', d), mover: d => W('farm:move', d), administrar: d => W('farm:administer', d), anularAdm: (id, reason) => W('farm:voidAdmin', { id, reason }),
    relatorio: f => call('rel:resumo', f || {}), auditoria: () => call('clin:audit') };
  const on = (ev, fn) => { (subs[ev] = subs[ev] || []).push(fn); }; const emit = (ev, a) => (subs[ev] || []).forEach(f => { try { f(a); } catch (e) { } });
  const rx = { config: () => call('rx:config'), doentes: () => call('rx:patients').rows, calcular: d => call('rx:calc', d), tabela: d => call('rx:table', d), previa: d => call('rx:preview', d), condicoes: patientId => call('rx:conds', { patientId }).rows,
    addCondicao: d => W('rx:condAdd', d), anularCondicao: (id, reason) => W('rx:condVoid', { id, reason }), prescrever: d => W('rx:prescribe', d), anular: (id, reason, pin) => W('rx:void', { id, reason, pin }), lista: f => call('rx:list', f || {}).rows, get: id => call('rx:get', { id }), pdf: id => call('rx:pdf', { id }),
    guardarCalculo: d => W('rx:calcSave', d), calculos: patientId => call('rx:calcs', { patientId }).rows, anularCalculo: (id, reason) => W('rx:calcVoid', { id, reason }), logs: () => call('rx:logs').rows };
  const dial = { config: () => call('dl:config'), doentes: () => call('dl:patients').rows, calcular: d => call('dl:calc', d), guardar: d => W('dl:save', d), prescrever: d => W('dl:prescribe', d), lista: f => call('dl:list', f || {}).rows, get: id => call('dl:get', { id }), pdf: id => call('dl:pdf', { id }), anular: (id, reason, pin) => W('dl:void', { id, reason, pin }), logs: () => call('dl:logs').rows };
  const dg = { config: () => call('dg:config'), doentes: () => call('dg:patients').rows, dados: patientId => call('dg:data', { patientId }), calcular: d => call('dg:calc', d), labAdd: d => W('dg:labAdd', d), labs: patientId => call('dg:labs', { patientId }).rows, labAnular: (id, reason) => W('dg:labVoid', { id, reason }), propor: d => W('dg:propose', d), aprovar: (id, pin, justification, note) => W('dg:approve', { id, pin, justification, note }), rejeitar: (id, pin, reason) => W('dg:reject', { id, pin, reason }), anular: (id, reason) => W('dg:void', { id, reason }), lista: f => call('dg:list', f || {}).rows, get: id => call('dg:get', { id }), pdf: id => call('dg:pdf', { id }), logs: () => call('dg:logs').rows,
    sessaoIniciar: d => W('dg:sStart', d), paragem: d => W('dg:sStopAdd', d), paragemFim: d => W('dg:sStopEnd', d), paragemAnular: (id, reason) => W('dg:sStopVoid', { id, reason }), sessaoTerminar: d => W('dg:sEnd', d), sessao: id => call('dg:sGet', { id }), sessoes: f => call('dg:sList', f || {}).rows };
  const pp = { ctx: patientId => call('pp:ctx', { patientId }), rxList: patientId => call('pp:rxList', { patientId }).rows, rxSave: d => W('pp:rxSave', d), rxVoid: (id, reason) => W('pp:rxVoid', { id, reason }), gasList: patientId => call('pp:gasList', { patientId }).rows, gasSave: d => W('pp:gasSave', d), gasVoid: (id, reason) => W('pp:gasVoid', { id, reason }),
    forms: () => call('pp:forms'), hcList: patientId => call('pp:hcList', { patientId }), hcSave: d => W('pp:hcSave', d), hcVoid: (id, reason) => W('pp:hcVoid', { id, reason }), efList: patientId => call('pp:efList', { patientId }), efSave: d => W('pp:efSave', d), efVoid: (id, reason) => W('pp:efVoid', { id, reason }),
    exList: patientId => call('pp:exList', { patientId }).rows, exPedir: d => W('pp:exPedir', d), exColheita: id => W('pp:exColheita', { id }), exResultado: (id, resultado) => W('pp:exResultado', { id, resultado }), exAnular: (id, reason) => W('pp:exAnular', { id, reason }),
    bhDia: (patientId, dia) => call('pp:bhDia', { patientId, dia }), bhAdd: d => W('pp:bhAdd', d), bhVoid: (id, reason) => W('pp:bhVoid', { id, reason }), terapMarcar: d => W('pp:terapMarcar', d), terapMarcaVoid: (id, reason) => W('pp:terapMarcaVoid', { id, reason }),
    curbList: patientId => call('pp:curbList', { patientId }).rows, curbSave: d => W('pp:curbSave', d), curbVoid: (id, reason) => W('pp:curbVoid', { id, reason }), stats: o => call('pp:stats', o || {}) };
  return { real: true, aval, gas, fin, perf, cl, crrt, micro, rx, dial, dg, pp, can, on, emit, get PAT() { return patList(); }, get RANGES() { return rng(); }, get SAMPLE_KEYS() { return Object.keys(rng()); },
    dashboard: () => { const d = call('dash:resumo'); d.nota = 'Dados do CÉIDOSE (últimos 7 dias) e do gasómetro'; return d; },
    users: () => call('auth:users'), login(id, pin) { me = call('auth:login', { id, pin }); forget(); try { perms = call('sys:perms'); } catch (e) { perms = {}; } return me; }, bootstrap(name, pin) { me = call('auth:bootstrap', { name, pin }); forget(); try { perms = call('sys:perms'); } catch (e) { perms = {}; } return me; },
    logout() { try { call('auth:logout'); } catch (e) { } me = null; perms = {}; forget(); }, user: () => me, call, acall, forget, estado: () => call('aval:estado'), scores: () => call('aval:scores'), importarV5() { const r = call('aval:importarV5'); forget(); return r; }, validar: v => call('aval:validar', v),
    criarUtilizador: (user, pin) => call('auth:createUser', { user, pin }), auditoriaAcessos: () => call('auth:audit'), dl };
})();
