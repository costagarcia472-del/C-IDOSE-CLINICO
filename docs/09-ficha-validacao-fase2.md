# Ficha de validação clínica — Motor de Avaliação (Fase 2)

Gerada automaticamente do código. **Nenhum score pode ser usado em modo de produção sem esta ficha assinada e registada** (menu de validação, Direcção). Cada score tem a sua assinatura.

## RASS (Richmond Agitation-Sedation Scale)

- Versão do critério: `Sessler2002`
- Referência: Sessler CN et al. The Richmond Agitation-Sedation Scale. Am J Respir Crit Care Med 2002;166:1338-44.
- População: adulto (UCI)

| Item | Valor | Descritor |
| --- | --- | --- |
| RASS | -5 | Não despertável |
| RASS | -4 | Sedação profunda |
| RASS | -3 | Sedação moderada |
| RASS | -2 | Sedação ligeira |
| RASS | -1 | Sonolento |
| RASS | 0 | Alerta e calmo |
| RASS | 1 | Inquieto |
| RASS | 2 | Agitado |
| RASS | 3 | Muito agitado |
| RASS | 4 | Combativo |

## Ramsay (nível de sedação)

- Versão do critério: `Ramsay1974`
- Referência: Ramsay MAE et al. Controlled sedation with alphaxalone-alphadolone. BMJ 1974;2:656-9.
- População: adulto (UCI)

| Item | Valor | Descritor |
| --- | --- | --- |
| Ramsay | 1 | Ansioso, agitado ou inquieto |
| Ramsay | 2 | Cooperante, orientado e tranquilo |
| Ramsay | 3 | Responde apenas a ordens |
| Ramsay | 4 | Adormecido; resposta rápida a toque na glabela ou som forte |
| Ramsay | 5 | Adormecido; resposta lenta a toque na glabela ou som forte |
| Ramsay | 6 | Sem resposta |

## CAM-ICU (Confusion Assessment Method for the ICU)

- Versão do critério: `Ely2001`
- Referência: Ely EW et al. Delirium in mechanically ventilated patients: validity and reliability of the CAM-ICU. JAMA 2001;286:2703-10.
- População: adulto (UCI), RASS ≥ −3
- Critérios identificados: Positivo = característica 1 (início agudo/curso flutuante) E 2 (défice de atenção) E (3 alteração do nível de consciência OU 4 pensamento desorganizado). A característica 3 é derivada do RASS registado (≠ 0 = positiva). Só se avalia com RASS ≥ −3. Característica "UN" (não avaliável) nunca é tratada como negativa: sem resultado determinável não há CAM-ICU. Se uma característica já decide o resultado (p. ex. 1 negativa), as restantes dispensam-se.

| F1 | F2 | F3 (RASS ≠ 0) | F4 | Resultado |
| --- | --- | --- | --- | --- |
| pos | pos | pos | pos | POSITIVO |
| pos | pos | pos | neg | POSITIVO |
| pos | pos | neg | pos | POSITIVO |
| pos | pos | neg | neg | NEGATIVO |
| pos | neg | pos | pos | NEGATIVO |
| pos | neg | pos | neg | NEGATIVO |
| pos | neg | neg | pos | NEGATIVO |
| pos | neg | neg | neg | NEGATIVO |
| neg | pos | pos | pos | NEGATIVO |
| neg | pos | pos | neg | NEGATIVO |
| neg | pos | neg | pos | NEGATIVO |
| neg | pos | neg | neg | NEGATIVO |
| neg | neg | pos | pos | NEGATIVO |
| neg | neg | pos | neg | NEGATIVO |
| neg | neg | neg | pos | NEGATIVO |
| neg | neg | neg | neg | NEGATIVO |

RASS ≤ −4: não avaliável. Característica "UN": nunca assumida negativa; se não decide, sem resultado.

## Braden (risco de úlcera por pressão)

- Versão do critério: `Bergstrom1987`
- Referência: Bergstrom N, Braden BJ, Laguzza A, Holman V. The Braden Scale for predicting pressure sore risk. Nurs Res 1987;36:205-10.
- População: adulto

