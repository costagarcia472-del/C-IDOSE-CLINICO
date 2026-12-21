'use strict';
// Perfil do equipamento, lido de config/edan-i15.profile.json (ou de outro ficheiro indicado).
// Se o ficheiro faltar ou estiver inválido, usa-se o perfil genérico embutido e o erro fica em profile.error.
const fs = require('fs');
const path = require('path');
const DEFAULT_PATH = path.join(__dirname, '..', '..', 'config', 'edan-i15.profile.json');
const FALLBACK = {
  hl7: { version: '2.3.1', appName: 'CEIDOSE', facilityName: 'HOSPITAL', deviceApp: 'EDANi15', deviceFacility: 'LAB', resultType: 'ORU^R01', orderType: 'ORM^O01', commandType: 'EQU^U01', commandSegment: 'ZCM', statusSegment: 'ZST', worklistQueryType: 'QRY^Q01', worklistResponseType: 'RSP^K11', commands: ['PING', 'STATUS', 'RESEND', 'CANCEL', 'CALIB', 'QC'] },
  analyteAliases: {}, ranges: null,
};
let current = null;
function merge(base, over) { const o = Object.assign({}, base); Object.keys(over || {}).forEach(k => { o[k] = (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object') ? Object.assign({}, base[k], over[k]) : over[k]; }); return o; }
function load(file) {
  let p = JSON.parse(JSON.stringify(FALLBACK)); p.error = null; p.file = null;
  try { const j = JSON.parse(fs.readFileSync(file || DEFAULT_PATH, 'utf8')); p = merge(p, j); p.file = file || DEFAULT_PATH; p.error = null; }
  catch (e) { p.error = 'Perfil não carregado (' + e.message + '): a usar perfil genérico embutido'; }
  current = p; return p;
}
function get() { return current || load(); }
module.exports = { load, get, DEFAULT_PATH };
