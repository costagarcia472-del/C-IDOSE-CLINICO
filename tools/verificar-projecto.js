'use strict';
// Verifica se o repositório tem todos os ficheiros necessários ANTES de instalar/compilar. Mensagens em português.
// Uso: node tools/verificar-projecto.js
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
const NECESSARIOS = [
  ['package.json', 'ficheiro principal do projecto (na raiz, não dentro de outra pasta)'],
  ['.github/workflows/build.yml', 'fluxo que gera o instalador (pasta oculta .github, subpasta workflows)'],
  ['app/main.js', 'pasta app'], ['app/preload.js', 'pasta app'], ['app/ipc.js', 'pasta app'], ['app/services.js', 'pasta app'], ['app/auth.js', 'pasta app'], ['app/db.js', 'pasta app'], ['app/config.js', 'pasta app'], ['app/aval-view.js', 'pasta app'], ['app/v5-provider.js', 'pasta app'],
  ['adapters/v5-readonly/import-native.js', 'pasta adapters/v5-readonly'], ['modules/clinico/service.js', 'pasta modules/clinico'], ['modules/clinico/store.js', 'pasta modules/clinico'], ['config/actos.json', 'pasta config'], ['renderer/pages/clinico.js', 'pasta renderer/pages'], ['renderer/pages/gasometria.js', 'pasta renderer/pages'], ['adapters/v5-readonly/readonly-db.js', 'pasta adapters/v5-readonly'], ['adapters/v5-readonly/v5-reader.js', 'pasta adapters/v5-readonly'], ['adapters/v5-readonly/v5-clinical.js', 'pasta adapters/v5-readonly'], ['adapters/v5-readonly/sync.js', 'pasta adapters/v5-readonly'],
  ['modules/avaliacao/service.js', 'pasta modules'], ['modules/financeiro/service.js', 'pasta modules'], ['modules/desempenho/service.js', 'pasta modules'], ['modules/gasometro/service.js', 'pasta modules'],
  ['config/avaliacao.json', 'pasta config'], ['config/cuidados.json', 'pasta config'],
  ['renderer/build_real.py', 'pasta renderer'], ['renderer/index.html', 'pasta renderer'], ['renderer/theme.css', 'pasta renderer'], ['renderer/components.js', 'pasta renderer'], ['renderer/real-api.js', 'pasta renderer'], ['renderer/shell-real.js', 'pasta renderer'], ['renderer/pages/avaliacao.js', 'pasta renderer/pages'],
  ['renderer/assets/logo-tribal.png', 'pasta renderer/assets'], ['renderer/assets/logo-icone.png', 'pasta renderer/assets'], ['renderer/assets/logo-nome.png', 'pasta renderer/assets'],
  ['vendor/v5/public/app.html', 'o v5 (sem alterações) que vai dentro do instalador'],
  ['tools/smoke-node16.js', 'pasta tools'], ['tests/run-all.js', 'pasta tests'], ['build/icon.png', 'ícone do instalador (pasta build)'],
];
const falta = NECESSARIOS.filter(([f]) => !fs.existsSync(path.join(raiz, f)));
// ficheiros com nome errado que vimos acontecer ao copiar à mão
const dicas = [];
if (fs.existsSync(path.join(raiz, 'workflow'))) dicas.push('Existe um ficheiro "workflow" na raiz: apague-o; o correcto é .github/workflows/build.yml.');
if (fs.existsSync(path.join(raiz, '.git', 'workflow')) || fs.existsSync(path.join(raiz, '.github', 'workflow'))) dicas.push('A pasta chama-se "workflow" (singular): deve ser "workflows" (com s).');
try { const p = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')); if (p.optionalDependencies && p.optionalDependencies.serialport) dicas.push('package.json tem "serialport" em optionalDependencies: apague-o (não compila no Electron 22 e prende o instalador).'); } catch (e) { if (!falta.some(x => x[0] === 'package.json')) dicas.push('package.json inválido: ' + e.message); }
if (falta.length || dicas.length) {
  console.error('\nPROJECTO INCOMPLETO — corrija antes de continuar:\n');
  falta.forEach(([f, d]) => console.error('  FALTA  ' + f + '   (' + d + ')'));
  dicas.forEach(d => console.error('  AVISO  ' + d));
  console.error('\nDica: envie o CONTEÚDO da pasta ceidose-win (incluindo a pasta oculta .github), não o zip.\n');
  process.exit(1);
}
console.log('Projecto completo: ' + NECESSARIOS.length + ' ficheiros essenciais presentes.');
