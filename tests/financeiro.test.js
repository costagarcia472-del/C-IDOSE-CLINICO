'use strict';
const assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
const { FinService } = require('../modules/financeiro/service');
const exp = require('../modules/financeiro/export');
const { GasService } = require('../modules/gasometro/service');
const hl7 = require('../modules/gasometro/hl7');

let pass = 0, fail = 0;
async function t(n, f) { try { await f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + (e.stack || e)); } }
const U = { fat: { id: 'u-fat', role: 'faturacao' }, farm: { id: 'u-farm', role: 'farmaceutico' }, dir: { id: 'u-dir', role: 'direcao' }, enf: { id: 'u-enf', role: 'enfermagem' }, med: { id: 'u-med', role: 'medico' }, lab: { id: 'u-lab', role: 'laboratorio' } };
const PAT = { '100': { id: '100', name: 'Doente Ficticio A', admittedAt: '2026-11-18T08:00:00', dischargedAt: null }, '200': { id: '200', name: 'Doente Ficticio B', admittedAt: '2026-11-20T09:00:00', dischargedAt: '2026-11-22T10:00:00', payer: 'Seguradora Teste' } };
let clock = new Date('2026-11-22T12:00:00').getTime();
const mk = () => { const f = new FinService({ db: new DatabaseSync(':memory:'), patientInfo: id => PAT[id] || null, now: () => new Date(clock).toISOString() }); return f; };
const price = (f, code, v, type, payer, from) => f.setPrice(U.fat, { code, name: 'Servico ' + code, type: type || 'procedimento', unitPrice: v, payer, validFrom: from === undefined ? '2026-01-01T00:00:00' : from });
const ev = (ref, o) => Object.assign({ sourceRef: ref, patientId: '100', code: 'GASO', qty: 1, at: '2026-11-21T10:00:00', performedBy: 'Enf. A', service: 'UCI' }, o);