| Item | Valor | Descritor |
| --- | --- | --- |
| Braden — percepção sensorial | 1 | Completamente limitada |
| Braden — percepção sensorial | 2 | Muito limitada |
| Braden — percepção sensorial | 3 | Ligeiramente limitada |
| Braden — percepção sensorial | 4 | Sem limitação |
| Braden — humidade | 1 | Constantemente húmida |
| Braden — humidade | 2 | Muito húmida |
| Braden — humidade | 3 | Ocasionalmente húmida |
| Braden — humidade | 4 | Raramente húmida |
| Braden — actividade | 1 | Acamado |
| Braden — actividade | 2 | Sentado (cadeira) |
| Braden — actividade | 3 | Anda ocasionalmente |
| Braden — actividade | 4 | Anda frequentemente |
| Braden — mobilidade | 1 | Completamente imóvel |
| Braden — mobilidade | 2 | Muito limitada |
| Braden — mobilidade | 3 | Ligeiramente limitada |
| Braden — mobilidade | 4 | Sem limitações |
| Braden — nutrição | 1 | Muito pobre |
| Braden — nutrição | 2 | Provavelmente inadequada |
| Braden — nutrição | 3 | Adequada |
| Braden — nutrição | 4 | Excelente |
| Braden — fricção e forças de deslizamento | 1 | Problema |
| Braden — fricção e forças de deslizamento | 2 | Problema potencial |
| Braden — fricção e forças de deslizamento | 3 | Sem problema aparente |

## Morse (risco de queda)

- Versão do critério: `Morse1989`
- Referência: Morse JM, Morse RM, Tylko SJ. Development of a scale to identify the fall-prone patient. Can J Aging 1989;8:366-77.
- População: adulto internado

| Item | Valor | Descritor |
| --- | --- | --- |
| Morse — história de quedas | 0 | Não |
| Morse — história de quedas | 25 | Sim (queda recente ou durante o internamento) |
| Morse — diagnóstico secundário | 0 | Não |
| Morse — diagnóstico secundário | 15 | Sim (mais de um diagnóstico) |
| Morse — auxiliar de marcha | 0 | Nenhum / acamado / ajuda de enfermeiro |
| Morse — auxiliar de marcha | 15 | Muletas / bengala / andarilho |
| Morse — auxiliar de marcha | 30 | Apoia-se no mobiliário |
| Morse — acesso EV / heparinizado | 0 | Não |
| Morse — acesso EV / heparinizado | 20 | Sim |
| Morse — marcha | 0 | Normal / acamado / cadeira de rodas |
| Morse — marcha | 10 | Fraca |
| Morse — marcha | 20 | Alterada |
| Morse — estado mental | 0 | Conhece as suas limitações |
| Morse — estado mental | 15 | Sobrestima capacidades / esquece limitações |

## NIHSS (National Institutes of Health Stroke Scale)

- Versão do critério: `Brott1989`
- Referência: Brott T et al. Measurements of acute cerebral infarction: a clinical examination scale. Stroke 1989;20:864-70.
- População: adulto com suspeita/diagnóstico de AVC

