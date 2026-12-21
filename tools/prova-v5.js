'use strict';
// PROVA: 1 médico + 1 atendimento criados pelo servidor v5 -> adaptador (só leitura) -> Desempenho e Financeiro.
// uso: node tools/prova-v5.js [pasta-v5] [pasta-saida]
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const V5 = process.argv[2] || '/tmp/v5/ceidose-lan', OUT = process.argv[3] || path.join(os.tmpdir(), 'prova-v5');
const { make } = require('./v5-make-db'); const { V5Reader } = require('../adapters/v5-readonly/v5-reader'); const { syncV5, patientInfoFrom } = require('../adapters/v5-readonly/sync');
const { PerfService } = require('../modules/desempenho/service'); const { FinService } = require('../modules/financeiro/service');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const AT = new Date(Date.now() - 3600e3).toISOString(); // 1 h atrás
  const { file, out } = await make(V5, path.join(OUT, 'v5'), async c => {
    const medId = await c.mk('dr.prova', 'Dr. Médico de Prova', 'medico', 'medico', [c.svc.id]);
    const jar = await c.login('dr.prova');
    const pid = 'pt_prova_1';
    let r = await c.tx(jar, [{ put: { id: pid, name: 'Doente de Prova v5', age: 54, sex: 'M', type: 'adult', serviceId: c.svc.id, process: 'P-0001', admissionDate: AT.slice(0, 10), diagnosis: 'Pneumonia grave' }, s: 'patients' }]); if (r.status !== 200) throw new Error('v5 recusou o doente: ' + JSON.stringify(r.json));
    r = await c.tx(jar, [{ s: 'procedures', put: { id: 'pr_prova_1', patientId: pid, patientName: 'Doente de Prova v5', typeId: 'cvc', typeLabel: 'Cateter venoso central', kind: 'device', actionId: 'insert', actionLabel: 'Inserção', actionKind: 'insert', at: AT, performer: { id: medId, name: 'Dr. Médico de Prova', category: 'medico' }, unit: c.svc.name, status: 'realizado' } }]); if (r.status !== 200) throw new Error('v5 recusou o procedimento: ' + JSON.stringify(r.json));
  });
  const before = sha(file); const rows0 = new DatabaseSync(file, { readOnly: true }).prepare("SELECT (SELECT count(*) FROM docs) d,(SELECT count(*) FROM audit) a,(SELECT count(*) FROM users) u").get();
  const reader = new V5Reader(file); const NOW = new Date().toISOString();
  const perf = new PerfService({ db: new DatabaseSync(path.join(OUT, 'desempenho.sqlite')), secret: 'prova', now: () => NOW });
  const fin = new FinService({ db: new DatabaseSync(path.join(OUT, 'financeiro.sqlite')), patientInfo: patientInfoFrom(reader), now: () => NOW });
  const FATURACAO = { id: 'u-fat', role: 'faturacao' };
  // Preço de TESTE definido pela Facturação (não é tarifa real): sem preço o evento fica na fila "Sem preço" (testado em tests/adapter-v5.test.js)
  fin.setPrice(FATURACAO, { code: 'CVC', name: 'Inserção de cateter venoso central', type: 'procedimento', unitPrice: 120, validFrom: '2026-01-01T00:00:00' });
  const rep1 = syncV5({ reader, perf, fin }); const rep2 = syncV5({ reader, perf, fin }); // o 2.º passo prova a idempotência
  const DIR = { id: 'u-dir', role: 'direcao' }, MED = { id: 'u-med', role: 'medico', professionalId: out.users['dr.prova'].id };
  const ind = perf.individual(MED, { professionalId: MED.professionalId, from: AT.slice(0, 10), to: NOW.slice(0, 10) });
  const charges = fin.list(FATURACAO, {}); const same = charges.filter(c => c.source_ref === 'v5:proc:pr_prova_1');
  const after = sha(file); const rows1 = new DatabaseSync(file, { readOnly: true }).prepare("SELECT (SELECT count(*) FROM docs) d,(SELECT count(*) FROM audit) a,(SELECT count(*) FROM users) u").get();
  const proof = { v5: { arquivo: file, sha256Antes: before, sha256Depois: after, intacto: before === after, contagensAntes: rows0, contagensDepois: rows1 }, medico: out.users['dr.prova'], atendimentoV5: { id: 'pr_prova_1', em: AT }, sync1: rep1, sync2: rep2, desempenho: { profissional: ind.profissional, atendimentos: ind.kpis.atendimentos, procedimentos: ind.kpis.procedimentos, porTipo: ind.kpis.procedimentosPorTipo }, financeiro: same.map(c => ({ source_ref: c.source_ref, doente: c.patient_id, codigo: c.code, nome: c.name, total_minor: c.total_minor, executante: c.performed_by, servico: c.service, estado: c.status, em: c.charged_at })) };
  fs.writeFileSync(path.join(OUT, 'prova.json'), JSON.stringify(proof, null, 2)); console.log(JSON.stringify(proof, null, 2)); reader.close();
  // snapshot para o ecrã (ver renderer/perf-demo.js e demo-api.js: window.__REAL)
  const prof = perf.listProfessionals(DIR); const dump = t => perf.db.prepare('SELECT * FROM ' + t).all();
  const snap = { asOf: NOW, users: [{ id: 'real-med', name: out.users['dr.prova'].name, role: 'medico', label: 'Médico(a)', professionalId: out.users['dr.prova'].id }, { id: 'real-fat', name: 'Facturação', role: 'faturacao', label: 'Facturação' }, { id: 'real-dir', name: 'Direcção', role: 'direcao', label: 'Direcção' }], profs: prof,
    attendances: dump('perf_attendances').map(r => ({ professionalId: r.professional_id, patientRef: r.patient_ref, service: r.service, admittedAt: r.admitted_at, startedAt: r.started_at, endedAt: r.ended_at, complete: r.complete == null ? null : !!r.complete })), procedures: dump('perf_procedures').map(r => ({ professionalId: r.professional_id, type: r.type, qty: r.qty, at: r.at })), shifts: [],
    patients: Object.values(reader.patients ? new V5Reader(file).patients() : {}).map(p => ({ id: p.id, name: p.name, bed: p.unit || '—', dx: 'Pneumonia grave', status: 'internado', adm: p.admittedAt })),
    prices: fin.listPrices(FATURACAO, true), charges, unpriced: fin.listUnpriced(FATURACAO) };
  fs.writeFileSync(path.join(OUT, 'snapshot.json'), JSON.stringify(snap));
})().catch(e => { console.error(e); process.exit(1); });
