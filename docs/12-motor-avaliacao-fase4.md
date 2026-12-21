# Motor de Avaliação Clínica — Fase 4 (alertas, reavaliação, tendências, medidas de enfermagem)

Código: `modules/avaliacao/fase4.js` (instalado no serviço). Config: `config/avaliacao.json` (tendência, rotina, reavaliação) e `config/cuidados.json` (catálogo de medidas).

## Alertas (`alerts`)
Só de critérios publicados dos próprios scores: cada alerta traz a **fonte**, o score, a avaliação de origem e a data.
- Risco do score (NEWS/NEWS2: bandas e resposta do RCP — único com escalonamento publicado: crítico ≥ 7, urgente 5–6 e um 3 isolado). Nos outros scores a gravidade é só de apresentação (atenção/informativo): não há escalonamento inventado. PEWS: total > 1 remete para a folha de acção local (NHS England); sem limiares próprios.
- Parâmetro isolado com 3 em NEWS incompleto (critério RCP) — não fica em silêncio por o score estar incompleto.
- Qualidade de dados (desactualizado/inconsistente): marcado como "regra do CÉIDOSE, não é critério clínico".
- Reavaliação devida/em atraso; tendência desfavorável (informativa, cálculo do CÉIDOSE, mudança mínima configurável).
- Reconhecer um alerta regista quem e quando mas **não o apaga**.

## Reavaliação (`reassessments`, `setReassessment`)
NEWS/NEWS2: frequência mínima do RCP (0 → 12 h; 1–4 → 4–6 h; um 3 isolado ou 5–6 → 1 h; ≥ 7 → contínua), não alterável. Restantes scores: **sem intervalo até a Direcção o definir**, com referência obrigatória ao protocolo (registo imutável e auditado). Avaliações de rotina pendentes só existem se configuradas por tipo de doente (`rotina`).

## Tendências (`trend`)
Variação, minutos, mínimo/máximo e se é desfavorável conforme a polaridade do score (NEWS/PEWS/Morse/NIHSS/APACHE/SOFA: subir é pior; Glasgow/Braden: descer é pior; RASS/Ramsay: sem direcção universal, depende do alvo prescrito).

## Medidas de enfermagem (`careSuggestions`, `recordCareAction`)
Catálogo configurável por score e nível. É **apoio**: nunca cria tarefas nem ordens. Enquanto o catálogo não for aprovado (responsável + documento no ficheiro), aparece "Catálogo por aprovar pela chefia de enfermagem". A equipa regista adoptada / não aplicável / adiada (motivo obrigatório se não adoptada), ligada à avaliação que a originou.

## Limites e a rever antes do uso real
- O conteúdo do catálogo `cuidados.json` é um rascunho genérico meu: tem de ser revisto e aprovado pela chefia de enfermagem.
- Intervalos de reavaliação (excepto RCP), scores de rotina e mudança mínima de tendência: por omissão vazios/valores do software.
- Ainda sem ecrã nem notificações sonoras/push: os alertas são calculados quando consultados (Fase 5 mostra-os no painel).
- Testes: `tests/avaliacao-fase4.test.js` (19). Node 16 real por confirmar.
