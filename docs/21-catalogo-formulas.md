# 21. Catálogo documentado de fórmulas (v0.9.0)

Âmbito: todas as fórmulas das calculadoras do CÉIDOSE para Windows (Terapêutica, Calculadora dialítica e Prescrição dialítica guiada). Os scores clínicos (NEWS2, SOFA, APACHE II, etc.) e a interpretação gasométrica têm documentação própria (docs do motor de avaliação) e não estão aqui.

**Como ler.** Cada fórmula tem identificador, expressão, variáveis com unidades, origem de cada dado, fonte, estado e ficheiro. O estado é `aritmética` (identidade matemática, sem julgamento clínico), `definição` (definição corrente na literatura, sem limite associado), `publicada` (fórmula com referência bibliográfica) ou `por validar` (o número é um parâmetro de configuração que a chefia clínica tem de aprovar antes de uso real). Os exemplos numéricos foram conferidos por cálculo independente e coincidem com os testes automáticos.

**Princípios.** Nenhuma fórmula assume valor normal: dado em falta bloqueia o cálculo (ver 21.5). O sistema só faz aritmética e avisos; não diagnostica nem prescreve. Ao gravar uma proposta, as fórmulas usadas, as entradas e as versões ficam num instantâneo imutável.

---

## 21.1 Terapêutica (`modules/terapeutica/service.js`, catálogo `config/farmacos.json`)

| ID | Nome | Expressão | Variáveis | Estado |
|---|---|---|---|---|
| T1 | Concentração na unidade da dose | `concD = conc × M(unidade conc) ÷ M(unidade dose)` | M: mcg=1, mg=1000, g=1 000 000, mEq=1 | aritmética |
| T2 | Débito por minuto (`calculo = min`) | `massa/h = dose × peso × 60` ; `débito (ml/h) = massa/h ÷ concD` | dose em massa/kg/min; peso em kg | aritmética |
| T3 | Débito por hora (`calculo = hr`) | `massa/h = dose × peso` ; `débito (ml/h) = massa/h ÷ concD` | dose em massa/kg/h | aritmética |
| T4 | Bólus (`calculo = bolus`) | `massa = dose × peso` ; `volume (ml) = massa ÷ concD` | dose em massa/kg | aritmética |
| T5 | Preparação da seringa | `ml da solução-mãe = conc × M ÷ 1000 × volumePreparação ÷ concAmpola(mg/ml)` ; completar até `volumePreparação` (50 ml) | conc em mcg/ml ou mg/ml | aritmética (corrige a versão do v3.3, que dividia por um factor de unidade errado) |
| T6 | Zona de dose | `s` se dose ≤ seguroAte; `y` se ≤ atencaoAte; `r` se ≤ 1,4 × atencaoAte; `c` acima | limites por fármaco e faixa pediátrica (< 16 anos) | por validar (limites do catálogo) |

Origem dos dados: peso do processo do doente (não digitado); idade do processo. Dose e concentração são introduzidas pelo prescritor.

Exemplo: noradrenalina 0,1 mcg/kg/min, 70 kg, 160 mcg/ml → `0,1 × 70 × 60 ÷ 160 = 2,625 ml/h` (arredondado a 2,63). Preparação a 160 mcg/ml com solução-mãe de 1 mg/ml: `160 ÷ 1000 × 50 ÷ 1 = 8 ml` até 50 ml.

Regras de condição do doente (8 regras em `farmacos.json`, acções bloquear, justificar ou avisar): todas `por validar`.

## 21.2 Calculadora dialítica, hemodiálise e hemodiafiltração (`modules/dialise/service.js`)

