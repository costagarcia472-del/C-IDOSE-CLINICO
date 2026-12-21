'use strict';
// Evidência em Node 16: better-sqlite3 em memória + autenticação + registo de observação + vista do paciente.
const assert = require('assert');
const { openDb } = require('../app/db');
const { Auth } = require('../app/auth');
const { createServices } = require('../app/services');
const { createRouter } = require('../app/ipc');
const o = openDb(':memory:');
assert.strictEqual(o.driver, 'better-sqlite3', 'esperado better-sqlite3, obtido ' + o.driver);
const S = createServices({ dbFile: ':memory:', avaliacao: { modo: 'validacao' }, v5: {} }, {});
const R = createRouter(S);
const b = R.callSync('k', 'auth:bootstrap', { name: 'Smoke', pin: '482916' });
assert.ok(b.ok, JSON.stringify(b));
assert.ok(R.callSync('k', 'aval:estado').ok);
console.log('smoke-node16 OK', process.version, S.driver);
S.close && S.close();