(async () => {
  console.log('Preços e lançamentos automáticos');
  let f = mk(); f.addPayer(U.fat, 'Seguradora Teste', 'seguradora');
  await t('preço novo cria versão; o histórico não muda e os lançamentos antigos mantêm o preço', () => {
    price(f, 'GASO', 100, 'gasometria'); const r1 = f.registerCharge(ev('e1')); assert.strictEqual(r1.status, 'criado'); assert.strictEqual(r1.charge.unit_minor, 10000);
    clock += 1000; price(f, 'GASO', 150, 'gasometria', undefined, null); clock += 1000;
    const r2 = f.registerCharge(ev('e2', { at: new Date(clock).toISOString() })); assert.strictEqual(r2.charge.unit_minor, 15000);
    assert.strictEqual(f.db.prepare('SELECT unit_minor FROM fin_charges WHERE source_ref=?').get('e1').unit_minor, 10000);
    assert.strictEqual(f.listPrices(U.fat, true).length, 2); assert.strictEqual(f.listPrices(U.fat).length, 1);
    assert.throws(() => f.db.prepare('UPDATE fin_prices SET unit_minor=1').run(), /imutáveis/);
  });
  await t('mesmo evento duas vezes (sincronização/offline) não duplica', () => {
    const n = f.list(U.fat).length; const r = f.registerCharge(ev('e1')); assert.strictEqual(r.status, 'duplicado'); assert.strictEqual(f.list(U.fat).length, n);
  });
  await t('procedimento sem preço fica em fila (nunca inventa preço) e vira lançamento quando o preço existe', () => {
    const r = f.registerCharge(ev('e3', { code: 'CVC' })); assert.strictEqual(r.status, 'sem-preco'); assert.strictEqual(f.listUnpriced(U.fat).length, 1);
    const n = f.list(U.fat).length; price(f, 'CVC', 500, 'procedimento'); assert.strictEqual(f.list(U.fat).length, n + 1); assert.strictEqual(f.listUnpriced(U.fat).length, 0);
    assert.strictEqual(f.registerCharge(ev('e3', { code: 'CVC' })).status, 'duplicado');
  });
  await t('convénio: usa o preço do convénio e fica com estado "convenio"', () => {
    assert.strictEqual(f.registerCharge(ev('e4', { patientId: '200' })).status, 'sem-preco');
    price(f, 'GASO', 80, 'gasometria', 'Seguradora Teste'); const c = f.list(U.fat, { patientId: '200' })[0]; assert.strictEqual(c.payer, 'Seguradora Teste'); assert.strictEqual(c.status, 'convenio'); assert.strictEqual(c.total_minor, 8000);
  });
  await t('quantidade decimal e total em cêntimos sem erro de arredondamento', () => {
    price(f, 'MED1', 0.1, 'medicacao'); const r = f.registerCharge(ev('e5', { code: 'MED1', qty: 3 })); assert.strictEqual(r.charge.total_minor, 30);
    assert.throws(() => f.registerCharge(ev('e6', { code: 'MED1', qty: 0 })), /Quantidade/);
  });

  console.log('Regras de lançamentos pagos, estornos e ajustes');
  await t('liquidar: pago fica bloqueado pela própria base de dados', () => {
    const c = f.list(U.fat, { patientId: '100' }).find(x => x.code === 'GASO' && x.source_ref === 'e1');
    f.settle(U.fat, [c.uuid], 'pago', { method: 'numerário' }); const g = f.db.prepare('SELECT * FROM fin_charges WHERE uuid=?').get(c.uuid); assert.strictEqual(g.status, 'pago'); assert(g.paid_at);
    assert.throws(() => f.settle(U.fat, [c.uuid], 'pendente'), /Estado inválido/); assert.throws(() => f.settle(U.fat, [c.uuid], 'isento', { reason: 'x' }), /já liquidado/);
    assert.throws(() => f.db.prepare("UPDATE fin_charges SET status='pendente' WHERE uuid=?").run(c.uuid), /liquidado/);
    assert.throws(() => f.db.prepare('UPDATE fin_charges SET total_minor=1 WHERE uuid=?').run(c.uuid), /não pode ser alterado/);
    assert.throws(() => f.db.prepare('DELETE FROM fin_charges WHERE uuid=?').run(c.uuid), /não podem ser apagados/);
  });
  await t('isenção exige motivo; convénio pode passar a pago', () => {
    const c = f.list(U.fat, { patientId: '200' })[0]; f.settle(U.fat, [c.uuid], 'pago'); assert.strictEqual(f.db.prepare('SELECT status FROM fin_charges WHERE uuid=?').get(c.uuid).status, 'pago');
    const d = f.registerCharge(ev('e7', { code: 'CVC' })).charge; assert.throws(() => f.settle(U.fat, [d.uuid], 'isento'), /motivo/); f.settle(U.fat, [d.uuid], 'isento', { reason: 'Caso social' });
  });
  await t('estorno de lançamento pago: novo registo negativo, original intacto, só uma vez', () => {
    const c = f.db.prepare("SELECT * FROM fin_charges WHERE source_ref='e1'").get(); assert.throws(() => f.reverse(U.fat, c.uuid, ''), /motivo/);
    const before = f.patientAccount(U.fat, '100').totals; const eid = f.reverse(U.fat, c.uuid, 'Lançado ao doente errado');
    const e = f.db.prepare('SELECT * FROM fin_charges WHERE uuid=?').get(eid); assert.strictEqual(e.total_minor, -c.total_minor); assert.strictEqual(e.kind, 'estorno'); assert.strictEqual(e.status, 'pago');
    const after = f.patientAccount(U.fat, '100').totals; assert.strictEqual(after.total, before.total - c.total_minor); assert.strictEqual(after.pago, before.pago - c.total_minor);
    assert.throws(() => f.reverse(U.fat, c.uuid, 'outra vez'), /já estornado/); assert.throws(() => f.settle(U.fat, [eid], 'pago'), /estorno/);
    assert.strictEqual(f.db.prepare('SELECT status FROM fin_charges WHERE uuid=?').get(c.uuid).status, 'pago');
  });
  await t('ajuste cria lançamento novo com motivo; permite valor negativo (desconto)', () => {
    const c = f.db.prepare("SELECT * FROM fin_charges WHERE source_ref='e2'").get(); const t0 = f.patientAccount(U.fat, '100').totals.total;
    f.adjust(U.dir, c.uuid, -20, 'Desconto autorizado'); assert.strictEqual(f.patientAccount(U.fat, '100').totals.total, t0 - 2000);
    assert.throws(() => f.adjust(U.dir, c.uuid, 0, 'x'), /inválido/); assert.throws(() => f.adjust(U.dir, c.uuid, 5, ''), /motivo/);
  });

  console.log('Visão por doente e relatórios');
  await t('conta do doente: por procedimento, por dia (incluindo dias sem custo), totais coerentes', () => {
    const a = f.patientAccount(U.fat, '100'); const sumDays = a.byDay.reduce((s, d) => s + d.total, 0); assert.strictEqual(sumDays, a.totals.total);
    assert.strictEqual(a.byProcedure.reduce((s, p) => s + p.total, 0), a.totals.total); assert.strictEqual(a.period.from, '2026-11-18'); assert.strictEqual(a.period.to, '2026-11-22');
    assert(a.byDay.some(d => d.total === 0)); assert.strictEqual(a.totals.total, a.totals.pago + a.totals.convenio + a.totals.isento + a.totals.divida);
    assert.strictEqual(a.byProcedure.find(p => p.code === 'GASO').qty, 1);
  });
  await t('relatórios: por serviço, profissional, convénio, período e doente somam o mesmo total', () => {
    const tot = f.report(U.fat, { by: 'paciente' }).totals.total;
    ['servico', 'profissional', 'convenio', 'periodo'].forEach(b => { const r = f.report(U.dir, { by: b }); assert.strictEqual(r.rows.reduce((s, x) => s + x.total, 0), tot, b); });
    const r = f.report(U.fat, { by: 'convenio' }); assert(r.rows.find(x => x.key === 'Seguradora Teste')); assert.throws(() => f.report(U.fat, { by: 'xx' }), /inválido/);
    assert.strictEqual(f.report(U.fat, { by: 'paciente', from: '2026-11-22', to: '2026-11-22' }).rows.length >= 0, true);
  });
  await t('permissões: só Facturação, Farmácia e Direcção vêem valores; enfermeiro/médico/laboratório não', () => {
    for (const u of [U.enf, U.med, U.lab]) { assert.throws(() => f.list(u), /Sem permissão/); assert.throws(() => f.patientAccount(u, '100'), /Sem permissão/); assert.throws(() => f.listPrices(u), /Sem permissão/); assert.throws(() => f.report(u, { by: 'servico' }), /Sem permissão/); }
    assert(f.list(U.farm).length > 0); assert.throws(() => f.settle(U.farm, ['x'], 'pago'), /Sem permissão/); assert.throws(() => f.setPrice(U.farm, { code: 'X', name: 'x', type: 'outro', unitPrice: 1 }), /Sem permissão/); assert.throws(() => f.reverse(U.farm, 'x', 'y'), /Sem permissão/);
  });
  await t('validação de preços e auditoria de alterações', () => {
    assert.throws(() => f.setPrice(U.fat, { code: '', name: 'x', type: 'outro', unitPrice: 1 }), /Código/); assert.throws(() => f.setPrice(U.fat, { code: 'A', name: 'x', type: 'xx', unitPrice: 1 }), /Tipo/);
    assert.throws(() => f.setPrice(U.fat, { code: 'A', name: 'x', type: 'outro', unitPrice: -1 }), /inválido/); assert.throws(() => f.setPrice(U.fat, { code: 'A', name: 'x', type: 'outro', unitPrice: 1, payer: 'Fantasma' }), /desconhecido/);
    const acts = f.audit(U.dir).map(a => a.action); ['preco', 'liquidacao', 'estorno', 'ajuste', 'lancamento-automatico', 'relatorio'].forEach(a => assert(acts.includes(a), a));
    assert.throws(() => f.db.prepare('DELETE FROM fin_audit').run(), /apagada/);
  });

  console.log('Ligação ao gasómetro e exportação');
  await t('gasometria recebida gera UM lançamento; correcção não gera outro', async () => {
    const g = new GasService({ db: new DatabaseSync(':memory:'), patientResolver: id => PAT[id] || null, config: { port: 1 } });
    const f2 = mk(); price(f2, 'GASO', 100, 'gasometria'); f2.attachGas(g);
    const r = g.addManual(U.enf, { patientId: '100', params: { pH: '7.40' } }); assert.strictEqual(f2.list(U.fat, { patientId: '100' }).length, 1);
    g.correct(U.lab, r.uuid, { pH: '7.41' }, 'erro'); assert.strictEqual(f2.list(U.fat, { patientId: '100' }).length, 1);
    g.addManual(U.enf, { patientId: '100', params: { pH: '7.30' } }); assert.strictEqual(f2.list(U.fat, { patientId: '100' }).length, 2);
    const ch = f2.list(U.fat, { patientId: '100' })[0]; assert.strictEqual(ch.service, 'Laboratório');
  });
  await t('Excel (.xlsx) e PDF gerados são ficheiros válidos', () => {
    const rows = [['Código', 'Total'], ['GASO', 150.5], ['Ação ç ã', 1]]; const x = exp.xlsx('Relatório', rows); assert.strictEqual(x.slice(0, 2).toString(), 'PK');
    const p = exp.pdf('Teste Ação', ['linha 1 ção', 'linha 2 (x)'].concat(Array.from({ length: 150 }, (_, i) => 'l' + i))); assert(p.toString('latin1').startsWith('%PDF-1.4')); assert(/\/Count 3/.test(p.toString('latin1')));
    require('fs').writeFileSync('/tmp/fin-test.xlsx', x); require('fs').writeFileSync('/tmp/fin-test.pdf', p);
  });
  await t('exportação directa do relatório (xlsx e pdf) fica na auditoria e exige permissão', () => {
    const x = f.exportReport(U.fat, { by: 'servico' }, 'xlsx'), p = f.exportReport(U.dir, { by: 'convenio' }, 'pdf');
    assert.strictEqual(x.slice(0, 2).toString(), 'PK'); assert(p.toString('latin1').startsWith('%PDF'));
    require('fs').writeFileSync('/tmp/fin-rel.xlsx', x); require('fs').writeFileSync('/tmp/fin-rel.pdf', p);
    assert.throws(() => f.exportReport(U.enf, { by: 'servico' }, 'pdf'), /Sem permissão/); assert(f.audit(U.dir).some(a => a.action === 'exportacao'));
  });
  console.log('\n' + pass + ' passaram, ' + fail + ' falharam'); process.exit(fail ? 1 : 0);
})();
