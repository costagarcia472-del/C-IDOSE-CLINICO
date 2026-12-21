'use strict';
// Núcleo do motor: junta observações, valida (intervalo, frescura, coerência), pontua só com dados válidos e aplicáveis.
// Regra de ouro: dado em falta/desactualizado/inconsistente NUNCA é substituído por valor normal nem por zero.
const crypto = require('crypto');
const { PARAMS, normalize } = require('./params');
const ENGINE = 'avaliacao-1.0';
const ms = s => new Date(s).getTime();

function gather(getObs, patientId, params, asOf, cfg) {
  const out = { values: {}, missing: [], stale: [], invalid: [], conflicts: [], warnings: [] }; const now = ms(asOf);
  const maxAge = p => (cfg.maxAgeMin && cfg.maxAgeMin[PARAMS[p].group]) || 60;
  params.forEach(p => {
    const rows = getObs(patientId, p); const fut = rows.filter(r => ms(r.at) > now + (cfg.futuroToleranciaMin || 5) * 60000); const ok = rows.filter(r => ms(r.at) <= now + (cfg.futuroToleranciaMin || 5) * 60000);
    if (fut.length) out.warnings.push(PARAMS[p].label + ': ' + fut.length + ' registo(s) com data/hora no futuro ignorado(s).');
    if (!ok.length) { out.missing.push(p); return; }
    const latest = ok[0], same = ok.filter(r => r.at === latest.at), vals = Array.from(new Set(same.map(r => r.value)));
    if (vals.length > 1) { out.conflicts.push({ param: p, valores: vals, ts: latest.at, reason: PARAMS[p].label + ': valores diferentes registados no mesmo instante (' + vals.join(' / ') + ')' }); return; }
    const n = normalize(p, latest.value); if (!n.ok) { out.invalid.push({ param: p, reason: n.reason }); return; }
    const age = (now - ms(latest.at)) / 60000;
    if (age > maxAge(p)) { out.stale.push({ param: p, valor: n.value, ts: latest.at, idadeMin: Math.round(age), limiteMin: maxAge(p), fonte: latest.source }); return; }
    out.values[p] = { v: n.value, num: n.num, bool: p === 'o2' ? n.value === 'true' : undefined, ts: latest.at, source: latest.source, obs: latest.uuid };
  });
  return out;
}
// coerência entre parâmetros (só quando ambos estão presentes e válidos)
function coherence(g) {
  const v = g.values; if (v.sbp && v.dbp && v.sbp.num <= v.dbp.num) { g.invalid.push({ param: 'sbp', reason: 'TA sistólica (' + v.sbp.num + ') não é superior à diastólica (' + v.dbp.num + '): verifique a introdução.' }); delete v.sbp; }
}
function spanWarning(g, cfg) { const ts = Object.keys(g.values).map(k => ms(g.values[k].ts)); if (ts.length < 2) return null; const span = (Math.max.apply(null, ts) - Math.min.apply(null, ts)) / 60000; return span > (cfg.maxDispersaoMin || 30) ? 'Parâmetros de momentos diferentes (' + Math.round(span) + ' min entre o mais antigo e o mais recente): considere repetir a observação.' : null; }
const hash = o => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex');

