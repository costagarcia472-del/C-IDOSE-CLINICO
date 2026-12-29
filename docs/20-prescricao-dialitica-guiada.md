# 20. Prescrição dialítica guiada (v0.9.0)

Camada nova sobre a calculadora dialítica (v0.8.0, intocada). Módulo `Prescr. diálise`, perfis: Médico, Enfermagem, Chefe de Serviço (só o seu serviço), Direcção; Laboratório só vê o separador **Análises**.

## Lógica
1. **Peso actual**: lido do processo do doente (`cl_patients.weight`). Não existe campo de peso na prescrição; um valor enviado à força é ignorado. Sem peso registado: bloqueia.
2. **Exames**: Hct, K+, Na+, HCO3, Ca ionizado e lactato vêm da gasometria **validada e vinculada** (EDAN i15). Ureia, creatinina, fosfato e cálcio total não tinham fonte no sistema: há agora um registo de análises (imutável, com conversão de unidades e verificação de plausibilidade). Entre as duas fontes vale a colheita mais recente.
3. **Máquina e limites**: PrismaFlex, Aquarius+ e Fresenius 5008 (limites por máquina em `config/dialise.json`; o que não está confirmado nos manuais fica «não configurado»).
4. **Dose prescrita e dose realmente entregue**: a prescrita vem da calculadora; a entregue = dose corrigida × tempo efectivo ÷ duração da sessão, com as paragens registadas (intervalos sobrepostos contam uma vez). Intermitente: tempo entregue face ao prescrito, sangue processado e UF estimada (Kt/V real exige ureia pós ou leitura da máquina: não é estimado).
5. **Avisos**: fracção de filtração alta; risco de coagulação (FF, Hct alto, Qb baixo, sem anticoagulação, ≥ 3 paragens em 24 h; 2 ou mais factores exigem justificação); citrato (dose mmol/L, razão Ca total/ionizado, Ca total a subir, razão a subir); UF líquida agressiva ou com instabilidade registada (PAM e vasopressor prescrito).
6. **Proposta -> aprovação**: Enfermagem ou Médico propõem; só o Médico aprova (ou rejeita) com PIN. Ao aprovar, o sistema **relê** peso, exames, TA e vasopressores: se algo mudou ou deixou de ser válido, recusa. A proposta expira (4 h). Avisos «justificar» exigem justificação do médico (≥ 10 caracteres).
7. **Auditoria**: cada proposta guarda um instantâneo imutável com os dados usados (valor, fonte, hora, id), entradas, fórmulas, avisos e versões (motor DG-1.0, app, SHA-256 de `dialise.json` e `dialise-guiada.json`) e o seu hash; a aprovação guarda outro hash (instantâneo + médico + hora + justificação).
8. **Dado essencial em falta**: a proposta fica **bloqueada** e o ecrã lista cada item, o motivo e onde o obter. Nunca se assume um valor normal.

## Dados essenciais (configuráveis, por validar)
Contínua: peso, Hct, ureia, creatinina, K, Na, HCO3, Ca ionizado, fosfato, lactato (+ Ca total com citrato). Intermitente: peso, peso seco, ureia, creatinina, K, Na, HCO3 (+ Hct em HDF). Com UF > 0: TA registada. Idade máxima dos dados: gasometria 12 h, análises 24 h, TA 4 h, vasopressor 24 h.

## Tabelas novas
`dg_labs`, `dg_prescricoes`, `dg_sessoes`, `dg_paragens`, `dg_logs` (UUID; sem DELETE; imutáveis por trigger; anulação com motivo). Nenhuma tabela existente foi alterada.

## Limites conhecidos
- Todas as janelas, limiares e referências estão **por validar** clinicamente (`config/dialise-guiada.json`).
- O peso não tem histórico nem data no processo: mostra-se o valor registado, sem data; confirme o peso à cabeceira.
- A TA e os vasopressores só contam se estiverem registados (Avaliação e Terapêutica).
- Não verificado em Windows 7 nem com máquinas reais.
