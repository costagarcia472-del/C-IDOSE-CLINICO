'use strict';
// API de demonstração no navegador (dados FICTÍCIOS). No app Windows este contrato é servido pelo processo principal (Electron/IPC),
// ligado ao GasService real. Aqui só serve para avaliar o layout e o fluxo.
const DemoApi = (() => {
  const REAL = (typeof window !== 'undefined' && window.__REAL) || null; // dados reais para a prova do adaptador v5
  const L = {}; const on = (e, f) => { (L[e] = L[e] || []).push(f); }; const emit = (e, d) => (L[e] || []).forEach(f => f(d));
  const uid = () => 'xxxxxxxx-xxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
  const now = () => new Date().toISOString();
  const USERS = REAL ? REAL.users : [
    { id: 'u1', name: 'Enf. Ana Fictícia', role: 'enfermagem', label: 'Enfermeiro(a)', professionalId: 'pA' },
    { id: 'u2', name: 'Dr. Bruno Fictício', role: 'medico', label: 'Médico(a)', professionalId: 'pM' },
    { id: 'u3', name: 'Téc. Carla Fictícia', role: 'laboratorio', label: 'Técnico(a) de Laboratório', professionalId: 'pL' },
    { id: 'u4', name: 'Dir. Daniel Fictício', role: 'direcao', label: 'Direcção' },
    { id: 'u5', name: 'Farm. Eva Fictícia', role: 'farmaceutico', label: 'Farmacêutico(a)' },
    { id: 'u6', name: 'Fat. Fábio Fictício', role: 'faturacao', label: 'Facturação' },
    { id: 'u7', name: 'Chefe Gina Fictícia', role: 'chefe_servico', label: 'Chefe de Serviço', service: 'UCI' },
  ];
  const PERMS = { 'gas.view': ['laboratorio', 'enfermagem', 'direcao', 'medico'], 'gas.order': ['laboratorio', 'enfermagem', 'direcao', 'medico'], 'gas.cmd': ['laboratorio', 'enfermagem', 'direcao'], 'gas.manual': ['laboratorio', 'enfermagem', 'direcao', 'medico'], 'gas.validate': ['laboratorio', 'direcao', 'medico'], 'gas.link': ['laboratorio', 'enfermagem', 'direcao', 'medico'], 'gas.config': ['direcao', 'laboratorio'] };
  const R = { pH: [7.35, 7.45, 7.20, 7.60, ''], pCO2: [35, 45, 20, 70, 'mmHg'], pO2: [80, 100, 40, null, 'mmHg'], HCO3: [22, 26, 10, 40, 'mmol/L'], BE: [-2, 2, -10, 10, 'mmol/L'], SO2: [95, 100, 75, null, '%'], Na: [135, 145, 120, 160, 'mmol/L'], K: [3.5, 5, 2.5, 6.5, 'mmol/L'], Ca: [1.12, 1.32, .8, 1.6, 'mmol/L'], Cl: [98, 107, 80, 120, 'mmol/L'], Lac: [.5, 2, null, 4, 'mmol/L'], Glu: [3.9, 5.6, 2.8, 22, 'mmol/L'], Hb: [12, 17, 6, 20, 'g/dL'], Hct: [36, 50, 18, 60, '%'] };
  const cls = (k, v) => { const r = R[k], x = parseFloat(String(v).replace(',', '.')); if (!r || isNaN(x)) return 'sem-ref'; if ((r[2] != null && x < r[2]) || (r[3] != null && x > r[3])) return 'critico'; if (x < r[0] || x > r[1]) return 'fora'; return 'normal'; };
  const PAT = REAL ? REAL.patients : [
    { id: '100', name: 'Doente Fictício A', bed: 'UCI-01', dx: 'Pneumonia grave', status: 'internado', adm: '2026-11-18' },
    { id: '200', name: 'Doente Fictício B', bed: 'UCI-02', dx: 'Sépsis', status: 'internado', adm: '2026-11-20', payer: 'Seguradora Exemplo' },
    { id: '300', name: 'Doente Fictício C', bed: 'UCI-03', dx: 'Pós-operatório', status: 'internado', adm: '2026-11-21' },
    { id: '400', name: 'Doente Fictício D', bed: '—', dx: 'Alta', status: 'alta', adm: '2026-11-10', dis: '2026-11-14' },
  ];
  const S = { user: null, online: true, results: [], orders: [], log: [], device: { level: 'verde', state: 'pronto', message: 'Equipamento pronto' }, conn: true, dropAcks: 0, seq: 0,
    cfg: { transport: 'tcp', mode: 'client', host: '192.168.1.50', port: 6000, pollStatusMs: 15000, protocol: 'hl7' }, audit: [], act: [] };
  const STATE = { pronto: ['verde', 'Equipamento pronto'], 'a-analisar': ['amarelo', 'A analisar uma amostra'], calibracao: ['amarelo', 'Em calibração ou controlo de qualidade'], erro: ['vermelho', 'Equipamento com erro'], 'sem-reagente': ['vermelho', 'Sem reagente: substituir o cartucho'], 'sem-amostra': ['amarelo', 'Sem amostra'], 'sem-papel': ['amarelo', 'Sem papel na impressora'] };
  const can = p => !!S.user && PERMS[p].includes(S.user.role);
  const need = p => { if (!can(p)) throw new Error('Sem permissão para esta acção'); };
  const log = (dir, cmd, ok, attempts, err) => S.log.unshift({ uuid: uid(), ts: now(), direction: dir, command: cmd, ok: ok ? 1 : 0, attempts: attempts || 1, error: err || null, user_id: S.user ? S.user.name : 'sistema' });
  const act = t => { S.act.unshift({ ts: now(), t }); S.act = S.act.slice(0, 8); };
  const setDev = (state, msg) => { const [lv, m] = STATE[state] || ['amarelo', state]; S.device = { level: S.conn ? lv : 'vermelho', state, message: S.conn ? (msg || m) : 'Sem ligação ao equipamento' }; emit('device', S.device); };
  const norm = (params) => { const out = {}; let crit = 0; Object.keys(params).forEach(k => { const c = cls(k, params[k]); if (c === 'critico') crit = 1; out[k] = { value: String(params[k]), unit: (R[k] || [])[4] || '', class: c }; }); return { out, crit }; };
  const SAMPLES = {
    normal: { pH: 7.40, pCO2: 40, pO2: 95, HCO3: 24, BE: 0, SO2: 97, Na: 140, K: 4.0, Ca: 1.2, Cl: 102, Lac: 1.0, Glu: 5.0, Hb: 14, Hct: 42 },
    alterado: { pH: 7.31, pCO2: 33, pO2: 88, HCO3: 17, BE: -7, SO2: 96, Na: 138, K: 4.6, Ca: 1.15, Cl: 106, Lac: 3.1, Glu: 7.2, Hb: 11, Hct: 33 },
    critico: { pH: 7.12, pCO2: 62, pO2: 48, HCO3: 15, BE: -12, SO2: 78, Na: 132, K: 6.8, Ca: 1.0, Cl: 108, Lac: 6.2, Glu: 9.0, Hb: 9, Hct: 27 },
  };
  function ingest(o) {
    const n = norm(o.params); const linked = !!o.patientId && PAT.some(p => p.id === o.patientId);
    const r = { uuid: uid(), sample_id: o.sampleId || '—', patient_id: linked ? o.patientId : null, patient_name_raw: o.rawName || '', link_status: linked ? 'vinculado' : 'pendente-vinculacao', source: o.source, status: 'recebido', collected_at: new Date(Date.now() - 120000).toISOString(), received_at: now(), params: n.out, has_critical: n.crit, supersedes_uuid: o.supersedes || null, correction_reason: o.reason || null, superseded_by: null, created_by: o.by };
    S.results.unshift(r); if (linked && !o.supersedes) FIN.register({ ref: 'gaso:' + r.uuid, pid: r.patient_id, code: 'GASO', by: o.by, service: 'Laboratório' });
    act('Resultado de gasometria ' + (linked ? 'de ' + pname(r.patient_id) : 'a vincular')); emit('result', r);
    if (n.crit) emit('critical', r); return r;
  }
  const pname = id => (PAT.find(p => p.id === id) || {}).name || '—';

  // ---- FINANCEIRO (espelho em JavaScript do módulo Node testado; valores FICTÍCIOS)
  const FP = { 'fin.view': ['faturacao', 'farmaceutico', 'direcao'], 'fin.settle': ['faturacao', 'direcao'], 'fin.reverse': ['faturacao', 'direcao'], 'fin.prices': ['faturacao', 'direcao'] };
  const FS = { prices: [], charges: [], unpriced: [], payers: ['Particular', 'Seguradora Exemplo'], audit: [], clk: 0 };
  const fcan = p => !!S.user && FP[p].includes(S.user.role), fneed = p => { if (!fcan(p)) throw new Error('Sem permissão: só Facturação, Farmácia e Direcção vêem valores'); };
  const day = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const faud = (a, d) => FS.audit.unshift({ ts: now(), user: S.user ? S.user.name : 'sistema', action: a, detail: d });
  const FIN = {
    price(code, payer, at) { return FS.prices.filter(p => p.code === code && p.payer === payer && p.valid_from <= at).sort((a, b) => a.valid_from < b.valid_from ? 1 : -1)[0]; },
    register(e) {
      if (FS.charges.some(c => c.source_ref === e.ref || c.source_ref === e.ref + '#p')) return 'duplicado';
      const pat = PAT.find(p => p.id === e.pid) || {}; const payer = pat.payer || 'Particular'; const at = e.at || now(); const pr = FIN.price(e.code, payer, at);
      if (!pr) { if (!FS.unpriced.some(u => u.ref === e.ref)) FS.unpriced.push(Object.assign({ at }, e, { resolved: false })); return 'sem-preco'; }
      const qty = e.qty || 1; FS.charges.unshift({ uuid: uid(), source_ref: e.ref, kind: 'cobranca', patient_id: e.pid, charged_at: at, charged_day: day(at), code: pr.code, name: pr.name, type: pr.type, qty, unit_minor: pr.unit_minor, total_minor: Math.round(pr.unit_minor * qty), performed_by: e.by || null, service: e.service || null, payer, status: payer !== 'Particular' ? 'convenio' : 'pendente', reverses_uuid: null, reason: null });
      return 'criado';
    },
    resolve() { FS.unpriced.filter(u => !u.resolved).forEach(u => { const pat = PAT.find(p => p.id === u.pid) || {}; if (FIN.price(u.code, pat.payer || 'Particular', now()) && FIN.register({ ref: u.ref + '#p', pid: u.pid, code: u.code, qty: u.qty, by: u.by, service: u.service, at: now() }) === 'criado') u.resolved = true; }); },
    sum(rows) { const s = { total: 0, pago: 0, convenio: 0, isento: 0, divida: 0, count: rows.filter(r => r.kind === 'cobranca').length }; rows.forEach(r => { s.total += r.total_minor; if (r.status === 'pago') s.pago += r.total_minor; else if (r.status === 'convenio') s.convenio += r.total_minor; else if (r.status === 'isento') s.isento += r.total_minor; else s.divida += r.total_minor; }); return s; },
    reversed: id => FS.charges.some(c => c.kind === 'estorno' && c.reverses_uuid === id),
  };
  const finSeed = () => {
    const P = (code, name, type, v, payer, from) => FS.prices.push({ uuid: uid(), code, name, type, payer: payer || 'Particular', unit_minor: Math.round(v * 100), valid_from: from || '2026-01-01T00:00:00.000Z' });
    P('CONS', 'Consulta', 'consulta', 5000); P('GASO', 'Gasometria arterial', 'gasometria', 3500); P('GASO', 'Gasometria arterial', 'gasometria', 3000, 'Seguradora Exemplo'); P('CVC', 'Inserção de cateter venoso central', 'procedimento', 12000); P('HD', 'Sessão de hemodiálise', 'dialise', 45000); P('DIA-UCI', 'Diária de internamento (UCI)', 'internamento', 25000); P('DIA-UCI', 'Diária de internamento (UCI)', 'internamento', 22000, 'Seguradora Exemplo');
    ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'].forEach(d => FIN.register({ ref: 'dia:100:' + d, pid: '100', code: 'DIA-UCI', at: d + 'T08:00:00', by: 'sistema', service: 'UCI' }));
    ['2026-11-20', '2026-11-21', '2026-11-22'].forEach(d => FIN.register({ ref: 'dia:200:' + d, pid: '200', code: 'DIA-UCI', at: d + 'T08:00:00', by: 'sistema', service: 'UCI' }));
    FIN.register({ ref: 'cvc:100', pid: '100', code: 'CVC', at: '2026-11-18T10:30:00', by: 'Enf. Ana Fictícia', service: 'UCI' }); FIN.register({ ref: 'hd:200', pid: '200', code: 'HD', at: '2026-11-21T14:00:00', by: 'Enf. Ana Fictícia', service: 'UCI' });
    FIN.register({ ref: 'dia:300:2026-11-21', pid: '300', code: 'DIA-UCI', at: '2026-11-21T08:00:00', by: 'sistema', service: 'UCI' }); FIN.register({ ref: 'proc:300', pid: '300', code: 'DREN', at: '2026-11-21T09:00:00', by: 'Dr. Bruno Fictício', service: 'UCI' });
    const c = FS.charges.find(x => x.source_ref === 'dia:100:2026-11-18'); c.status = 'pago'; c.paid_at = now(); FIN.resolve(); FS.audit.length = 0;
  };
  const fin = {
    can: fcan, payers: () => FS.payers.slice(), currency: 'Kz',
    prices(all) { fneed('fin.view'); const rows = FS.prices.slice().sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : a.payer < b.payer ? -1 : a.payer > b.payer ? 1 : a.valid_from < b.valid_from ? 1 : -1); if (all) return rows; const seen = {}; return rows.filter(r => { const k = r.code + '|' + r.payer; if (seen[k]) return false; seen[k] = 1; return true; }); },
    setPrice(p) { fneed('fin.prices'); const code = String(p.code || '').trim().toUpperCase(); if (!code) throw new Error('Código em falta'); if (!String(p.name || '').trim()) throw new Error('Nome em falta'); const v = Number(String(p.unitPrice).replace(',', '.')); if (isNaN(v) || v < 0) throw new Error('Preço inválido'); FS.prices.push({ uuid: uid(), code, name: p.name.trim(), type: p.type, payer: p.payer || 'Particular', unit_minor: Math.round(v * 100), valid_from: now() }); faud('Preço', code + ' = ' + v); FIN.resolve(); },
    addPayer(n) { fneed('fin.prices'); n = String(n || '').trim(); if (!n) throw new Error('Indique o nome do convénio ou seguradora'); if (FS.payers.includes(n)) throw new Error('Já existe: ' + n); FS.payers.push(n); faud('Convénio criado', n); },
    unpriced() { fneed('fin.view'); return FS.unpriced.filter(u => !u.resolved); },
    charges(f) { fneed('fin.view'); f = f || {}; return FS.charges.filter(c => (!f.pid || c.patient_id === f.pid) && (!f.status || c.status === f.status) && (!f.from || c.charged_day >= f.from) && (!f.to || c.charged_day <= f.to)); },
    account(pid) {
      fneed('fin.view'); const rows = FS.charges.filter(c => c.patient_id === pid).slice().reverse(); const pat = PAT.find(p => p.id === pid) || {};
      const bp = {}; rows.forEach(r => { const b = bp[r.code] = bp[r.code] || { code: r.code, name: r.name, qty: 0, total: 0 }; b.qty += r.kind === 'cobranca' ? r.qty : r.kind === 'estorno' ? -r.qty : 0; b.total += r.total_minor; });
      const dd = {}; rows.forEach(r => { dd[r.charged_day] = (dd[r.charged_day] || 0) + r.total_minor; });
      const from = pat.adm || (rows[0] && rows[0].charged_day), to = pat.dis || day(now()), byDay = [];
      for (let d = new Date(from + 'T00:00:00'); day(d.toISOString()) <= to && byDay.length < 400; d.setDate(d.getDate() + 1)) { const k = day(d.toISOString()); byDay.push({ day: k, total: dd[k] || 0 }); }
      return { patient: pat, period: { from, to, days: byDay.length }, byProcedure: Object.values(bp), byDay, totals: FIN.sum(rows), rows: FS.charges.filter(c => c.patient_id === pid) };
    },
    report(by, from, to) {
      fneed('fin.view'); const rows = fin.charges({ from, to }); const key = { paciente: r => (PAT.find(p => p.id === r.patient_id) || {}).name || r.patient_id, servico: r => r.service || '(sem serviço)', profissional: r => r.performed_by || '(sem profissional)', convenio: r => r.payer, periodo: r => r.charged_day.slice(0, 7) }[by];
      const g = {}; rows.forEach(r => { (g[key(r)] = g[key(r)] || []).push(r); }); faud('Relatório', by);
      return { by, rows: Object.keys(g).sort().map(k => Object.assign({ key: k }, FIN.sum(g[k]))), totals: FIN.sum(rows) };
    },
    settle(ids, status, o) { fneed('fin.settle'); o = o || {}; if (status === 'isento' && !(o.reason || '').trim()) throw new Error('Isenção exige motivo'); const rows = ids.map(i => FS.charges.find(c => c.uuid === i)); rows.forEach(c => { if (c.kind === 'estorno') throw new Error('Um estorno não se liquida'); if (FIN.reversed(c.uuid)) throw new Error('Lançamento já estornado'); if (c.status === 'pago' || c.status === 'isento') throw new Error('Lançamento já liquidado: não pode ser alterado (use estorno)'); }); rows.forEach(c => { c.status = status; c.paid_at = now(); }); faud('Liquidação', status + ' x' + ids.length); },
    reverse(id, reason) { fneed('fin.reverse'); if (!(reason || '').trim()) throw new Error('Indique o motivo do estorno'); const c = FS.charges.find(x => x.uuid === id); if (FIN.reversed(id)) throw new Error('Lançamento já estornado'); if (c.kind === 'estorno') throw new Error('Só se estornam cobranças ou ajustes'); FS.charges.unshift(Object.assign({}, c, { uuid: uid(), source_ref: 'estorno:' + id, kind: 'estorno', total_minor: -c.total_minor, reverses_uuid: id, reason, charged_at: now(), charged_day: day(now()) })); faud('Estorno', c.code); },
    adjust(id, delta, reason) { fneed('fin.reverse'); if (!(reason || '').trim()) throw new Error('Indique o motivo do ajuste'); const d = Math.round(Number(String(delta).replace(',', '.')) * 100); if (!d || isNaN(d)) throw new Error('Valor do ajuste inválido'); const c = FS.charges.find(x => x.uuid === id); if (FIN.reversed(id)) throw new Error('Lançamento já estornado'); FS.charges.unshift(Object.assign({}, c, { uuid: uid(), source_ref: 'ajuste:' + uid(), kind: 'ajuste', name: 'Ajuste: ' + c.name, qty: 1, unit_minor: d, total_minor: d, status: c.payer !== 'Particular' ? 'convenio' : 'pendente', reverses_uuid: id, reason, charged_at: now(), charged_day: day(now()) })); faud('Ajuste', c.code + ' ' + delta); },
    reversedBy: FIN.reversed, audit: () => { fneed('fin.view'); return FS.audit.slice(0, 100); },
  };
  // dados iniciais
  const seed = () => {
    const o = ['alterado', 'normal'][0];
    ingest({ patientId: '100', sampleId: 'G202611210001', params: SAMPLES.alterado, source: 'Automático EDAN i15', by: 'edan-i15' });
    ingest({ patientId: '200', sampleId: 'G202611210002', params: SAMPLES.critico, source: 'Automático EDAN i15', by: 'edan-i15' });
    ingest({ patientId: '300', sampleId: 'G202611210003', params: SAMPLES.normal, source: 'Manual', by: 'Enf. Ana Fictícia' });
    S.results[2].status = 'validado'; S.results[2].status = 'validado';
    S.orders.push({ uuid: uid(), sample_id: 'G202611220001', patient_id: '100', patient_name: PAT[0].name, status: 'enviado', requested_at: now(), requested_by: 'Dr. Bruno Fictício' });
    S.log.length = 0; S.act.length = 0; act('Sistema iniciado (dados fictícios)');
  };
  if (REAL) { FS.prices = REAL.prices; FS.charges = REAL.charges.slice().reverse(); FS.unpriced = []; FS.audit.length = 0; } else { seed(); finSeed(); }
  return {
    fin, perf: DemoPerfFactory(() => S.user), aval: DemoAval(() => S.user),
    on, USERS, can, PAT,
    login(id) { S.user = USERS.find(u => u.id === id); return S.user; }, logout() { S.user = null; }, user: () => S.user,
    setOnline(v) { S.online = v; emit('net', v); }, online: () => S.online,
    searchPatients(q) { q = (q || '').toLowerCase(); return PAT.filter(p => p.name.toLowerCase().includes(q) || p.id.includes(q)); },
    dashboard() { return { hoje: 7, internados: PAT.filter(p => p.status === 'internado').length, pendentes: S.orders.filter(o => o.status !== 'concluido' && o.status !== 'cancelado').length, aguardar: S.results.filter(r => r.link_status !== 'vinculado' || r.status === 'recebido').length, fatur: null, atividades: S.act, criticos: S.results.filter(r => r.has_critical && r.status !== 'validado').length, serie: [4, 6, 5, 9, 7, 8, 7] }; },
    gas: {
      device: () => S.device, config: () => Object.assign({}, S.cfg),
      results(f) { f = f || {}; return S.results.filter(r => !r.superseded_by && (!f.patientId || r.patient_id === f.patientId) && (!f.status || r.status === f.status) && (!f.link || r.link_status === f.link)); },
      pending: () => S.results.filter(r => r.link_status === 'pendente-vinculacao'),
      orders: () => S.orders.slice(), log: () => S.log.slice(0, 200),
      async createOrder(pid) {
        need('gas.order'); const p = PAT.find(x => x.id === pid); if (!p) throw new Error('Escolha um doente');
        const o = { uuid: uid(), sample_id: 'G' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + String(++S.seq + 10).padStart(4, '0'), patient_id: p.id, patient_name: p.name, status: 'pendente', requested_at: now(), requested_by: S.user.name };
        S.orders.unshift(o); await send(o, 'ORDEM'); return o;
      },
      async cancelOrder(id) { need('gas.order'); const o = S.orders.find(x => x.uuid === id); o.status = 'cancelado'; log('out', 'CANCELAR_ORDEM', true); },
      async command(c) {
        need('gas.cmd');
        const ok = await trySend(c);
        if (c === 'CALIB' || c === 'QC') { if (ok) { setDev('calibracao'); setTimeout(() => setDev('pronto'), 4000); } }
        return ok;
      },
      async testConnection() { need('gas.cmd'); await wait(500); const ok = S.conn; log('out', 'TESTAR_CONEXAO', ok, 1, ok ? null : 'Tempo esgotado: o equipamento não respondeu'); return ok ? { ok: true, message: 'Equipamento acessível', ms: 12 } : { ok: false, message: 'Tempo esgotado: o equipamento não respondeu' }; },
      addManual(pid, params) { need('gas.manual'); const p = PAT.find(x => x.id === pid); if (!p) throw new Error('Doente não encontrado'); const k = Object.keys(params).filter(x => params[x] !== ''); if (!k.length) throw new Error('Indique pelo menos um parâmetro'); const pr = {}; k.forEach(x => { pr[x] = params[x]; }); return ingest({ patientId: pid, sampleId: null, params: pr, source: 'Manual', by: S.user.name }); },
      link(id, pid) { need('gas.link'); const r = S.results.find(x => x.uuid === id); r.patient_id = pid; r.link_status = 'vinculado'; act('Resultado vinculado a ' + pname(pid)); return r; },
      validate(id) { need('gas.validate'); const r = S.results.find(x => x.uuid === id); if (r.link_status !== 'vinculado') throw new Error('Vincule o resultado a um doente antes de validar'); r.status = 'validado'; r.validated_by = S.user.name; return r; },
      correct(id, params, reason) { need('gas.manual'); if (!reason) throw new Error('Indique o motivo da correcção'); const r = S.results.find(x => x.uuid === id); const pr = {}; Object.keys(r.params).forEach(k => { pr[k] = r.params[k].value; }); Object.assign(pr, params); const n = ingest({ patientId: r.patient_id, params: pr, source: 'Manual', by: S.user.name, supersedes: id, reason }); r.superseded_by = n.uuid; return n; },
    },
    sim: {
      result(kind, unknown) { const o = unknown ? null : S.orders.find(x => x.status === 'enviado'); const r = ingest({ patientId: o ? o.patient_id : null, rawName: o ? '' : 'Doente Desconhecido', sampleId: o ? o.sample_id : 'SIM' + Date.now().toString(36).toUpperCase(), params: SAMPLES[kind], source: 'Automático EDAN i15', by: 'edan-i15' }); if (o) o.status = 'concluido'; log('in', 'RESULTADO', true); return r; },
      state(s) { setDev(s); }, dropAcks(n) { S.dropAcks = n; }, connected(v) { S.conn = v; setDev(v ? 'pronto' : 'erro'); log('in', v ? 'LIGACAO' : 'DESLIGADO', v); if (v) flush(); },
      get dropped() { return S.dropAcks; }, get conn() { return S.conn; },
    },
    SAMPLE_KEYS: Object.keys(R), RANGES: R, cls,
  };
  function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
  async function trySend(cmd) {
    if (!S.conn) { log('out', cmd, false, 0, 'Equipamento não ligado'); return { ok: false, error: 'Equipamento não ligado' }; }
    let attempts = 0;
    for (let i = 0; i < 4; i++) { attempts++; await wait(250); if (S.dropAcks > 0) { S.dropAcks--; continue; } log('out', cmd, true, attempts); return { ok: true, attempts }; }
    log('out', cmd, false, 4, 'Sem resposta após 4 tentativas'); emit('comm-fail', cmd); setDev('erro', 'Falha de comunicação'); return { ok: false, error: 'Falha de comunicação após 4 tentativas' };
  }
  async function send(o, cmd) {
    const r = await trySend(cmd);
    o.status = r.ok ? 'enviado' : (r.error.includes('não ligado') ? 'pendente' : 'falha-comunicacao'); o.comm_error = r.ok ? null : r.error;
  }
  async function flush() { for (const o of S.orders.filter(x => x.status === 'pendente' || x.status === 'falha-comunicacao')) await send(o, 'ORDEM'); }
})();
// Painel de avaliação clínica: lê o instantâneo gerado pelo MOTOR REAL (tools/aval-snapshot.js). No app Windows este contrato é servido por IPC ao motor.
function DemoAval(getUser) {
  const D = (typeof window !== 'undefined' && window.__AVAL) || { pacientes: [], meta: {} }, VIEW = ['enfermagem', 'medico', 'direcao', 'chefe_servico'], REC = ['enfermagem', 'medico', 'direcao'];
  const u = () => getUser() || {};
  return { demo: true, asOf: () => D.asOf, meta: () => D.meta, canView: () => VIEW.indexOf(u().role) >= 0, canRecord: () => REC.indexOf(u().role) >= 0,
    patients() { if (VIEW.indexOf(u().role) < 0) return []; return D.pacientes.filter(p => u().role !== 'chefe_servico' || (u().service && p.servico === u().service)).map(p => ({ id: p.id, nome: p.nome, cama: p.cama })); },
    patient(id) { const p = D.pacientes.find(x => x.id === id); if (!p || this.patients().every(x => x.id !== id)) throw new Error('Sem permissão: doente fora do seu serviço'); return p; },
    assessment(id, scoreId) { return (this.patient(id).detalhe || {})[scoreId] || null; },
    acknowledge(id, key) { const p = this.patient(id); p.alertas.alertas.forEach(a => { if (a.chave === key) a.reconhecimentos.push({ por: u().name || u().id, funcao: u().role, em: new Date().toISOString(), nota: null }); }); },
    careAction(id, avaliacao, medida, decisao, motivo) { const p = this.patient(id); p.cuidados.sugestoes.forEach(s => { if (s.avaliacao === avaliacao) s.medidas.forEach(m => { if (m.medida === medida) m.decisoes.push({ decisao, motivo, por: u().name || u().id, em: new Date().toISOString() }); }); }); },
    record(id, vals) { this.patient(id); const M = D.meta, flat = {}; Object.keys(M).forEach(g => M[g].forEach(f => { flat[f.param] = f; })); const errs = [];
      Object.keys(vals).forEach(k => { const f = flat[k], v = vals[k]; if (!f) { errs.push('Parâmetro desconhecido: ' + k); return; } if (f.tipo === 'enum') { if (f.valores.indexOf(String(v).toUpperCase() === 'NT' || String(v).toUpperCase() === 'UN' ? String(v).toUpperCase() : (f.valores.indexOf(String(v).toLowerCase()) >= 0 ? String(v).toLowerCase() : String(v))) < 0) errs.push(f.label + ': valor inválido'); } else if (f.tipo === 'num') { const n = parseFloat(String(v).replace(',', '.')); if (!isFinite(n)) errs.push(f.label + ': não é um número'); else if (n < f.min || n > f.max) errs.push(f.label + ': ' + n + ' fora do intervalo plausível (' + f.min + '–' + f.max + ')'); } });
      if (errs.length) throw new Error('Observação recusada: ' + errs.join('; ')); return 'Validado (demonstração: nesta página o registo não é gravado nem recalculado; no aplicativo Windows o motor grava e calcula).'; },
    exportPatient(id, fmt) { const p = this.patient(id), t = { json: 'application/json', csv: 'text/csv;charset=utf-8', html: 'text/html;charset=utf-8' }[fmt]; const b = new Blob([p.exportacao[fmt]], { type: t }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'avaliacoes-' + id + '.' + fmt; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); } };
}
