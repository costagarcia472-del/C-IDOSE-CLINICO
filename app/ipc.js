'use strict';
// Roteador IPC: ÚNICO ponto por onde a interface fala com os módulos. A identidade vem SEMPRE da sessão no processo principal
// (nunca do que a interface envia), os canais são uma lista fechada e cada módulo continua a aplicar as suas próprias permissões.
const { tx } = require('./db'); const IMP = require('../adapters/v5-readonly/import-native'); const GI = require('../modules/avaliacao/gas-integration'); const fs = require('fs'); const { PERMS: CP } = require('../modules/clinico/service'); const { V5Reader } = require('../adapters/v5-readonly/v5-reader'); const { syncV5 } = require('../adapters/v5-readonly/sync'); const { patientView } = require('./aval-view'); const X = require('../modules/avaliacao/export');
const AV_RECORD = ['enfermagem', 'medico', 'direcao'], AV_VIEW = ['enfermagem', 'medico', 'direcao', 'chefe_servico'];
// [método, recebe utilizador como 1.º argumento]
const SVC = {
  fin: { listPayers: 0, addPayer: 1, setPrice: 1, currentPrice: 0, listPrices: 1, listUnpriced: 1, settle: 1, reverse: 1, adjust: 1, list: 1, patientAccount: 1, report: 1, exportReport: 1, audit: 1 },
  perf: { listProfessionals: 1, individual: 1, compare: 1, export: 1, audit: 1 },
  gas: { cancelOrder: 1, command: 1, getConfig: 0, setConfig: 1, listOrders: 0, getResult: 0, listResults: 0, pendingLink: 0, linkResult: 1, validate: 1, addManual: 1, correct: 1, commLog: 0, createOrder: 1, testConnection: 1 },
};
const CLIN = ['enfermagem', 'medico', 'direcao', 'chefe_servico'], FARM = ['farmaceutico', 'direcao', 'enfermagem', 'medico', 'chefe_servico'], REL = ['direcao', 'chefe_servico'];
const FINP = { 'fin.view': ['faturacao', 'farmaceutico', 'direcao'], 'fin.settle': ['faturacao', 'direcao'], 'fin.reverse': ['faturacao', 'direcao'], 'fin.prices': ['faturacao', 'direcao'] };
const CPW = { 'pac.w': CP.pacW, 'act.w': CP.actW, 'dev.w': CP.devW, 'stock.w': CP.stockW, 'adm.w': CP.admW, 'type.w': CP.typeW, 'import': ['direcao'] };
const DL_R = ['medico', 'enfermagem', 'chefe_servico', 'direcao'], DL_S = ['medico', 'enfermagem'];
const RX_R = ['medico', 'enfermagem', 'chefe_servico', 'direcao', 'farmaceutico'], RX_P = ['medico'], RX_C = ['medico', 'enfermagem'];
const MICRO_R = ['laboratorio', 'enfermagem', 'medico', 'chefe_servico', 'direcao'], MICRO_REG = ['laboratorio', 'enfermagem', 'direcao'], MICRO_LAB = ['laboratorio', 'direcao'];
const CRRT_R = ['medico', 'enfermagem', 'chefe_servico', 'direcao'], CRRT_W = ['medico', 'enfermagem'];
const PERM_GAS_READ = ['laboratorio', 'enfermagem', 'direcao', 'medico'];
function ser(e) { return { ok: false, error: e && e.message || String(e), code: e && e.code || 'ERROR' }; }
function createRouter(S, opts) {
  opts = opts || {};
  const sync = {}, asyn = {}; const need = (k, u) => { if (!u) { const e = new Error('Sessão não iniciada'); e.code = 'AUTH'; throw e; } return u; };
  // ---- autenticação
  sync['auth:users'] = () => S.auth.listPublic();
  sync['auth:login'] = (k, _u, a) => S.auth.login(k, a.id, a.pin);
  sync['auth:bootstrap'] = (k, _u, a) => { if (S.auth.count() > 0) { const e = new Error('Já existem utilizadores: só a Direcção cria novos'); e.code = 'FORBIDDEN'; throw e; } S.auth.createUser({ id: 'direcao-1', name: a.name, role: 'direcao', label: 'Direcção' }, a.pin); return S.auth.login(k, 'direcao-1', a.pin); };
  sync['auth:logout'] = k => { S.auth.logout(k); return true; };
  sync['auth:me'] = (k, u) => u || null;
  sync['auth:setPin'] = (k, u, a) => { S.auth.setPin(need(k, u), a.id, a.pin); return true; };
  sync['auth:createUser'] = (k, u, a) => { need(k, u); if (u.role !== 'direcao') { const e = new Error('Só a Direcção cria utilizadores'); e.code = 'FORBIDDEN'; throw e; } const nu = Object.assign({}, a.user); if (!nu.professionalId && (nu.role === 'enfermagem' || nu.role === 'medico')) nu.professionalId = nu.id; S.auth.createUser(nu, a.pin); S.clin._audit(u, 'utilizador-criado', 'utilizador', nu.id, { role: nu.role }); return true; };
  sync['auth:audit'] = (k, u) => { need(k, u); if (u.role !== 'direcao') { const e = new Error('Só a Direcção lê a auditoria de acessos'); e.code = 'FORBIDDEN'; throw e; } return S.db.prepare('SELECT * FROM app_audit ORDER BY ts DESC, rowid DESC LIMIT 300').all(); };
  // ---- avaliação clínica (contrato do painel)
  const ctx = () => ({ gasRecords: id => { const d = S.clin.v5Doc(id); return d ? GI.fromV5Doc(d) : []; },
    v5EmFalta: id => { const d = S.clin.v5Doc(id), cl = d && S.v5._clinical(); if (!cl) return []; try { const b = cl.scores(d, 'entrada'); return (b.resultados.apache2 && b.resultados.apache2.emFalta) || []; } catch (e) { return []; } },
    info: id => { const i = S.clin.avalInfo(id); return i ? { id, nome: i.name, cama: i.bed, idade: i.age, idadeTxt: i.ageLabel, servico: i.service, alta: i.status === 'alta' } : null; } });
  sync['aval:estado'] = (k, u) => { need(k, u); return { v5: S.v5.status(), asOf: new Date().toISOString(), driver: S.driver }; };
  sync['aval:meta'] = (k, u) => S.aval.formMeta(need(k, u));
  sync['aval:patients'] = (k, u) => { need(k, u); if (AV_VIEW.indexOf(u.role) < 0) return []; return S.clin.listPatients(u, { status: 'internado' }).map(p => ({ id: p.id, nome: p.name, cama: p.bed })); };
  sync['aval:patient'] = (k, u, a) => tx(S.db, () => { if (!ctx().info(String(a.id))) { const e = new Error('Doente não encontrado'); e.code = 'NOT_FOUND'; throw e; } return patientView(S.aval, need(k, u), String(a.id), ctx()); });
  sync['aval:assessment'] = (k, u, a) => S.aval.assessment(need(k, u), a.uuid);
  sync['aval:record'] = (k, u, a) => tx(S.db, () => S.aval.recordObservations(need(k, u), { patientId: String(a.id), values: a.values, at: a.at, source: 'registo' }));
  sync['aval:acknowledge'] = (k, u, a) => tx(S.db, () => { S.aval.acknowledgeAlert(need(k, u), String(a.id), a.key, a.note); return true; });
  sync['aval:careAction'] = (k, u, a) => tx(S.db, () => { S.aval.recordCareAction(need(k, u), { patientId: String(a.id), assessmentUuid: a.avaliacao, measure: a.medida, decision: a.decisao, reason: a.motivo }); return true; });
  sync['aval:export'] = (k, u, a) => S.aval.exportPatient(need(k, u), String(a.id), a.format);
  sync['aval:importarV5'] = (k, u) => importar(k, u);
  sync['aval:scores'] = (k, u) => { need(k, u); return S.aval.scores(); };
  sync['aval:validar'] = (k, u, a) => tx(S.db, () => S.aval.recordValidation(need(k, u), a));
  sync['aval:reavaliacao'] = (k, u, a) => tx(S.db, () => S.aval.setReassessment(need(k, u), a));
  sync['aval:auditoria'] = (k, u) => S.aval.audit(need(k, u));

  // ---- permissões (para a interface esconder o que o perfil não pode fazer; o servidor aplica sempre as suas)
  const GP = require('../modules/gasometro/service').PERMS;
  sync['sys:perms'] = (k, u) => { need(k, u); const o = {}; Object.keys(GP).forEach(p => { o[p] = GP[p].indexOf(u.role) >= 0; }); Object.keys(FINP).forEach(p => { o[p] = FINP[p].indexOf(u.role) >= 0; }); o['pac.ver'] = true; o['clin.ver'] = CLIN.indexOf(u.role) >= 0; o['farm.ver'] = FARM.indexOf(u.role) >= 0; o['rel.ver'] = REL.indexOf(u.role) >= 0; o['sys.admin'] = u.role === 'direcao'; Object.keys(CPW).forEach(p => { o[p] = CPW[p].indexOf(u.role) >= 0; }); o['crrt.ver'] = CRRT_R.indexOf(u.role) >= 0; o['crrt.w'] = CRRT_W.indexOf(u.role) >= 0; o['micro.ver'] = MICRO_R.indexOf(u.role) >= 0; o['dial.ver'] = DL_R.indexOf(u.role) >= 0; o['dial.save'] = DL_S.indexOf(u.role) >= 0; o['dial.presc'] = u.role === 'medico'; o['rx.ver'] = RX_R.indexOf(u.role) >= 0; o['rx.presc'] = RX_P.indexOf(u.role) >= 0; o['rx.calc'] = RX_C.indexOf(u.role) >= 0; o['micro.reg'] = MICRO_REG.indexOf(u.role) >= 0; o['micro.lab'] = MICRO_LAB.indexOf(u.role) >= 0; return o; };
  const allow = (u, list, msg) => { if (list.indexOf(u.role) < 0) { const e = new Error(msg || 'Sem permissão para esta área'); e.code = 'FORBIDDEN'; throw e; } return u; };
  // ---- configuração e importação do v5 (o v5 NUNCA é alterado)
  const v5cfg = () => { const c = S.v5.cfg || {}; return { ligado: !!c.dbFile, dbFile: c.dbFile || '', dir: c.dir || '', cfgFile: S.cfgFile || null, existe: !!(c.dbFile && fs.existsSync(c.dbFile)) }; };
  sync['v5:cfg'] = (k, u) => { allow(need(k, u), ['direcao'], 'Só a Direcção vê a configuração do v5'); return v5cfg(); };
  sync['v5:cfgSet'] = (k, u, a) => {
    allow(need(k, u), ['direcao'], 'Só a Direcção altera a configuração do v5'); const dbFile = String(a.dbFile || '').trim(), dir = String(a.dir || '').trim(); if (dbFile && !/\.(sqlite3?|db)$/i.test(dbFile)) { const e = new Error('O ficheiro do v5 deve terminar em .sqlite, .sqlite3 ou .db'); e.code = 'VALIDATION'; throw e; }
    if (!S.cfgFile) { const e = new Error('Sem ficheiro de configuração'); e.code = 'ERROR'; throw e; } let cur = {}; try { cur = JSON.parse(fs.readFileSync(S.cfgFile, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw new Error('ceidose.config.json inválido: ' + e.message); }
    cur.v5 = Object.assign({}, cur.v5, { dbFile: dbFile || null, dir: dir || null }); fs.writeFileSync(S.cfgFile, JSON.stringify(cur, null, 2)); Object.assign(S.v5.cfg, { dbFile: dbFile || null, dir: dir || null }); S.v5.cache = null; S.v5.clin = null; S.v5.err = null; S.clin._audit(u, 'config-v5', null, null, { dbFile, dir }); return v5cfg(); };
  asyn['v5:pick'] = async (k, u, a) => { allow(need(k, u), ['direcao']); if (!opts.pickFile) return { cancelado: true, semDialogo: true }; const r = await opts.pickFile(a && a.kind === 'dir' ? 'dir' : 'file'); return r ? { path: r } : { cancelado: true }; };
  sync['v5:test'] = (k, u) => { allow(need(k, u), ['direcao'], 'Só a Direcção testa a ligação ao v5'); const r = IMP.test(S.v5.cfg.dbFile); S.clin._audit(u, 'v5-teste', null, null, { ok: r.ok, motivo: r.motivo || null }); return r; };
  const importar = (k, u) => { allow(need(k, u), ['direcao'], 'Só a Direcção importa do v5');
    if (!S.v5.cfg.dbFile) { const e = new Error('v5 não configurado'); e.code = 'V5_OFF'; throw e; } const t = IMP.test(S.v5.cfg.dbFile); if (!t.ok) { const e = new Error(t.motivo); e.code = 'V5_ERR'; throw e; }
    return tx(S.db, () => { const rep = { nativo: S.clin.importRecords(u, IMP.collect(S.v5.cfg.dbFile, S.v5.cfg.sync)) }; S.v5.cache = null; // histórico clínico para o motor de avaliação
      try { Object.assign(rep, S.v5.importAll(S.aval)); } catch (e) { rep.avaliacaoErro = e.message; }
      try { const rd = new V5Reader(S.v5.cfg.dbFile); try { rep.sincronizacao = syncV5({ reader: rd, perf: S.perf, fin: S.fin, config: S.v5.cfg.sync }); } finally { rd.close(); } } catch (e) { rep.sincronizacaoErro = e.message; } return rep; }); };
  sync['v5:importar'] = (k, u) => importar(k, u);
  // ---- CÉIDOSE como sistema principal (gravável; cada operação é atómica)
  const W = (fn) => (k, u, a) => tx(S.db, () => fn(need(k, u), a || {}));
  sync['pac:list'] = (k, u, a) => S.clin.listPatients(need(k, u), a || {});
  sync['pac:ficha'] = (k, u, a) => S.clin.ficha(need(k, u), String(a.id));
  sync['pac:create'] = W((u, a) => S.clin.createPatient(u, a)); sync['pac:update'] = W((u, a) => S.clin.updatePatient(u, String(a.id), a.patch || {}));
  sync['pac:admit'] = W((u, a) => S.clin.admit(u, a)); sync['pac:transfer'] = W((u, a) => S.clin.transfer(u, String(a.id), a)); sync['pac:discharge'] = W((u, a) => S.clin.discharge(u, String(a.id), a));
  sync['at:list'] = (k, u, a) => ({ rows: S.clin.listActs(need(k, u), a || {}) }); sync['at:types'] = (k, u) => { need(k, u); return S.clin.actTypes(); };
  sync['at:register'] = W((u, a) => S.clin.registerAct(u, a)); sync['at:void'] = W((u, a) => S.clin.voidAct(u, String(a.id), a.reason)); sync['at:addType'] = W((u, a) => S.clin.addActType(u, a));
  sync['nota:list'] = (k, u, a) => ({ rows: S.clin.listNotes(need(k, u), a || {}) }); sync['nota:formats'] = (k, u) => { need(k, u); return S.clin.noteFormats(); }; sync['nota:suggest'] = (k, u, a) => ({ texto: S.clin.noteSuggest(need(k, u), String(a.id)) });
  sync['nota:add'] = W((u, a) => S.clin.addNote(u, a)); sync['nota:void'] = W((u, a) => S.clin.voidNote(u, String(a.id), a.reason));
  // WP: o PIN é verificado FORA da transacção, para que as tentativas falhadas fiquem auditadas mesmo quando a gravação é recusada
  const WP = (roles, fn) => (k, u, a) => { const me = need(k, u); a = a || {}; S.crrt._need(me, roles, 'gravar em UCI > CRRT'); S.crrt.verifyPin(me, a.pin); return tx(S.db, () => fn(me, a)); };
  // UCI > CRRT (v0.5.0): módulo próprio; o PIN do utilizador vai em cada gravação
  sync['crrt:config'] = (k, u) => { need(k, u); return S.crrt.config(); }; sync['crrt:sessions'] = (k, u, a) => ({ rows: S.crrt.listSessions(need(k, u), a || {}) }); sync['crrt:session'] = (k, u, a) => S.crrt.session(need(k, u), String(a.id));
  sync['crrt:create'] = WP(CRRT_W, (u, a) => S.crrt.createSession(u, a)); sync['crrt:close'] = WP(CRRT_W, (u, a) => S.crrt.closeSession(u, String(a.id), a)); sync['crrt:evol'] = WP(CRRT_W, (u, a) => S.crrt.addEvol(u, a)); sync['crrt:voidSession'] = WP(CRRT_R, (u, a) => S.crrt.voidSession(u, String(a.id), a.reason, a.pin)); sync['crrt:voidEvol'] = WP(CRRT_R, (u, a) => S.crrt.voidEvol(u, String(a.id), a.reason, a.pin));
  sync['crrt:balAdd'] = WP(CRRT_W, (u, a) => S.crrt.addBalance(u, a)); sync['crrt:balList'] = (k, u, a) => ({ rows: S.crrt.listBalance(need(k, u), a || {}) }); sync['crrt:balance'] = (k, u, a) => S.crrt.balance(need(k, u), a || {}); sync['crrt:balVoid'] = WP(CRRT_R, (u, a) => S.crrt.voidBalance(u, String(a.id), a.reason, a.pin)); sync['crrt:audit'] = (k, u) => ({ rows: S.crrt.auditLog(need(k, u), 300) });
  sync['sys:hospital'] = (k, u) => { need(k, u); let n = 'Hospital (configurar)'; try { const c = JSON.parse(require('fs').readFileSync(opts.cfgFile, 'utf8')); if (c.hospitalNome) n = String(c.hospitalNome).slice(0, 80); } catch (e) { } return { nome: n }; };
  // Microbiota (v0.6.0)
  // Terapêutica (v0.7.0): calculadora + prescrição; prescrever e anular pedem o PIN do médico (verificado fora da transacção, como no CRRT)
  const WT = (roles, fn) => (k, u, a) => { const me = need(k, u); a = a || {}; S.terap._need(me, roles, 'gravar em Terapêutica'); try { S.crrt.verifyPin(me, a.pin); } catch (e) { S.terap._log(me, 'pin-recusado', null, null, null); throw e; } try { return tx(S.db, () => fn(me, a)); } catch (e) { if (e && (e.code === 'BLOCKED' || e.code === 'JUSTIFY')) S.terap._log(me, e.code === 'BLOCKED' ? 'prescricao-bloqueada' : 'prescricao-sem-justificacao', 'doente', a.patientId, { motivo: e.message }); throw e; } };
  sync['rx:config'] = (k, u) => { need(k, u); return S.terap.config(); }; sync['rx:patients'] = (k, u) => ({ rows: S.terap.patients(need(k, u)) });
  sync['rx:calc'] = (k, u, a) => S.terap.calculate(need(k, u), a || {}); sync['rx:table'] = (k, u, a) => S.terap.table(need(k, u), a || {}); sync['rx:preview'] = (k, u, a) => S.terap.preview(need(k, u), a || {});
  sync['rx:conds'] = (k, u, a) => ({ rows: S.terap.conditions(need(k, u), String(a.patientId)) }); sync['rx:condAdd'] = W((u, a) => S.terap.addCondition(u, a)); sync['rx:condVoid'] = W((u, a) => S.terap.voidCondition(u, String(a.id), a.reason));
  sync['rx:prescribe'] = WT(RX_P, (u, a) => S.terap.prescribe(u, a)); sync['rx:void'] = WT(RX_P, (u, a) => S.terap.void(u, String(a.id), a.reason));
  sync['rx:list'] = (k, u, a) => ({ rows: S.terap.list(need(k, u), a || {}) }); sync['rx:get'] = (k, u, a) => S.terap.get(need(k, u), String(a.id)); sync['rx:pdf'] = (k, u, a) => S.terap.pdf(need(k, u), String(a.id));
  sync['rx:calcSave'] = W((u, a) => S.terap.saveCalc(u, a)); sync['rx:calcs'] = (k, u, a) => ({ rows: S.terap.calcs(need(k, u), String(a.patientId)) }); sync['rx:calcVoid'] = W((u, a) => S.terap.voidCalc(u, String(a.id), a.reason)); sync['rx:logs'] = (k, u) => ({ rows: S.terap.logs(need(k, u), 300) });
  // Calculadora dialítica (v0.8.0): assinar a prescrição e anulá-la pedem o PIN do médico; guardar cálculo não
  const WD = (fn2) => (k, u, a) => { const me = need(k, u); a = a || {}; S.dial._need(me, ['medico'], 'assinar prescrição dialítica'); try { S.crrt.verifyPin(me, a.pin); } catch (e) { S.dial._log(me, 'pin-recusado', null, null, null); throw e; } try { return tx(S.db, () => fn2(me, a)); } catch (e) { if (e && (e.code === 'BLOCKED' || e.code === 'JUSTIFY')) S.dial._log(me, e.code === 'BLOCKED' ? 'prescricao-bloqueada' : 'prescricao-sem-justificacao', 'doente', a.patientId, { motivo: e.message }); throw e; } };
  sync['dl:config'] = (k, u) => { need(k, u); return S.dial.config(); }; sync['dl:patients'] = (k, u) => ({ rows: S.dial.patients(need(k, u)) }); sync['dl:calc'] = (k, u, a) => S.dial.calculate(need(k, u), a || {});
  sync['dl:save'] = W((u, a) => S.dial.save(u, a)); sync['dl:prescribe'] = WD((u, a) => S.dial.prescribe(u, a)); sync['dl:list'] = (k, u, a) => ({ rows: S.dial.list(need(k, u), a || {}) }); sync['dl:get'] = (k, u, a) => S.dial.get(need(k, u), String(a.id)); sync['dl:pdf'] = (k, u, a) => S.dial.pdf(need(k, u), String(a.id)); sync['dl:logs'] = (k, u) => ({ rows: S.dial.logs(need(k, u), 300) });
  sync['dl:void'] = (k, u, a) => { const me = need(k, u); a = a || {}; const x = S.dial._x(String(a.id)); if (x.kind === 'prescricao') { S.dial._need(me, ['medico'], 'anular prescrição dialítica'); try { S.crrt.verifyPin(me, a.pin); } catch (e) { S.dial._log(me, 'pin-recusado', null, null, null); throw e; } } return tx(S.db, () => S.dial.void(me, String(a.id), a.reason)); };
  // ---- Prescrição dialítica guiada (v0.9.0): propor (médico/enfermagem) -> aprovar com PIN (médico) -> sessão e paragens
  const DG_R = ['medico', 'enfermagem', 'chefe_servico', 'direcao'], DG_P = ['medico', 'enfermagem'], DG_L = ['laboratorio', 'enfermagem', 'medico'];
  { const _sp = sync['sys:perms']; sync['sys:perms'] = (k, u) => { const o = _sp(k, u); o['dg.ver'] = DG_R.indexOf(u.role) >= 0; o['dg.propor'] = DG_P.indexOf(u.role) >= 0; o['dg.aprovar'] = u.role === 'medico'; o['dg.lab'] = DG_L.indexOf(u.role) >= 0; o['dg.menu'] = o['dg.ver'] || o['dg.lab']; return o; }; }
  const WG = (what, fn2) => (k, u, a) => { const me = need(k, u); a = a || {}; S.dialg._need(me, ['medico'], what); try { S.crrt.verifyPin(me, a.pin); } catch (e) { S.dialg._log(me, 'pin-recusado', null, null, { accao: what }); throw e; } try { return tx(S.db, () => fn2(me, a)); } catch (e) { if (e && (e.code === 'BLOCKED' || e.code === 'JUSTIFY' || e.code === 'CONFLICT')) S.dialg._log(me, 'aprovacao-recusada', 'prescricao', a.id || null, { motivo: e.message, codigo: e.code }); throw e; } };
  const WB = fn2 => (k, u, a) => { const me = need(k, u); try { return tx(S.db, () => fn2(me, a || {})); } catch (e) { if (e && e.code === 'BLOCKED') S.dialg._log(me, 'proposta-bloqueada-registo', 'doente', (a || {}).patientId || null, { motivo: e.message }); throw e; } };
  sync['dg:config'] = (k, u) => { need(k, u); return S.dialg.config(); }; sync['dg:patients'] = (k, u) => ({ rows: S.dialg.patients(need(k, u)) }); sync['dg:data'] = (k, u, a) => S.dialg.data(need(k, u), String((a || {}).patientId)); sync['dg:calc'] = (k, u, a) => S.dialg.calculate(need(k, u), a || {});
  sync['dg:labAdd'] = W((u, a) => S.dialg.labAdd(u, a)); sync['dg:labs'] = (k, u, a) => ({ rows: S.dialg.labs(need(k, u), String((a || {}).patientId)) }); sync['dg:labVoid'] = W((u, a) => S.dialg.labVoid(u, String(a.id), a.reason));
  sync['dg:propose'] = WB((u, a) => S.dialg.propose(u, a)); sync['dg:approve'] = WG('aprovar prescrição dialítica', (u, a) => S.dialg.approve(u, String(a.id), a)); sync['dg:reject'] = WG('rejeitar proposta dialítica', (u, a) => S.dialg.reject(u, String(a.id), a.reason)); sync['dg:void'] = W((u, a) => S.dialg.void(u, String(a.id), a.reason));
  sync['dg:list'] = (k, u, a) => ({ rows: S.dialg.list(need(k, u), a || {}) }); sync['dg:get'] = (k, u, a) => S.dialg.get(need(k, u), String(a.id)); sync['dg:pdf'] = (k, u, a) => S.dialg.pdf(need(k, u), String(a.id)); sync['dg:logs'] = (k, u) => ({ rows: S.dialg.logs(need(k, u), 300) });
  sync['dg:sStart'] = W((u, a) => S.dialg.sessionStart(u, a)); sync['dg:sStopAdd'] = W((u, a) => S.dialg.stopAdd(u, a)); sync['dg:sStopEnd'] = W((u, a) => S.dialg.stopEnd(u, a)); sync['dg:sStopVoid'] = W((u, a) => S.dialg.stopVoid(u, String(a.id), a.reason)); sync['dg:sEnd'] = W((u, a) => S.dialg.sessionEnd(u, a)); sync['dg:sGet'] = (k, u, a) => S.dialg.session(need(k, u), String(a.id)); sync['dg:sList'] = (k, u, a) => ({ rows: S.dialg.sessions(need(k, u), a || {}) });
  sync['micro:config'] = (k, u) => { need(k, u); return S.micro.config(); }; sync['micro:patients'] = (k, u) => ({ rows: S.micro.patients(need(k, u)) });
  sync['micro:board'] = (k, u) => S.micro.board(need(k, u)); sync['micro:list'] = (k, u, a) => ({ rows: S.micro.list(need(k, u), a || {}) }); sync['micro:get'] = (k, u, a) => S.micro.get(need(k, u), String(a.id)); sync['micro:history'] = (k, u, a) => ({ rows: S.micro.history(need(k, u), String(a.patientId)) });
  sync['micro:register'] = W((u, a) => S.micro.register(u, a)); sync['micro:seed'] = W((u, a) => S.micro.seed(u, String(a.id), a)); sync['micro:extend'] = W((u, a) => S.micro.extend(u, String(a.id), a.hours)); sync['micro:ident'] = W((u, a) => S.micro.addIdent(u, String(a.id), a)); sync['micro:identVoid'] = W((u, a) => S.micro.voidIdent(u, String(a.id), a.reason));
  sync['micro:abg'] = W((u, a) => S.micro.saveAbg(u, String(a.identId), a.rows)); sync['micro:submit'] = W((u, a) => S.micro.submit(u, String(a.id))); sync['micro:reopen'] = W((u, a) => S.micro.reopen(u, String(a.id), a.reason)); sync['micro:validate'] = W((u, a) => S.micro.validate(u, String(a.id))); sync['micro:void'] = W((u, a) => S.micro.void(u, String(a.id), a.reason));
  sync['micro:alerts'] = (k, u, a) => ({ rows: S.micro.alerts(need(k, u), a || {}) }); sync['micro:ack'] = W((u, a) => S.micro.ack(u, String(a.id), a.note)); sync['micro:laudo'] = (k, u, a) => S.micro.laudo(need(k, u), String(a.id)); sync['micro:logs'] = (k, u) => ({ rows: S.micro.logs(need(k, u), 300) });
  sync['int:resumo'] = (k, u) => S.clin.internamento(need(k, u)); sync['dev:add'] = W((u, a) => S.clin.addDevice(u, a)); sync['dev:remove'] = W((u, a) => S.clin.removeDevice(u, String(a.id), a));
  sync['farm:resumo'] = (k, u) => S.clin.farmacia(need(k, u)); sync['farm:addMed'] = W((u, a) => S.clin.addMed(u, a)); sync['farm:move'] = W((u, a) => S.clin.stockMove(u, a));
  sync['farm:administer'] = W((u, a) => S.clin.administer(u, a)); sync['farm:voidAdmin'] = W((u, a) => S.clin.voidAdmin(u, String(a.id), a.reason));
  sync['rel:resumo'] = (k, u, a) => S.clin.resumo(need(k, u), a || {}); sync['clin:audit'] = (k, u) => S.clin.auditLog(need(k, u), 300);
  sync['sys:log'] = (k, u, a) => { if (opts.log) opts.log('renderer', { ok: false, code: 'UI', error: String(a && a.msg || '').slice(0, 500) }); return true; };
  sync['dash:resumo'] = (k, u) => {
    need(k, u); const d = Object.assign({ v5: !!S.v5.cfg.dbFile }, S.clin.dashboard(u));
    if (PERM_GAS_READ.indexOf(u.role) >= 0) { const o = S.gas.listOrders(); d.pendentes = o.filter(x => x.status !== 'concluido' && x.status !== 'cancelado').length; const r = S.gas.listResults({}); d.aguardar = r.filter(x => x.link_status !== 'vinculado' || x.status !== 'validado').length; d.criticos = r.filter(x => x.has_critical && x.status !== 'validado').length; } else { d.pendentes = 0; d.aguardar = 0; d.criticos = 0; }
    return d;
  };
  // ---- gasómetro: estado do equipamento e limites de referência
  sync['gas:device'] = (k, u) => { need(k, u); return S.gas.device; };
  sync['gas:ranges'] = (k, u) => { need(k, u); return S.gas.ranges; };
  asyn['gas:connect'] = async (k, u) => { need(k, u); if (!S.gas.can(u, 'gas.config')) { const e = new Error('Sem permissão: só Direcção e Laboratório'); e.code = 'FORBIDDEN'; throw e; } try { await S.gas.start(); } catch (e) { return { ok: false, error: e.message }; } return { ok: true, device: S.gas.device }; };
  sync['perf:logExport'] = (k, u, a) => { need(k, u); S.perf._log(u, String(a.subject || '*'), 'exportacao', a.fmt); return true; };
  // ---- módulos genéricos (lista fechada de métodos)
  Object.keys(SVC).forEach(name => Object.keys(SVC[name]).forEach(m => {
    const fn = (k, u, a) => { need(k, u); if (name === 'fin' && !SVC.fin[m] && ['faturacao', 'farmaceutico', 'direcao'].indexOf(u.role) < 0) { const e = new Error('Sem permissão: só Facturação, Farmácia e Direcção vêem valores'); e.code = 'FORBIDDEN'; throw e; } if (name === 'gas' && !SVC.gas[m] && PERM_GAS_READ.indexOf(u.role) < 0) { const e = new Error('Sem permissão'); e.code = 'FORBIDDEN'; throw e; } const args = (a && a.args) || [], svc = S[name]; const call = () => svc[m].apply(svc, SVC[name][m] ? [u].concat(args) : args); return name === 'gas' && /^(createOrder|testConnection|cancelOrder|command)$/.test(m) ? call() : tx(S.db, call); };
    (name === 'gas' && /^(createOrder|testConnection|cancelOrder|command)$/.test(m) ? asyn : sync)[name + ':' + m] = fn;
  }));
  sync['pp:ctx'] = (k, u, a) => S.proc.context(need(k, u), String(a.patientId)); sync['pp:rxList'] = (k, u, a) => ({ rows: S.proc.rxList(need(k, u), String(a.patientId)) }); sync['pp:rxSave'] = W((u, a) => S.proc.rxSave(u, a)); sync['pp:rxVoid'] = W((u, a) => S.proc.rxVoid(u, a));
  sync['pp:gasList'] = (k, u, a) => ({ rows: S.proc.gasList(need(k, u), String(a.patientId)) }); sync['pp:gasSave'] = W((u, a) => S.proc.gasSave(u, a)); sync['pp:gasVoid'] = W((u, a) => S.proc.gasVoid(u, a)); sync['pp:logs'] = (k, u, a) => ({ rows: S.proc.logs(need(k, u), a || {}) });
  { const _sp = sync['sys:perms']; sync['sys:perms'] = (k, u) => { const o = _sp(k, u); o['pp.ver'] = ['medico', 'enfermagem', 'chefe_servico', 'direcao', 'farmaceutico', 'laboratorio'].indexOf(u.role) >= 0; o['pp.rx.w'] = u.role === 'medico'; o['pp.gas.w'] = ['medico', 'enfermagem', 'laboratorio'].indexOf(u.role) >= 0; return o; }; }
  ['hc', 'ef'].forEach(k => { sync['pp:' + k + 'List'] = (kk, u, a) => S.reg[k + 'List'](need(kk, u), a); sync['pp:' + k + 'Save'] = W((u, a) => S.reg[k + 'Save'](u, a)); sync['pp:' + k + 'Void'] = W((u, a) => S.reg[k + 'Void'](u, a)); });
  sync['pp:forms'] = (k, u) => { need(k, u); return S.reg.forms(); }; sync['pp:exList'] = (k, u, a) => ({ rows: S.reg.exList(need(k, u), a) });
  ['exPedir', 'exColheita', 'exResultado', 'exAnular', 'bhAdd', 'bhVoid', 'terapMarcar', 'terapMarcaVoid', 'curbSave', 'curbVoid'].forEach(m => { sync['pp:' + m] = W((u, a) => S.reg[m](u, a)); });
  sync['pp:bhDia'] = (k, u, a) => S.reg.bhDia(need(k, u), a); sync['pp:curbList'] = (k, u, a) => ({ rows: S.reg.curbList(need(k, u), a) }); sync['pp:stats'] = (k, u, a) => S.reg.stats(need(k, u), a || {});
  { const _sp2 = sync['sys:perms']; sync['sys:perms'] = (k, u) => { const o = _sp2(k, u), r = u.role; o['pp.hc.w'] = r === 'medico' || r === 'enfermagem'; o['pp.ex.req'] = r === 'medico'; o['pp.ex.col'] = r === 'medico' || r === 'enfermagem'; o['pp.ex.res'] = ['laboratorio', 'medico', 'enfermagem'].indexOf(r) >= 0; o['pp.bh.w'] = r === 'medico' || r === 'enfermagem'; o['pp.curb.w'] = r === 'medico' || r === 'enfermagem'; o['pp.void'] = r === 'medico'; o['pp.stats'] = ['medico', 'chefe_servico', 'direcao'].indexOf(r) >= 0; return o; }; }
  Object.keys(sync).forEach(c => { asyn[c] = asyn[c] || sync[c]; });
  const run = (table, key, channel, args) => { try { const h = table[channel]; if (!h) return { ok: false, error: 'Canal desconhecido', code: 'CHANNEL' }; const r = h(key, /^auth:(login|bootstrap)$/.test(channel) ? null : S.auth.me(key), args || {}); return r && typeof r.then === 'function' ? r.then(d => ({ ok: true, data: d }), ser) : { ok: true, data: r }; } catch (e) { return ser(e); } };
  return { channels: () => Object.keys(asyn), callSync(key, channel, args) { if (!sync[channel]) return { ok: false, error: 'Canal só assíncrono ou desconhecido', code: 'CHANNEL' }; const r = run(sync, key, channel, args); return r; }, call(key, channel, args) { return Promise.resolve(run(asyn, key, channel, args)); } };
}
module.exports = { createRouter, SVC };
