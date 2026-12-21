'use strict';
// Uso: node tools/criar-utilizador.js <ficheiro.db> <id> "<Nome>" <papel> <PIN> [serviço]
const { openDb } = require('../app/db'); const { Auth } = require('../app/auth');
const [f, id, name, role, pin, service] = process.argv.slice(2);
if (!pin) { console.error('Uso: node tools/criar-utilizador.js <db> <id> "<Nome>" <papel> <PIN> [serviço]'); process.exit(1); }
const { db } = openDb(f); new Auth({ db }).createUser({ id, name, role, label: role, service: service || null }, pin); console.log('Utilizador criado:', id);
