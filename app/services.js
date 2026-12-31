'use strict';
// Liga todos os módulos à base de dados local e ao provider do v5. Um único sítio de "wiring".
const { openDb } = require('./db'); const { Auth } = require('./auth'); const { V5Provider } = require('./v5-provider');
const { AvaliacaoService } = require('../modules/avaliacao/service'); const { FinService } = require('../modules/financeiro/service');
const { ClinService } = require('../modules/clinico/service'); const { feedAct, voidAct } = require('../adapters/v5-readonly/sync'); const fs = require('fs'), path = require('path');
const { MicrobiotaService } = require('../modules/microbiota/service'); const { ProcessoService } = require('../modules/processo/service'); const { RegistosService } = require('../modules/processo/registos'); const { TerapeuticaService } = require('../modules/terapeutica/service'); const { DialiseService } = require('../modules/dialise/service'); const { DialiseGuiadaService } = require('../modules/dialise/guiada'); const { CrrtService } = require('../modules/crrt/service'); const { PerfService } = require('../modules/desempenho/service'); const { GasService } = require('../modules/gasometro/service');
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
  let rxCfg = {}; try { rxCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'farmacos.json'), 'utf8')); } catch (e) { }
  const rxView = p => { const v = clin._view(p); return { id: v.id, name: v.name, process: v.process, sex: v.sex, age: v.age, ageLabel: v.ageLabel, weight: v.weight, dx: v.dx, service: v.service, bed: v.bed, status: v.status }; };
  const terap = new TerapeuticaService({ db, now, config: rxCfg, hospital: (cfg && cfg.hospitalNome) || 'CÉIDOSE', patientInfo: id => rxView(clin._row(id)), patientList: () => clin.db.prepare('SELECT * FROM cl_patients ORDER BY name').all().map(rxView) });
  let dlCfg = {}; try { dlCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'dialise.json'), 'utf8')); } catch (e) { }
  const dial = new DialiseService({ db, now, config: dlCfg, hospital: (cfg && cfg.hospitalNome) || 'CÉIDOSE', patientInfo: id => rxView(clin._row(id)), patientList: () => clin.db.prepare('SELECT * FROM cl_patients ORDER BY name').all().map(rxView) });
  let dgRaw = '{}', dxRaw = '{}', dgCfg = {}; try { dgRaw = fs.readFileSync(path.join(__dirname, '..', 'config', 'dialise-guiada.json'), 'utf8'); dgCfg = JSON.parse(dgRaw); } catch (e) { } try { dxRaw = fs.readFileSync(path.join(__dirname, '..', 'config', 'dialise.json'), 'utf8'); } catch (e) { }
  let appVer = '0'; try { appVer = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version; } catch (e) { }
  const dialg = new DialiseGuiadaService({ db, now, dial, config: dgCfg, appVersion: appVer, hashes: { dialise: require('crypto').createHash('sha256').update(dxRaw).digest('hex'), guiada: require('crypto').createHash('sha256').update(dgRaw).digest('hex') }, patientList: () => clin.db.prepare('SELECT * FROM cl_patients ORDER BY name').all().map(rxView), vasoIds: ((rxCfg && rxCfg.farmacos) || []).filter(f => f.classe === 'vaso').map(f => f.id), hospital: (cfg && cfg.hospitalNome) || 'CÉIDOSE', patientInfo: id => rxView(clin._row(id)) });
  const proc = new ProcessoService({ db, now, patientInfo: id => rxView(clin._row(id)), terap, gas });
  const reg = new RegistosService({ db, now, patientInfo: id => rxView(clin._row(id)), proc });
  return { reg, proc, driver: d.driver, db, cfg, cfgFile: deps.cfgFile || null, auth, v5, clin, crrt, micro, terap, dial, dialg, aval, fin, perf, gas, close() { try { gas.stop(); } catch (e) { } try { db.close(); } catch (e) { } } };
}
module.exports = { createServices };
