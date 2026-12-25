# Financeiro — especificação aprovada (dez/2026)

Aprovada pelo dono com o pedido "faz todas as fases de uma vez". Referência visual:
`telas-aprovadas/` (.dc.html = estrutura e textos; .png = aparência; todos os dados são fictícios).
As telas mandam no desenho; as regras de domínio existentes mandam nos números.

## Navegação
Mês (padrão) · Contas e cartões · Relatórios · Planejamento · Regras · Dívidas · "Mais" (importar,
categorias/contas/perfis, lixeira). Todo `?aba=` antigo continua abrindo algo equivalente
(painel e lancamentos → Mês; cartoes → Contas e cartões).
Celular: barra inferior Mês · Contas · + Lançar · Regras · Relatórios (só dentro do Financeiro).

## Regras de número
- Compra de cartão aparece só dentro da fatura (expansível); nunca somar compra e fatura.
- Consolidado não soma resultado PF + PJ (decisão D-03): mostrar lado a lado.
- Transferências (inclusive pró-labore) ficam fora de receitas/despesas e aparecem à parte.
- Indicar competência × caixa nos relatórios.
- A lista do mês mostra TODOS os itens do mês (carregar todas as páginas).

## Fase 1 — Mês, lançar, editar, pagar, contas e cartões
## Fase 2 — Relatórios e planejamento
Preservar gerencial PJ (provisão, fixo/variável, cliente/projeto), fechamento, importação,
conciliação, orçamento, metas, recorrências. Nenhuma função atual pode sumir.

## Fase 3 e 4 — Regras e dívidas (backend novo)
Regra: nome, perfil, ativa/pausada, ordem, gatilho (`on_receipt` | `month_close`), base
configurável, destinos (percentual em pontos-base ou valor fixo em centavos), conta de origem,
vigência. O dono escolhe a base na própria regra (categorias/contas de receita que contam como
salário); nada disso é fixo no código. Saldo de meses anteriores não entra na sobra (opção futura).
- `on_receipt` (ex.: dízimo 10%): dispara quando a entrada é BAIXADA. Transferências comuns,
  reembolsos e aportes não contam, salvo se escolhidos na base (pró-labore é transferência e PRECISA
  poder ser base).
- `month_close` (sobra): recebido − pago − pendências do mês (com fatura) − regras anteriores.
  Antes do fim do mês é só simulação. Sobra ≤ 0 não gera nada.
- Ordem: regras por recebimento primeiro, depois as de sobra por prioridade. Percentuais de um mesmo
  nível usam a mesma base e somam no máximo 100%. Arredondamento sem perder centavo.
- Toda execução é PROPOSTA; o dono confirma, ajusta ou ignora. Única por (regra, origem) ou
  (regra, mês). Proposta não confirmada recalcula; confirmada é imutável. Desfazer uma confirmação
  remove o que ela criou (se ainda não pago).
- Destinos: despesa a pagar (categoria) · guardar (transferência para conta reserva, ou aporte em
  meta) · pagar dívida (abate o saldo, nunca além dele).
- Dívidas: nome, perfil, valor original, saldo, prioridade, dia de vencimento opcional, pagamentos,
  ajuste manual de saldo. Sem juros automáticos.
Nada move dinheiro em banco: é registro.

## Fase 5 — Lote, alertas e projeção
- Pagar/excluir vários em uma operação atômica.
- Alertas dentro da tela (vencidas, vence em 7 dias, fatura fechada, orçamento estourado, propostas
  de regra pendentes).
- Projeção de caixa de 90 dias por perfil, a partir de saldo, pendências, recorrências e faturas.
- Mudar a repetição ao editar; maiores despesas ordenadas por valor.

## Limites
Só platform staff dono do financeiro (mesmas travas de hoje). Sem commit, push ou deploy.
O contrato da API nova fica em `gsm-crm-backend/docs/financeiro/API_REGRAS_DIVIDAS.md`.
