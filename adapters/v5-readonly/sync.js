'use strict';
// Sincroniza (v5 -> Desempenho e Financeiro). Escreve SÓ nas bases do CÉIDOSE Windows, nunca no v5.
// Idempotente: correr várias vezes não duplica (sourceRef = v5:<tipo>:<id>).
const SYSTEM = { id: 'adaptador-v5', role: 'direcao', name: 'Adaptador v5' };
const DEFAULTS = {
  // categoria v5 -> função no Desempenho. Categorias sem correspondência são ignoradas e listadas no relatório.
  categoryMap: { medico: 'medico', enfermeiro: 'enfermeiro' },
  // tipo de procedimento v5 -> código de preço no Financeiro (se faltar, usa-se o próprio typeId em maiúsculas)
  codeMap: { hemodialise: 'HD' },
  // só entram procedimentos concluídos
  onlyStatus: ['realizado'],
};

function patientInfoFrom(reader) { let cache = null; return id => { if (!cache) cache = reader.patients(); const p = cache[id]; return p ? { id: p.id, name: p.name, admittedAt: p.admittedAt, dischargedAt: p.dischargedAt } : null; }; }

function syncV5({ reader, perf, fin, config }) {
  const cfg = Object.assign({}, DEFAULTS, config || {}); cfg.categoryMap = Object.assign({}, DEFAULTS.categoryMap, (config || {}).categoryMap); cfg.codeMap = Object.assign({}, DEFAULTS.codeMap, (config || {}).codeMap);
  const rep = { profissionais: 0, ignoradosCategoria: [], atendimentos: { criado: 0, duplicado: 0 }, procedimentos: { criado: 0, duplicado: 0 }, cobrancas: { criado: 0, duplicado: 0, 'sem-preco': 0 }, ignoradosEstado: 0, semExecutante: 0, anuladosNoV5: [] };
  const known = {};
  reader.users().forEach(u => {
    const role = cfg.categoryMap[u.category]; if (!role) { rep.ignoradosCategoria.push(u.id + ':' + u.category); return; }
    if (!u.service) return; // sem serviço definido (ex.: acesso a todos) não dá para atribuir
    perf.addProfessional(SYSTEM, { id: u.id, name: u.name, role, service: u.service, userRole: u.role }); known[u.id] = true; rep.profissionais++;
  });
  reader.events().forEach(e => {
    if (e.voided) { rep.anuladosNoV5.push(e.ref); return; }
    if (cfg.onlyStatus && e.status && cfg.onlyStatus.indexOf(e.status) < 0) { rep.ignoradosEstado++; return; }
    if (!e.performerId) { rep.semExecutante++; return; }
    if (!known[e.performerId]) { // executante que já não é conta activa/com serviço: usa-se o registo guardado no próprio procedimento
      const role = cfg.categoryMap[e.performerCategory]; if (!role) { rep.semExecutante++; return; }
      perf.addProfessional(SYSTEM, { id: e.performerId, name: e.performerName || e.performerId, role, service: e.service }); known[e.performerId] = true; rep.profissionais++;
    }
    const a = perf.recordAttendance({ sourceRef: e.ref, professionalId: e.performerId, patientId: e.patientId, service: e.service, startedAt: e.at, endedAt: e.endAt || null });
    rep.atendimentos[a]++;
    rep.procedimentos[perf.recordProcedure({ sourceRef: e.ref, professionalId: e.performerId, type: e.typeLabel || e.typeId, at: e.at, service: e.service })]++;
    if (fin) { const r = fin.registerCharge({ sourceRef: e.ref, patientId: e.patientId, code: cfg.codeMap[e.typeId] || String(e.typeId).toUpperCase(), qty: 1, at: e.at, performedBy: e.performerName, service: e.service }); rep.cobrancas[r.status] = (rep.cobrancas[r.status] || 0) + 1; }
  });
  return rep;
}
module.exports = { syncV5, patientInfoFrom, SYSTEM, DEFAULTS };
