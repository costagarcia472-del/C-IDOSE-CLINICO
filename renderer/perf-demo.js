'use strict';
// Espelho de DEMONSTRAÇÃO do módulo de desempenho (dados fictícios). Usa o mesmo cálculo (PerfKpi) do módulo real.
// No app Windows este contrato é servido por PerfService (modules/desempenho) via IPC.
const DemoPerfFactory = (getUser) => {
  const REAL = (typeof window !== 'undefined' && window.__REAL) || null; // prova com dados vindos do v5 real (ver tools/prova-v5.js)
  const ASOF = REAL ? REAL.asOf : '2026-11-22T23:00:00', TOL = 10;
  const ROLE = { medico: 'Médico', enfermeiro: 'Enfermeiro', tecnico_laboratorio: 'Técnico de laboratório', recepcionista: 'Recepcionista' };
  const PROFS = REAL ? REAL.profs.map(p => ({ id: p.id, name: p.nome || p.name, role: p.funcao || p.role, service: p.servico || p.service })) : [
    { id: 'pA', name: 'Enf. Ana Fictícia', role: 'enfermeiro', service: 'UCI' }, { id: 'pB', name: 'Enf. Beatriz Fictícia', role: 'enfermeiro', service: 'UCI' },
    { id: 'pC', name: 'Enf. Carlos Fictício', role: 'enfermeiro', service: 'Urgência' }, { id: 'pM', name: 'Dr. Bruno Fictício', role: 'medico', service: 'UCI' },
    { id: 'pE', name: 'Dra. Elisa Fictícia', role: 'medico', service: 'Urgência' }, { id: 'pL', name: 'Téc. Carla Fictícia', role: 'tecnico_laboratorio', service: 'Laboratório' },
    { id: 'pH', name: 'Téc. Hugo Fictício', role: 'tecnico_laboratorio', service: 'Laboratório' }, { id: 'pR', name: 'Rec. Rita Fictícia', role: 'recepcionista', service: 'Recepção' }, { id: 'pS', name: 'Rec. Sérgio Fictício', role: 'recepcionista', service: 'Recepção' }];
  const PROFILE = { enfermeiro: { n: [5, 8], d: [20, 40], w: [5, 25], procs: ['Aspiração', 'Penso', 'CVC', 'Hemodiálise'] }, medico: { n: [6, 10], d: [15, 30], w: [10, 35], procs: ['Intubação', 'Drenagem'] }, tecnico_laboratorio: { n: [10, 16], d: [8, 20], w: [5, 20], procs: ['Gasometria', 'Hemograma'] }, recepcionista: { n: [20, 30], d: [3, 8], w: [2, 15], procs: [] } };
  let seed = 7; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const p2 = n => String(n).padStart(2, '0');
  const iso = (day, min) => day + 'T' + p2(Math.floor(min / 60)) + ':' + p2(min % 60) + ':00';
  const D = { attendances: [], procedures: [], shifts: [] };
  if (REAL) { D.attendances = REAL.attendances; D.procedures = REAL.procedures; D.shifts = REAL.shifts || []; }
  else PROFS.forEach(p => {
    const pr = PROFILE[p.role];
    for (let i = 1; i <= 22; i++) {
      const day = '2026-11-' + p2(i), wd = new Date(day + 'T12:00:00').getDay(); if (wd === 0 || wd === 6) continue;
      const r = rnd(), ss = 480, se = 960; const late = r < .15 ? ri(11, 30) : r < .4 ? ri(0, 8) : 0, over = rnd() < .2 ? ri(15, 60) : 0;
      if (i < 22 && rnd() < .05) { D.shifts.push({ professionalId: p.id, day, scheduledStart: iso(day, ss), scheduledEnd: iso(day, se) }); continue; }
      const as = ss + late, ae = se + over; D.shifts.push({ professionalId: p.id, day, scheduledStart: iso(day, ss), scheduledEnd: iso(day, se), actualStart: iso(day, as), actualEnd: iso(day, ae) });
      let cur = as + 5; const n = ri(pr.n[0], pr.n[1]);
      for (let k = 0; k < n; k++) {
        const w = ri(pr.w[0], pr.w[1]), d = ri(pr.d[0], pr.d[1]); const st = cur + w; if (st + d > ae) break;
        D.attendances.push({ professionalId: p.id, patientRef: p.service + '-' + ri(1, 900), service: p.service, admittedAt: iso(day, st - w), startedAt: iso(day, st), endedAt: iso(day, st + d), complete: rnd() < (p.id === 'pH' ? .7 : .88) });
        if (pr.procs.length && rnd() < .45) D.procedures.push({ professionalId: p.id, type: pr.procs[ri(0, pr.procs.length - 1)], qty: 1, at: iso(day, st + 2) }); cur = st + d + ri(0, 6);
      }
    }
  });
  const AUD = [];
  const SEE_ALL = ['direcao', 'chefe_servico'];
  const err = m => { const e = new Error(m); e.code = 'FORBIDDEN'; return e; };
  const me = () => { const u = getUser(); if (!u) throw err('Sem sessão'); return u; };
  const canSee = (u, id) => { if (u.role === 'direcao') return true; if (u.role === 'chefe_servico') { const p = PROFS.find(x => x.id === id); return !!p && !!u.service && p.service === u.service; } return !!u.professionalId && u.professionalId === id; };
  const log = (u, subject, action, detail) => AUD.unshift({ ts: ASOF, viewer: u.name, viewer_role: u.label, subject, action, detail: detail || '' });
  const sub = ids => ({ attendances: D.attendances.filter(a => ids.includes(a.professionalId)), procedures: D.procedures.filter(a => ids.includes(a.professionalId)), shifts: D.shifts.filter(a => ids.includes(a.professionalId)) });
  const O = o => ({ from: o.from, to: o.to, asOf: ASOF, lateToleranceMin: TOL });
  return {
    ROLE, services() { return Array.from(new Set(this.professionals().map(p => p.service))).sort(); }, canCompare: () => SEE_ALL.includes(me().role), canAudit: () => me().role === 'direcao',
    professionals(f) { const u = me(); f = f || {}; return PROFS.filter(p => canSee(u, p.id) && (!f.role || p.role === f.role) && (!f.service || p.service === f.service)); },
    individual(o) {
      const u = me(), p = PROFS.find(x => x.id === o.professionalId); if (!p) throw new Error('Profissional inexistente');
      if (!canSee(u, p.id)) { log(u, p.name, 'consulta-recusada'); throw err('Só pode ver o seu próprio desempenho'); }
      log(u, p.name, 'consulta-individual', (o.from || '') + ' a ' + (o.to || '')); const d = sub([p.id]);
      return { profissional: { id: p.id, nome: p.name, funcaoNome: ROLE[p.role], servico: p.service }, kpis: PerfKpi.kpis(d, D.attendances, O(o)), serie: PerfKpi.series(d, o.granularity || 'dia', O(o)) };
    },
    compare(o) {
      const u = me(); if (!SEE_ALL.includes(u.role)) { log(u, '*', 'comparativo-recusado'); throw err('Só a Direcção e os Chefes de Serviço vêem o comparativo'); }
      const by = o.by || 'servico', key = { servico: p => p.service, funcao: p => ROLE[p.role], profissional: p => p.name }[by];
      const profs = this.professionals({ role: o.role, service: o.service }).filter(p => !o.professionalId || p.id === o.professionalId); log(u, '*', 'comparativo', by + ' · ' + profs.length + ' profissionais');
      const g = {}; profs.forEach(p => (g[key(p)] = g[key(p)] || []).push(p.id));
      return { by, rows: Object.keys(g).sort().map(k => ({ grupo: k, profissionais: g[k].length, kpis: PerfKpi.kpis(sub(g[k]), D.attendances, O(o)) })) };
    },
    audit() { const u = me(); if (u.role !== 'direcao') throw err('Só a Direcção consulta o log'); return AUD.slice(0, 200); },
    logExport(subject, fmt) { const u = me(); log(u, subject, 'exportacao', fmt); },
  };
};
