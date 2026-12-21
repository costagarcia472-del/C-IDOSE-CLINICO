'use strict';
// Liga todos os módulos à base de dados local e ao provider do v5. Um único sítio de "wiring".
const { openDb } = require('./db'); const { Auth } = require('./auth'); const { V5Provider } = require('./v5-provider');
const { AvaliacaoService } = require('../modules/avaliacao/service'); const { FinService } = require('../modules/financeiro/service');
const { PerfService } = require('../modules/desempenho/service'); const { GasService } = require('../modules/gasometro/service');
function createServices(cfg, deps) {
  deps = deps || {}; const d = deps.db || openDb(cfg.dbFile), db = d.db, v5 = new V5Provider(cfg.v5, deps.v5deps), now = deps.now;
  const avCfg = Object.assign({}, cfg.avaliacao || {}); const auth = new Auth({ db, now, idleMin: cfg.sessaoInactividadeMin });
  const aval = new AvaliacaoService({ db, now, patientInfo: v5.patientInfoFn(), gasInterpreter: v5.gasInterpreter(), config: avCfg });
  const fin = new FinService({ db, now, patientInfo: id => { const i = v5.infoOf(id); return i ? { name: i.nome } : null; }, currency: cfg.moeda || 'AOA' });
  const perf = new PerfService({ db, now, secret: cfg.segredoDesempenho });
  const gas = new GasService({ db, patientResolver: id => { const i = v5.infoOf(id); return i ? { id, name: i.nome, bed: i.cama } : null; }, config: cfg.gasometro || {} });
  return { driver: d.driver, db, auth, v5, aval, fin, perf, gas, close() { try { gas.stop(); } catch (e) { } try { db.close(); } catch (e) { } } };
}
module.exports = { createServices };
