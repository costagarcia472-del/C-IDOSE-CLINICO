'use strict';
// Servidor de teste: expõe o roteador IPC real por HTTP para a interface real (dist/index.html) correr em Chromium.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { createServices } = require('../app/services'); const { createRouter } = require('../app/ipc'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cei-')); 
const S = createServices({ dbFile: path.join(dir, 'c.db'), v5: process.env.V5_DB ? { dbFile: process.env.V5_DB, dir: process.env.V5_DIR, cacheSeconds: 0 } : {}, avaliacao: { modo: 'validacao' } }, { cfgFile: path.join(dir, 'ceidose.config.json') }); const R = createRouter(S, { pickFile: async k => process.env.PICK_PATH || null });
http.createServer(async (q, s) => { if (q.method === 'GET') { s.setHeader('content-type', 'text/html'); return s.end(fs.readFileSync(path.join(__dirname, '../dist/index.html'))); }
  let b = ''; q.on('data', d => b += d); q.on('end', async () => { const m = JSON.parse(b || '{}'); const r = m.sync ? R.callSync(m.k, m.ch, m.a) : await R.call(m.k, m.ch, m.a); s.end(JSON.stringify(r)); }); }).listen(+process.argv[2] || 8765);
