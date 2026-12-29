# Terapêutica (v0.7.0)

Módulo novo: calculadora farmacológica + elaboração de prescrição com avisos pela condição do doente. Menu **Terapêutica** (grupo Clínico).
Regra de ouro cumprida: só ficheiros e tabelas novas; ligações aditivas em `app/services.js`, `app/ipc.js`, `renderer/real-api.js`, `renderer/build_real.py` e `renderer/v6/v6.js`.

## Origem e estado clínico
O catálogo (18 fármacos) vem do módulo «Calculadora Farmacológica» do `CEIDOSE_v3-3.html`. **Tudo está «por_validar»** em `config/farmacos.json`. A chefia clínica/Farmácia deve rever cada fármaco e regra e mudar `estado` para `validado` (com nome e data) antes de uso clínico. A interface mostra «Por validar» em cada fármaco e aviso informativo em cada item prescrito.
O sistema só faz aritmética e mostra avisos; **não prescreve nem decide**. Nunca assume peso, idade ou condição em falta.

## Correcções em relação ao código antigo
- A quantidade a retirar da ampola estava errada (dividia por um factor de unidade). Agora: «Retirar X ml da solução-mãe (Y mg/ml) e completar até 50 ml».
- Os limites pediátricos usam a idade real do doente (< 16 anos), não um botão manual.

## Quem pode o quê
| Acção | Perfis |
|---|---|
| Calculadora (leitura) | Médico, Enfermagem, Chefe de Serviço (só o seu serviço), Direcção, Farmácia |
| Guardar cálculo no doente / registar condições | Médico, Enfermagem |
| Elaborar, assinar (PIN) e anular prescrição | Médico |
| Ver prescrições e folha PDF | Os de leitura acima |
| Registo `rx_logs` | Direcção |

Laboratório e Facturação não vêem o módulo.

## Calculadora
- Tipos: `min` (dose/kg/min), `hr` (dose/kg/h), `bolus` (dose/kg única). Débito em ml/h ou volume em ml.
- Peso e idade vêm do doente. Sem peso registado a calculadora recusa. Há «modo livre» (peso à mão) que nada guarda.
- Zonas: Seguro, Atenção, Crítico, Perigoso (> 1,4x o limite de atenção), sempre com texto.
- Fármacos com limites pediátricos exigem idade registada; propofol é contraindicado abaixo de 16 anos.

## Avisos pela condição do doente
Condições registadas (tabela `rx_condicoes`): asma/DPOC, bloqueio AV, insuficiência renal, insuficiência hepática, epilepsia, gravidez, alergia (com substância) e «sem condições relevantes».
Regras em `config/farmacos.json › regras` (`acao`): `bloquear` (não permite), `justificar` (exige justificação escrita ≥ 10 caracteres), `aviso`.
- Propofol < 16 anos: bloqueia. Aspirina < 16 anos: justificar.
- Betabloqueante com asma/DPOC ou com bloqueio AV; BCC não-DHP com bloqueio AV: justificar.
- Flumazenil + epilepsia, manitol + insuficiência renal: justificar. Fentanilo/midazolam + insuficiência renal/hepática: aviso.
- Alergia registada coincidente com o nome do fármaco: justificar. Dose na zona perigosa: justificar.
- Se a condição só aparece no texto do diagnóstico (ex.: «DPOC»), mostra aviso «possível» e pede para registar.
- Se não há condições registadas, mostra «Condições do doente não registadas».
As 4 primeiras regras vêm do código antigo; as restantes foram derivadas dos avisos desse catálogo. Todas por validar.

## Tabelas novas (todas com UUID, sem DELETE, triggers de imutabilidade)
`rx_condicoes`, `rx_prescricoes`, `rx_itens`, `rx_calculos`, `rx_logs`. Anulação com motivo; `sync_state`/`updated_at` preparados para a sincronização.

## Limites desta versão
- Os itens prescritos não geram saída de stock: a administração continua no módulo Farmácia existente.
- Sem interacções fármaco-fármaco nem ajuste de dose renal automático.
- Prescrição só a doentes internados.

## Testes
`node tests/terapeutica.test.js` (26) e `python3 tests/terapeutica.ui.test.py` (29: 1366×768 e 1920×1080, claro e noturno).
