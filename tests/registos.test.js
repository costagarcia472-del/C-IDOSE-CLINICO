'use strict';
// Registos do processo (v0.11.0): História, Exame Físico, Exames, Balanço hídrico, CURB-65, Estatísticas.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { createServices } = require('../app/services'); const { createRouter } = require('../app/ipc'); const { loadConfig } = require('../app/config');
let pass = 0, fail = 0; async function t(n, f) { try { await f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + (e.stack || e)); } }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-')); let CLOCK = Date.parse('2026-12-20T08:00:00.000Z'); const now = () => new Date(CLOCK).toISOString();
  const cfg = loadConfig(tmp, tmp); cfg.sessaoInactividadeMin = 100000; const S = createServices(cfg, { now, cfgFile: path.join(tmp, 'c.json') }), R = createRouter(S); const PIN = '739201';
  const call = (k, ch, a) => R.callSync(k, ch, a), ok = (k, ch, a) => { const r = call(k, ch, a); assert.ok(r.ok, ch + ': ' + (r.error || '')); return r.data; }, fails = (k, ch, a, code) => { const r = call(k, ch, a); assert.ok(!r.ok, ch + ' devia falhar'); if (code) assert.strictEqual(r.code, code, ch + ': ' + r.error + ' [' + r.code + ']'); return r; };
  ok('d', 'auth:bootstrap', { name: 'Dir', pin: '482916' });
  [['enf1', 'Enf Um', 'enfermagem', 'UCI'], ['med1', 'Med Um', 'medico', 'UCI'], ['lab1', 'Lab', 'laboratorio', null], ['ch1', 'Chefe UCI', 'chefe_servico', 'UCI'], ['ch2', 'Chefe Med', 'chefe_servico', 'Medicina']].forEach(x => { ok('d', 'auth:createUser', { user: { id: x[0], name: x[1], role: x[2], label: x[2], service: x[3] }, pin: PIN }); ok(x[0], 'auth:login', { id: x[0], pin: PIN }); });
  const mkp = (name, o) => { const p = ok('enf1', 'pac:create', Object.assign({ name, age: 60, sex: 'M', weight: 70, service: 'UCI' }, o || {})); ok('enf1', 'pac:admit', { patientId: p.id, bed: 'D' + Math.random().toString(36).slice(2, 5), service: 'UCI', diagnosis: 'IRA', at: '2026-12-01T05:00:00.000Z' }); return p; };
  const addObs = (pid, param, num, at) => S.db.prepare("INSERT INTO av_observations(uuid,patient_id,param,value,num,at,recorded_at,recorded_by,recorded_role,source) VALUES(?,?,?,?,?,?,?,?,?,?)").run(crypto.randomUUID(), pid, param, String(num), num, iso(at), iso(at), 'enf1', 'enfermagem', 'manual');
  const iso = ms => new Date(ms).toISOString();
  const gasN = { n: 0 }, addGas = (pid, par, at, o) => { o = o || {}; const pj = {}; Object.keys(par).forEach(k => { pj[k] = { value: par[k] }; }); S.db.prepare("INSERT INTO gas_results(uuid,patient_id,link_status,source,status,collected_at,received_at,params_json,created_by,message_control_id) VALUES(?,?,?,?,?,?,?,?,?,?)").run(crypto.randomUUID(), pid, o.link || 'vinculado', 'teste', o.status || 'validado', iso(at), iso(at), JSON.stringify(pj), 'u', 'm' + (++gasN.n)); };
  const A = mkp('Adulto Um'), K = mkp('Crianca Um', { age: 8, weight: 25 }), N = mkp('Sem Idade'); S.db.prepare('UPDATE cl_patients SET age=NULL, birth_date=NULL WHERE id=?').run(N.id);
  const today = new Date(CLOCK); const dia = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  console.log('História Clínica e Exame Físico');
  await t('formulários vêm de config (adulto/pediátrico)', () => { const f = ok('med1', 'pp:forms', {}); assert.ok(f.formularios.historia.peds.some(s => s.t === 'História perinatal')); assert.ok(!f.formularios.historia.adult.some(s => s.t === 'História perinatal')); assert.ok(f.exames.categorias.length >= 8); assert.strictEqual(f.limiarMl, 50); });
  await t('grava História (versão nova a cada gravação), lista, valida campos e tipo pela idade', () => {
    fails('lab1', 'pp:hcSave', { patientId: A.id, dados: { motivoInternamento: 'x' } }, 'FORBIDDEN'); fails('med1', 'pp:hcSave', { patientId: A.id, dados: {} }, 'VALIDATION'); fails('med1', 'pp:hcSave', { patientId: A.id, dados: { inventado: 'x' } }, 'VALIDATION');
    fails('med1', 'pp:hcSave', { patientId: A.id, tipo: 'peds', dados: { motivoInternamento: 'x' } }, 'VALIDATION'); fails('med1', 'pp:hcSave', { patientId: N.id, dados: { motivoInternamento: 'x' } }, 'VALIDATION');
    ok('med1', 'pp:hcSave', { patientId: N.id, tipo: 'adult', dados: { motivoInternamento: 'x' } });
    const r = ok('med1', 'pp:hcSave', { patientId: A.id, dados: { motivoInternamento: 'Dispneia', antecedentes: ['HTA', 'DRC'], habitosTaba: '2' } }); assert.strictEqual(r.tipo, 'adult'); fails('med1', 'pp:hcSave', { patientId: A.id, dados: { antecedentes: ['Prematuridade'] } }, 'VALIDATION');
    ok('enf1', 'pp:hcSave', { patientId: A.id, dados: { motivoInternamento: 'Dispneia grave' } }); const l = ok('med1', 'pp:hcList', { patientId: A.id }); assert.strictEqual(l.rows.length, 2); assert.strictEqual(l.rows[0].dados.motivoInternamento, 'Dispneia grave'); assert.strictEqual(l.tipoAuto, 'adult');
    const k = ok('med1', 'pp:hcSave', { patientId: K.id, dados: { igSemanas: 38, apgar5: 9, tipoParto: 'cesariana' } }); assert.strictEqual(k.tipo, 'peds'); fails('med1', 'pp:hcSave', { patientId: K.id, dados: { igSemanas: 99 } }, 'VALIDATION');
    assert.throws(() => S.db.prepare('DELETE FROM pp_historia').run()); assert.throws(() => S.db.prepare("UPDATE pp_historia SET dados='{}'").run());
    fails('enf1', 'pp:hcVoid', { id: l.rows[0].id, reason: 'engano de doente' }, 'FORBIDDEN'); ok('med1', 'pp:hcVoid', { id: l.rows[0].id, reason: 'engano de doente' }); fails('med1', 'pp:hcVoid', { id: l.rows[0].id, reason: 'engano de doente' }, 'CONFLICT');
  });
  await t('Exame Físico: números validados, pediátrico tem PC', () => {
    fails('med1', 'pp:efSave', { patientId: A.id, dados: { fc: 'abc' } }, 'VALIDATION'); fails('med1', 'pp:efSave', { patientId: A.id, dados: { pc: 40 } }, 'VALIDATION'); fails('med1', 'pp:efSave', { patientId: A.id, dados: { spo2: 140 } }, 'VALIDATION');
    const e = ok('enf1', 'pp:efSave', { patientId: A.id, dados: { fc: '88', temp: '37,2', edema: '2', aspectoGeral: 'BEG — Bom estado geral' } }); assert.strictEqual(e.dados.temp, 37.2); ok('med1', 'pp:efSave', { patientId: K.id, dados: { pc: 50 } });
    assert.strictEqual(ok('ch1', 'pp:efList', { patientId: A.id }).rows.length, 1);
  });
  console.log('Exames');
  await t('só Médico pede; categorias/exames validados; colheita, resultado e anulação', () => {
    fails('enf1', 'pp:exPedir', { patientId: A.id, categoria: 'Sangue — Hematologia', exames: ['Hemoglobina'] }, 'FORBIDDEN'); fails('med1', 'pp:exPedir', { patientId: A.id, categoria: 'Nada', exames: ['x'] }, 'VALIDATION'); fails('med1', 'pp:exPedir', { patientId: A.id, categoria: 'Sangue — Hematologia', exames: ['Raio X do tórax'] }, 'VALIDATION');
    const r = ok('med1', 'pp:exPedir', { patientId: A.id, categoria: 'Sangue — Hematologia', exames: ['Hemoglobina', 'Plaquetas'], prioridade: 'urgente', indicacao: 'anemia?' }); assert.strictEqual(r.length, 2); const rx = ok('med1', 'pp:exPedir', { patientId: A.id, categoria: 'Imaginologia — Raio X', exames: ['Raio X do tórax'], outro: 'Raio X do joelho' }); assert.strictEqual(rx.length, 2);
    fails('lab1', 'pp:exResultado', { id: r[0].id, resultado: '  ' }, 'VALIDATION'); fails('med1', 'pp:exColheita', { id: 'x' }, 'NOT_FOUND'); fails('lab1', 'pp:exColheita', { id: r[0].id }, 'FORBIDDEN'); ok('enf1', 'pp:exColheita', { id: r[0].id }); fails('enf1', 'pp:exColheita', { id: r[0].id }, 'CONFLICT');
    const x = ok('lab1', 'pp:exResultado', { id: r[0].id, resultado: 'Hb 9,1 g/dL' }); assert.strictEqual(x.estado, 'resultado'); fails('lab1', 'pp:exResultado', { id: r[0].id, resultado: 'outro' }, 'CONFLICT'); fails('enf1', 'pp:exAnular', { id: r[1].id, reason: 'pedido duplicado' }, 'FORBIDDEN');
    ok('med1', 'pp:exAnular', { id: r[1].id, reason: 'pedido duplicado' }); fails('lab1', 'pp:exResultado', { id: r[1].id, resultado: 'x' }, 'CONFLICT'); const l = ok('lab1', 'pp:exList', { patientId: A.id }).rows; assert.strictEqual(l.length, 4); assert.throws(() => S.db.prepare('DELETE FROM pp_exames').run());
  });
  console.log('Balanço hídrico');
  await t('terapêutica do dia, marca > 50 ml entra no balanço; <= 50 ml não', () => {
    ok('med1', 'pp:rxSave', { patientId: A.id, items: ['NaCl 0,9 % 500 ml EV 8/8 h', 'Furosemida 20 mg EV'] }); const d0 = ok('enf1', 'pp:bhDia', { patientId: A.id, dia });
    assert.strictEqual(d0.terapeutica.length, 1); assert.strictEqual(d0.terapeutica[0].itens.length, 2); assert.strictEqual(d0.totais.balancoMl, 0); const rid = d0.terapeutica[0].rxId;
    fails('lab1', 'pp:terapMarcar', { patientId: A.id, rxId: rid, idx: 0, volumeMl: 500 }, 'FORBIDDEN'); fails('enf1', 'pp:terapMarcar', { patientId: A.id, rxId: rid, idx: 0, volumeMl: 0 }, 'VALIDATION'); fails('enf1', 'pp:terapMarcar', { patientId: A.id, rxId: rid, idx: 9, volumeMl: 500 }, 'VALIDATION');
    const m1 = ok('enf1', 'pp:terapMarcar', { patientId: A.id, rxId: rid, idx: 0, volumeMl: 500 }); assert.ok(m1.noBalanco); const m2 = ok('enf1', 'pp:terapMarcar', { patientId: A.id, rxId: rid, idx: 1, volumeMl: 50 }); assert.ok(!m2.noBalanco); const m3 = ok('enf1', 'pp:terapMarcar', { patientId: A.id, rxId: rid, idx: 1, volumeMl: '50,5' }); assert.ok(m3.noBalanco);
    let d = ok('enf1', 'pp:bhDia', { patientId: A.id, dia }); assert.strictEqual(d.totais.entradaMl, 550.5); assert.strictEqual(d.lancamentos.filter(x => x.origem === 'terapeutica').length, 2); assert.strictEqual(d.marcas.length, 3);
    ok('enf1', 'pp:bhAdd', { patientId: A.id, sentido: 'saida', categoria: 'Diurese', volumeMl: 300 }); ok('enf1', 'pp:bhAdd', { patientId: A.id, sentido: 'entrada', categoria: 'Via oral', volumeMl: 200 }); fails('enf1', 'pp:bhAdd', { patientId: A.id, sentido: 'saida', categoria: 'Diurese', volumeMl: -5 }, 'VALIDATION');
    d = ok('enf1', 'pp:bhDia', { patientId: A.id, dia }); assert.strictEqual(d.totais.entradaMl, 750.5); assert.strictEqual(d.totais.saidaMl, 300); assert.strictEqual(d.totais.balancoMl, 450.5);
    const lt = d.lancamentos.find(x => x.origem === 'terapeutica'); fails('enf1', 'pp:bhVoid', { id: lt.id, reason: 'engano de volume' }, 'CONFLICT');
    ok('enf1', 'pp:terapMarcaVoid', { id: m1.id, reason: 'saco não administrado' }); d = ok('enf1', 'pp:bhDia', { patientId: A.id, dia }); assert.strictEqual(d.totais.entradaMl, 250.5); const man = d.lancamentos.find(x => x.origem === 'manual' && x.sentido === 'saida'); ok('enf1', 'pp:bhVoid', { id: man.id, reason: 'volume errado' });
    d = ok('enf1', 'pp:bhDia', { patientId: A.id, dia }); assert.strictEqual(d.totais.saidaMl, 0); assert.throws(() => S.db.prepare('DELETE FROM pp_bh').run()); assert.throws(() => S.db.prepare('UPDATE pp_bh SET volume_ml=1').run()); fails('enf1', 'pp:bhDia', { patientId: A.id, dia: 'ontem' }, 'VALIDATION');
  });
  console.log('CURB-65');
  await t('exige todos os critérios, calcula, só adultos, anulação só Médico', () => {
    fails('enf1', 'pp:curbSave', { patientId: A.id, ureia: 8, fr: 32, tas: 85, tad: 50 }, 'VALIDATION'); fails('enf1', 'pp:curbSave', { patientId: K.id, confusao: false, ureia: 5, fr: 20, tas: 100, tad: 60 }, 'VALIDATION'); fails('enf1', 'pp:curbSave', { patientId: N.id, confusao: false, ureia: 5, fr: 20, tas: 100, tad: 60 }, 'VALIDATION');
    fails('lab1', 'pp:curbSave', { patientId: A.id, confusao: true, ureia: 8, fr: 32, tas: 85, tad: 50 }, 'FORBIDDEN'); const r = ok('enf1', 'pp:curbSave', { patientId: A.id, confusao: true, ureia: '8,2', fr: 32, tas: 85, tad: 50 }); assert.strictEqual(r.total, 4); assert.strictEqual(r.risco.nivel, 'muito-alto'); assert.ok(r.criterios.ureia && r.criterios.ta && !r.criterios.idade65);
    const r0 = ok('med1', 'pp:curbSave', { patientId: A.id, confusao: false, ureia: 7, fr: 29, tas: 90, tad: 61 }); assert.strictEqual(r0.total, 0); const l = ok('med1', 'pp:curbList', { patientId: A.id }).rows; assert.strictEqual(l.length, 2); fails('enf1', 'pp:curbVoid', { id: r.id, reason: 'registo errado' }, 'FORBIDDEN'); ok('med1', 'pp:curbVoid', { id: r.id, reason: 'registo errado' });
  });
  console.log('Estatísticas');
  await t('KPIs reais por perfil; chefe só do seu serviço; enfermagem recusada', () => {
    fails('enf1', 'pp:stats', {}, 'FORBIDDEN'); const s = ok('d', 'pp:stats', {}); assert.strictEqual(s.total, 3); assert.strictEqual(s.adultos, 1); assert.strictEqual(s.pediatricos, 1); assert.strictEqual(s.idadeNaoRegistada, 1); assert.strictEqual(s.scores.curb65.n, 1); assert.strictEqual(s.scores.curb65.media, 0); assert.ok(Array.isArray(s.doentes) && s.doentes.length === 3);
    ok('d', 'pac:discharge', { id: A.id, outcome: 'Óbito' }); const s2 = ok('ch1', 'pp:stats', {}); assert.ok(s2.total <= 3 && s2.obitos === 1 && s2.mortalidadePct === 100); assert.strictEqual(ok('ch2', 'pp:stats', {}).total, 0);
    const lg = ok('d', 'pp:logs', {}).rows; ['historia-gravada', 'exame-fisico-gravado', 'exames-pedidos', 'terapeutica-marcada', 'bh-lancamento', 'curb65-registado', 'consulta-estatisticas'].forEach(a => assert.ok(lg.some(x => x.action === a), a));
    const p = ok('med1', 'sys:perms'); assert.ok(p['pp.ex.req'] && p['pp.stats'] && !ok('enf1', 'sys:perms')['pp.ex.req']);
  });
  console.log('\n' + pass + ' ok, ' + fail + ' falhas'); if (fail) { console.log('FALHOU: registos'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
