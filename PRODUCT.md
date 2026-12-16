# Produto — Gestão da Loja

## Problema
O dono de uma loja de materiais de construção controla fiado, caixa, boletos e preços em 4 planilhas Google (FIADOS, CAIXA_2026, SAIDAS_2026, PRODUTOS). Fórmulas digitadas à mão, colunas que mudam de mês para mês e falta de busca dificultam saber quem deve, quanto vence amanhã e qual o lucro real.

## Público
O dono e, eventualmente, funcionários de confiança, quase sempre pelo celular, no balcão.

## MVP (entregue)
1. **Fiado:** busca parcial sem acento por cliente (cada mês + total geral), saldo do mês, somatória do mês (total, nº de clientes, maior débito), lançar fiado (autocomplete que cria o cliente), pagamentos parciais, quitar mês, editar e excluir.
2. **Caixa:** um registro por dia com abertura, dinheiro, cartão, pix, fiado vendido, saída, sistema, fiado recebido e sangria. Calcula total do dia, total de entrada e conferência. Visão do mês com entradas, saídas, saldo, sangrias, saldo acumulado e média por dia. Botão "Lançar caixa de hoje".
3. **Saídas:** alerta de boletos que vencem amanhã (no topo de todas as telas), valor a pagar num dia escolhido, inserir/editar/pagar boleto, busca em todos os meses, gastos fixos (cadastro + lançamento mensal + pagamento), resumo do mês.
4. **Produtos:** busca + filtro por categoria, histórico de compras, dias entre compras (último e média), lucro líquido = venda − compra − 8% da venda (alíquota configurável), somatória pela última compra (total e por categoria), cadastrar produto, lançar/editar compra.
5. **Dashboard:** boletos de amanhã, caixa de hoje, fiados do mês e lucro estimado.
6. **Importação** idempotente das 4 planilhas com relatório.

## Regras
- Moeda R$ `1.234,56`, datas `dd/mm/aaaa`, "hoje" calculado em America/Sao_Paulo.
- Fiado: cada lançamento é um registro. O saldo do mês é fiados − pagamentos daquele mês.
- Caixa: total do dia = dinheiro + cartão + pix · total entrada = total do dia + fiado recebido · conferência = total do dia − sistema · saldo do mês = entradas − saídas.
- Boletos com vencimento anterior à data da importação entram como pagos.

## Decisões tomadas com o dono (16/12/2026)
- Abas de 2025 da SAIDAS (`MES 07`–`MES 12`, `CAIXA 05`, `caixa 06`) são caixa e foram importadas em `caixa_dias`. `Saidas 05 A08` (diário livre) não foi importada.
- O "D" da coluna D (um boleto em dezembro) virou observação do boleto.
- A coluna BILHETE do caixa (mai–jul) virou observação e não entra nos cálculos.
- Todos os fiados importados ficam em aberto. O dono quita pelo sistema.
- Linhas-título em PRODUTOS ("SIFÃO ") foram ignoradas e listadas no relatório.
- Datas de boleto com ano errado (2025 numa aba de 2026, no mesmo mês) foram corrigidas para o ano da aba e reportadas.

## Fora do escopo / pendências
- Fusão de clientes com grafias diferentes (o relatório lista os candidatos; fusão manual futura).
- Perfis de acesso diferentes (todos os usuários veem tudo).
- Controle de estoque (a quantidade é a da compra, não o saldo em estoque).

## Critérios de aceite
- Totais de fiado por mês e de entradas do caixa iguais aos da planilha após a importação (verificado).
- Reimportar não duplica (verificado).
- Testes dos cálculos passam (`npm test`).
