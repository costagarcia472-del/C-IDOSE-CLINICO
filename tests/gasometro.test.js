'use strict';
// Testes do módulo gasómetro. Sem dependências: usa node:sqlite (Node >=22.5) como base em memória.
// No app Windows (Node 16) a mesma camada corre sobre better-sqlite3, com a mesma API.
const assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
const hl7 = require('../modules/gasometro/hl7');
const astm = require('../modules/gasometro/astm');
const { Simulator } = require('../modules/gasometro/simulator');
const { GasService } = require('../modules/gasometro/service');
const { testTcp } = require('../modules/gasometro/link');

let pass = 0, fail = 0; const failures = [];
async function t(name, fn) { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; failures.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.stack || e)); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 3000)) { if (await fn()) return true; await sleep(15); } return false; }

const PATIENTS = { '100': { id: '100', name: 'Doente Ficticio A' }, '200': { id: '200', name: 'Doente Ficticio B' } };
const resolver = id => PATIENTS[String(id)] || null;
const U = { enf: { id: 'u-enf', role: 'enfermagem' }, med: { id: 'u-med', role: 'medico' }, lab: { id: 'u-lab', role: 'laboratorio' }, dir: { id: 'u-dir', role: 'direcao' }, farm: { id: 'u-farm', role: 'farmaceutico' } };

async function rig(proto, mode, extra) {
  proto = proto || 'hl7'; mode = mode || 'client';
  const simMode = mode === 'client' ? 'server' : 'client';
  const sim = new Simulator({ protocol: proto, mode: simMode, port: 0, ackTimeoutMs: 400, retries: 0 });
  let svc;
  if (mode === 'client') {
    const port = await sim.start();
    svc = new GasService(Object.assign({ db: new DatabaseSync(':memory:'), patientResolver: resolver, config: { protocol: proto, mode: 'client', host: '127.0.0.1', port, ackTimeoutMs: 300, retries: 3, reconnectMs: 100, pollStatusMs: 60000 } }, extra));
    await svc.start();
  } else {
    svc = new GasService(Object.assign({ db: new DatabaseSync(':memory:'), patientResolver: resolver, config: { protocol: proto, mode: 'server', host: '127.0.0.1', port: 0, ackTimeoutMs: 300, retries: 3, pollStatusMs: 60000 } }, extra));
    const port = await svc.start();
    sim.o.port = port; await sim.start();
  }
  assert(await until(() => svc.link.connected && sim.link.connected), 'ligação não estabelecida');
  return { sim, svc, close() { sim.stop(); svc.stop(); } };
}

