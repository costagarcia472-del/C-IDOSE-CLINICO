# CÉIDOSE Windows — Fase 1: módulo Laboratório / Gasometria (EDAN i15)

Estado: motor de comunicação, base de dados e simulador implementados e testados (29 testes). O ecrã e o empacotamento .exe vêm nas fases seguintes.

## Ficheiros novos (nada do código antigo foi tocado)
| Ficheiro | Função |
|---|---|
| modules/gasometro/hl7.js | HL7 v2.x: análise, ORU^R01, ORM^O01, ACK, worklist, MLLP |
| modules/gasometro/astm.js | ASTM E1381/E1394: quadros, checksum, registos H/P/O/R/L |
| modules/gasometro/link.js | Ligação TCP (cliente ou servidor) e série RS-232 (opcional); ACK, 3 repetições, reconexão; "Testar Conexão" |
| modules/gasometro/simulator.js | Simulador EDAN i15 |
| modules/gasometro/store.js | Esquema SQL das tabelas novas e triggers de imutabilidade |
| modules/gasometro/service.js | Ordens, resultados, vinculação, correcção, comandos, estado, log, permissões |
| modules/gasometro/ranges.js | Intervalos de referência e críticos configuráveis |
| tools/sim-edan.js | Simulador autónomo no terminal |
| tests/gasometro.test.js | Testes automáticos |

## Tabelas novas (SQLite)
gas_config, gas_orders, gas_results, gas_comm_log, gas_audit. Todas com UUID e coluna sync_state para a sincronização futura. O doente é lido por uma função só de leitura (patientResolver) que o CEIDOSE fornece; o módulo nunca escreve nas tabelas antigas.

## Regras garantidas pela própria base de dados
- Resultados não se apagam nem se alteram (triggers). Correcção = novo registo com `supersedes_uuid` e motivo obrigatório.
- Resultado validado não volta atrás nem muda de doente.
- Log de comunicação e auditoria não se apagam nem se editam.

## Comunicação (CEIDOSE <-> equipamento)
- Ordem (ORM^O01), cancelamento, worklist (o equipamento pede QRY^Q01 e recebe as ordens pendentes), estado, PING, reenvio, cancelar, calibração e QC.
- Cada mensagem espera ACK; sem resposta repete 3 vezes; depois fica "falha-comunicacao" com alerta e o CEIDOSE não bloqueia. Sem ligação, as ordens ficam em fila e seguem ao reconectar.
- Resultado é gravado antes de enviar o ACK. Repetições do mesmo resultado são reconhecidas e não duplicam.
- Estado: verde (pronto), amarelo (a analisar, calibração, sem amostra, sem papel), vermelho (erro, sem reagente, sem ligação).

## Permissões por defeito (configuráveis em PERMS)
- Comandos ao equipamento: laboratório, enfermagem, direcção.
- Pedir exame: também médico (o médico pede; o envio é feito pelo sistema). Validar: laboratório, direcção, médico.
- Configurar: direcção, laboratório.

## O que NÃO está feito ou NÃO está verificado
1. **Protocolo real do i15.** Não tenho o manual de interface LIS/HL7 da EDAN. O que está implementado é um perfil HL7/ASTM genérico. Os nomes dos parâmetros, o formato do ID do doente, os comandos de estado/controlo (aqui mensagens EQU^U01 com segmento ZCM/ZST, inventadas por mim) e a worklist têm de ser confrontados com a documentação do equipamento. Sem o equipamento ou o manual não consigo garantir compatibilidade. Se o i15 só exportar ASTM, estado e comandos não estarão disponíveis.
2. **Equipamento real:** nada foi testado com um i15 físico. Série RS-232 está escrita mas não foi testada.
3. **better-sqlite3 / Electron 22 / Node 16:** os testes correram em Node 22 com `node:sqlite`. A mesma camada deve funcionar com better-sqlite3 (mesma API), mas não foi executada em Node 16 nem em Windows 7.
4. Intervalos de referência e críticos são valores gerais de adulto, a rever pelo laboratório (ficheiro ranges.js).
5. Sem ecrã ainda (precisa do novo layout da Tarefa 0), sem sincronização por UUID com servidor central (fase própria), sem alerta sonoro (o evento `critical` já existe para a interface usar).

## Como testar
1. Testes automáticos: `node --no-warnings tests/gasometro.test.js` (Node 22.5+).
2. Simulador manual, sem equipamento: num terminal `node tools/sim-edan.js 6000 hl7`. No CEIDOSE configure IP 127.0.0.1, porta 6000, modo cliente. Crie um pedido; o terminal mostra o pedido recebido. Escreva `r`, `a` ou `c` para devolver resultado normal, alterado ou crítico; `s sem-reagente` para ver o estado vermelho; `w` para pedir a worklist.
3. Offline: o simulador corre em localhost, sem Internet.
4. Equipamento real (só depois de ter o manual LIS da EDAN): configure IP e porta do i15 (ou modo servidor se o i15 ligar ao PC), use "Testar Conexão", depois PING, depois um pedido e uma amostra de controlo. Valide o mapeamento de parâmetros contra o impresso do aparelho antes de qualquer uso clínico.