| Item | Valor | Descritor |
| --- | --- | --- |
| NIHSS — 1a. Nível de consciência | 0 | Alerta |
| NIHSS — 1a. Nível de consciência | 1 | Sonolento (desperta com estímulo menor) |
| NIHSS — 1a. Nível de consciência | 2 | Obnubilado (estímulo repetido/forte) |
| NIHSS — 1a. Nível de consciência | 3 | Só reflexos / sem resposta |
| NIHSS — 1b. Perguntas (nível de consciência) | 0 | Ambas correctas |
| NIHSS — 1b. Perguntas (nível de consciência) | 1 | Uma correcta |
| NIHSS — 1b. Perguntas (nível de consciência) | 2 | Nenhuma correcta |
| NIHSS — 1c. Ordens (nível de consciência) | 0 | Cumpre ambas |
| NIHSS — 1c. Ordens (nível de consciência) | 1 | Cumpre uma |
| NIHSS — 1c. Ordens (nível de consciência) | 2 | Não cumpre |
| NIHSS — 2. Olhar conjugado | 0 | Normal |
| NIHSS — 2. Olhar conjugado | 1 | Paralisia parcial do olhar |
| NIHSS — 2. Olhar conjugado | 2 | Desvio forçado / paralisia total |
| NIHSS — 3. Campo visual | 0 | Sem perda |
| NIHSS — 3. Campo visual | 1 | Hemianopsia parcial |
| NIHSS — 3. Campo visual | 2 | Hemianopsia completa |
| NIHSS — 3. Campo visual | 3 | Hemianopsia bilateral / cegueira |
| NIHSS — 4. Paralisia facial | 0 | Normal |
| NIHSS — 4. Paralisia facial | 1 | Paralisia menor |
| NIHSS — 4. Paralisia facial | 2 | Paralisia parcial |
| NIHSS — 4. Paralisia facial | 3 | Paralisia completa |
| NIHSS — 5a. Braço esquerdo | 0 | Sem queda (mantém 10 s) |
| NIHSS — 5a. Braço esquerdo | 1 | Queda antes dos 10 s, sem bater na cama |
| NIHSS — 5a. Braço esquerdo | 2 | Algum esforço contra a gravidade |
| NIHSS — 5a. Braço esquerdo | 3 | Sem esforço contra a gravidade |
| NIHSS — 5a. Braço esquerdo | 4 | Sem movimento |
| NIHSS — 5a. Braço esquerdo | UN | Não testável — sem total |
| NIHSS — 5b. Braço direito | 0 | Sem queda (mantém 10 s) |
| NIHSS — 5b. Braço direito | 1 | Queda antes dos 10 s, sem bater na cama |
| NIHSS — 5b. Braço direito | 2 | Algum esforço contra a gravidade |
| NIHSS — 5b. Braço direito | 3 | Sem esforço contra a gravidade |
| NIHSS — 5b. Braço direito | 4 | Sem movimento |
| NIHSS — 5b. Braço direito | UN | Não testável — sem total |
| NIHSS — 6a. Perna esquerda | 0 | Sem queda (mantém 5 s) |
| NIHSS — 6a. Perna esquerda | 1 | Queda antes dos 5 s, sem bater na cama |
| NIHSS — 6a. Perna esquerda | 2 | Algum esforço contra a gravidade |
| NIHSS — 6a. Perna esquerda | 3 | Sem esforço contra a gravidade |
| NIHSS — 6a. Perna esquerda | 4 | Sem movimento |
| NIHSS — 6a. Perna esquerda | UN | Não testável — sem total |
| NIHSS — 6b. Perna direita | 0 | Sem queda (mantém 5 s) |
| NIHSS — 6b. Perna direita | 1 | Queda antes dos 5 s, sem bater na cama |
| NIHSS — 6b. Perna direita | 2 | Algum esforço contra a gravidade |
| NIHSS — 6b. Perna direita | 3 | Sem esforço contra a gravidade |
| NIHSS — 6b. Perna direita | 4 | Sem movimento |
| NIHSS — 6b. Perna direita | UN | Não testável — sem total |
| NIHSS — 7. Ataxia dos membros | 0 | Ausente |
| NIHSS — 7. Ataxia dos membros | 1 | Num membro |
| NIHSS — 7. Ataxia dos membros | 2 | Em dois membros |
| NIHSS — 7. Ataxia dos membros | UN | Não testável — sem total |
| NIHSS — 8. Sensibilidade | 0 | Normal |
| NIHSS — 8. Sensibilidade | 1 | Perda ligeira a moderada |
| NIHSS — 8. Sensibilidade | 2 | Perda grave ou total |
| NIHSS — 9. Linguagem | 0 | Sem afasia |
| NIHSS — 9. Linguagem | 1 | Afasia ligeira a moderada |
| NIHSS — 9. Linguagem | 2 | Afasia grave |
| NIHSS — 9. Linguagem | 3 | Mutismo / afasia global |
| NIHSS — 10. Disartria | 0 | Normal |
| NIHSS — 10. Disartria | 1 | Ligeira a moderada |
| NIHSS — 10. Disartria | 2 | Grave / ininteligível |
| NIHSS — 10. Disartria | UN | Não testável — sem total |
| NIHSS — 11. Extinção / inatenção | 0 | Normal |
| NIHSS — 11. Extinção / inatenção | 1 | Inatenção ou extinção numa modalidade |
| NIHSS — 11. Extinção / inatenção | 2 | Grave, em mais de uma modalidade |