// def: definição do score; ctx: {age, scale2}; opts: {asOf, cfg, validation, mode}
function evaluate(def, getObs, patientId, ctx, opts) {
  const base = { score: def.id, versao: def.version, nome: def.name, populacao: def.population, referencia: def.reference, criterios: def.criteria || null, motor: ENGINE, asOf: opts.asOf, doente: patientId };
  const ap = def.applies(ctx); if (!ap.ok) return Object.assign(base, { status: 'nao-aplicavel', motivo: ap.reason, total: null });
  if (opts.mode !== 'validacao' && !opts.validation) return Object.assign(base, { status: 'nao-validado', motivo: 'Este score ainda não tem validação clínica documentada para uso real (' + def.id + ' ' + def.version + '). Registe a validação (Direcção) ou use o modo de validação.', total: null });
  const params = def.params(ctx), g = gather(getObs, patientId, params.concat(def.optionalParams || []), opts.asOf, opts.cfg);
  // parâmetros opcionais em falta não contam como "em falta"
  // parâmetros opcionais (só para coerência/contexto) nunca bloqueiam nem contam como "em falta"
  const opt = def.optionalParams || []; g.missing = g.missing.filter(p => opt.indexOf(p) < 0); g.stale = g.stale.filter(x => opt.indexOf(x.param) < 0); g.invalid = g.invalid.filter(x => opt.indexOf(x.param) < 0); g.conflicts = g.conflicts.filter(x => opt.indexOf(x.param) < 0);
  coherence(g);
  if (def.notNeeded) { const nn = def.notNeeded(g.values, ctx) || []; g.missing = g.missing.filter(p => nn.indexOf(p) < 0); g.stale = g.stale.filter(x => nn.indexOf(x.param) < 0); g.invalid = g.invalid.filter(x => nn.indexOf(x.param) < 0); g.conflicts = g.conflicts.filter(x => nn.indexOf(x.param) < 0); }
  const w = (ap.warnings || []).concat(g.warnings); const sp = spanWarning(g, opts.cfg); if (sp) w.push(sp);
  const res = Object.assign(base, { aplicabilidade: ap, validado: !!opts.validation, validacao: opts.validation ? { uuid: opts.validation.uuid, por: opts.validation.validator_name, em: opts.validation.validated_at, documento: opts.validation.document_ref } : null, rotulo: opts.validation ? null : 'NÃO VALIDADO CLINICAMENTE — apenas teste',
    emFalta: g.missing.filter(p => params.indexOf(p) >= 0).map(p => ({ param: p, nome: PARAMS[p].label })), desatualizados: g.stale, invalidos: g.invalid, conflitos: g.conflicts, avisos: w });
  const blocked = g.invalid.length || g.conflicts.length ? 'inconsistente' : g.stale.length ? 'desatualizado' : res.emFalta.length ? 'incompleto' : null;
  const inputs = Object.keys(g.values).sort().map(p => ({ param: p, valor: g.values[p].v, ts: g.values[p].ts, fonte: g.values[p].source, obs: g.values[p].obs }));
  res.entradas = inputs;
  const used = {}; Object.keys(g.values).forEach(p => { used[p] = Object.assign({}, g.values[p]); });
  if (blocked) {
    res.status = blocked; res.total = null;
    if (def.partialOk && Object.keys(used).length) { const c = def.compute(used, ctx); res.parcial = { aviso: 'Pontuação PARCIAL: não é o score. Faltam/estão inválidos parâmetros.', pontosConhecidos: c.total, componentes: c.comps, parametrosCom3: c.threes }; if (c.threes.length) res.sinalIsolado = 'Parâmetro(s) com pontuação 3 (' + c.threes.join(', ') + '): sinal de alerta mesmo com score incompleto (critério RCP: um 3 isolado).'; }
    else if (!def.partialOk && Object.keys(used).length) { const c = def.compute(used, ctx); res.parcial = { aviso: 'Componentes registados (sem soma).', componentes: c.comps }; }
    return res;
  }
  const c = def.compute(used, ctx); res.componentes = c.comps; res.avisos = res.avisos.concat(c.warns || []);
  if (def.usesScale2) res.escalaSpO2 = c.scale;
  if (c.componentes) res.textoComponentes = c.componentes; if (c.derived !== undefined) { res.escalaGlasgow = c.scale; res.escalaDeduzidaDaIdade = c.derived; }
  if (c.total == null) { res.status = 'incompleto'; res.total = null; res.motivo = c.motivoSemTotal; return res; }
  res.status = 'completo'; res.total = c.total; res.risco = def.risk(c.total, c.threes && c.threes.length > 0, ctx); if (c.threes) res.parametrosCom3 = c.threes;
  res.inputsHash = hash({ s: def.id, v: def.version, sc: c.scale, in: inputs, total: c.total }); return res;
}
module.exports = { evaluate, gather, hash, ENGINE };
