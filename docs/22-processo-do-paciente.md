# Processo do paciente (v0.10.0)

Pedido: trazer do CEIDOSE V5 DEMO a Terapêutica e a Gasometria (mesma estrutura e funcionamento, com acesso às anteriores) e pôr as abas de intervenção clínica dentro do processo do paciente.

## Onde está cada coisa
| Separador | Conteúdo | Quem vê / escreve |
|---|---|---|
| Processo | identificação, internamentos, sinais vitais, dispositivos; editar, transferir, alta, admitir, notas SOAP/DARP | clínicos; escreve quem já escrevia |
| Terapêutica | V5: Calculadora Farmacológica (esq.) + Elaboração de Terapêutica (dir.): itens livres, Adicionar, Guardar Rx, Imprimir, Limpar, alertas, folha, histórico | vê Médico, Enfermagem, Chefe, Direcção, Farmácia; **só o Médico guarda e anula** |
| Gasometria | V5: inserção arterial/venosa, interpretação ao vivo (Boston Rules, validação pré-analítica), histórico | Médico, Enfermagem e Laboratório gravam; vê também Chefe, Direcção, Farmácia |
| Scores | Avaliação clínica do doente (scores, tendências, medidas) | Enfermagem, Médico, Chefe, Direcção |
| Procedimentos | dispositivos activos, histórico, registar procedimento, sessão de diálise, registar dispositivo | como em Atendimento/Internamento |
| Administrações | medicação administrada, administrar, anular | como em Farmácia |
| Diálise | prescrição dialítica guiada (v0.9.0) e calculadora dialítica (v0.8.0) | como antes |
| CRRT | sessões do doente, nova sessão, detalhe e evolução | como antes |
| Microbiota | histórico microbiológico do doente | como antes |

O Laboratório (que não vê fichas clínicas) abre o processo só com Gasometria e Diálise (registo de análises).
Menu lateral: saíram Terapêutica, Calc. dialítica, Prescr. diálise e CRRT. Ficam Laboratório/EDAN i15, Microbiota (vigilância da unidade), Avaliação clínica (visão da unidade), Farmácia, Atendimento, Internamento.

## Histórico («ver as feitas anteriormente»)
- **Terapêutica**: guardadas no formato V5 (`pp_terapeutica`) + prescrições estruturadas da v0.7.0 (`rx_prescricoes`, só leitura). Filtros Todas/Activas/Anuladas; «Carregar» copia para edição (a original nunca é alterada). Anular exige motivo (≥ 5 caracteres) e o registo mantém-se.
- **Gasometria**: guardadas no formato V5 (`pp_gasometria`) + resultados do i15 (`gas_results`, só leitura, com marca validado/por validar). Ver interpretação, carregar no formulário, anular (só as manuais).

## Diferenças deliberadas face ao V5 DEMO
1. **FiO₂ não é assumida** (o V5 usava 21 %): sem FiO₂ informada não se calculam P/F nem gradiente A-a, e o ecrã diz isso.
2. **Condições do doente** (asma/DPOC, bloqueio AV) vêm do registo de condições do doente (v0.7.0), não de campos do V5. **Idade em falta** gera aviso em vez de assumir adulto.
3. V5 guardava no próprio documento do doente; aqui há tabelas novas imutáveis com UUID, autor, perfil, data e registo de auditoria (`pp_logs`).
4. Sem emojis (ícones SVG/texto); tema claro e noturno.
5. O cálculo da calculadora continua no servidor (mesmo catálogo, «por validar»).

## Dados
Novas tabelas: `pp_terapeutica`, `pp_gasometria`, `pp_logs` (triggers: sem DELETE, sem UPDATE dos campos clínicos, anulação só por estado). O motor de interpretação é do V5 DEMO, marcado «por validar» até aprovação clínica.

## Ainda não trazido do V5
História Clínica e Exame Físico (separadores do processo no V5).
