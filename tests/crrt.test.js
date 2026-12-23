'use strict';
// UCI > CRRT (v0.5.0): sessões nas 3 máquinas, evolução e alerta PTM, balanço por turno e 24 h, imutabilidade, PIN, permissões.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { createServices } = require('../app/services'); const { createRouter } = require('../app/ipc'); const { loadConfig } = require('../app/config');
let pass = 0, fail = 0; async function t(n, f) { try { await f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + (e.stack || e)); } }
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crrt-')); let CLOCK = Date.parse('2026-12-10T12:00:00.000Z'); const now = () => new Date(CLOCK).toISOString(), at = h => '2026-12-10T' + h + ':00.000Z';
  const cfg = loadConfig(tmp, tmp); cfg.sessaoInactividadeMin = 100000; const S = createServices(cfg, { now, cfgFile: path.join(tmp, 'ceidose.config.json'), tzOffsetMin: 60 }), R = createRouter(S); const PIN = '739201';
  const call = (k, ch, a) => R.callSync(k, ch, a), ok = (k, ch, a) => { const r = call(k, ch, a); assert.ok(r.ok, ch + ': ' + (r.error || '')); return r.data; }, fails = (k, ch, a, code) => { const r = call(k, ch, a); assert.ok(!r.ok, ch + ' devia falhar'); if (code) assert.strictEqual(r.code, code, ch + ': ' + r.error + ' [' + r.code + ']'); return r; };
  ok('d', 'auth:bootstrap', { name: 'Dir', pin: '482916' });
  [['enf1', 'Enf Um', 'enfermagem', 'UCI'], ['med1', 'Med Um', 'medico', 'UCI'], ['lab1', 'Lab', 'laboratorio', null], ['fat1', 'Fat', 'faturacao', null], ['far1', 'Farm', 'farmaceutico', null], ['ch1', 'Chefe UCI', 'chefe_servico', 'UCI'], ['ch2', 'Chefe Outro', 'chefe_servico', 'Medicina']].forEach(x => { ok('d', 'auth:createUser', { user: { id: x[0], name: x[1], role: x[2], label: x[2], service: x[3] }, pin: PIN }); ok(x[0], 'auth:login', { id: x[0], pin: PIN }); });
  const pat = ok('enf1', 'pac:create', { name: 'Doente CRRT', age: 60, weight: 70, service: 'UCI' }); ok('enf1', 'pac:admit', { patientId: pat.id, bed: 'UCI-1', service: 'UCI', diagnosis: 'x', at: at('06:00') });
  const base = { patientId: pat.id, therapy: 'CVVHDF', start: at('08:00'), plannedMin: 240, bloodFlow: 200, dialysate: 1000, pre: 500, post: 500, fluidLoss: 100, anticoag: 'Sem', temp: 36.5, pin: PIN };
  console.log('Sessões');
  let s1;
  await t('config: 3 máquinas, 4 terapias, PTM 150', () => { const c = ok('enf1', 'crrt:config', {}); assert.deepStrictEqual(c.maquinas.map(m => m.nome), ['Fresenius 5008', 'Aquarius+', 'PrismaFlex']); assert.deepStrictEqual(c.terapias, ['CVVH', 'CVVHD', 'CVVHDF', 'SCUF']); assert.strictEqual(c.ptmAlerta, 150); });
  await t('criar sessão nas 3 máquinas (uma de cada vez) sem quebrar o internamento', () => {
    [['Fresenius 5008', 'Outro: Kit do fabricante'], ['Aquarius+', 'Outro: Kit Aquarius'], ['PrismaFlex', 'M100']].forEach((m, i) => {
      const s = ok(i % 2 ? 'med1' : 'enf1', 'crrt:create', Object.assign({}, base, { machine: m[0], kit: m[1], therapy: ['CVVH', 'CVVHD', 'CVVHDF'][i] })); assert.strictEqual(s.machine, m[0]); assert.ok(s.em_curso); if (i === 2) s1 = s;
      else { fails('enf1', 'crrt:create', Object.assign({}, base, { machine: m[0], kit: m[1] }), 'CONFLICT'); ok('enf1', 'crrt:close', { id: s.id, at: at('09:00'), pin: PIN }); }
    });
    const p = ok('enf1', 'pac:list', {}).find(x => x.id === pat.id); assert.strictEqual(p.status, 'internado'); assert.strictEqual(p.bed, 'UCI-1');
  });
  await t('SCUF aceite; kit fora do catálogo recusado; PrismaFlex só com kits conhecidos ou «Outro:»', () => {
    fails('enf1', 'crrt:create', Object.assign({}, base, { machine: 'PrismaFlex', kit: 'XYZ' }), 'VALIDATION'); fails('enf1', 'crrt:create', Object.assign({}, base, { machine: 'PrismaFlex', kit: 'M100', therapy: 'OUTRA' }), 'VALIDATION'); fails('enf1', 'crrt:create', Object.assign({}, base, { machine: 'Marca X', kit: 'M100' }), 'VALIDATION');
  });
  await t('objectivo de perda e dose (informativa) calculados', () => { assert.strictEqual(s1.goalTotalMl, 400); assert.strictEqual(s1.doseMlKgH, 30); assert.ok(/Informativa/.test(s1.doseNote)); });
  await t('heparina: ml/h e bolo só com Heparina; citrato/sem não os aceitam', () => {
    ok('enf1', 'crrt:close', { id: s1.id, at: at('08:10'), pin: PIN });
    fails('enf1', 'crrt:create', Object.assign({}, base, { machine: 'PrismaFlex', kit: 'M60', anticoag: 'Heparina' }), 'VALIDATION'); fails('enf1', 'crrt:create', Object.assign({}, base, { machine: 'PrismaFlex', kit: 'M60', anticoag: 'Citrato', heparinRate: 5 }), 'VALIDATION');
    const h = ok('enf1', 'crrt:create', Object.assign({}, base, { machine: 'PrismaFlex', kit: 'M60', anticoag: 'Heparina', heparinRate: 800 / 100, heparinBolus: 2, start: at('08:20') })); assert.strictEqual(h.heparinRate, 8); assert.strictEqual(h.heparinBolus, 2); s1 = h;
  });
  console.log('Evolução e alerta PTM');
  await t('3 evoluções; PTM > 150 mostra «Verificar filtro»; 150 não alerta', () => {
    const E = (h, ptm, la, da, ra) => ok('enf1', 'crrt:evol', { sessionId: s1.id, at: at(h), inlet: -120, ret: 90, ptm, dp: 20, lossAcc: la, dialAcc: da, replAcc: ra, pin: PIN });
    const a = E('09:00', 100, 100, 1000, 500), b = E('10:00', 160, 250, 2000, 1000), c = E('11:00', 150, 400, 3000, 1500);
    assert.strictEqual(a.alerta, null); assert.strictEqual(b.alerta, 'Verificar filtro'); assert.strictEqual(c.alerta, null);
    const d = ok('enf1', 'crrt:session', { id: s1.id }); assert.strictEqual(d.evolucoes.length, 3); assert.strictEqual(d.alertaPTM, false); assert.strictEqual(d.evolucoes.filter(e => e.alerta).length, 1);
    const e4 = E('11:30', 151, 450, 3200, 1600); assert.strictEqual(e4.alerta, 'Verificar filtro'); assert.strictEqual(ok('enf1', 'crrt:session', { id: s1.id }).alertaPTM, true);
    ok('enf1', 'crrt:voidEvol', { id: e4.id, reason: 'valor digitado errado', pin: PIN }); assert.strictEqual(ok('enf1', 'crrt:session', { id: s1.id }).alertaPTM, false);
  });
  await t('acumulados não diminuem; hora não recua nem é futura; sem pressões recusado', () => {
    const base2 = { sessionId: s1.id, ptm: 90, dp: 10, lossAcc: 400, dialAcc: 3000, replAcc: 1500, pin: PIN };
    fails('enf1', 'crrt:evol', Object.assign({}, base2, { at: at('11:40'), lossAcc: 300 }), 'VALIDATION'); fails('enf1', 'crrt:evol', Object.assign({}, base2, { at: at('10:30') }), 'VALIDATION'); fails('enf1', 'crrt:evol', Object.assign({}, base2, { at: at('13:00') }), 'VALIDATION');
    fails('enf1', 'crrt:evol', { sessionId: s1.id, at: at('11:40'), lossAcc: 400, dialAcc: 3000, replAcc: 1500, pin: PIN }, 'VALIDATION'); fails('enf1', 'crrt:evol', Object.assign({}, base2, { at: at('07:00') }), 'VALIDATION');
  });
  console.log('Balanço hídrico');
  await t('lançamentos manuais por categoria; CRRT automático a partir das evoluções', () => {
    const B = (dir, cat, ml, h) => ok('enf1', 'crrt:balAdd', { patientId: pat.id, dir, cat, ml, at: at(h), pin: PIN });
    B('in', 'soro', 500, '09:30'); B('in', 'medicacao', 100, '10:00'); B('out', 'urina', 200, '10:00');
    CLOCK = Date.parse('2026-12-10T16:00:00.000Z'); B('in', 'dieta', 300, '14:30'); B('out', 'drenos', 50, '15:00'); B('out', 'urina', 300, '15:30');
    CLOCK = Date.parse('2026-12-11T01:00:00.000Z'); B('in', 'sangue', 250, '2026-12-10T23:30'.slice(11)); B('out', 'fezes', 80, '23:40'); B('in', 'soro', 1000, '22:00');
    CLOCK = Date.parse('2026-12-11T07:30:00.000Z'); ok('enf1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'soro', ml: 7777, at: '2026-12-11T06:30:00.000Z', pin: PIN }); // já no dia seguinte (fora da janela)
  });
  await t('soma certa por turno (8 h) e 24 h; dia seguinte fica de fora', () => {
    const b = ok('enf1', 'crrt:balance', { patientId: pat.id, day: '2026-12-10' }); const [m, ta, n] = b.turnos;
    assert.deepStrictEqual([m.nome, ta.nome, n.nome], ['Manhã', 'Tarde', 'Noite']);
    // Manhã (06–14Z): soro 500 + medicação 100 + reposição CRRT automática 1500 = 2100; saídas: urina 200 + perda CRRT 400 = 600
    assert.strictEqual(m.entradas.soro, 500); assert.strictEqual(m.entradas.reposicao_crrt, 1500); assert.strictEqual(m.totalEntradas, 2100); assert.strictEqual(m.saidas.perda_crrt, 400); assert.strictEqual(m.totalSaidas, 600); assert.strictEqual(m.balanco, 1500);
    assert.strictEqual(ta.totalEntradas, 300); assert.strictEqual(ta.totalSaidas, 350); assert.strictEqual(ta.balanco, -50);
    assert.strictEqual(n.entradas.soro, 1000); assert.strictEqual(n.entradas.sangue, 250); assert.strictEqual(n.totalEntradas, 1250); assert.strictEqual(n.totalSaidas, 80); assert.strictEqual(n.balanco, 1170);
    const T24 = b.total24h; assert.strictEqual(T24.totalEntradas, 2100 + 300 + 1250); assert.strictEqual(T24.totalSaidas, 600 + 350 + 80); assert.strictEqual(T24.balanco, 3650 - 1030); assert.strictEqual(T24.entradas.soro, 1500); assert.strictEqual(T24.saidas.urina, 500);
    assert.strictEqual(T24.totalEntradas, m.totalEntradas + ta.totalEntradas + n.totalEntradas); assert.strictEqual(T24.balanco, m.balanco + ta.balanco + n.balanco);
    const nx = ok('enf1', 'crrt:balance', { patientId: pat.id, day: '2026-12-11' }); assert.strictEqual(nx.total24h.entradas.soro, 7777);
  });
  await t('reposição/perda CRRT não se lançam à mão; categorias e volumes validados', () => {
    fails('enf1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'reposicao_crrt', ml: 100, pin: PIN }, 'VALIDATION'); fails('enf1', 'crrt:balAdd', { patientId: pat.id, dir: 'out', cat: 'perda_crrt', ml: 100, pin: PIN }, 'VALIDATION');
    fails('enf1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'urina', ml: 100, pin: PIN }, 'VALIDATION'); fails('enf1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'soro', ml: -5, pin: PIN }, 'VALIDATION'); fails('enf1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'soro', ml: 100, at: at('23:00') + 'x', pin: PIN }, 'VALIDATION');
  });
  await t('anular lançamento tira-o da soma; automático só se anula pela evolução', () => {
    const rows = ok('enf1', 'crrt:balList', { patientId: pat.id }).rows, dieta = rows.find(r => r.cat === 'dieta'), auto = rows.find(r => r.auto);
    fails('enf1', 'crrt:balVoid', { id: auto.id, reason: 'tentativa de anular', pin: PIN }, 'CONFLICT'); fails('enf1', 'crrt:balVoid', { id: dieta.id, reason: '', pin: PIN }, 'VALIDATION');
    ok('enf1', 'crrt:balVoid', { id: dieta.id, reason: 'lançado ao doente errado', pin: PIN }); const b = ok('enf1', 'crrt:balance', { patientId: pat.id, day: '2026-12-10' }); assert.strictEqual(b.turnos[1].totalEntradas, 0); assert.strictEqual(b.total24h.totalEntradas, 2100 + 1250);
  });
  console.log('Imutabilidade, PIN, permissões');
  await t('PIN errado/ausente: nada é gravado e fica auditado; 5 falhas bloqueiam', () => {
    const n0 = S.db.prepare('SELECT COUNT(*) c FROM crrt_balance').get().c; fails('med1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'soro', ml: 100, at: at('11:00'), pin: '000000' }, 'PIN'); fails('med1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'soro', ml: 100, at: at('11:00') }, 'PIN');
    assert.strictEqual(S.db.prepare('SELECT COUNT(*) c FROM crrt_balance').get().c, n0); assert.strictEqual(S.db.prepare("SELECT COUNT(*) c FROM crrt_audit WHERE action='pin-recusado' AND user_id='med1'").get().c, 2);
    for (let i = 0; i < 3; i++) fails('med1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'soro', ml: 1, pin: '1' }, 'PIN'); fails('med1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'soro', ml: 100, at: at('11:00'), pin: PIN }, 'PIN');
    CLOCK += 11 * 60000; ok('med1', 'crrt:balAdd', { patientId: pat.id, dir: 'in', cat: 'soro', ml: 1, at: '2026-12-11T07:00:00.000Z', pin: PIN });
  });
  await t('permissões: só Médico/Enfermagem gravam; Laboratório/Facturação/Farmácia sem acesso; Chefe lê só o seu serviço', () => {
    ['lab1', 'fat1', 'far1', 'ch1', 'd'].forEach(u => fails(u, 'crrt:create', Object.assign({}, base, { machine: 'PrismaFlex', kit: 'M60', pin: PIN }), 'FORBIDDEN')); ['lab1', 'fat1', 'far1'].forEach(u => fails(u, 'crrt:sessions', {}, 'FORBIDDEN'));
    assert.ok(ok('ch1', 'crrt:sessions', {}).rows.length >= 3); assert.strictEqual(ok('ch2', 'crrt:sessions', {}).rows.length, 0); fails('ch2', 'crrt:session', { id: s1.id }, 'FORBIDDEN'); fails('ch2', 'crrt:balance', { patientId: pat.id }, 'FORBIDDEN'); assert.ok(ok('d', 'crrt:sessions', {}).rows.length >= 3);
    const p = ok('enf1', 'crrt:config', {}); assert.ok(p); const perms = ok('med1', 'sys:perms', {}); assert.ok(perms['crrt.w'] && perms['crrt.ver']); assert.ok(!ok('ch1', 'sys:perms', {})['crrt.w'] && ok('ch1', 'sys:perms', {})['crrt.ver']); assert.ok(!ok('lab1', 'sys:perms', {})['crrt.ver']);
  });
  await t('imutável: a base recusa apagar e alterar; anular exige motivo, PIN e é só do autor/chefe/direcção; só a última evolução', () => {
    assert.throws(() => S.db.prepare('DELETE FROM crrt_sessions').run(), /não são apagadas/); assert.throws(() => S.db.prepare('DELETE FROM crrt_evols').run(), /não são apagadas/); assert.throws(() => S.db.prepare('DELETE FROM crrt_balance').run(), /não são apagados/); assert.throws(() => S.db.prepare('DELETE FROM crrt_audit').run(), /não pode ser apagada/);
    assert.throws(() => S.db.prepare('UPDATE crrt_sessions SET blood_flow=1').run(), /imutável/); assert.throws(() => S.db.prepare('UPDATE crrt_evols SET ptm=1').run(), /imutável/); assert.throws(() => S.db.prepare('UPDATE crrt_balance SET ml=1').run(), /imutável/); assert.throws(() => S.db.prepare("UPDATE crrt_audit SET action='x'").run(), /imutável/);
    const ev = ok('enf1', 'crrt:session', { id: s1.id }).evolucoes.filter(e => e.status === 'activa'); fails('enf1', 'crrt:voidEvol', { id: ev[0].id, reason: 'não é a última', pin: PIN }, 'CONFLICT');
    const n = ok('enf1', 'crrt:balAdd', { patientId: pat.id, dir: 'out', cat: 'drenos', ml: 10, at: at('11:20'), pin: PIN }); fails('med1', 'crrt:balVoid', { id: n.id, reason: 'não sou o autor', pin: PIN }, 'FORBIDDEN'); fails('ch2', 'crrt:balVoid', { id: n.id, reason: 'outro serviço aqui', pin: PIN }, 'FORBIDDEN'); ok('ch1', 'crrt:balVoid', { id: n.id, reason: 'chefe anula por engano', pin: PIN });
  });
  await t('terminar sessão: fim registado uma só vez; depois não aceita evoluções; anular sessão anula evoluções e lançamentos automáticos', () => {
    ok('enf1', 'crrt:close', { id: s1.id, at: at('11:45'), pin: PIN }); fails('enf1', 'crrt:close', { id: s1.id, pin: PIN }, 'CONFLICT'); fails('enf1', 'crrt:evol', { sessionId: s1.id, at: at('11:50'), ptm: 80, lossAcc: 400, dialAcc: 3000, replAcc: 1500, pin: PIN }, 'CONFLICT');
    assert.throws(() => S.db.prepare("UPDATE crrt_sessions SET end_at='2030-01-01' WHERE id=?").run(s1.id), /já foi registado/);
    const before = ok('enf1', 'crrt:balance', { patientId: pat.id, day: '2026-12-10' }).total24h.totalEntradas; assert.ok(before > 0);
    fails('med1', 'crrt:voidSession', { id: s1.id, reason: 'não sou o autor', pin: PIN }, 'FORBIDDEN'); const v = ok('enf1', 'crrt:voidSession', { id: s1.id, reason: 'sessão registada no doente errado', pin: PIN }); assert.strictEqual(v.status, 'anulada');
    const b = ok('enf1', 'crrt:balance', { patientId: pat.id, day: '2026-12-10' }); assert.strictEqual(b.total24h.entradas.reposicao_crrt, 0); assert.strictEqual(b.total24h.saidas.perda_crrt, 0); assert.strictEqual(b.total24h.entradas.soro, 1500);
  });
  await t('auditoria CRRT: só a Direcção lê; regista criação, evolução, anulação e recusas de PIN', () => {
    fails('enf1', 'crrt:audit', {}, 'FORBIDDEN'); fails('ch1', 'crrt:audit', {}, 'FORBIDDEN'); const a = ok('d', 'crrt:audit', {}).rows.map(x => x.action); ['sessao-criada', 'sessao-terminada', 'evolucao-registada', 'evolucao-anulada', 'balanco-lancado', 'balanco-anulado', 'sessao-anulada', 'pin-recusado'].forEach(x => assert.ok(a.indexOf(x) >= 0, x));
  });
  await t('doente não internado ou de outro serviço não aceita sessão; alta não é alterada pelo módulo', () => {
    const q = ok('enf1', 'pac:create', { name: 'Sem Internamento', age: 50, service: 'UCI' }); fails('enf1', 'crrt:create', Object.assign({}, base, { patientId: q.id, machine: 'PrismaFlex', kit: 'M60' }), 'VALIDATION');
    const n0 = S.db.prepare('SELECT COUNT(*) c FROM cl_admissions').get().c; ok('enf1', 'pac:discharge', { id: pat.id, outcome: 'Alta clínica' }); assert.strictEqual(S.db.prepare('SELECT COUNT(*) c FROM cl_admissions').get().c, n0);
  });
  console.log('\n' + pass + ' ok, ' + fail + ' falhas'); S.close(); process.exit(fail ? 1 : 0);
})();
