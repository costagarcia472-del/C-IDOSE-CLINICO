'use strict';
// Liga todos os módulos à base de dados local e ao provider do v5. Um único sítio de "wiring".
const { openDb } = require('./db'); const { Auth } = require('./auth'); const { V5Provider } = require('./v5-provider');
const { AvaliacaoService } = require('../modules/avaliacao/service'); const { FinService } = require('../modules/financeiro/service');
const { ClinService } = require('../modules/clinico/service'); const { feedAct, voidAct } = require('../adapters/v5-readonly/sync'); const fs = require('fs'), path = require('path');
const { MicrobiotaService } = require('../modules/microbiota/service'); const { CrrtService } = require('../modules/crrt/service'); const { PerfService } = require('../modules/desempenho/service'); const { GasService } = require('../modules/gasometro/service');
function createServices(cfg, deps) {
  deps = deps || {}; const d = deps.db || openDb(cfg.dbFile), db = d.db, v5 = new V5Provider(cfg.v5, deps.v5deps), now = deps.now;
  const avCfg = Object.assign({}, cfg.avaliacao || {}); const auth = new Auth({ db, now, idleMin: cfg.sessaoInactividadeMin });
  let clin = null; const cinfo = id => clin ? clin.avalInfo(id) : null; // o CÉIDOSE é a fonte principal dos doentes
  const aval = new AvaliacaoService({ db, now, patientInfo: cinfo, gasInterpreter: v5.gasInterpreter(), config: avCfg });
  const fin = new FinService({ db, now, patientInfo: id => { const i = cinfo(id); return i ? { name: i.name } : null; }, currency: cfg.moeda || 'AOA' });
  const perf = new PerfService({ db, now, secret: cfg.segredoDesempenho });
  const gas = new GasService({ db, patientResolver: id => { const i = cinfo(id); return i ? { id, name: i.name, bed: i.bed } : null; }, config: cfg.gasometro || {} });
  let actTypes = []; try { actTypes = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'actos.json'), 'utf8')).actos; } catch (e) { }
  const feedCfg = { perf, fin, config: (cfg.v5 || {}).sync };
  clin = new ClinService({ db, now, actTypes, onAct: a => feedAct(feedCfg, a), onVoid: (a, why) => voidAct(feedCfg, a, why) });
  let crrtCfg = {}; try { crrtCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'crrt.json'), 'utf8')); } catch (e) { }
  const crrt = new CrrtService({ db, now, config: crrtCfg, tzOffsetMin: deps.tzOffsetMin, patientInfo: id => { const p = clin._row(id), v = clin._view(p); return { id: v.id, name: v.name, weight: v.weight, service: v.service, bed: v.bed, status: v.status, adm: v.adm }; } });
  let microCfg = {}; try { microCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'microbiota.json'), 'utf8')); } catch (e) { }
  const patView = p => { const v = clin._view(p); return { id: v.id, name: v.name, process: v.process, sex: v.sex, ageLabel: v.ageLabel, service: v.service, bed: v.bed, status: v.status }; };
  const micro = new MicrobiotaService({ db, now, config: microCfg, hospital: (cfg && cfg.hospitalNome) || 'CÉIDOSE', patientInfo: id => patView(clin._row(id)), patientList: () => clin.db.prepare('SELECT * FROM cl_patients ORDER BY name').all().map(patView) });
  return { driver: d.driver, db, cfg, cfgFile: deps.cfgFile || null, auth, v5, clin, crrt, micro, aval, fin, perf, gas, close() { try { gas.stop(); } catch (e) { } try { db.close(); } catch (e) { } } };
}
module.exports = { createServices };