## PEWS Brighton (Paediatric Early Warning Score)

- Versão do critério: `Brighton-Monaghan2005`
- Referência: Monaghan A. Detecting and managing deterioration in children. Paediatr Nurs 2005;17(1):32-5. Tabela conforme NHS England (5-pews-scottish.pdf).
- População: pediátrico (< 16 anos)
- Critérios identificados: Brighton PEWS (Monaghan, 2005), conforme a tabela publicada pelo NHS England ("5 PEWS Scottish"). Domínios: comportamento, cardiovascular, respiratório (0–3 cada) + 2 pontos por nebulizações de 15/15 min ou vómitos persistentes pós-operatórios; total 0–11. Os limiares de fluxo de O₂ para a categoria respiratória diferem entre versões publicadas (p. ex. 3 ou 4 L/min para 1 ponto): usar os do protocolo local. Os "valores normais para a idade" são os da tabela local.

| Item | Valor | Descritor |
| --- | --- | --- |
| PEWS — comportamento | 0 | A brincar / apropriado |
| PEWS — comportamento | 1 | A dormir |
| PEWS — comportamento | 2 | Irritável |
| PEWS — comportamento | 3 | Letárgico / confuso, ou resposta reduzida à dor |
| PEWS — cardiovascular | 0 | Rosado, ou tempo de reperfusão capilar 1–2 s |
| PEWS — cardiovascular | 1 | Pálido, ou reperfusão 3 s |
| PEWS — cardiovascular | 2 | Cinzento, ou reperfusão 4 s, ou taquicardia 20 acima do normal |
| PEWS — cardiovascular | 3 | Cinzento e marmóreo, ou reperfusão ≥ 5 s, ou taquicardia 30 acima do normal, ou bradicardia |
| PEWS — respiratório | 0 | Dentro dos parâmetros normais, sem tiragem |
| PEWS — respiratório | 1 | > 10 acima do normal, uso de músculos acessórios, FiO₂ ≥ 30 % ou fluxo O₂ do protocolo local |
| PEWS — respiratório | 2 | > 20 acima do normal, tiragem, tracção traqueal, FiO₂ ≥ 40 % ou fluxo O₂ do protocolo local |
| PEWS — respiratório | 3 | 5 abaixo do normal com tiragem esternal, tracção traqueal ou gemido, FiO₂ ≥ 50 % ou fluxo O₂ do protocolo local |
| PEWS — nebulizações de 15/15 min ou vómitos persistentes pós-operatórios | true | Sim (+2) (2 pts) |
| PEWS — nebulizações de 15/15 min ou vómitos persistentes pós-operatórios | false | Não (0) (0 pts) |

## Cortes / classificações (conferir com o protocolo local)

