# Motor de Avaliação Clínica — Fase 3

## O que foi integrado (sem duplicar)
- **APACHE II e SOFA clássico**: não foram reescritos. `adapters/v5-readonly/v5-clinical.js` extrai o código EXACTO do v5 (`public/app.html`: motor `scores-v4.0`, tabelas de mortalidade) e executa-o num sandbox sobre uma CÓPIA do documento do doente. O motor importa o resultado (só os completos) para o histórico próprio, com o hash SHA-256 do `app.html`, a versão do motor v5 e cada componente com os seus pontos. SOFA-2 não existe: só a versão clássica (decisão 3).
- **Gasometria**: a interpretação existente do v5 (`interpretGasometry`, Boston Rules, validação pré-analítica) é usada tal como está, via a mesma ponte. O CÉIDOSE só escolhe a amostra, mede a idade e lista limitações (sem pH/PaCO₂/HCO₃⁻ → sem interpretação; FiO₂ não informada → P/F e gradiente A–a não utilizáveis, não se assume ar ambiente; bloqueio/incoerência pH–BE do v5 transmitidos; amostra desactualizada, por omissão 360 min — valor do software, ajustar ao protocolo). Aceita gasometrias do v5 e do equipamento EDAN i15 (`gas-integration.js`, só traduz nomes de campos).
- **Laboratório**: os dados laboratoriais continuam a ser os que o v5 já guarda e usa nos scores; o motor não os reintroduz nem assume valores. Os itens em falta aparecem como lacunas.
- **Panorama** (`panorama()`): última avaliação de cada score (motor + v5), gasometria interpretada, relações (NEWS2 vs SOFA medem coisas diferentes; APACHE e SOFA partilham os mesmos dados) e lacunas cruzadas (ex.: Glasgow já registado no motor, em falta no v5 → sugere; o motor nunca escreve no v5).

## Garantias
- v5 só lido: a base v5 fica byte-a-byte idêntica (teste SHA-256).
- Scores do v5 também exigem validação clínica documentada (versão `Classico-v5(scores-v4.0)`) para uso real; sem ela, em modo produção, nada é gravado.
- Incompleto continua incompleto (lista do que falta). CURB-65 do v5 não foi importado (fora do âmbito pedido).
- Estágio de saída do v5 (`apache2:saida`, `sofa:saida`) é suportado na importação; a mortalidade mostrada é a tabela do v5 (estimativa, não validada localmente).

## Limites
- A ponte depende da estrutura do `app.html` do v5: se mudar, falha de forma explícita ("v5 mudou…"); o hash identifica a versão usada. Deve existir uma cópia do v5 junto da instalação (`V5_DIR`).
- Falta ligar a ponte ao arranque da aplicação Electron e ao ecrã (Fase 5). Node 16 real por confirmar.
- Verificação à mão: APACHE II = 13 para o doente de teste (temp 1, PAM 2, FC 2, FR 1, PaO₂ 1, pH 2, GCS 1, idade 3).

Testes: `tests/avaliacao-fase3.test.js` (17), contra uma base v5 criada pelo servidor v5 real.
