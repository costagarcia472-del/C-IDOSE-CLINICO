# Processo do paciente v0.11.0 (funcionalidades do CEIDOSE V3.3)

Alterado apenas o pedido; o restante código mantém-se.

## Separadores do Processo
Processo · História clínica · Exame físico · Terapêutica · Gasometria · **Exames** · **Balanço hídrico** · Scores (CURB-65 + Avaliação) · Procedimentos · Administrações · **Diálise / CRRT** (uma só aba: Prescrição guiada | Calculadora | Sessões CRRT) · Microbiota. Botão "Imprimir processo completo" no cabeçalho.

## Adulto / pediátrico
Derivado da idade do doente (< 16 anos = pediátrico). Sem idade registada, o utilizador escolhe. Formulários em `config/processo-formularios.json`.

## História clínica e Exame físico
Versionados e imutáveis (nova gravação = nova versão; anulação com motivo). Escrita: Médico e Enfermagem. Impressão individual.

## Exames
Pedido (só Médico) por categorias: Sangue (Hematologia, Coagulação, Bioquímica), Urina e fezes, Microbiologia, Serologia, Imaginologia (Raio X, Ecografia, TC/RMN), Cardiologia, Outros. Catálogo em `config/exames.json`, com "outro" livre. Estados: pedido → colhido → resultado | anulado. Sem valores de referência assumidos.

## Balanço hídrico
Por dia, ligado à terapêutica activa do dia. Ao marcar uma solução como administrada com volume **> 50 ml**, entra automaticamente como entrada; ≤ 50 ml só fica registada. Entradas/saídas manuais por categoria; anulação com motivo (a da terapêutica faz-se anulando a marca).

## Scores
CURB-65 (adultos; 5 critérios obrigatórios, sem valores assumidos) — **por validar clinicamente**. APACHE II / SOFA continuam na Avaliação.

## Estatísticas
Novo menu (Médico, Chefe de serviço do seu serviço, Direcção): totais, adultos/pediátricos, altas, óbitos, LOS, top diagnósticos, scores, CSV e impressão.

## Modo noturno
Removido (apenas tema claro).
