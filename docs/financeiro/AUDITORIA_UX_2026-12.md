# Financeiro — auditoria de experiência (dez/2026)

Base: capturas da própria suíte E2E (dados fictícios, 390 e 1366 px) e leitura do código.
As referências (Organizze, Mobills, Monarch, Copilot, YNAB, Conta Azul) são padrões conhecidos desses
produtos; a busca feita não trouxe documentação oficial de layout, então não há comparação tela a tela.

## Problemas
| # | Gravidade | Problema | Correção |
|---|---|---|---|
| F1 | Alta | 8 abas, duas com "contas"; no celular ficam cortadas | 5 seções + menu "Mais" (Importar, Categorias/contas/perfis) |
| F2 | Alta | No celular, título, texto, botão, perfis em 2 linhas, abas e mês ocupam metade da tela | Cabeçalho compacto: perfil, mês e "Novo lançamento" |
| F3 | Alta | A barra inferior oferece "Novo lead" dentro do Financeiro | No Financeiro o botão central é "Lançar" |
| F4 | Alta | A Visão geral não mostra primeiro o saldo nem o que vence | Saldo, a pagar/receber, depois o mês |
| F5 | Alta | Lançamentos: 3 botões por linha, 6 filtros abertos, sem totais nem agrupamento | Lista por dia, 1 ação rápida, resto ao tocar; filtros recolhidos; totais |
| F6 | Média | "Realizado no caixa" e "vs. mês anterior: —" confundem | Texto simples; comparação só quando existe |
| F7 | Média | Contas: botão grande em cada linha, saldos desalinhados | Lista com saldo à direita e total no topo |
| F8 | Média | Planejamento: tabela de campos com R$ 0,00 | Barras de uso; sem orçamento fica recolhido |
| F9 | Média | Relatórios: 12 meses de zeros, sem gráfico | Gráfico primeiro; meses vazios fora; estado vazio |

## Fora deste escopo
Regras de cálculo, backend e banco não mudam. Sincronização bancária automática (comum nos apps
de referência) não existe aqui e exigiria integração com Open Finance — decisão à parte.
