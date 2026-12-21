'use strict';
const assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
const { PerfService } = require('../modules/desempenho/service');
const K = require('../modules/desempenho/kpi');

let pass = 0, fail = 0;
async function t(n, f) { try { await f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + (e.stack || e)); } }
const U = { dir: { id: 'u-dir', role: 'direcao' }, chefe: { id: 'u-ch', role: 'chefe_servico', service: 'UCI' }, a: { id: 'u-a', role: 'enfermagem', professionalId: 'pA' }, b: { id: 'u-b', role: 'enfermagem', professionalId: 'pB' }, rec: { id: 'u-r', role: 'recepcao', professionalId: 'pR' }, med: { id: 'u-m', role: 'medico', professionalId: 'pM' } };
const NOW = '2026-11-30T12:00:00';
const mk = () => {
  const s = new PerfService({ db: new DatabaseSync(':memory:'), secret: 's3', now: () => NOW, lateToleranceMin: 10 });
  s.addProfessional(U.dir, { id: 'pA', name: 'Enf. Ficticia A', role: 'enfermeiro', service: 'UCI' });
  s.addProfessional(U.dir, { id: 'pB', name: 'Enf. Ficticio B', role: 'enfermeiro', service: 'UCI' });
  s.addProfessional(U.dir, { id: 'pM', name: 'Dr. Ficticio M', role: 'medico', service: 'Urgência' });
  s.addProfessional(U.dir, { id: 'pR', name: 'Recep. Ficticia R', role: 'recepcionista', service: 'Recepção' });
  const at = (ref, pid, pat, adm, st, en, comp) => s.recordAttendance({ sourceRef: ref, professionalId: pid, patientId: pat, service: 'UCI', admittedAt: adm, startedAt: st, endedAt: en, complete: comp });
  at('a1', 'pA', 'p1', '2026-11-16T08:00:00', '2026-11-16T08:15:00', '2026-11-16T08:45:00', true);
  at('a2', 'pA', 'p2', '2026-11-16T09:00:00', '2026-11-16T09:15:00', '2026-11-16T09:50:00', true);
  at('a3', 'pA', 'p3', '2026-11-18T08:15:00', '2026-11-18T08:30:00', '2026-11-18T08:55:00', true);
  at('a4', 'pA', 'p3', '2026-11-18T10:45:00', '2026-11-18T11:00:00', '2026-11-18T11:35:00', false);
  at('a5', 'pB', 'p2', '2026-11-18T08:50:00', '2026-11-18T09:00:00', '2026-11-18T09:20:00', true);
  s.recordProcedure({ sourceRef: 'x1', professionalId: 'pA', type: 'CVC', at: '2026-11-16T09:20:00' });
  s.recordProcedure({ sourceRef: 'x2', professionalId: 'pA', type: 'CVC', at: '2026-11-18T09:00:00' });
  s.recordProcedure({ sourceRef: 'x3', professionalId: 'pA', type: 'HD', at: '2026-11-18T10:00:00' });
  s.recordShift({ professionalId: 'pA', day: '2026-11-16', scheduledStart: '2026-11-16T08:00:00', scheduledEnd: '2026-11-16T20:00:00', actualStart: '2026-11-16T08:15:00', actualEnd: '2026-11-16T20:30:00' });
  s.recordShift({ professionalId: 'pA', day: '2026-11-17', scheduledStart: '2026-11-17T08:00:00', scheduledEnd: '2026-11-17T20:00:00' });
  s.recordShift({ professionalId: 'pA', day: '2026-11-18', scheduledStart: '2026-11-18T08:00:00', scheduledEnd: '2026-11-18T12:00:00', actualStart: '2026-11-18T08:00:00', actualEnd: '2026-11-18T12:00:00' });
  return s;
};
const R = { professionalId: 'pA', from: '2026-11-16', to: '2026-11-18' };
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e || 0.01), a + ' != ' + b);