(async () => {
  console.log('HL7 / ASTM (codec)');
  await t('HL7: resultado ida e volta com escape de | ^ &', () => {
    const b = hl7.buildResult({ patientId: 'P|1', patientName: 'A^B&C', sampleId: 'S1', observations: [{ code: 'pH', value: '7.21', unit: '', refRange: '7.35-7.45', flag: 'L' }] });
    const r = hl7.parseResult(hl7.parse(b.text));
    assert.strictEqual(r.patientId, 'P|1'); assert.strictEqual(r.patientName, 'A^B&C'); assert.strictEqual(r.observations[0].value, '7.21');
  });
  await t('HL7: MLLP em pedaços e duas mensagens coladas', () => {
    const out = []; const d = new hl7.MllpDecoder(x => out.push(x));
    const a = hl7.frame('MSH|^~\\&|A|B|C|D|20260101||ACK|1|P|2.3.1\rMSA|AA|1\r'), b = hl7.frame('MSH|^~\\&|A|B|C|D|20260101||ACK|2|P|2.3.1\rMSA|AA|2\r');
    const all = Buffer.concat([a, b]); for (let i = 0; i < all.length; i += 7) d.push(all.slice(i, i + 7));
    assert.strictEqual(out.length, 2);
  });
  await t('HL7: mensagem sem MSH é rejeitada', () => assert.throws(() => hl7.parse('PID|1||x')));
  await t('ASTM: quadros com checksum e decodificação', () => {
    const recs = astm.buildResult({ patientId: '100', patientName: 'X', sampleId: 'S7', resultAt: '2026-11-22T10:00:00Z', observations: [{ code: 'pH', value: '7.4', unit: '', refRange: '', flag: '' }, { code: 'K', value: '4.1', unit: 'mmol/L' }] });
    const got = []; const d = new astm.AstmDecoder(e => { if (e.frame != null) { assert(e.ok); got.push(...e.frame.split('\r').filter(Boolean)); } });
    astm.encodeRecords(recs).forEach(f => d.push(f));
    const r = astm.parseRecords(got); assert.strictEqual(r.sampleId, 'S7'); assert.strictEqual(r.observations.length, 2); assert.strictEqual(r.patientId, '100');
  });
  await t('ASTM: checksum errado é detectado', () => {
    const f = Buffer.from(astm.frame(1, 'H|\\^&')); f[f.length - 3] = f[f.length - 3] === 0x30 ? 0x31 : 0x30;
    let ok = null; new astm.AstmDecoder(e => { ok = e.ok; }).push(f); assert.strictEqual(ok, false);
  });

  console.log('HL7 via TCP: ordem, resultado, vinculação');
  let R = await rig('hl7', 'client');
  await t('ordem enviada ao simulador, com ACK, fica "enviado" e o simulador vê o doente', async () => {
    const o = await R.svc.createOrder(U.med, { patientId: '100' });
    assert.strictEqual(o.status, 'enviado'); assert(/^G\d{12}$/.test(o.sample_id));
    const so = R.sim.orders.get(o.uuid); assert(so); assert.strictEqual(so.patient.id, '100'); assert.strictEqual(so.sampleId, o.sample_id);
  });
  await t('resultado do simulador é gravado, vinculado pelo ID da amostra e conclui a ordem', async () => {
    const o = R.svc.listOrders('enviado')[0];
    await R.sim.sendResult(R.sim.sampleResult(R.sim.orders.get(o.uuid)));
    assert(await until(() => R.svc.listResults().length === 1));
    const r = R.svc.listResults()[0];
    assert.strictEqual(r.link_status, 'vinculado'); assert.strictEqual(r.patient_id, '100'); assert.strictEqual(r.source, 'Automático EDAN i15');
    assert.strictEqual(r.params.pH.value, '7.31'); assert.strictEqual(r.params.pH.class, 'fora'); assert.strictEqual(r.params.Na.class, 'normal');
    assert(r.raw_message.includes('ORU^R01')); assert.strictEqual(R.svc.getOrder(o.uuid).status, 'concluido');
  });
  await t('resultado crítico dispara evento e é marcado', async () => {
    let ev = 0; R.svc.on('critical', () => ev++);
    const o = await R.svc.createOrder(U.enf, { patientId: '200' });
    await R.sim.sendResult(R.sim.sampleResult(R.sim.orders.get(o.uuid), 'critico'));
    assert(await until(() => ev === 1)); const r = R.svc.listResults()[0];
    assert.strictEqual(r.has_critical, 1); assert.strictEqual(r.params.pH.class, 'critico'); assert.strictEqual(r.params.K.class, 'critico');
  });
  await t('mensagem repetida (mesmo controlo) não duplica e recebe ACK', async () => {
    const before = R.svc.listResults({ includeSuperseded: true }).length;
    await R.sim.link.send(hl7.buildResult(R.sim.lastResult, { controlId: R.sim.lastResult._ctl }));
    assert.strictEqual(R.svc.listResults({ includeSuperseded: true }).length, before);
  });
  await t('doente desconhecido vai para a fila de vinculação; vinculação manual e validação', async () => {
    await R.sim.sendResult(R.sim.sampleResult({ uuid: 'x', sampleId: 'DESCONHECIDA', patient: { id: '999', name: 'Ninguem' } }));
    assert(await until(() => R.svc.pendingLink().length === 1));
    const p = R.svc.pendingLink()[0]; assert.strictEqual(p.patient_id, null);
    assert.throws(() => R.svc.validate(U.lab, p.uuid), /Vincule/);
    assert.throws(() => R.svc.linkResult(U.lab, p.uuid, '555'), /não encontrado/);
    R.svc.linkResult(U.enf, p.uuid, '100'); assert.strictEqual(R.svc.getResult(p.uuid).link_status, 'vinculado');
    R.svc.validate(U.lab, p.uuid); assert.strictEqual(R.svc.getResult(p.uuid).status, 'validado');
  });
  await t('resultado validado: base de dados recusa apagar e alterar', async () => {
    const v = R.svc.listResults({ status: 'validado' })[0];
    assert.throws(() => R.svc.db.prepare('DELETE FROM gas_results WHERE uuid=?').run(v.uuid), /não podem ser apagados/);
    assert.throws(() => R.svc.db.prepare("UPDATE gas_results SET params_json='{}' WHERE uuid=?").run(v.uuid), /imutáveis/);
    assert.throws(() => R.svc.db.prepare("UPDATE gas_results SET status='recebido' WHERE uuid=?").run(v.uuid), /validado/);
    assert.throws(() => R.svc.db.prepare('DELETE FROM gas_comm_log').run(), /não pode ser apagado/);
    assert.throws(() => R.svc.db.prepare('DELETE FROM gas_audit').run(), /não pode ser apagada/);
  });
  await t('correcção cria novo registo, mantém o original e exige motivo', async () => {
    const v = R.svc.listResults({ status: 'validado' })[0];
    assert.throws(() => R.svc.correct(U.lab, v.uuid, { pH: '7.30' }, ''), /motivo/);
    const n = R.svc.correct(U.lab, v.uuid, { pH: '7.30' }, 'Erro de transcrição');
    assert.strictEqual(n.supersedes_uuid, v.uuid); assert.strictEqual(n.source, 'Manual'); assert.strictEqual(n.params.pH.value, '7.30'); assert.strictEqual(n.patient_id, v.patient_id);
    const old = R.svc.getResult(v.uuid); assert.strictEqual(old.superseded_by, n.uuid); assert.strictEqual(old.params.pH.value, v.params.pH.value);
    assert.throws(() => R.svc.correct(U.lab, v.uuid, { pH: '7.1' }, 'x'), /já corrigido/);
    assert(!R.svc.listResults().some(r => r.uuid === v.uuid));
  });
  await t('entrada manual marcada como "Manual" e valida números', () => {
    const r = R.svc.addManual(U.enf, { patientId: '100', params: { pH: '7.38', pCO2: '41', Na: '' } });
    const g = R.svc.getResult(r.uuid); assert.strictEqual(g.source, 'Manual'); assert(g.params.pH && !g.params.Na);
    assert.throws(() => R.svc.addManual(U.enf, { patientId: '100', params: { pH: 'abc' } }), /inválido/);
    assert.throws(() => R.svc.addManual(U.enf, { patientId: '100', params: {} }), /pelo menos/);
  });
  await t('parâmetros desconhecidos do equipamento ficam em extras (nada se perde)', async () => {
    const res = R.sim.sampleResult({ uuid: 'y', sampleId: 'EXTRA1', patient: { id: '100', name: 'x' } }); res.observations.push({ code: 'XYZ', name: 'XYZ', value: '1.5', unit: 'u' });
    await R.sim.sendResult(res); assert(await until(() => R.svc.listResults().some(r => r.sample_id === 'EXTRA1')));
    const r = R.svc.listResults().find(x => x.sample_id === 'EXTRA1'); assert.strictEqual(r.extras[0].code, 'XYZ');
  });

  console.log('Estado, comandos, worklist, permissões');
  await t('estado do equipamento: verde, depois amarelo em calibração e volta a verde', async () => {
    let d = await R.svc.refreshStatus(); assert.strictEqual(d.level, 'verde');
    const r = await R.svc.command(U.lab, 'CALIB'); assert(r.ok);
    d = await R.svc.refreshStatus(); assert.strictEqual(d.level, 'amarelo'); assert(/calibra/i.test(d.message));
    assert(await until(async () => (await R.svc.refreshStatus()).level === 'verde'));
  });
  await t('estado vermelho para erro e sem reagente, com mensagem clara', async () => {
    R.sim.setState('sem-reagente'); let d = await R.svc.refreshStatus(); assert.strictEqual(d.level, 'vermelho'); assert(/reagente/i.test(d.message));
    R.sim.setState('erro'); d = await R.svc.refreshStatus(); assert.strictEqual(d.level, 'vermelho'); R.sim.setState('pronto');
  });
  await t('PING, STATUS, QC e CANCEL ficam no log de comunicação', async () => {
    for (const c of ['PING', 'STATUS', 'QC']) assert((await R.svc.command(U.enf, c)).ok, c);
    const o = await R.svc.createOrder(U.enf, { patientId: '100' }); await R.svc.cancelOrder(U.enf, o.uuid);
    assert.strictEqual(R.svc.getOrder(o.uuid).status, 'cancelado'); assert(!R.sim.orders.has(o.uuid));
    const cmds = R.svc.commLog(100).map(x => x.command); ['PING', 'STATUS', 'QC', 'CANCELAR_ORDEM', 'ORDEM'].forEach(c => assert(cmds.includes(c), c));
    assert(R.svc.commLog(1)[0].user_id);
  });
  await t('RESEND: reenvio do mesmo resultado não duplica', async () => {
    await R.sim.sendResult(R.sim.sampleResult({ uuid: 'z', sampleId: 'RS1', patient: { id: '100', name: 'x' } }));
    assert(await until(() => R.svc.listResults().some(r => r.sample_id === 'RS1')));
    const n = R.svc.listResults({ includeSuperseded: true }).length;
    assert((await R.svc.command(U.lab, 'RESEND', 'RS1')).ok); await sleep(150);
    assert.strictEqual(R.svc.listResults({ includeSuperseded: true }).length, n);
  });
  await t('worklist: o equipamento pede e recebe só as ordens pendentes/enviadas', async () => {
    const wl = await R.sim.requestWorklist();
    const pend = R.svc.db.prepare("SELECT COUNT(*) c FROM gas_orders WHERE status IN ('pendente','enviado','falha-comunicacao')").get().c;
    assert.strictEqual(wl.length, pend); assert(wl.every(x => x.sampleId && x.patient.id));
  });
  await t('permissões: médico não envia comandos; farmacêutico nada; enfermeiro não configura', async () => {
    await assert.rejects(R.svc.command(U.med, 'PING'), /Sem permissão/);
    await assert.rejects(R.svc.createOrder(U.farm, { patientId: '100' }), /Sem permissão/);
    assert.throws(() => R.svc.setConfig(U.enf, { port: 7000 }), /Sem permissão/);
    assert.throws(() => R.svc.addManual(U.farm, { patientId: '100', params: { pH: '7.4' } }), /Sem permissão/);
    assert.throws(() => R.svc.validate(U.enf, R.svc.listResults()[0].uuid), /Sem permissão/);
  });
  await t('configuração valida IP/porta e regista auditoria', () => {
    assert.throws(() => R.svc.setConfig(U.dir, { port: 70000 }), /Porta/); assert.throws(() => R.svc.setConfig(U.dir, { host: 'a b;c' }), /inválido/);
    R.svc.setConfig(U.dir, { pollStatusMs: 20000 }); assert.strictEqual(R.svc.getConfig().pollStatusMs, 20000);
    assert(R.svc.db.prepare("SELECT COUNT(*) c FROM gas_audit WHERE action='config'").get().c >= 1);
  });
  await t('Testar Conexão: acessível e inacessível', async () => {
    const ok = await R.svc.testConnection(U.lab); assert(ok.ok, ok.message);
    const bad = await testTcp('127.0.0.1', 1, 1000); assert.strictEqual(bad.ok, false);
  });
  R.close();

  console.log('ACK, repetições e falhas');
  R = await rig('hl7', 'client');
  await t('2 ACK perdidos: 3.ª tentativa funciona e fica registada', async () => {
    R.sim.dropAcks = 2; const o = await R.svc.createOrder(U.enf, { patientId: '100' });
    assert.strictEqual(o.status, 'enviado'); assert.strictEqual(R.svc.commLog(1)[0].attempts, 3);
  });
  await t('sem resposta: 1+3 tentativas, "falha-comunicacao", alerta, sem bloquear', async () => {
    let alert = 0; R.svc.on('comm-fail', () => alert++);
    R.sim.dropAcks = 99; const t0 = Date.now(); const o = await R.svc.createOrder(U.enf, { patientId: '200' });
    assert.strictEqual(o.status, 'falha-comunicacao'); assert.strictEqual(alert, 1); assert.strictEqual(R.svc.commLog(1)[0].attempts, 4); assert(Date.now() - t0 < 3000);
    R.sim.dropAcks = 0; await R.svc.flushPendingOrders(); assert.strictEqual(R.svc.getOrder(o.uuid).status, 'enviado');
  });
  await t('NACK do equipamento: ordem não fica "enviada" e o erro é registado', async () => {
    R.sim.nackNext = true; const o = await R.svc.createOrder(U.enf, { patientId: '100' });
    assert.notStrictEqual(o.status, 'enviado'); assert(/NACK/.test(R.svc.commLog(1)[0].error));
  });
  await t('CEIDOSE continua a funcionar com o equipamento desligado; ordens ficam em fila e seguem ao reconectar', async () => {
    R.sim.stop(); assert(await until(() => !R.svc.link.connected));
    assert.strictEqual(R.svc.device.level, 'vermelho');
    const o = await R.svc.createOrder(U.enf, { patientId: '100' }); assert.strictEqual(o.status, 'pendente');
    const m = R.svc.addManual(U.enf, { patientId: '100', params: { pH: '7.40' } }); assert(m.uuid);
    const port = R.svc.cfg.port; const sim2 = new Simulator({ protocol: 'hl7', mode: 'server', port, ackTimeoutMs: 400, retries: 0 }); R.sim = sim2; await sim2.start();
    assert(await until(() => R.svc.getOrder(o.uuid).status === 'enviado', 5000), 'fila não foi enviada ao reconectar');
  });
  R.close();

  console.log('Modo servidor (equipamento liga ao CEIDOSE) e ASTM');
  R = await rig('hl7', 'server');
  await t('HL7 modo servidor: ordem e resultado nos dois sentidos', async () => {
    const o = await R.svc.createOrder(U.lab, { patientId: '100' }); assert.strictEqual(o.status, 'enviado');
    await R.sim.sendResult(R.sim.sampleResult(R.sim.orders.get(o.uuid)));
    assert(await until(() => R.svc.listResults().length === 1)); assert.strictEqual(R.svc.listResults()[0].patient_id, '100');
  });
  R.close();
  R = await rig('astm', 'client');
  await t('ASTM: ordem enviada e resultado recebido e vinculado', async () => {
    const o = await R.svc.createOrder(U.enf, { patientId: '200' }); assert.strictEqual(o.status, 'enviado');
    assert(await until(() => R.sim.orders.size === 1)); const so = [...R.sim.orders.values()][0]; assert.strictEqual(so.sampleId, o.sample_id);
    await R.sim.sendResult(R.sim.sampleResult({ uuid: o.uuid, sampleId: o.sample_id, patient: { id: '200', name: 'x' } }));
    assert(await until(() => R.svc.listResults().length === 1)); const r = R.svc.listResults()[0];
    assert.strictEqual(r.patient_id, '200'); assert.strictEqual(r.params.pH.value, '7.31');
  });
  await t('ASTM: comandos de controlo recusados com mensagem clara', async () => { await assert.rejects(R.svc.command(U.lab, 'CALIB'), /ASTM/); });
  R.close();

  console.log('Perfil em ficheiro separado');
  await t('perfil: ficheiro em falta usa o genérico e regista o aviso', () => {
    const profile = require('../modules/gasometro/profile'); const pr = profile.load('/nao/existe.json');
    assert(pr.error && pr.hl7.commandSegment === 'ZCM'); profile.load();
  });
  await t('perfil: mudar segmento/tipo de comando no ficheiro funciona sem tocar no código', async () => {
    const fs = require('fs'), os = require('os'), path = require('path'), profile = require('../modules/gasometro/profile');
    const j = JSON.parse(fs.readFileSync(profile.DEFAULT_PATH, 'utf8')); j.hl7.commandSegment = 'ZXX'; j.hl7.commandType = 'EQU^U02';
    const f = path.join(os.tmpdir(), 'perfil-teste-' + process.pid + '.json'); fs.writeFileSync(f, JSON.stringify(j)); profile.load(f);
    const R2 = await rig('hl7', 'client');
    try { assert((await R2.svc.command(U.lab, 'PING')).ok); assert(R2.svc.commLog(1)[0].request.includes('ZXX|PING') && R2.svc.commLog(1)[0].request.includes('EQU^U02')); } finally { R2.close(); profile.load(); fs.unlinkSync(f); }
  });

  console.log('\n' + pass + ' passaram, ' + fail + ' falharam');
  process.exit(fail ? 1 : 0);
})();
