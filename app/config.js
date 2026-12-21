'use strict';
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const DEFAULTS = { sessaoInactividadeMin: 30, moeda: 'AOA', avaliacao: { modo: 'producao' }, v5: { dir: null, dbFile: null, cacheSeconds: 30 }, gasometro: {} };
function loadConfig(dir, resources) {
  let user = {}; const f = path.join(dir, 'ceidose.config.json'); try { user = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw new Error('ceidose.config.json inválido: ' + e.message); }
  const cfg = Object.assign({}, DEFAULTS, user); cfg.v5 = Object.assign({}, DEFAULTS.v5, user.v5 || {}); cfg.avaliacao = Object.assign({}, DEFAULTS.avaliacao, user.avaliacao || {});
  if (!cfg.v5.dir) { const bundled = path.join(resources, 'v5'); if (fs.existsSync(path.join(bundled, 'public', 'app.html'))) cfg.v5.dir = bundled; } // v5 incluído na instalação (só o app.html, lido)
  cfg.dbFile = path.join(dir, 'ceidose.db'); const sf = path.join(dir, 'ceidose.secret'); if (!fs.existsSync(sf)) fs.writeFileSync(sf, crypto.randomBytes(32).toString('hex'), { mode: 0o600 }); cfg.segredoDesempenho = fs.readFileSync(sf, 'utf8').trim(); return cfg;
}
module.exports = { loadConfig, DEFAULTS };