(async () => {
  const s = mk();
  console.log('Indicadores (valores calculados à mão)');
  await t('volume e tempos', () => { const k = s.individual(U.dir, R).kpis; assert.strictEqual(k.atendimentos, 4); assert.strictEqual(k.pacientes, 3); assert.strictEqual(k.tempoMedioAtendimentoMin, 31.3); assert.strictEqual(k.tempoMedioAdmissaoPrimeiroAtendimentoMin, 15); });
  await t('procedimentos por tipo', () => { const k = s.individual(U.dir, R).kpis; assert.strictEqual(k.procedimentos, 3); assert.deepStrictEqual(k.procedimentosPorTipo, { CVC: 2, HD: 1 }); });
  await t('retorno 24h = 25% e 48h = 50% (retorno por outro profissional conta)', () => { const k = s.individual(U.dir, R).kpis; assert.strictEqual(k.retorno24h.rate, 25); assert.strictEqual(k.retorno48h.rate, 50); assert.strictEqual(k.retorno48h.base, 4); });
  await t('protocolos 75%', () => { const k = s.individual(U.dir, R).kpis; assert.strictEqual(k.protocolosPct, 75); assert.strictEqual(k.fichasAvaliadas, 4); });
  await t('assiduidade: falta, atraso (tolerância 10 min) e horas extra', () => { const a = s.individual(U.dir, R).kpis.assiduidade; assert.strictEqual(a.faltas, 1); assert.strictEqual(a.atrasos, 1); assert.strictEqual(a.atrasoTotalMin, 15); assert.strictEqual(a.horasExtraMin, 30); });
  await t('produtividade e eficiência', () => { const k = s.individual(U.dir, R).kpis; near(k.horasTrabalhadas, 16.25); near(k.produtividadePorHora, 0.25, 0.005); near(k.eficienciaPct, 12.8, 0.05); });
  await t('janela de retorno ainda aberta não entra no denominador', () => { const d = { attendances: [{ patientRef: 'x', service: 'S', startedAt: '2026-11-29T10:00:00', endedAt: '2026-11-29T10:30:00' }] }; const k = K.kpis(d, d.attendances, { asOf: '2026-11-30T09:00:00' }); assert.strictEqual(k.retorno24h.rate, null); assert.strictEqual(k.retorno48h.base, 0); });
  await t('sem dados devolve null, não zero inventado', () => { const k = K.kpis({}, [], { asOf: NOW }); assert.strictEqual(k.tempoMedioAtendimentoMin, null); assert.strictEqual(k.produtividadePorHora, null); assert.strictEqual(k.protocolosPct, null); });
  await t('séries por dia, semana e mês', () => {
    const d = s.individual(U.dir, Object.assign({ granularity: 'dia' }, R)).serie; assert.deepStrictEqual(d.map(x => [x.periodo, x.atendimentos]), [['2026-11-16', 2], ['2026-11-18', 2]]);
    assert.deepStrictEqual(s.individual(U.dir, Object.assign({ granularity: 'semana' }, R)).serie.map(x => [x.periodo, x.atendimentos]), [['2026-W47', 4]]);
    assert.deepStrictEqual(s.individual(U.dir, Object.assign({ granularity: 'mês' }, R)).serie.map(x => [x.periodo, x.atendimentos, x.procedimentos]), [['2026-11', 4, 3]]);
  });
  await t('semana ISO: domingo fecha a semana anterior', () => { assert.strictEqual(K.weekOf(new Date('2026-11-22T10:00:00').getTime()), '2026-W47'); assert.strictEqual(K.weekOf(new Date('2026-11-23T10:00:00').getTime()), '2026-W48'); });

  console.log('Segurança e privacidade');
  await t('profissional vê só o seu', () => { assert.strictEqual(s.individual(U.a, R).profissional.id, 'pA'); assert.throws(() => s.individual(U.b, R), e => e.code === 'FORBIDDEN'); assert.throws(() => s.individual(U.rec, R), e => e.code === 'FORBIDDEN'); });
  await t('Direcção vê todos; Chefe só o SEU serviço; comparativo só para eles', () => {
    assert.ok(s.individual(U.chefe, R)); assert.throws(() => s.individual(U.chefe, { professionalId: 'pM2' }), /inexistente/); assert.ok(s.compare(U.dir, { by: 'servico' }).rows.length >= 3); assert.deepStrictEqual(s.compare(U.chefe, { by: 'servico' }).rows.map(r => r.grupo), ['UCI']); assert.throws(() => s.individual(U.chefe, { professionalId: 'pM' }), e => e.code === 'FORBIDDEN');
    assert.throws(() => s.compare(U.a, { by: 'servico' }), e => e.code === 'FORBIDDEN'); assert.throws(() => s.compare(U.med, { by: 'funcao' }), e => e.code === 'FORBIDDEN');
  });
  await t('lista de profissionais respeita o acesso', () => { assert.deepStrictEqual(s.listProfessionals(U.a).map(p => p.id), ['pA']); assert.strictEqual(s.listProfessionals(U.dir).length, 4); assert.strictEqual(s.listProfessionals(U.dir, { role: 'medico' }).length, 1); });
  await t('apenas a Direcção regista profissionais', () => assert.throws(() => s.addProfessional(U.chefe, { id: 'z', name: 'Z', role: 'medico', service: 'X' }), e => e.code === 'FORBIDDEN'));
  await t('chefe com âmbito "all" (opção) vê todos', () => { const s2 = new PerfService({ db: s.db, secret: 's3', now: () => NOW, chefeScope: 'all' }); assert.ok(s2.individual(U.chefe, { professionalId: 'pM' })); });
  await t('log regista consultas, comparativos, exportações e recusas', () => {
    const n0 = s.audit(U.dir).length; s.individual(U.dir, R); try { s.individual(U.b, R); } catch (e) { } s.compare(U.dir, { by: 'funcao' }); s.export(U.dir, R, 'xlsx');
    const l = s.audit(U.dir); assert.ok(l.length >= n0 + 4); const acts = l.map(x => x.action); ['consulta-individual', 'consulta-recusada', 'comparativo', 'exportacao'].forEach(a => assert.ok(acts.includes(a), a));
    const rec = l.find(x => x.action === 'consulta-recusada'); assert.strictEqual(rec.viewer_id, 'u-b'); assert.strictEqual(rec.subject, 'pA');
    assert.throws(() => s.audit(U.a), e => e.code === 'FORBIDDEN');
  });
  await t('nenhum nome nem id de doente em saídas ou na base', () => {
    const out = JSON.stringify([s.individual(U.dir, R), s.compare(U.dir, { by: 'profissional' })]); assert.ok(!/Doente/.test(out)); s.db.prepare('SELECT DISTINCT patient_ref r FROM perf_attendances').all().forEach(x => assert.ok(!out.includes(x.r)));
    const refs = s.db.prepare('SELECT DISTINCT patient_ref r FROM perf_attendances').all().map(x => x.r); refs.forEach(r => assert.ok(/^[0-9a-f]{16}$/.test(r)));
    assert.strictEqual(refs.length, 3);
    const cols = s.db.prepare("SELECT name FROM pragma_table_info('perf_attendances')").all().map(x => x.name); assert.ok(!cols.some(c => /name|nome/.test(c)));
  });
  await t('pseudónimo depende do segredo', () => { const a = new PerfService({ db: new DatabaseSync(':memory:'), secret: 'A' }), b = new PerfService({ db: new DatabaseSync(':memory:'), secret: 'B' }); assert.notStrictEqual(a.ref('p1'), b.ref('p1')); assert.strictEqual(a.ref('p1'), a.ref('p1')); });

  console.log('Integridade');
  await t('eventos idempotentes', () => { assert.strictEqual(s.recordAttendance({ sourceRef: 'a1', professionalId: 'pA', patientId: 'p1', service: 'UCI', startedAt: '2026-11-16T08:15:00' }), 'duplicado'); assert.strictEqual(s.recordProcedure({ sourceRef: 'x1', professionalId: 'pA', type: 'CVC', at: '2026-11-16T09:20:00' }), 'duplicado'); assert.strictEqual(s.individual(U.dir, R).kpis.atendimentos, 4); });
  await t('registos não se apagam nem se alteram', () => {
    assert.throws(() => s.db.prepare('DELETE FROM perf_attendances').run(), /apagados/); assert.throws(() => s.db.prepare("UPDATE perf_attendances SET started_at='x'").run(), /imutável/);
    assert.throws(() => s.db.prepare('DELETE FROM perf_procedures').run(), /apagados/); assert.throws(() => s.db.prepare('UPDATE perf_procedures SET qty=9').run(), /imutável/);
    assert.throws(() => s.db.prepare('DELETE FROM perf_audit').run(), /não pode/); assert.throws(() => s.db.prepare("UPDATE perf_audit SET action='x'").run(), /imutável/);
    assert.throws(() => s.db.prepare('DELETE FROM perf_shifts').run(), /não podem/);
  });
  await t('ponto não pode ser reescrito; encerrar atendimento só uma vez', () => {
    s.recordShift({ professionalId: 'pA', day: '2026-11-16', actualStart: '2026-11-16T07:00:00' }); assert.strictEqual(s.db.prepare("SELECT actual_start a FROM perf_shifts WHERE professional_id='pA' AND day='2026-11-16'").get().a, '2026-11-16T08:15:00');
    assert.throws(() => s.db.prepare("UPDATE perf_shifts SET actual_start='x' WHERE day='2026-11-16'").run(), /já registado/);
    s.recordAttendance({ sourceRef: 'o1', professionalId: 'pA', patientId: 'p9', service: 'UCI', startedAt: '2026-11-19T08:00:00' }); s.closeAttendance('o1', '2026-11-19T08:30:00', true); assert.throws(() => s.closeAttendance('o1', '2026-11-19T09:00:00', true), /já encerrado/);
  });
  await t('validações', () => { assert.throws(() => s.addProfessional(U.dir, { id: 'q', name: 'Q', role: 'cozinheiro', service: 'X' }), /Função/); assert.throws(() => s.recordAttendance({ sourceRef: 'z' }), /incompleto/); assert.throws(() => s.individual(U.dir, { professionalId: 'nada' }), /inexistente/); });

  console.log('Exportação');
  await t('xlsx e pdf válidos (individual e comparativo)', () => {
    const x = s.export(U.dir, R, 'xlsx'); assert.strictEqual(x.slice(0, 2).toString(), 'PK'); const p = s.export(U.dir, R, 'pdf'); assert.strictEqual(p.slice(0, 5).toString(), '%PDF-');
    const x2 = s.export(U.dir, { by: 'servico' }, 'xlsx'); assert.strictEqual(x2.slice(0, 2).toString(), 'PK'); const p2 = s.export(U.chefe, { by: 'funcao' }, 'pdf'); assert.strictEqual(p2.slice(0, 5).toString(), '%PDF-');
    assert.throws(() => s.export(U.b, R, 'pdf'), e => e.code === 'FORBIDDEN'); assert.throws(() => s.export(U.a, { by: 'servico' }, 'pdf'), e => e.code === 'FORBIDDEN');
  });
  console.log('\n' + pass + ' ok, ' + fail + ' falharam'); process.exit(fail ? 1 : 0);
})();
