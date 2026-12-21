# Motor Integrado de Avaliação Clínica — auditoria e plano

## 1. Auditoria do que existe (v5 + CÉIDOSE Windows)
| Área | Estado actual | Consequência para o motor |
|---|---|---|
| Scores v5 (`30_scores.js`, engine `scores-v4.0`) | APACHE II, SOFA (clássico, não SOFA-2), CURB-65. Parâmetros ligados à ficha/exame físico/gasometria, unidades, intervalos plausíveis, "em falta ≠ normal", avaliação fixada e auditada | **Reutilizar**, não reescrever. Não existem NEWS/NEWS2, PEWS, Morse, Braden, Glasgow (só como campo do APACHE/SOFA), RASS, NIHSS, Ramsay, CAM-ICU |
| Gasometria | `interpretGasometry` (Boston/Stewart, tipo de amostra) no v5; módulo `gasometro` (EDAN i15, ranges, ordens, validação) no Windows | **Manter e consumir** o resultado; nunca recalcular |
| Sinais vitais | `p.exameFisico`: FC, FR, TAs, TAd, T, SpO2, glicemia, CRT, com `_ts_<campo>`. **Guarda só o último valor (sobrescreve)** | Não há série temporal → tendências exigem um registo novo de observações (append-only). Faltam: O2 suplementar, AVPU/consciência, diurese horária, dor |
| Neurológico | texto livre; GCS só como entrada manual dos scores | Glasgow, RASS, Ramsay, CAM-ICU, NIHSS precisam de registo estruturado novo |
| Enfermagem | colecção `indicators` (indicadores) e `procedures`/`devices`/`dialysis`/`admins` | Base para ligar scores a actividades e medidas preventivas |
| Laboratório | campos soltos (creatinina na ficha; Na/K/pO2 via gasometria; resto manual nos scores) | Sem colecção de laboratório; o motor lê o que existe e marca o resto como falta |
| Evolução clínica | `p.historia` e notas; sem evolução diária estruturada | Fica como fonte de texto; não se inventa dado |
| Modelo de dados v5 | docs JSON por colecção; permissões por colecção (`rbac.js`) | Adaptador só-de-leitura já aprovado (regras 1–5) serve de porta de entrada |
| CÉIDOSE Windows | módulos isolados desempenho/financeiro/gasometro + adaptador v5 | O motor entra como módulo novo `modules/avaliacao/`, sem tocar no v5 |

## 2. Arquitectura proposta (camada, não calculadoras)
`modules/avaliacao/`: 
- **registo**: definições de score versionadas (id, versão, referência, população, parâmetros, regras de aplicabilidade);
- **observações** (append-only, UUID, `sync_state`): sinais vitais e avaliações estruturadas, com origem (v5 / manual / monitor / i15), hora, utilizador;
- **agregador**: junta observações novas + dados lidos do v5 (só leitura) + gasometria existente; aplica validade (intervalos), frescura (idade máxima por parâmetro) e coerência (ex.: PAS<PAD, SpO2>100, GCS fora de 3–15);
- **avaliador**: calcula cada score só quando há dados válidos e aplicáveis; resultado = valor, componentes, dados em falta/desactualizados/inconsistentes, fonte e hora de cada dado, versão do critério;
- **histórico e tendências**: cada avaliação é imutável; comparação entre avaliações e série;
- **alertas e reavaliação**: regras com limiares **publicados** de cada score; avaliações pendentes e prazos configuráveis; reconhecimento de alertas registado;
- **ligação a enfermagem**: tabela de configuração score→medidas a considerar/monitorização (lista editável pela Direcção/chefia; nenhuma prescrição automática);
- **auditoria**: quem registou, calculou, viu e reconheceu o quê (log imutável com triggers, como nos outros módulos);
- **dashboard**: prioridades, alertas, pendentes, evolução, por doente e por serviço.
Princípio: apoio à decisão. Sem diagnóstico, sem prescrição, sem valores "normais" assumidos.

## 3. Fases
1. **Fundação + sinais vitais**: esquema, registo de scores, observações, qualidade de dados, auditoria; NEWS, NEWS2, Glasgow adulto e pediátrico; testes com casos das tabelas publicadas.
2. **Avaliações de enfermagem/neuro**: RASS, Ramsay, CAM-ICU (usa RASS), Braden, Morse, NIHSS, PEWS.
3. **Integração do existente**: APACHE II e SOFA (resultado do motor v5, sem duplicar), gasometria e laboratório; relação entre scores.
4. **Alertas, reavaliação, tendências, ligação a enfermagem**.
5. **Dashboard clínico, permissões, exportação, desempenho e documentação**.

## 4. Decisões que preciso de ti (com a minha proposta)
1. **PEWS**: existem várias versões (Brighton, Monaghan, Bedside PEWS). Proposta: Brighton (comportamento, cardiovascular, respiratório) e versão visível em cada resultado.
2. **NEWS2 escala 2 de SpO2** (alvo 88–92 %): só se um médico a activar para o doente (campo próprio, com quem activou). Por omissão, escala 1.
3. **SOFA**: manter o clássico do v5 (1996) e anotar claramente que não é o SOFA-2.
4. **Alertas**: só limiares publicados de cada score (ex.: bandas de risco do NEWS2); nada inventado por mim. Prazos de reavaliação: configuráveis, com os valores de referência de cada score como ponto de partida.
5. **Novo registo de observações**: o v5 só guarda o último valor. Para tendências, o motor passa a guardar cada medição (novo, sem alterar o v5). Concordas?
6. **Validação clínica**: cada tabela de pontuação será conferida contra a fonte original antes de ser aceite, e a ficha de validação (como a `11-validacao-clinica.docx` do v5) é preenchida por um clínico antes de uso real.
