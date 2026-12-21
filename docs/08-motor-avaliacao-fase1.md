# Motor de Avaliação Clínica — Fase 1 (fundação + NEWS, NEWS2, Glasgow)

Módulo `modules/avaliacao/` (novo, isolado). Não altera o v5 nem os módulos existentes; lê o v5 só pelo adaptador de leitura (`V5Reader.vitals()` / `patientInfo()`).

## Decisões acordadas e como ficaram
1. **PEWS Brighton** — Fase 2 (versão e critérios identificados em cada resultado).
2. **NEWS2 escala 2 de SpO₂** — só com ordem médica: exige médico responsável, referência da gasometria que confirma insuficiência respiratória hipercápnica e alvo prescrito 88–92 %; regista quem registou e o responsável; o resultado mostra a escala usada e o responsável. NEWS (2012) nunca usa escala 2.
3. **SOFA clássico do v5** — Fase 3 (sem SOFA-2).
4. **Alertas** — Fase 4; já nesta fase o resultado traz a classificação de risco e a monitorização mínima dos critérios publicados do RCP (texto de apoio). Prazos de reavaliação configuráveis.
5. **Histórico de observações** — `av_observations` (append-only). Os valores do v5 (que só guarda o último) são copiados por importação idempotente, sem escrever no v5.
6. **Validação clínica** — por score e versão (`av_validations`); em modo `producao` sem validação o score devolve `nao-validado` e não calcula; em modo `validacao` calcula com o rótulo "NÃO VALIDADO CLINICAMENTE — apenas teste". Ficha gerada: `docs/07-ficha-validacao-fase1.md`.

## Garantias testadas (`tests/avaliacao.test.js`, 50 testes)
- Fronteiras de todas as bandas NEWS/NEWS2 (incl. escala 2), ACVPU, risco; casos calculados à mão.
- **Dado em falta nunca é normal nem zero**: sem O₂ ≠ ar ambiente; sem consciência ≠ Alerta; sem componente do Glasgow ≠ 1; NT não soma; incompleto não é gravado como avaliação; parcial rotulado como "não é o score"; um 3 isolado é assinalado mesmo incompleto.
- Desactualizado (> 60 min, configurável), inconsistente (PAS ≤ PAD, conflito no mesmo instante), implausível (recusado, tudo-ou-nada), data no futuro, idade em falta / população não aplicável.
- Rastreabilidade: cada componente aponta a observação, hora e origem; avaliação grava versão do critério, motor, entradas, utilizador e gatilho; tudo imutável (triggers); auditoria de escritas, consultas e recusas; permissões por perfil.
- v5 real: sinais vitais importados da base criada pelo servidor v5, valores implausíveis rejeitados, ficheiro v5 intacto (SHA-256).

## Limites desta fase
- **Sem ecrã** (dashboard na Fase 5): o motor tem API testada, ainda não tem interface.
- O v5 não guarda O₂ suplementar nem nível de consciência: ficam "em falta" até serem registados no motor (nada é assumido).
- Valores por omissão (`config/avaliacao.json`: 60 min de frescura, 30 min de dispersão) são do software, não de nenhum score; a Direcção deve ajustá-los ao protocolo local.
- Aplicável a ≥ 16 anos (NEWS/NEWS2); o RCP pede cautela na gravidez (aviso, não bloqueio).
- Pediatria: versão MSD (Morray 1984/James 1985); o corte lactente < 2 anos é deduzido da idade se o avaliador não indicar a escala.
- Testes em Node 22 (e com as APIs pós-Node 16 removidas); Node 16 real fica para o GitHub Actions.