| ID | Nome | Expressão | Variáveis | Fonte | Estado |
|---|---|---|---|---|---|
| H1 | Meta de UF (ml) | `(pesoPré − pesoSeco) × 1000 + líquidos previstos` | kg; líquidos em ml (priming, soro, refeição) | aritmética | aritmética |
| H2 | Taxa de UF (ml/h) | `meta ÷ tempo(h)` | tempo = min ÷ 60 | aritmética | aritmética |
| H3 | Taxa de UF por peso | `taxa ÷ pesoPré` (ml/kg/h) | | referência 13 ml/kg/h: Flythe 2011 (Kidney Int) | por validar (limite) |
| H4 | Sangue processado (L) | `Qb × tempo(min) ÷ 1000` | Qb ml/min | aritmética | aritmética |
| H5 | Dialisante (L) | `Qd × tempo(min) ÷ 1000` | Qd ml/min | aritmética | aritmética |
| H6 | Volume de substituição (L) | `Qsub × tempo(min) ÷ 1000` | Qsub ml/min | aritmética | aritmética |
| H7 | Volume convectivo (L) | `volume de substituição + UF líquida` | | definição corrente em HDF; referência ≥ 23 L (ESHOL/CONVINCE) | definição; limite por validar |
| H8 | Fracção de filtração, sangue total | pós-diluição `(Qsub + UF/60) ÷ Qb` ; pré-diluição `(Qsub + UF/60) ÷ (Qb + Qsub)` | UF em ml/h | definição corrente | definição; limite 0,30 por validar |
| H9 | Fracção de filtração, plasma | pós `(Qsub + UF/60) ÷ (Qb × (1 − Hct))` ; pré `(Qsub + UF/60) ÷ (Qb × (1 − Hct) + Qsub)` | Hct em fracção (30 % = 0,30) | definição corrente | definição |
| H10 | URR (%) | `(1 − ureiaPós ÷ ureiaPré) × 100` | mesma unidade nas duas | padrão | publicada |
| H11 | spKt/V | `−ln(R − 0,008 × t) + (4 − 3,5 × R) × UF ÷ P` | R = ureiaPós/ureiaPré; t em h; UF em L; P = peso pós (kg) | Daugirdas 1993 (J Am Soc Nephrol), 2.ª geração | publicada; alvo 1,4 e mínimo 1,2 (KDOQI 2015) por validar |
| H12 | Volume de ureia V (L), Watson | homem `2,447 − 0,09516 × idade + 0,1074 × altura(cm) + 0,3362 × peso` ; mulher `−2,097 + 0,1069 × altura(cm) + 0,2466 × peso` | idade 16–110 anos | Watson 1980 (Am J Clin Nutr) | publicada |
| H13 | Tempo estimado para um alvo de Kt/V | `alvo × V × 1000 ÷ K` (min) | K = clearance efectiva (ml/min), valor da máquina; V em L | estimativa simples; não substitui o Kt/V medido pela máquina | aritmética |
| H14 | Débito de heparina (ml/h) | `dose (UI/h) ÷ concentração (UI/ml)` | | aritmética | aritmética |

Origem dos dados: prescrição e doente. Na prescrição guiada o peso pré vem do processo do doente e o Hct da gasometria validada.

Exemplo (HD, 70 kg, peso seco 68 kg, líquidos 300 ml, 240 min, Qb 300): H1 = `2 × 1000 + 300 = 2300 ml`; H2 = `2300 ÷ 4 = 575 ml/h`; H3 = `575 ÷ 70 = 8,2 ml/kg/h`; H4 = `300 × 240 ÷ 1000 = 72 L`.
Exemplo H10/H11: ureia 120 → 30 mg/dl, t = 4 h, UF = 2,3 L, P = 70 kg: `R = 0,25`; URR = 75,0 %; spKt/V = `−ln(0,218) + 3,125 × 2,3 ÷ 70 = 1,523 + 0,103 = 1,63`.
Exemplo H12 (homem, 60 anos, 170 cm, 70 kg): `2,447 − 5,710 + 18,258 + 23,534 = 38,5 L`.

## 21.3 Calculadora dialítica, terapias contínuas (CRRT)

| ID | Nome | Expressão | Variáveis | Fonte | Estado |
|---|---|---|---|---|---|
| C1 | Caudal de ultrafiltração (ml/h) | `Quf = remoção + reposição pré + reposição pós + PBP` | todos em ml/h | IFU/Manual PrismaFlex (nota das tabelas de desempenho) | publicada pelo fabricante |
| C2 | Caudal de efluente (ml/h) | `Qef = dialisante + Quf` | | balanço de fluidos do filtro | aritmética |
| C3 | Dose prescrita (ml/kg/h) | `Qef ÷ peso` | peso do processo (guiada) | KDIGO 2012 AKI: 20–25 ml/kg/h entregues | referência por validar |
| C4 | Fluxo de plasma (ml/h) | `Qp = Qb × 60 × (1 − Hct)` | Qb ml/min; Hct fracção | aritmética | aritmética |
| C5 | Dose corrigida para pré-diluição | `dose × Qp ÷ (Qp + pré + PBP)` | PBP tratado como diluição pré-filtro | Brunet 1999 (correcção de diluição) | publicada; tratamento do PBP por confirmar no manual |
| C6 | Dose efectiva em 24 h | `dose corrigida × horas efectivas ÷ 24` | horas efectivas indicadas (opcional) | aritmética | aritmética |
| C7 | Fracção de filtração | `Quf ÷ (Qp + pré + PBP)` | | definição corrente em CRRT | definição; limite 25 % por validar |
| C8 | Sacos por 24 h | `(dialisante + reposição + PBP) × 24 ÷ volume do saco` | saco padrão 5000 ml | aritmética | aritmética |
| C9 | Efluente e remoção em 24 h | `Qef × 24` ; `remoção × 24` | | aritmética | aritmética |
| C10 | Vida máxima do kit (h) | `mín(vidaH ; vidaL ÷ (Qb × 60 ÷ 1000))` | ST60/ST100/ST150: 72 h e 780 L | IFU Baxter/FDA dos sets ST | validado (só ST) |
| C11 | Débito de heparina | igual a H14 | | aritmética | aritmética |

