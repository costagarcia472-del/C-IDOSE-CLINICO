# Motor de Avaliação Clínica — Fase 5 e guia final

## O que a Fase 5 acrescenta
- **Painel clínico "Avaliação clínica"** (`renderer/pages/avaliacao.js`): por doente — alertas (com fonte, desde quando, reconhecer), cartões de scores (total, nível, data, origem motor/v5, "não validado", o que falta quando incompleto), reavaliações, lacunas/relações, tendências (gráfico + variação), gasometria (interpretação do v5 + limitações), medidas sugeridas (adoptada / não aplicável com motivo / adiada). Clicar num score abre o detalhe: cada item, valor, pontos, fonte e hora, critérios, versão, motor e, se vier do v5, o hash do `app.html`.
- **Ecrã de registo** gerado a partir dos metadados do motor (`formMeta`): só se regista o que foi observado; campo em branco não é registado nem assumido normal; valor implausível/inválido é recusado com a razão.
- **Âmbito por serviço**: o Chefe de Serviço só acede a doentes do seu serviço (todas as consultas e exportações); serviço do doente desconhecido ou chefe sem serviço ⇒ recusa; recusas auditadas. Direcção, médico e enfermagem não são limitados por serviço; faturação não tem acesso.
- **Exportação** (`exportPatient`): HTML imprimível, CSV (Excel, com BOM) e JSON, com componentes, fontes, versões, validação, observações, medidas e reconhecimentos; HTML escapado; cada exportação é auditada.
- **Desempenho** (motor, SQLite em memória, 100 doentes × 30 registos): panorama, alertas e exportação < 250 ms cada (medido: poucos ms). Ver limite abaixo sobre gravação em disco.

## Testes (todos passam; Node 22 + simulador de Node 16)
avaliação Fase 1: 50 · Fase 2: 33 · Fase 3: 17 (base v5 real) · Fase 4: 19 · Fase 5: 10 · interface do painel: 29 (1366/768/360 px, sem scroll horizontal, sem erros de consola) · regressão: layout 50, layout2 40, desempenho UI 27, prova v5 9, adaptador v5 18, gasometria 31, financeiro 16, desempenho 23.

## Como o painel recebe os dados
No browser de demonstração (`CEIDOSE_V6_AVALIACAO.html`) lê um instantâneo gerado pelo motor real sobre uma base v5 de teste (`tools/aval-snapshot.js`); os doentes são fictícios. No aplicativo Windows o mesmo contrato `api.aval.*` terá de ser servido por IPC ao motor (ainda por ligar no Electron). O registo e as decisões do painel de demonstração não são gravados.

## Antes de qualquer uso real
1. Validação clínica assinada por score e versão (`docs/07`, `docs/09`; APACHE II/SOFA: versão `Classico-v5(scores-v4.0)`). Sem ela, o modo produção bloqueia.
2. Rever e aprovar `config/cuidados.json` (rascunho meu) e definir intervalos de reavaliação (`setReassessment`), scores de rotina e cortes do Morse segundo o protocolo local.
3. Conferir descritores de NIHSS/Braden/Morse/RASS/Ramsay e a citação do PEWS Brighton.
4. Ligar ao Electron (IPC), confirmar Node 16/Windows 7 e testar em hardware real.

## Limites conhecidos
- Gravação em disco com `better-sqlite3` nunca foi executada aqui (npm bloqueado); medi só com SQLite em memória. Cada registo faz várias gravações: deve ser envolvido numa transacção no Electron e medido em Windows 7.
- Alertas são calculados quando consultados; não há notificações push/sonoras.
- Sincronização UUID com servidor central e permissões de utilizadores reais (o painel usa os perfis do demonstrador) por ligar.
- APACHE II/SOFA dependem do `app.html` do v5 presente na instalação; se o v5 mudar a estrutura, a ponte falha de forma explícita.
- CURB-65 do v5 não foi importado; SOFA-2 não existe (decisão 3).
