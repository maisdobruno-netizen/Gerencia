# Robozeenho | Checklist de homologação
Revisão de 28/12/2026. O treinamento usa uma área própria no navegador. Para uma compra pelo cardápio digital, mantenha o painel de atendimento aberto no mesmo navegador enquanto usa a aba do cliente.

[Abrir o treinamento](https://gerencia.maisdobruno.workers.dev/?simulacao=1) · [Abrir o garçom de treinamento](https://gerencia.maisdobruno.workers.dev/garcom?simulacao=1)

| Jornada | Situação | O que foi conferido |
|---|---|---|
| Atendimento e correção | Passou na suíte | Saudação, quantidades, erros de digitação, confirmação de correspondência, alteração do rascunho, intervenção humana e alterações de bebidas após confirmar. |
| Oferta de itens | Passou na suíte | Batata, bebida e sobremesa. As opções dependem do cardápio disponível. |
| Entrega e retirada | Passou na suíte | Endereço, CEP, validação de área, retirada, subtotal e frete. No treino, use o CEP 13468-060 e o número 225. |
| Pix, dinheiro e cartões | Passou na suíte | Registro do meio escolhido, revisão do total e taxa de R$ 2 da maquininha na entrega. O fluxo de dinheiro apresenta total e pergunta sobre troco. |
| Online | Passou com provedor simulado | Criação do link, consulta, erro de autenticação, repetição e validação do valor. O preparo aguarda aprovação e respeita o aceite da loja. |
| Cardápio digital | Passou na suíte | Link individual, carrinho, personalização, celular com DDD, entrega, retirada e confirmação. |
| Salão, garçom e caixa | Passou na suíte | Rodadas, divisão por itens e pessoas, pagamentos parciais, saldo zerado e liberação da mesa. |
| Kanban, KDS e expedição | Passou na suíte | Aceite, movimentação, roteamento por estação, pedidos de mesa, avisos de retirada e entrega. |
| Pós-venda | Passou na suíte | Agradecimento com tempo até a entrega, deduplicação e cupom programado para 18 horas depois. |
| Cadastro do cardápio | Produtos cobertos pela suíte | Inclusão, edição, disponibilidade, fotos e exclusão. Categorias podem ser criadas, renomeadas e excluídas quando vazias. |
| Desempenho e CRM | Demonstração local | Períodos, comparação, itens, adicionais, taxas, clientes e pedidos ligados a cupom. Uma venda sem vínculo verificável não é atribuída a uma campanha. |
| Volume | Passou na suíte | 48 conversas, 24 pedidos distribuídos pelos canais, fila de 120 pedidos e 30 variações de divisão. |

## Critério de liberação
A suíte pode ser repetida na raiz com `node --test *.test.mjs`. Resultado desta revisão: 152 aprovados, zero falhas e zero ignorados.

## Conferências externas em aberto
- PagBank Sandbox hospedado: a suíte usa respostas controladas. Falta comprovar uma transação aprovada no ambiente do provedor, do link ao retorno. A opção de aprovação local é exclusiva do treinamento.
- WhatsApp conectado: recebimento no telefone, áudio e alertas audíveis nos aparelhos da equipe precisam de teste com o canal e os dispositivos reais.
- Machine, impressoras físicas e consolidação entre dispositivos ficam para homologação operacional. Os dados do treinamento são locais. A fila de impressão simulada não comprova saída em papel.