Limites de máquina confirmados (PrismaFlex ST): Qb 100–450 (ST60), 50–180 (ST100), 75–400 (ST150) ml/min; peso mínimo 11 kg (ST60) e 30 kg (ST100/ST150); troca de volumes acima de 2 L/h pede atenção à hipotermia (validado, IFU). Fresenius 5008, Aquarius+ e kits M60, M100, M150, oXiris: limites **não configurados** (ver 21.6).

Exemplo (CVVHDF, 70 kg, Hct 30 %, Qb 150, dialisante 1000, pré 500, pós 500, PBP 0, remoção 100): C1 = `100 + 500 + 500 = 1100 ml/h`; C2 = `2100 ml/h`; C3 = `30,0 ml/kg/h`; C4 = `150 × 60 × 0,70 = 6300 ml/h`; C5 factor `6300 ÷ 6800 = 0,926` → `27,8 ml/kg/h`; C7 = `1100 ÷ 6800 = 16,2 %`.

## 21.4 Prescrição dialítica guiada (`modules/dialise/guiada.js`, configuração `config/dialise-guiada.json`)

| ID | Nome | Expressão | Fonte | Estado |
|---|---|---|---|---|
| G1 | PAM | `(TAS + 2 × TAD) ÷ 3`, com TAS e TAD registadas com ≤ 10 min de diferença e dentro da janela (4 h) | aritmética | aritmética |
| G2 | UF líquida CRRT | `remoção ÷ peso` (ml/kg/h) | Murugan 2019 (Crit Care Med): > 1,75 associada a maior mortalidade; 1,01–1,75 intermédia | referência por validar |
| G3 | Dose de citrato (mmol/L de sangue) | `conc. citrato (mmol/L) × débito (ml/h) ÷ (Qb × 60)` | aritmética; intervalo habitual 2,5–4,0 | intervalo por validar |
| G4 | Razão cálcio total/ionizado | `Ca total ÷ Ca ionizado`, com as duas amostras a ≤ 4 h | prática corrente; > 2,5 sugere acumulação de citrato | limiar por validar |
| G5 | Ca total a subir | `Ca total(última) − Ca total(anterior) ≥ 0,1 mmol/L` | configurável | por validar |
| G6 | Razão a subir | `razão(última) − razão(anterior) ≥ 0,1` | configurável | por validar |
| G7 | Factores de risco de coagulação | FF acima do limite; Hct ≥ 40 %; Qb < 150 ml/min; sem anticoagulação; ≥ 3 paragens em 24 h. Um factor = aviso; dois ou mais = exige justificação | literatura de CRRT | por validar |
| G8 | Instabilidade hemodinâmica registada | PAM < 65 mmHg **ou** vasopressor prescrito e activo nas últimas 24 h | Surviving Sepsis Campaign 2021 (alvo de PAM 65) | por validar |
| G9 | Regra de UF vs hemodinâmica (CRRT) | UF líquida > 1,75 → justificar; instável e > 1,01 → justificar; instável e ≤ 1,01 → aviso | G2, G8 | por validar |
| G10 | Regra de UF vs hemodinâmica (HD) | instável e taxa de UF > 13 ml/kg/h → justificar; instável com UF > 0 → aviso | H3, G8 | por validar |
| G11 | Tempo efectivo de tratamento | `duração da sessão − união dos intervalos de paragem` (paragens sobrepostas contam uma vez) | aritmética | aritmética |
| G12 | Percentagem de entrega | `tempo efectivo ÷ duração da sessão × 100` | aritmética | aritmética |
| G13 | Dose realmente entregue (CRRT) | `dose corrigida (C5) × tempo efectivo ÷ duração` | aritmética | aritmética; comparação com 20–25 ml/kg/h por validar |
| G14 | Efluente e fluido removido entregues | `Qef × tempo efectivo ÷ 60` ; `remoção × tempo efectivo ÷ 60` | aritmética | aritmética |
| G15 | Dose a prescrever para compensar (informativo) | `limite mínimo de referência ÷ (percentagem de entrega ÷ 100)` | aritmética; decisão do médico | aritmética |
| G16 | Tempo entregue face ao prescrito (HD) | `tempo efectivo ÷ tempo prescrito × 100` | aritmética | aritmética |
| G17 | UF estimada entregue (HD) | `taxa de UF × tempo efectivo ÷ 60` (UF assumida constante; prevalece a leitura da máquina) | aritmética | aritmética |
| G18 | Impressão digital dos dados | SHA-256 sobre peso, valor, hora e id de cada exame, PAM, hora da TA e vasopressores; comparada ao aprovar | integridade | n/a |

