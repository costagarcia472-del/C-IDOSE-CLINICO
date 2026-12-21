# Fase 11 — Aplicação Electron, IPC e instalador (GitHub Actions)

## O que este pacote contém
- `app/` — processo principal Electron (`main.js`), `preload.js` (única ponte, `contextIsolation`, sem `nodeIntegration`), `ipc.js` (lista fechada de canais; identidade vem sempre da sessão do processo principal), `auth.js` (PIN com scrypt, bloqueio, expiração por inactividade, auditoria), `services.js`, `v5-provider.js` (leitura do v5, só leitura), `config.js`.
- `renderer/real-api.js`, `shell-real.js`, `build_real.py` → `dist/index.html` (interface real, sem dados fictícios): login com PIN, **Avaliação clínica**, **Sistema** (estado do v5, importação, registo de validação clínica, criação de utilizadores).
- `vendor/v5/public/app.html` — o v5, **sem alterações**, empacotado como recurso (`resources/v5/public/app.html`).
- `package.json` completo, `.github/workflows/build.yml`, `tools/smoke-node16.js`, `tests/run-all.js`.

## Criar o repositório e o .exe
1. Crie um repositório no GitHub e envie o conteúdo desta pasta (não o zip da fase 10).
2. O Actions corre: Node 16 → `npm install` → `smoke-node16` → testes → interface → `electron-builder` (x64 + ia32) → artefacto `CEIDOSE-instalador`.
3. Descarregue o `.exe` em Actions → execução → Artifacts.

## Primeiro arranque
Sem utilizadores, o ecrã de entrada pede nome e PIN (6–12 algarismos) da **Direcção**; só funciona uma vez. Depois a Direcção cria os restantes em Sistema → Criar utilizador. Alternativa por linha de comandos: `node tools/criar-utilizador.js <db> <id> "<Nome>" <papel> <PIN> [serviço]`.

## Configuração (`ceidose.config.json` na pasta de dados do utilizador)
`v5.dir` (pasta do v5 com a base), `v5.dbFile`, `avaliacao.modo` (`producao` por defeito: só scores com validação clínica registada), `sessaoInactividadeMin`, `moeda`, `gasometro`. O segredo do módulo de desempenho é gerado uma vez por instalação (`ceidose.secret`).

## Actualização (fase 11d)
- Fluxo com cinco blocos; `verificar` lista os ficheiros em falta. Instalador de 64 bits garantido; o de 32 bits tenta-se à parte (não bloqueia).
- Removido `serialport` (não compila no Electron 22 e prendia o instalador). A ligação ao analisador por rede mantém-se.
- Política de segurança da interface passou para o `<meta>` do `index.html` (os ficheiros locais não recebem cabeçalhos).
- Ícone, nome dos instaladores (`CEIDOSE-Setup-<versão>-<arq>.exe`), `README.md` e `ENVIAR-PARA-GITHUB.bat`.

## O que NÃO está feito / não verificado
- **Electron 22, better-sqlite3 8.7.0, electron-builder 23.6 e Node 16/Windows 7 nunca foram executados aqui.** As versões estão por confirmar: a primeira execução do CI é a prova. Se falhar, envie-me o log.
- Interface real só liga Avaliação clínica e Sistema. Financeiro, Desempenho, Laboratório/Gasometria, Dashboard e Pacientes têm canais IPC (testados) mas ainda não têm página real.
- Resultados do i15 ainda não entram no painel de avaliação; sincronização UUID com servidor central não implementada; turnos/ponto e cobrança diária automática por fazer.
- Em produção nenhum score calcula até a Direcção registar a validação clínica assinada (docs/09–10). Aprovar `config/cuidados.json`; definir reavaliação, rotina e pontos de corte de Morse pelo protocolo local.
- Testes automáticos usam Node 22 com shim; o Windows 7 exige teste real no hospital.
