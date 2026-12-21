'use strict';
// Cria uma base v5 usando o SERVIDOR v5 REAL (HTTP /api/login e /api/tx, com RBAC, validação e auditoria do v5).
// Serve para testes e para a prova: não existe aqui nenhuma base de um hospital. Não altera ficheiros do v5 (só os importa).
// uso: node tools/v5-make-db.js <pasta-do-v5 (ceidose-lan)> <pasta-de-dados-temporaria>
const http = require('http'), path = require('path'), fs = require('fs');
async function make(v5dir, dir, scenario) {
  const { createApp } = require(path.join(v5dir, 'server', 'server')); const auth = require(path.join(v5dir, 'server', 'auth'));
  const app = createApp({ allowInsecureHttp: true, host: '127.0.0.1', port: 0, dataDir: path.join(dir, 'data'), backupDir: path.join(dir, 'bk'), logDir: path.join(dir, 'logs') });
  const addr = await app.listen(); const base = { host: '127.0.0.1', port: addr.port };
  const rq = (method, p, body, jar) => new Promise((res, rej) => { const d = body ? JSON.stringify(body) : null; const h = { 'User-Agent': 'prova/1', 'Content-Type': 'application/json' }; if (d) h['Content-Length'] = Buffer.byteLength(d); if (jar && jar.cookie) h.Cookie = jar.cookie; if (jar && jar.csrf && method !== 'GET') h['X-CSRF-Token'] = jar.csrf;
    const r = http.request(Object.assign({ method, path: p, headers: h }, base), s => { const c = []; s.on('data', x => c.push(x)); s.on('end', () => { const sc = s.headers['set-cookie']; if (sc && jar) jar.cookie = sc[0].split(';')[0]; let j = null; try { j = JSON.parse(Buffer.concat(c).toString()); } catch (e) { } res({ status: s.statusCode, json: j }); }); }); r.on('error', rej); if (d) r.write(d); r.end(); });
  const svc = app.db.prepare('SELECT id, name FROM services ORDER BY created_at LIMIT 1').get(); const now = new Date().toISOString(); const out = { service: svc, users: {}, ids: {} };
  const mk = async (username, name, category, role, services) => { const id = 'usr_' + username; app.db.prepare('INSERT INTO users(id,username,name,category,role,status,pw_hash,must_change,extra_perms,services,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, username, name, category, role, 'active', await auth.hashPassword(app.keys.pepper, 'Prova-Segura#2026'), 0, '[]', JSON.stringify(services), now, now); out.users[username] = { id, name, category, role }; return id; };
  const login = async u => { const jar = {}; const r = await rq('POST', '/api/login', { username: u, password: 'Prova-Segura#2026' }, jar); if (r.status !== 200) throw new Error('login v5 falhou: ' + JSON.stringify(r.json)); const me = await rq('GET', '/api/me', null, jar); jar.csrf = me.json.user.csrf; return jar; };
  await scenario({ app, svc, mk, login, tx: (jar, ops) => rq('POST', '/api/tx', { ops }, jar), out });
  const file = path.join(dir, 'data', 'ceidose.sqlite');
  await app.close(); // fecha a ligação (WAL é consolidado no ficheiro)
  return { file, out };
}
module.exports = { make };
