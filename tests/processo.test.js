'use strict';
// Processo do paciente (v0.10.0): Terapêutica e Gasometria V5 + histórico.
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
  const P1 = mkp('Doente Um'), P2 = mkp('Doente Dois', { service: 'UCI' });
  const INP = { ph: 7.25, pco2: 30, po2: 80, hco3: 14, be: -10, fio2: 40, na: 140, cl: 108, lac: 4 }, INT = { resumo: 'teste', primario: 'acidose metabólica' };
  console.log('Terapêutica V5');
  await t('só Médico grava; Enfermagem/Lab recusados', () => { fails('enf1', 'pp:rxSave', { patientId: P1.id, items: ['x'] }, 'FORBIDDEN'); fails('lab1', 'pp:rxSave', { patientId: P1.id, items: ['x'] }, 'FORBIDDEN'); });
  await t('guarda formato V5 (meta + itens + avisos), sem itens recusa', () => {
    fails('med1', 'pp:rxSave', { patientId: P1.id, items: [] }, 'VALIDATION');
    const r = ok('med1', 'pp:rxSave', { patientId: P1.id, meta: { diagnostico: 'Sépsis' }, items: ['Noradrenalina 0,1 mcg/kg/min', 'Paracetamol 1 g 8/8h'], alerts: ['aviso A'] });
    assert.strictEqual(r.items.length, 2); assert.strictEqual(r.meta.nome, 'Doente Um'); assert.ok(/^TP-/.test(r.number)); assert.strictEqual(r.origem, 'v5');
  });
  await t('histórico inclui as anteriores (v5 + prescrição estruturada v0.7) e a anulação mantém o registo', () => {
    ok('med1', 'rx:prescribe', { patientId: P1.id, pin: PIN, items: [{ nome: 'Paracetamol', dose: 1, unidadeDose: 'g', via: 'IV', freq: '8/8 h' }] });
    let l = ok('med1', 'pp:rxList', { patientId: P1.id }).rows; assert.ok(l.some(x => x.origem === 'v5') && l.some(x => x.origem === 'estruturada'), JSON.stringify(l.map(x => x.origem)));
    const id = l.find(x => x.origem === 'v5').id; fails('med1', 'pp:rxVoid', { id, reason: 'x' }, 'VALIDATION'); const v = ok('med1', 'pp:rxVoid', { id, reason: 'engano de doente' }); assert.strictEqual(v.status, 'anulada');
    fails('med1', 'pp:rxVoid', { id, reason: 'engano de doente' }, 'CONFLICT'); l = ok('med1', 'pp:rxList', { patientId: P1.id }).rows; assert.ok(l.find(x => x.id === id).status === 'anulada');
    assert.throws(() => S.db.prepare('DELETE FROM pp_terapeutica').run()); assert.throws(() => S.db.prepare("UPDATE pp_terapeutica SET items='[]'").run());
  });
  await t('chefe de outro serviço não vê; chefe do serviço vê', () => { fails('ch2', 'pp:rxList', { patientId: P1.id }, 'FORBIDDEN'); ok('ch1', 'pp:rxList', { patientId: P1.id }); });
  console.log('Gasometria V5');
  await t('grava com pH/pCO2/HCO3 obrigatórios; Lab/Enf/Médico podem; vírgula decimal', () => {
    fails('med1', 'pp:gasSave', { patientId: P1.id, inputs: { ph: 7.3 }, interp: INT }, 'VALIDATION'); fails('ch1', 'pp:gasSave', { patientId: P1.id, inputs: INP, interp: INT }, 'FORBIDDEN');
    const r = ok('enf1', 'pp:gasSave', { patientId: P1.id, sampleType: 'venosa', inputs: Object.assign({}, INP, { ph: '7,25' }), pf: 200, interp: INT }); assert.strictEqual(r.inputs.ph, 7.25); assert.strictEqual(r.sampleType, 'venosa'); ok('lab1', 'pp:gasSave', { patientId: P1.id, inputs: INP, interp: INT });
  });
  await t('histórico junta registos V5 e resultados do i15 (só leitura) e anula com motivo', () => {
    addGas(P1.id, { pH: 7.4, pCO2: 40, pO2: 90, HCO3: 24 }, CLOCK - 3600000);
    const l = ok('med1', 'pp:gasList', { patientId: P1.id }).rows; assert.ok(l.some(x => x.origem === 'v5') && l.some(x => x.origem === 'i15'), JSON.stringify(l.map(x => x.origem)));
    const i = l.find(x => x.origem === 'i15'); assert.strictEqual(i.inputs.ph, 7.4); fails('med1', 'pp:gasVoid', { id: i.id, reason: 'não se pode' }, 'NOT_FOUND');
    const g = l.find(x => x.origem === 'v5'); ok('med1', 'pp:gasVoid', { id: g.id, reason: 'amostra trocada' }); assert.throws(() => S.db.prepare('DELETE FROM pp_gasometria').run());
  });
  await t('contexto do doente (condições registadas) e registo de auditoria só Direcção', () => {
    ok('med1', 'rx:condAdd', { patientId: P1.id, cond: 'asma_dpoc' }); assert.ok(ok('med1', 'pp:ctx', { patientId: P1.id }).conditions.indexOf('asma_dpoc') >= 0);
    fails('med1', 'pp:logs', {}, 'FORBIDDEN'); const lg = ok('d', 'pp:logs', {}).rows; ['terapeutica-guardada', 'terapeutica-anulada', 'gasometria-guardada', 'acesso-recusado'].forEach(a => assert.ok(lg.some(x => x.action === a), a));
    const p = ok('med1', 'sys:perms'); assert.ok(p['pp.rx.w'] && p['pp.gas.w']); assert.ok(!ok('enf1', 'sys:perms')['pp.rx.w']);
  });
  console.log('\n' + pass + ' ok, ' + fail + ' falhas'); if (fail) { console.log('FALHOU: processo'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
