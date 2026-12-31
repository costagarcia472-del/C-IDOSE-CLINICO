'use strict';
const { spawnSync } = require('child_process'); const path = require('path');
const T = ['gasometro', 'financeiro', 'desempenho', 'adapter-v5', 'avaliacao', 'avaliacao-fase2', 'avaliacao-fase3', 'avaliacao-fase4', 'avaliacao-fase5', 'app', 'clinico', 'crrt', 'microbiota', 'terapeutica', 'dialise', 'dialise-guiada', 'processo', 'registos'];
let bad = 0; for (const t of T) { const r = spawnSync(process.execPath, ['--no-warnings', path.join(__dirname, t + '.test.js')], { stdio: 'inherit' }); if (r.status) { bad++; console.error('FALHOU:', t); } }
process.exit(bad ? 1 : 0);