| Score | Total | Classificação do motor |
| --- | --- | --- |
| Braden (risco de úlcera por pressão) | 6 | Risco muito elevado (≤ 9) |
| Braden (risco de úlcera por pressão) | 9 | Risco muito elevado (≤ 9) |
| Braden (risco de úlcera por pressão) | 10 | Risco elevado (10–12) |
| Braden (risco de úlcera por pressão) | 12 | Risco elevado (10–12) |
| Braden (risco de úlcera por pressão) | 13 | Risco moderado (13–14) |
| Braden (risco de úlcera por pressão) | 14 | Risco moderado (13–14) |
| Braden (risco de úlcera por pressão) | 15 | Risco ligeiro (15–18) |
| Braden (risco de úlcera por pressão) | 18 | Risco ligeiro (15–18) |
| Braden (risco de úlcera por pressão) | 19 | Sem risco (19–23) |
| Braden (risco de úlcera por pressão) | 23 | Sem risco (19–23) |
| Morse (risco de queda) | 0 | Risco baixo (< 25) |
| Morse (risco de queda) | 24 | Risco baixo (< 25) |
| Morse (risco de queda) | 25 | Risco moderado (25–44) |
| Morse (risco de queda) | 44 | Risco moderado (25–44) |
| Morse (risco de queda) | 45 | Risco elevado (≥ 45) |
| Morse (risco de queda) | 125 | Risco elevado (≥ 45) |
| NIHSS (National Institutes of Health Stroke Scale) | 0 | Sem sintomas de AVC (0) |
| NIHSS (National Institutes of Health Stroke Scale) | 1 | AVC menor (1–4) |
| NIHSS (National Institutes of Health Stroke Scale) | 4 | AVC menor (1–4) |
| NIHSS (National Institutes of Health Stroke Scale) | 5 | AVC moderado (5–15) |
| NIHSS (National Institutes of Health Stroke Scale) | 15 | AVC moderado (5–15) |
| NIHSS (National Institutes of Health Stroke Scale) | 16 | AVC moderado a grave (16–20) |
| NIHSS (National Institutes of Health Stroke Scale) | 20 | AVC moderado a grave (16–20) |
| NIHSS (National Institutes of Health Stroke Scale) | 21 | AVC grave (21–42) |
| NIHSS (National Institutes of Health Stroke Scale) | 42 | AVC grave (21–42) |
| RASS (Richmond Agitation-Sedation Scale) | -5 | Não despertável |
| RASS (Richmond Agitation-Sedation Scale) | -4 | Sedação profunda |
| RASS (Richmond Agitation-Sedation Scale) | -3 | Sedação moderada |
| RASS (Richmond Agitation-Sedation Scale) | -2 | Sedação ligeira |
| RASS (Richmond Agitation-Sedation Scale) | -1 | Sonolento |
| RASS (Richmond Agitation-Sedation Scale) | 0 | Alerta e calmo |
| RASS (Richmond Agitation-Sedation Scale) | 1 | Inquieto |
| RASS (Richmond Agitation-Sedation Scale) | 2 | Agitado |
| RASS (Richmond Agitation-Sedation Scale) | 3 | Muito agitado |
| RASS (Richmond Agitation-Sedation Scale) | 4 | Combativo |

Morse: cortes 25/45 são configuráveis e devem ser os do protocolo local. PEWS: o CÉIDOSE não define limiares de escalamento; usar a folha de acção local. Frescura (minutos) por grupo: valores por omissão do software em `config/avaliacao.json`, a ajustar ao protocolo.

## Assinatura (uma por score)

| Score | Validador | Função | Data | Referência do documento |
| --- | --- | --- | --- | --- |
| RASS (Richmond Agitation-Sedation Scale) `Sessler2002` | ______ | ______ | __/__/____ | ______ |
| Ramsay (nível de sedação) `Ramsay1974` | ______ | ______ | __/__/____ | ______ |
| CAM-ICU (Confusion Assessment Method for the ICU) `Ely2001` | ______ | ______ | __/__/____ | ______ |
| Braden (risco de úlcera por pressão) `Bergstrom1987` | ______ | ______ | __/__/____ | ______ |
| Morse (risco de queda) `Morse1989` | ______ | ______ | __/__/____ | ______ |
| NIHSS (National Institutes of Health Stroke Scale) `Brott1989` | ______ | ______ | __/__/____ | ______ |
| PEWS Brighton (Paediatric Early Warning Score) `Brighton-Monaghan2005` | ______ | ______ | __/__/____ | ______ |
