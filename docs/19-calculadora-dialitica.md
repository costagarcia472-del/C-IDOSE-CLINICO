# Calculadora dialítica (v0.8.0)

Módulo novo: menu **Calc. dialítica** (grupo Clínico). Auxilia a prescrição de diálise intermitente (HD/HDF, Fresenius 5008) e contínua (PrismaFlex, Aquarius+).
**Só faz aritmética e avisos; não prescreve nem decide.** Cada resultado mostra a fórmula e a fonte. Nunca assume peso, hematócrito ou outro dado em falta.

## Fontes consultadas e o que NÃO foi possível confirmar
Consultei fontes oficiais públicas, mas só consegui ler partes:
- **PrismaFlex** (IFU dos filtros ST60/ST100/ST150, Baxter/FDA): confirmados Qb mín/máx por kit (ST60 100–450; ST100 50–180; ST150 75–400 ml/min), peso mínimo (ST60 > 11 kg; ST100 e ST150 > 30 kg), vida do kit (72 h ou 780 L), TMP máximo 500 mmHg, atenção à hipotermia acima de 2 L/h de troca, e a fórmula «caudal de ultrafiltração = remoção de fluido + reposição + pré-bomba de sangue».
- **Aquarius+**: só a definição de «turnover rate» (perda programada + reposição pré e pós). Intervalos de caudal **não confirmados**.
- **Fresenius 5008**: o manual público acessível não trazia os intervalos de Qb, UF, substituição nem a definição do Kt/V por OCM. Limites **não configurados**.
Onde não há limite confirmado, a calculadora diz «limites não configurados» em vez de inventar. Para completar: copiar do manual da sua máquina para `config/dialise.json` e mudar `estado` para `validado`.

## Intermitente (HD / HDF pós / HDF pré)
| Etapa | Fórmula |
|---|---|
| Meta de UF (ml) | (peso pré − peso seco) × 1000 + líquidos previstos |
| Taxa de UF (ml/h) e ml/kg/h | meta ÷ tempo (h); ÷ peso pré |
| Volume de sangue / dialisante (L) | Qb × t ÷ 1000; Qd × t ÷ 1000 |
| Volume de substituição / convectivo (L) | Qsub × t ÷ 1000; substituição + UF líquida |
| Fracção de filtração | pós: (Qsub + UF/60) ÷ Qb (ou ÷ Qb×(1−Hct)); pré: (Qsub + UF/60) ÷ (Qb + Qsub) (ou ÷ Qb×(1−Hct) + Qsub) |
| URR | (1 − ureia pós/pré) × 100 |
| spKt/V (Daugirdas 2.ª geração) | −ln(R − 0,008·t) + (4 − 3,5·R) · UF/P  (R = pós/pré; t em h; UF em L; P = peso pós) |
| Volume de ureia V (Watson) | H: 2,447 − 0,09516·idade + 0,1074·altura + 0,3362·peso; M: −2,097 + 0,1069·altura + 0,2466·peso |
| Tempo para um alvo (estimativa) | alvo × V × 1000 ÷ K  (não substitui o Kt/V medido pela máquina) |
| Heparina (ml/h) | UI/h ÷ UI/ml |

## Contínua (SCUF, CVVH, CVVHD, CVVHDF)
| Etapa | Fórmula |
|---|---|
| Caudal de UF | remoção + reposição pré + reposição pós + PBP (IFU PrismaFlex) |
| Efluente | dialisante + caudal de UF |
| Dose prescrita (ml/kg/h) | efluente ÷ peso |
| Fluxo de plasma | Qb × 60 × (1 − Hct) |
| Dose corrigida (pré-diluição) | dose × plasma ÷ (plasma + pré + PBP)  (Brunet 1999) |
| Dose efectiva em 24 h | dose corrigida × horas efectivas ÷ 24 |
| Fracção de filtração | UF ÷ (plasma + pré + PBP) |
| Sacos por 24 h | (dialisante + reposição + PBP) × 24 ÷ volume do saco |
| Vida do kit | mínimo entre horas e litros ÷ (Qb × 60 ÷ 1000) |
O tratamento do PBP na fracção de filtração e na correcção de diluição é a convenção corrente: **confirmar no manual da sua versão**.
Coerência: CVVH sem dialisante, CVVHD sem reposição, SCUF sem dialisante nem reposição (recusa com mensagem).

## Avisos (acção)
- `bloquear`: peso do doente abaixo do mínimo do kit (não permite assinar).
- `justificar` (exige justificação escrita ≥ 10 caracteres): Qb fora do intervalo do kit/máquina; fracção de filtração acima de 25 % (CRRT) ou 30 % (HDF); UF acima do máximo configurado da máquina.
- `aviso`: UF > 13 ml/kg/h (Flythe 2011, referência); convectivo < 23 L (referência); spKt/V < 1,2; dose CRRT abaixo de 20 ml/kg/h (KDIGO 2012); troca > 2 L/h (hipotermia).
Referências da literatura estão «por_validar» em `config/dialise.json › referencias` até assinatura da chefia clínica.

## Quem pode o quê
Calcular: Médico, Enfermagem, Chefe de Serviço (só o seu serviço), Direcção. Guardar cálculo: Médico e Enfermagem. Assinar prescrição dialítica (PIN, número DX-AAAA-NNNNN) e anulá-la: só o Médico. Laboratório e restantes não veem o módulo.

## Tabelas novas (UUID, sem DELETE, triggers de imutabilidade)
`dl_registos` (cálculos e prescrições, anuláveis com motivo), `dl_logs`.

## Limites desta versão
Sem citrato (Ci-Ca/Regiocit), sem ligação automática à sessão CRRT nem à máquina, sem Kt/V por OCM, sem tabelas de kits M60/M100/M150/oXiris (campos por preencher).

## Testes
`node tests/dialise.test.js` (19) e `python3 tests/dialise.ui.test.py` (27).
