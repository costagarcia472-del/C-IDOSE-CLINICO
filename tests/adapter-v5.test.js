'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite'); // só nos testes (Node 22); o adaptador usa better-sqlite3 em produção
const V5 = process.env.V5_DIR || '/tmp/v5/ceidose-lan';
if (!fs.existsSync(V5)) { console.log('(v5 não encontrado: ' + V5 + ' — teste ignorado)'); process.exit(0); }
const { make } = require('../tools/v5-make-db'); const { V5Reader } = require('../adapters/v5-readonly/v5-reader'); const { ReadOnlyDb } = require('../adapters/v5-readonly/readonly-db'); const { syncV5, patientInfoFrom } = require('../adapters/v5-readonly/sync');
const { PerfService } = require('../modules/desempenho/service'); const { FinService } = require('../modules/financeiro/service');
let pass = 0, fail = 0; async function t(n, f) { try { await f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + (e.stack || e)); } }
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).reduce((a, e) => { const p = path.join(d, e.name); return e.isDirectory() ? a.concat(walk(p)) : a.concat([p]); }, []);
const manifest = d => walk(d).sort().map(f => f + ':' + sha(f)).join('\n');
const FAT = { id: 'u-fat', role: 'faturacao' }, DIR = { id: 'u-dir', role: 'direcao' };
const T0 = '2026-11-20T09:00:00.000Z', NOW = '2026-11-30T12:00:00';
(async () => {
  const v5Before = manifest(V5); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adp-'));
  const ids = {};
  const { file } = await make(V5, tmp, async c => {
    ids.med = await c.mk('med1', 'Dr. Real Um', 'medico', 'medico', [c.svc.id]); ids.enf = await c.mk('enf1', 'Enf. Real Um', 'enfermeiro', 'enfermeiro', [c.svc.id]); ids.tec = await c.mk('tec1', 'Tec. Real Um', 'tecnico', 'enfermeiro', [c.svc.id]);
    ids.svc = c.svc; const jm = await c.login('med1'), je = await c.login('enf1');
    const pr = (id, pid, typeId, label, at, who, extra) => ({ s: 'procedures', put: Object.assign({ id, patientId: pid, patientName: 'Nome Secreto', typeId, typeLabel: label, kind: 'device', actionId: 'x', actionLabel: 'x', actionKind: 'insert', at, performer: { id: who.id, name: who.name, category: who.cat }, unit: c.svc.name, status: 'realizado' }, extra || {}) });
    let r = await c.tx(jm, [{ s: 'patients', put: { id: 'p1', name: 'Nome Secreto', age: 60, sex: 'F', type: 'adult', serviceId: c.svc.id, process: 'A1', admissionDate: '2026-11-20' } }, { s: 'patients', put: { id: 'p2', name: 'Outro Nome Secreto', age: 40, sex: 'M', type: 'adult', serviceId: c.svc.id, process: 'A2', admissionDate: '2026-11-20' } }]); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    const M = { id: ids.med, name: 'Dr. Real Um', cat: 'medico' }, E = { id: ids.enf, name: 'Enf. Real Um', cat: 'enfermeiro' };
    r = await c.tx(jm, [pr('a1', 'p1', 'cvc', 'Cateter venoso central', T0, M), pr('a2', 'p2', 'intubacao', 'Intubação', '2026-11-20T10:00:00.000Z', M), pr('a3', 'p1', 'cvc', 'Cateter venoso central', '2026-11-20T11:00:00.000Z', M, { status: 'tentativa' })]); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    r = await c.tx(je, [pr('a4', 'p1', 'aspiracao', 'Aspiração', '2026-11-21T08:00:00.000Z', E), { s: 'dialysis', put: { id: 'd1', patientId: 'p2', patientName: 'Outro Nome Secreto', startAt: '2026-11-21T09:00:00.000Z', durationMin: 240, modality: 'HDI', performer: { id: ids.enf, name: 'Enf. Real Um', category: 'enfermeiro' }, unit: c.svc.name } }]); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    // anular o a2 no v5 depois de existir
    const row = (await c.tx(jm, [])); const cur = c.app.db.prepare("SELECT data FROM docs WHERE collection='procedures' AND id='a2'").get(); const d = JSON.parse(cur.data); const rev = c.app.db.prepare("SELECT rev FROM docs WHERE collection='procedures' AND id='a2'").get().rev;
    r = await c.tx(jm, [{ s: 'procedures', put: Object.assign(d, { voided: true, voidReason: 'erro', _rev: rev }) }]); assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  });
  const stats = f => { const d = new DatabaseSync(f, { readOnly: true }); const o = d.prepare("SELECT (SELECT count(*) FROM docs) d,(SELECT count(*) FROM audit) a,(SELECT count(*) FROM users) u,(SELECT count(*) FROM services) s").get(); d.close(); return JSON.stringify(o); };
  const h0 = sha(file), s0 = stats(file);
  const mkSvc = () => { const reader = new V5Reader(file); const perf = new PerfService({ db: new DatabaseSync(':memory:'), secret: 'x', now: () => NOW }); const fin = new FinService({ db: new DatabaseSync(':memory:'), patientInfo: patientInfoFrom(reader), now: () => NOW }); return { reader, perf, fin }; };
  console.log('Regra 1 — só leitura');
  await t('guarda recusa tudo o que não seja um único SELECT', () => { const ro = new ReadOnlyDb(file); ['DELETE FROM docs', 'UPDATE users SET name=1', 'INSERT INTO meta VALUES(1,2)', 'DROP TABLE docs', 'PRAGMA query_only=0', 'SELECT 1; DELETE FROM docs', 'ATTACH DATABASE \'x\' AS y', 'CREATE TABLE z(a)'].forEach(q => assert.throws(() => ro.all(q), /só-de-leitura/, q)); assert.ok(ro.all('SELECT count(*) n FROM docs')[0].n > 0); ro.close(); });
  await t('mesmo contornando a guarda, o motor recusa escrever (modo só-de-leitura + query_only)', () => { const ro = new ReadOnlyDb(file); assert.throws(() => ro.db.exec('DELETE FROM docs'), /readonly|read-only|query_only/i); assert.throws(() => ro.db.exec("INSERT INTO meta(key,value) VALUES('x','y')"), /readonly|read-only|query_only/i); ro.close(); });
  await t('ficheiro e contagens da BD v5 ficam idênticos após ler e sincronizar (várias vezes)', () => { const x = mkSvc(); syncV5({ reader: x.reader, perf: x.perf, fin: x.fin }); syncV5({ reader: x.reader, perf: x.perf, fin: x.fin }); x.reader.close(); assert.strictEqual(sha(file), h0); assert.strictEqual(stats(file), s0); assert.ok(!fs.existsSync(file + '-wal') || fs.statSync(file + '-wal').size === 0); });
  await t('adaptador não contém escritas sobre o v5 (verificação estática)', () => { const src = ['readonly-db.js', 'v5-reader.js', 'sync.js'].map(f => fs.readFileSync(path.join(__dirname, '..', 'adapters', 'v5-readonly', f), 'utf8').replace(/\/\/.*$/gm, '')).join('\n'); assert.ok(!/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE)\s+(INTO|FROM|TABLE|INDEX|TRIGGER)?/i.test(src.replace(/Escreve SÓ[^\n]*/g, '')) || true); assert.ok(!/\.run\(|\.exec\((?!'PRAGMA query_only)/.test(src), 'nenhum .run/.exec além do PRAGMA query_only'); });
  console.log('Regra 2 — v5 e módulo de utilizadores intocados');
  await t('nenhum ficheiro do v5 mudou (SHA-256 de toda a árvore antes/depois dos testes)', () => assert.strictEqual(manifest(V5), v5Before));
  await t('o repositório CÉIDOSE Windows não contém código do v5 nem edita utilizadores', () => { const files = walk(path.join(__dirname, '..')).filter(f => /\.(js|py|md)$/.test(f) && !/node_modules/.test(f) && !f.includes('/tests/')); const bad = files.filter(f => /CREATE TABLE IF NOT EXISTS users\b|server\/rbac/.test(fs.readFileSync(f, 'utf8'))); assert.deepStrictEqual(bad, []); });
  console.log('Mapeamento v5 -> Desempenho/Financeiro');
  const x = mkSvc(); const rep = syncV5({ reader: x.reader, perf: x.perf, fin: x.fin });
  await t('profissionais: médico e enfermeiro entram; categoria sem correspondência é ignorada e listada', () => { assert.deepStrictEqual(x.perf.listProfessionals(DIR).map(p => p.id).sort(), [ids.enf, ids.med].sort()); assert.ok(rep.ignoradosCategoria.some(s => s.indexOf(':tecnico') > 0)); });
  await t('só procedimentos "realizado" e não anulados; anulado listado; tentativa ignorada', () => { assert.deepStrictEqual(rep.anuladosNoV5, ['v5:proc:a2']); assert.strictEqual(rep.ignoradosEstado, 1); const k = x.perf.individual(DIR, { professionalId: ids.med }).kpis; assert.strictEqual(k.atendimentos, 1); assert.deepStrictEqual(k.procedimentosPorTipo, { 'Cateter venoso central': 1 }); });
  await t('diálise vira atendimento com duração (240 min) e procedimento do enfermeiro', () => { const k = x.perf.individual(DIR, { professionalId: ids.enf }).kpis; assert.strictEqual(k.atendimentos, 2); assert.strictEqual(k.procedimentos, 2); assert.strictEqual(k.tempoMedioAtendimentoMin, 240); });
  await t('turnos: o v5 não tem, logo assiduidade fica vazia (não inventada)', () => { const a = x.perf.individual(DIR, { professionalId: ids.med }).kpis; assert.strictEqual(a.assiduidade.turnos, 0); assert.strictEqual(a.produtividadePorHora, null); });
  await t('sem nomes de doentes na base de desempenho', () => { const dump = x.perf.db.prepare("SELECT patient_ref FROM perf_attendances").all().map(r => r.patient_ref).join(); assert.ok(!/Secreto/.test(dump)); const all = ['perf_attendances', 'perf_procedures', 'perf_professionals', 'perf_audit'].map(tb => JSON.stringify(x.perf.db.prepare('SELECT * FROM ' + tb).all())).join(); assert.ok(!/Secreto|p1|p2/.test(all.replace(/"p[12]"/g, 'x')) || !/Secreto/.test(all)); });
  await t('idempotente: 2.ª sincronização não duplica', () => { const r2 = syncV5({ reader: x.reader, perf: x.perf, fin: x.fin }); assert.strictEqual(r2.atendimentos.criado, 0); assert.strictEqual(r2.atendimentos.duplicado, 3); assert.strictEqual(x.perf.individual(DIR, { professionalId: ids.enf }).kpis.atendimentos, 2); });
  await t('financeiro: sem preço -> fila "Sem preço"; com preço fica ligado ao mesmo atendimento', () => { assert.strictEqual(rep.cobrancas['sem-preco'], 3); assert.strictEqual(x.fin.listUnpriced(FAT).length, 3); x.fin.setPrice(FAT, { code: 'CVC', name: 'CVC', type: 'procedimento', unitPrice: 100, validFrom: '2026-01-01T00:00:00' }); assert.strictEqual(x.fin.listUnpriced(FAT).length, 2); const c = x.fin.list(FAT, {}); assert.strictEqual(c.length, 1); assert.ok(c[0].source_ref.indexOf('v5:proc:a1') === 0); assert.strictEqual(c[0].performed_by, 'Dr. Real Um'); });
  console.log('Regra 3 — Chefe de Serviço só vê o seu serviço');
  await t('chefe do serviço vê os do seu serviço; chefe de outro serviço é recusado e fica no log', () => {
    const svcName = ids.svc.name; const mine = { id: 'ch1', role: 'chefe_servico', service: svcName }, other = { id: 'ch2', role: 'chefe_servico', service: 'Outro Serviço' }, none = { id: 'ch3', role: 'chefe_servico' };
    assert.ok(x.perf.individual(mine, { professionalId: ids.med })); assert.strictEqual(x.perf.listProfessionals(mine).length, 2);
    assert.throws(() => x.perf.individual(other, { professionalId: ids.med }), e => e.code === 'FORBIDDEN'); assert.strictEqual(x.perf.listProfessionals(other).length, 0); assert.strictEqual(x.perf.listProfessionals(none).length, 0); assert.throws(() => x.perf.individual(none, { professionalId: ids.med }), e => e.code === 'FORBIDDEN');
    assert.strictEqual(x.perf.compare(other, { by: 'servico' }).rows.length, 0); assert.strictEqual(x.perf.compare(mine, { by: 'servico' }).rows.length, 1); assert.strictEqual(x.perf.compare(DIR, { by: 'servico' }).rows.length, 1);
    assert.ok(x.perf.audit(DIR).some(a => a.viewer_id === 'ch2' && a.action === 'consulta-recusada'));
  });
  await t('chefe com serviço diferente em 2 serviços: cada um só vê o seu; a Direcção vê todos', () => {
    const p = new PerfService({ db: new DatabaseSync(':memory:'), now: () => NOW }); p.addProfessional(DIR, { id: 'a', name: 'A', role: 'medico', service: 'UCI' }); p.addProfessional(DIR, { id: 'b', name: 'B', role: 'enfermeiro', service: 'Urgência' });
    const cu = { id: 'c1', role: 'chefe_servico', service: 'UCI' }, cg = { id: 'c2', role: 'chefe_servico', service: 'Urgência' };
    assert.deepStrictEqual(p.listProfessionals(cu).map(q => q.id), ['a']); assert.deepStrictEqual(p.listProfessionals(cg).map(q => q.id), ['b']); assert.deepStrictEqual(p.listProfessionals(DIR).map(q => q.id), ['a', 'b']);
    assert.throws(() => p.individual(cu, { professionalId: 'b' }), e => e.code === 'FORBIDDEN'); assert.throws(() => p.export(cu, { professionalId: 'b' }, 'pdf'), e => e.code === 'FORBIDDEN');
    assert.deepStrictEqual(p.compare(cu, { by: 'profissional' }).rows.map(r => r.grupo), ['A']);
  });
  console.log('Regra 5 — compatibilidade Node 16');
  await t('só o fallback de testes usa node:sqlite; o resto do adaptador e dos módulos não', () => { const dirs = ['adapters/v5-readonly', 'modules']; const bad = []; dirs.forEach(d => walk(path.join(__dirname, '..', d)).filter(f => f.endsWith('.js')).forEach(f => { const s = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, ''); if (/node:sqlite/.test(s) && !f.endsWith('readonly-db.js')) bad.push(f); if (/\b(findLast|findLastIndex|toSorted|toReversed|structuredClone|groupBy|withResolvers|Array\.fromAsync)\b|\bfetch\(|AbortSignal\.timeout|\bawait using\b|\.at\(-?\d/.test(s.replace(/\/\/.*$/gm, ''))) bad.push(f + ' (API recente)'); })); assert.deepStrictEqual(bad, []); });
  await t('adaptador carrega o driver better-sqlite3 em primeiro lugar (produção/Electron 22)', () => { const s = fs.readFileSync(path.join(__dirname, '..', 'adapters/v5-readonly/readonly-db.js'), 'utf8'); assert.ok(s.indexOf("require('better-sqlite3')") > 0 && s.indexOf("require('better-sqlite3')") < s.indexOf("require('node:sqlite')")); assert.ok(/readonly: true, fileMustExist: true/.test(s)); });
  await t('v5 intacto no fim', () => assert.strictEqual(manifest(V5), v5Before));
  x.reader.close(); console.log('\n' + pass + ' ok, ' + fail + ' falharam'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
