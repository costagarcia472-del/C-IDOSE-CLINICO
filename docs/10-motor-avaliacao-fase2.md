# Motor de Avaliação Clínica — Fase 2

Scores novos (todos em `modules/avaliacao/scores/fase2.js`, registados no mesmo serviço da Fase 1, sem tocar no v5):
RASS, Ramsay, CAM-ICU, Braden, Morse, NIHSS, PEWS Brighton.

| Score | Versão do critério | População | Total | Notas |
|---|---|---|---|---|
| RASS | Sessler2002 | ≥ 18 anos | −5…+4 | sem alvo definido pelo motor |
| Ramsay | Ramsay1974 | ≥ 18 anos | 1…6 | idem |
| CAM-ICU | Ely2001 | ≥ 18 anos, RASS ≥ −3 | 1 positivo / 0 negativo | lógica de 3 valores; F3 derivada do RASS |
| Braden | Bergstrom1987 | ≥ 18 anos | 6…23 | menor = maior risco |
| Morse | Morse1989 | ≥ 18 anos | 0…125 | cortes 25/45 configuráveis |
| NIHSS | Brott1989 | ≥ 18 anos | 0…42 | item UN => sem total |
| PEWS Brighton | Brighton-Monaghan2005 | < 16 anos | 0…11 | critérios identificados no resultado |

## Garantias (iguais à Fase 1)
- Item em falta, "não testável" (NT/UN) ou "não avaliável" nunca vale 0 nem normal: sem soma válida não há total (estado `incompleto`, com lista do que falta).
- Cada componente do resultado aponta para a observação de origem (uuid, data/hora, fonte). Histórico append-only; nada do v5 é escrito.
- Cada score exige validação clínica documentada por versão antes do uso real (modo produção bloqueia; modo validação rotula "NÃO VALIDADO CLINICAMENTE").
- Frescura por grupo (minutos, por omissão do software, em `config/avaliacao.json`): sedação 240, delírio 720, Braden 1440, Morse 1440, NIHSS 60, PEWS 60. Não são critérios clínicos: ajustar ao protocolo local.

## Decisões a conhecer
- **PEWS**: a categoria 0–3 de cada domínio é atribuída pelo avaliador; o motor não a deduz de sinais vitais nem de "valores normais para a idade". As tabelas publicadas diferem no limiar de fluxo de O₂ (3 ou 4 L/min para 1 ponto): o CÉIDOSE não escolhe, remete para o protocolo local. Não há limiares de escalamento próprios (a tabela NHS England só manda consultar a folha de acção para total > 1). Tabela conferida com o documento NHS England; a citação original (Paediatr Nurs 2005;17(1):32-5) deve ser confirmada na ficha de validação.
- **CAM-ICU**: positivo = F1 e F2 e (F3 ou F4). Se uma característica já decide (ex.: F1 negativa) as outras dispensam-se. "UN" nunca é tomado como negativo.
- **NIHSS**: UN permitido só nos itens 5a, 5b, 6a, 6b, 7, 10. Qualquer UN impede o total.
- **Morse**: cortes variam entre instituições; os 25/45 são configuráveis e a fonte aparece no resultado.
- Braden, Morse, NIHSS, RASS, Ramsay e CAM-ICU são só para adultos (≥ 18); versões pediátricas (Braden Q, pRASS…) não estão incluídas.
- Os descritores de NIHSS, Braden, Morse, RASS, Ramsay foram escritos de memória/literatura e têm de ser conferidos pela ficha `09-ficha-validacao-fase2.md` antes de qualquer uso real.

## Testes
`tests/avaliacao-fase2.test.js` (33): fronteiras, máximos/mínimos, UN/NT/em falta, tabela de verdade do CAM-ICU, população, frescura, rastreio, validação, histórico/comparação, permissões, atomicidade, compatibilidade com a Fase 1.
Regenerar a ficha: `node tools/gerar-ficha-validacao-fase2.js`.

## Ainda sem interface
Os scores vivem no motor e na API do serviço; o painel clínico e o ecrã de registo vêm na Fase 5. A Fase 3 integra APACHE II, SOFA clássico, gasometria e laboratório.