Exemplos: G3 com 18 mmol/L, 150 ml/h, Qb 150 → `18 × 150 ÷ 9000 = 0,30 mmol/L`. G4 com 2,9 e 1,10 → `2,64` (acima de 2,5 → exige justificação). G2 com 100 ml/h e 70 kg → `1,43 ml/kg/h`. G11–G13: sessão de 10 h com paragens de 1,5 h e 1,5 h → efectivo 7,5 h = 75,0 %; dose entregue = 75 % da dose corrigida.

## 21.5 Dados de entrada e regra de bloqueio

| Dado | Unidade canónica | Fonte no sistema | Idade máxima (por validar) |
|---|---|---|---|
| Peso | kg | Processo do doente | sem data no processo (confirmar à cabeceira) |
| Hematócrito, K⁺, Na⁺, HCO3⁻, Ca ionizado, lactato | % ; mmol/L (Ca ionizado mg/dl × 0,2495; lactato mg/dl × 0,111) | Gasometria validada e vinculada (EDAN i15) ou registo de análises | gasometria 12 h; registo 24 h |
| Ureia | mg/dl (mmol/L × 6,006) | Registo de análises | 24 h |
| Creatinina | mg/dl (µmol/L × 0,011312) | Registo de análises | 24 h |
| Fosfato | mmol/L (mg/dl × 0,3229) | Registo de análises | 24 h |
| Cálcio total | mmol/L (mg/dl × 0,2495) | Registo de análises | 24 h |
| TA (sistólica e diastólica) | mmHg | Avaliação (observações) | 4 h |
| Vasopressores | n/a | Terapêutica (prescrições activas) | 24 h |

Dados essenciais por terapia (configuráveis): contínua = peso, Hct, ureia, creatinina, K, Na, HCO3, Ca ionizado, fosfato, lactato (+ Ca total com citrato); intermitente = peso, peso seco, ureia, creatinina, K, Na, HCO3 (+ Hct em HDF); com UF > 0 = TA registada. Se faltar ou estiver desactualizado qualquer um: **bloqueado**, com a lista do que falta e onde registar. Intervalos de plausibilidade do registo de análises apanham erros de unidade (não são critérios clínicos).

## 21.6 O que não está implementado ou confirmado

- Limites das máquinas Fresenius 5008 e Aquarius+ e dos kits M60, M100, M150, oXiris: **não configurados** (não foram confirmados nos manuais acessíveis). Preencher em `config/dialise.json` com o manual em mão.
- Kt/V entregue em hemodiálise: não estimado (exige ureia pós ou leitura de dose da máquina).
- Clearance efectiva (K) e altura vêm do utilizador; o sistema não as inventa.
- Todos os itens marcados **por validar** (limiares, janelas de tempo, referências) são parâmetros de configuração que requerem aprovação clínica documentada antes de uso real.

## 21.7 Rastreabilidade

Cada proposta (`dg_prescricoes`) guarda: entradas, fórmulas usadas (nome, expressão, valor, fonte), avisos, dados com fonte e hora, motor `DG-1.0`, versão da app, SHA-256 de `config/dialise.json` e de `config/dialise-guiada.json`, e o SHA-256 do instantâneo; a aprovação guarda outro SHA-256. Alterar um limiar na configuração altera o hash e fica visível nas propostas seguintes. Testes: `tests/dialise.test.js`, `tests/dialise-guiada.test.js`, `tests/terapeutica.test.js`.
