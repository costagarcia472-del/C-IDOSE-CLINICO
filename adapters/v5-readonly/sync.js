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
// Alimenta Desempenho e Financeiro com UM acto do CÉIDOSE (registo nativo). Mesma lógica do v5, idempotente por sourceRef.
function feedAct({ perf, fin, config }, a) {
  const cfg = Object.assign({}, DEFAULTS, config || {}); cfg.categoryMap = Object.assign({}, DEFAULTS.categoryMap, (config || {}).categoryMap);
  const out = { desempenho: null, cobranca: null };
  const role = cfg.categoryMap[a.performer_category];
  if (a.performer_id && role) {
    perf.addProfessional(SYSTEM, { id: a.performer_id, name: a.performer_name || a.performer_id, role, service: a.service || 'Sem serviço' });
    perf.recordAttendance({ sourceRef: a.source_ref, professionalId: a.performer_id, patientId: a.patient_id, service: a.service, startedAt: a.at, endedAt: a.ended_at || null });
    perf.recordProcedure({ sourceRef: a.source_ref, professionalId: a.performer_id, type: a.label, at: a.at, service: a.service }); out.desempenho = 'registado';
  }
  if (fin) out.cobranca = fin.registerCharge({ sourceRef: a.source_ref, patientId: a.patient_id, code: a.code, qty: 1, at: a.at, performedBy: a.performer_name, service: a.service }).status;
  return out;
}
// Anulação de um acto: estorna a cobrança e regista contra-lançamento (-1) no Desempenho. O histórico não se apaga.
function voidAct({ perf, fin }, a, reason) {
  const out = {};
  if (fin) { try { const c = fin.chargeBySource(a.source_ref); if (c) { fin.reverse(SYSTEM, c.uuid, 'Acto anulado: ' + reason); out.estorno = true; } else { fin.dropUnpriced(a.source_ref); out.semCobranca = true; } } catch (e) { out.estornoErro = e.message; } }
  if (perf && a.performer_id) { try { perf.recordProcedure({ sourceRef: a.source_ref + ':anulacao', professionalId: a.performer_id, type: a.label, qty: -1, at: a.at, service: a.service }); out.desempenho = 'contra-lancamento'; } catch (e) { out.desempenhoErro = e.message; } }
  return out;
}
module.exports = { syncV5, patientInfoFrom, feedAct, voidAct, SYSTEM, DEFAULTS };
