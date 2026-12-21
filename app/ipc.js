'use strict';
// Roteador IPC: ÚNICO ponto por onde a interface fala com os módulos. A identidade vem SEMPRE da sessão no processo principal
// (nunca do que a interface envia), os canais são uma lista fechada e cada módulo continua a aplicar as suas próprias permissões.
const { tx } = require('./db'); const { patientView } = require('./aval-view'); const X = require('../modules/avaliacao/export');
const AV_RECORD = ['enfermagem', 'medico', 'direcao'], AV_VIEW = ['enfermagem', 'medico', 'direcao', 'chefe_servico'];
// [método, recebe utilizador como 1.º argumento]
const SVC = {
  fin: { listPayers: 0, addPayer: 1, setPrice: 1, currentPrice: 0, listPrices: 1, listUnpriced: 1, settle: 1, reverse: 1, adjust: 1, list: 1, patientAccount: 1, report: 1, exportReport: 1, audit: 1 },
  perf: { listProfessionals: 1, individual: 1, compare: 1, export: 1, audit: 1 },
  gas: { getConfig: 0, setConfig: 1, listOrders: 0, getResult: 0, listResults: 0, pendingLink: 0, linkResult: 1, validate: 1, addManual: 1, correct: 1, commLog: 0, createOrder: 1, testConnection: 1 },
};
const PERM_GAS_READ = ['laboratorio', 'enfermagem', 'direcao', 'medico'];
function ser(e) { return { ok: false, error: e && e.message || String(e), code: e && e.code || 'ERROR' }; }
function createRouter(S) {
  const sync = {}, asyn = {}; const need = (k, u) => { if (!u) { const e = new Error('Sessão não iniciada'); e.code = 'AUTH'; throw e; } return u; };
  // ---- autenticação
  sync['auth:users'] = () => S.auth.listPublic();
  sync['auth:login'] = (k, _u, a) => S.auth.login(k, a.id, a.pin);
  sync['auth:bootstrap'] = (k, _u, a) => { if (S.auth.count() > 0) { const e = new Error('Já existem utilizadores: só a Direcção cria novos'); e.code = 'FORBIDDEN'; throw e; } S.auth.createUser({ id: 'direcao-1', name: a.name, role: 'direcao', label: 'Direcção' }, a.pin); return S.auth.login(k, 'direcao-1', a.pin); };
  sync['auth:logout'] = k => { S.auth.logout(k); return true; };
  sync['auth:me'] = (k, u) => u || null;
  sync['auth:setPin'] = (k, u, a) => { S.auth.setPin(need(k, u), a.id, a.pin); return true; };
  sync['auth:createUser'] = (k, u, a) => { need(k, u); if (u.role !== 'direcao') { const e = new Error('Só a Direcção cria utilizadores'); e.code = 'FORBIDDEN'; throw e; } S.auth.createUser(a.user, a.pin); return true; };
  sync['auth:audit'] = (k, u) => { need(k, u); if (u.role !== 'direcao') { const e = new Error('Só a Direcção lê a auditoria de acessos'); e.code = 'FORBIDDEN'; throw e; } return S.db.prepare('SELECT * FROM app_audit ORDER BY ts DESC, rowid DESC LIMIT 300').all(); };
  // ---- avaliação clínica (contrato do painel)
  const ctx = () => ({ gasRecords: id => S.v5.gasRecords(id), v5EmFalta: id => S.v5.v5EmFalta(id), info: id => S.v5.infoOf(id) });
  sync['aval:estado'] = (k, u) => { need(k, u); return { v5: S.v5.status(), asOf: new Date().toISOString(), driver: S.driver }; };
  sync['aval:meta'] = (k, u) => S.aval.formMeta(need(k, u));
  sync['aval:patients'] = (k, u) => { need(k, u); if (AV_VIEW.indexOf(u.role) < 0) return []; return S.v5.list().filter(p => u.role !== 'chefe_servico' || (u.service && p.servico === u.service)).map(p => ({ id: p.id, nome: p.nome, cama: p.cama })); };
  sync['aval:patient'] = (k, u, a) => tx(S.db, () => { if (!ctx().info(String(a.id))) { const e = new Error('Doente não encontrado'); e.code = 'NOT_FOUND'; throw e; } return patientView(S.aval, need(k, u), String(a.id), ctx()); });
  sync['aval:assessment'] = (k, u, a) => S.aval.assessment(need(k, u), a.uuid);
  sync['aval:record'] = (k, u, a) => tx(S.db, () => S.aval.recordObservations(need(k, u), { patientId: String(a.id), values: a.values, at: a.at, source: 'registo' }));
  sync['aval:acknowledge'] = (k, u, a) => tx(S.db, () => { S.aval.acknowledgeAlert(need(k, u), String(a.id), a.key, a.note); return true; });
  sync['aval:careAction'] = (k, u, a) => tx(S.db, () => { S.aval.recordCareAction(need(k, u), { patientId: String(a.id), assessmentUuid: a.avaliacao, measure: a.medida, decision: a.decisao, reason: a.motivo }); return true; });
  sync['aval:export'] = (k, u, a) => S.aval.exportPatient(need(k, u), String(a.id), a.format);
  sync['aval:importarV5'] = (k, u) => { need(k, u); if (AV_RECORD.indexOf(u.role) < 0) { const e = new Error('Sem permissão: importar do v5'); e.code = 'FORBIDDEN'; throw e; } return tx(S.db, () => S.v5.importAll(S.aval)); };
  sync['aval:scores'] = (k, u) => { need(k, u); return S.aval.scores(); };
  sync['aval:validar'] = (k, u, a) => tx(S.db, () => S.aval.recordValidation(need(k, u), a));
  sync['aval:reavaliacao'] = (k, u, a) => tx(S.db, () => S.aval.setReassessment(need(k, u), a));
  sync['aval:auditoria'] = (k, u) => S.aval.audit(need(k, u));
  // ---- módulos genéricos (lista fechada de métodos)
  Object.keys(SVC).forEach(name => Object.keys(SVC[name]).forEach(m => {
    const fn = (k, u, a) => { need(k, u); if (name === 'fin' && !SVC.fin[m] && ['faturacao', 'farmaceutico', 'direcao'].indexOf(u.role) < 0) { const e = new Error('Sem permissão: só Facturação, Farmácia e Direcção vêem valores'); e.code = 'FORBIDDEN'; throw e; } if (name === 'gas' && !SVC.gas[m] && PERM_GAS_READ.indexOf(u.role) < 0) { const e = new Error('Sem permissão'); e.code = 'FORBIDDEN'; throw e; } const args = (a && a.args) || [], svc = S[name]; const call = () => svc[m].apply(svc, SVC[name][m] ? [u].concat(args) : args); return name === 'gas' && /^(createOrder|testConnection)$/.test(m) ? call() : tx(S.db, call); };
    (name === 'gas' && /^(createOrder|testConnection)$/.test(m) ? asyn : sync)[name + ':' + m] = fn;
  }));
  Object.keys(sync).forEach(c => { asyn[c] = asyn[c] || sync[c]; });
  const run = (table, key, channel, args) => { try { const h = table[channel]; if (!h) return { ok: false, error: 'Canal desconhecido', code: 'CHANNEL' }; const r = h(key, /^auth:(login|bootstrap)$/.test(channel) ? null : S.auth.me(key), args || {}); return r && typeof r.then === 'function' ? r.then(d => ({ ok: true, data: d }), ser) : { ok: true, data: r }; } catch (e) { return ser(e); } };
  return { channels: () => Object.keys(asyn), callSync(key, channel, args) { if (!sync[channel]) return { ok: false, error: 'Canal só assíncrono ou desconhecido', code: 'CHANNEL' }; const r = run(sync, key, channel, args); return r; }, call(key, channel, args) { return Promise.resolve(run(asyn, key, channel, args)); } };
}
module.exports = { createRouter, SVC };
