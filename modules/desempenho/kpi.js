'use strict';
// Cálculo puro dos indicadores de desempenho (sem base de dados, sem APIs do Node): corre no Node 16 e no navegador (demonstração).
// Não há metas nem valores de referência inventados: devolve-se o que foi medido e "null" quando falta o dado.
(function (root) {
  const MIN = 60000;
  const t = s => (s ? new Date(s).getTime() : NaN);
  const p2 = n => String(n).padStart(2, '0');
  const dayOf = ms => { const d = new Date(ms); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const weekOf = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd + 3); const y = d.getFullYear(); const j = new Date(y, 0, 4); const w = 1 + Math.round(((d - j) / 86400000 - 3 + ((j.getDay() + 6) % 7)) / 7); return y + '-W' + p2(w); };
  const keyOf = (g, ms) => g === 'dia' ? dayOf(ms) : g === 'semana' ? weekOf(ms) : dayOf(ms).slice(0, 7);
  const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const round = (x, n) => x == null ? null : Math.round(x * Math.pow(10, n == null ? 1 : n)) / Math.pow(10, n == null ? 1 : n);
  const inRange = (day, from, to) => (!from || day >= from) && (!to || day <= to);
  const refTime = a => { const e = t(a.endedAt), s = t(a.startedAt); return isFinite(e) ? e : s; };

  // data: { attendances, procedures, shifts } já filtrados pelo(s) profissional(is); all: todos os atendimentos (para retornos)
  // opts: { from, to (YYYY-MM-DD), asOf (ISO), lateToleranceMin }
  function kpis(data, all, opts) {
    opts = opts || {}; const asOf = t(opts.asOf || new Date().toISOString()), tol = opts.lateToleranceMin == null ? 10 : opts.lateToleranceMin;
    const att = (data.attendances || []).filter(a => isFinite(t(a.startedAt)) && inRange(dayOf(t(a.startedAt)), opts.from, opts.to));
    const durs = att.map(a => (t(a.endedAt) - t(a.startedAt)) / MIN).filter(x => isFinite(x) && x >= 0);
    const waits = att.map(a => (t(a.startedAt) - t(a.admittedAt)) / MIN).filter(x => isFinite(x) && x >= 0);
    const procs = (data.procedures || []).filter(p => isFinite(t(p.at)) && inRange(dayOf(t(p.at)), opts.from, opts.to));
    const byType = {}; procs.forEach(p => { byType[p.type] = (byType[p.type] || 0) + (p.qty || 1); });
    const shifts = (data.shifts || []).filter(s => inRange(s.day, opts.from, opts.to));
    let workedMin = 0, absences = 0, lates = 0, lateMin = 0, overtimeMin = 0, shiftsWithClock = 0;
    shifts.forEach(s => {
      const as = t(s.actualStart), ae = t(s.actualEnd), ss = t(s.scheduledStart), se = t(s.scheduledEnd);
      if (!isFinite(as)) { if (s.day < dayOf(asOf)) absences++; return; }
      shiftsWithClock++;
      if (isFinite(ae) && ae > as) workedMin += (ae - as) / MIN;
      if (isFinite(ss) && (as - ss) / MIN > tol) { lates++; lateMin += (as - ss) / MIN; }
      if (isFinite(ae) && isFinite(se) && ae > se) overtimeMin += (ae - se) / MIN;
    });
    // retornos: só entram no denominador os atendimentos cuja janela já terminou (para não subestimar)
    const A = all || [];
    const ret = h => {
      let den = 0, num = 0;
      att.forEach(a => {
        const r = refTime(a); if (!isFinite(r) || r + h * 3600000 > asOf) return; den++;
        if (A.some(b => b !== a && b.patientRef === a.patientRef && (b.service || '') === (a.service || '') && t(b.startedAt) > r && t(b.startedAt) - r <= h * 3600000)) num++;
      });
      return den ? { rate: round(100 * num / den, 1), returns: num, base: den } : { rate: null, returns: 0, base: 0 };
    };
    const withFlag = att.filter(a => a.complete === true || a.complete === false);
    const complete = withFlag.filter(a => a.complete).length;
    const sumDur = durs.reduce((s, x) => s + x, 0);
    return {
      pacientes: new Set(att.map(a => a.patientRef)).size, atendimentos: att.length,
      procedimentos: procs.reduce((s, p) => s + (p.qty || 1), 0), procedimentosPorTipo: byType,
      tempoMedioAtendimentoMin: round(avg(durs)), tempoMedioAdmissaoPrimeiroAtendimentoMin: round(avg(waits)),
      horasTrabalhadas: workedMin ? round(workedMin / 60, 2) : null,
      produtividadePorHora: workedMin ? round(att.length / (workedMin / 60), 2) : null,
      eficienciaPct: workedMin ? round(100 * sumDur / workedMin, 1) : null,
      retorno24h: ret(24), retorno48h: ret(48),
      protocolosPct: withFlag.length ? round(100 * complete / withFlag.length, 1) : null, fichasAvaliadas: withFlag.length,
      assiduidade: { turnos: shifts.length, faltas: absences, atrasos: lates, atrasoTotalMin: round(lateMin, 0), horasExtraMin: round(overtimeMin, 0), turnosSemPonto: shifts.length - shiftsWithClock - absences },
    };
  }
  // série por dia | semana | mês
  function series(data, g, opts) {
    const buckets = {}; const put = k => (buckets[k] = buckets[k] || { atendimentos: [], procedures: [] });
    (data.attendances || []).filter(a => isFinite(t(a.startedAt)) && inRange(dayOf(t(a.startedAt)), opts.from, opts.to)).forEach(a => put(keyOf(g, t(a.startedAt))).atendimentos.push(a));
    (data.procedures || []).filter(p => isFinite(t(p.at)) && inRange(dayOf(t(p.at)), opts.from, opts.to)).forEach(p => put(keyOf(g, t(p.at))).procedures.push(p));
    return Object.keys(buckets).sort().map(k => {
      const b = buckets[k]; const d = b.atendimentos.map(a => (t(a.endedAt) - t(a.startedAt)) / MIN).filter(x => isFinite(x) && x >= 0); const porTipo = {};
      b.procedures.forEach(p => { porTipo[p.type] = (porTipo[p.type] || 0) + (p.qty || 1); });
      return { periodo: k, pacientes: new Set(b.atendimentos.map(a => a.patientRef)).size, atendimentos: b.atendimentos.length, procedimentos: b.procedures.reduce((s, p) => s + (p.qty || 1), 0), procedimentosPorTipo: porTipo, tempoMedioAtendimentoMin: round(avg(d)) };
    });
  }
  const api = { kpis, series, dayOf, weekOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PerfKpi = api;
})(typeof window !== 'undefined' ? window : this);
