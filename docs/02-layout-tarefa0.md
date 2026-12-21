# Fase 2 — Tarefa 0: novo layout (menu lateral, barra superior, dashboard) + ecrã Laboratório / Gasometria

## Ficheiros novos (pasta renderer/)
theme.css (folha única de estilo e componentes), components.js (modal, toasts, tabela com pesquisa/ordenação/paginação, validação, cabeçalho com breadcrumbs), shell.js (menu, barra superior, atalhos, sessão), pages/dashboard.js, pages/gasometria.js, pages/outros.js (telas ainda não construídas, assinaladas como tal), demo-api.js (dados FICTÍCIOS no navegador), index.html, build_demo.py (gera CEIDOSE_V6_LAYOUT_DEMO.html), tests/layout.test.py.

## O que foi feito
- Menu lateral fixo e recolhível (Dashboard, Pacientes, Atendimento, Laboratório/EDAN i15, Internamento, Farmácia, Financeiro, Desempenho, Relatórios, Configurações). Barra superior com pesquisa global, nome do hospital, utilizador e função, notificações, estado Online/Offline e Sair.
- Dashboard com cartões, gráfico simples, últimas actividades e atalhos.
- Padrão de tela: breadcrumbs, título, filtros, tabela e botão principal. Modais de confirmação, avisos imediatos, validação visual em português, Ctrl+S, Ctrl+N, Esc.
- Identidade samacaca discreta: faixa de 6 px no topo, faixa suave (18%) na base do menu, sublinhado da aba activa e versão mais visível no login. Nunca atrás de tabelas, formulários ou texto.
- Ecrã Laboratório / Gasometria: semáforo do equipamento, Testar Conexão, Status, Ping, QC, Calibração, resultados com filtros e detalhe, fila de vinculação, pedidos, log de comunicação, configuração, simulador, resultado manual, correcção com motivo.
- Perfis na demonstração: o médico pede mas não envia comandos; o farmacêutico não acede ao laboratório; Financeiro e Desempenho só aparecem aos perfis previstos.

## Testes (44 verificações no Chromium, 1366×768 e 1920×1080)
Sem scroll horizontal em todas as telas e separadores, alvos de clique ≥ 44 px, fonte mínima ≥ 14 px, atalhos, validação, alerta crítico, vinculação, semáforo vermelho, repetições de ACK, perfis, modo offline, menu recolhido e zero erros de JavaScript.

## Limites
1. A demonstração corre num navegador com um simulador em JavaScript. NÃO está ligada ao GasService real (Node/SQLite); a ligação por IPC (Electron) é a fase de empacotamento. O contrato da API está em demo-api.js.
2. As telas existentes do v5 (Pacientes, Atendimento, Internamento, Farmácia, Relatórios) ainda NÃO estão dentro do novo layout: aparecem como marcadores. Incorporá-las exige uma camada de adaptação sobre o código v5, a aprovar por si antes (regra "não alterar o código antigo").
3. Não foi feito teste com leitor de ecrã nem em ecrãs Windows reais; só o Chromium. Contraste verificado a olho e por cores, não com ferramenta.
4. Financeiro e Desempenho são apenas marcadores (Tarefas 2 e 1). O nome do hospital é um texto fixo.

## Revisão visual (fase 2b)
Ícones SVG de linha fina (1,6 px) sem emojis; menu claro com secções (Principal, Clínico, Gestão); faixa samacaca de 4 px a 10% só no topo; dashboard em grelha (4 cartões, gráfico + actividades + atalhos lado a lado); cartões com ícone à direita; botão primário azul sem borda vermelha; avatar com iniciais; 50 verificações no navegador.

## Perfil do equipamento
config/edan-i15.profile.json guarda tipos de mensagem, segmentos de comando/estado, nomes dos parâmetros e intervalos. É um perfil GENÉRICO; ajustar quando houver o manual da EDAN, sem mexer no código. As permissões (PERMS em service.js): médico pede gasometrias; comandos só laboratório, enfermagem e direcção.
