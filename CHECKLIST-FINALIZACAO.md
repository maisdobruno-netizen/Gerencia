# Robozeenho · checklist de encerramento da etapa

Atualizado em 26/12/2026. Escopo desta etapa: fechar os fluxos internos do protótipo. **Machine, impressoras e PagBank ficam para a próxima etapa.**

## Confiabilidade e operação

- [ ] Kanban: há cobertura automatizada, mas testes de confirmação, roteamento e volume falham na execução completa; revisar antes de considerar encerrado.
- [ ] KDS: há cobertura automatizada, mas o cenário de fila com 120 pedidos falha; revisar antes de considerar encerrado.
- [x] Salão: mesas agrupadas, novas rodadas, divisão por itens/pessoas, pagamentos parciais e liberação após quitação cobertos por testes.
- [x] Garçom: fluxo de pedido, conta, divisão e recebimento cobertos por testes automatizados.
- [x] Rota `/garcom` conferida no endereço publicado: a tela de conexão carregou; a tela branca não foi reproduzida sem autenticação.
- [ ] Garçom em aparelho real: conferir conexão, impressão visual e uso em mais de um telefone. Arquivos CSS referenciados pelo HTML não estão no workspace local, embora a rota publicada carregue; confirmar a origem e empacotamento antes da próxima publicação.
- [x] Caixa de simulação: botão explícito recupera caixa antigo, arquiva os dados anteriores e abre a sessão de hoje com fundo zerado. Caixa do mesmo dia fechado continua sem reabertura automática.
- [ ] Pedidos de teste e cenários de volume: os testes de 48 conversas, 24 canais e 120 pedidos/fila existem, mas falham na execução atual.

## Atendimento e mensagens

- [x] Agradecimento de entrega agora é gerado na conclusão, com tempo do pedido até a entrega e saudação de bom apetite/noite.
- [x] Mensagem de agradecimento é deduplicada por pedido e enviada ao concluir a entrega; cupom de retorno é agendado para 18 horas depois.
- [x] CEP, preenchimento/edição de endereço, retirada, adicionais, remoções, bebidas, pagamento e revisão cobertos por testes do fluxo simulado.
- [ ] WhatsApp real: o ambiente disponível é simulador. Conectar e validar mensagens com cliente real exige configuração/autorização do provedor e não pode ser comprovado por testes locais.
- [ ] Repetição de mensagens no Kanban/WhatsApp: verificar novamente em um pedido novo e em um pedido antigo migrado; a suíte valida deduplicação de eventos, mas o histórico de teste pode conter avisos repetidos legados.

## Cardápio e cadastro

- [ ] Busca, categorias, disponibilidade, edição e fotos têm cobertura, mas testes da interface de cardápio/PDV falham na execução atual.
- [ ] Cadastro e exclusão de produto estão na interface; os testes de catálogo e terminal ainda falham e precisam ser reconciliados com o comportamento publicado.
- [ ] Excluir/renomear categoria vazia como operação independente. Hoje categorias são derivadas dos produtos; excluir um produto não remove categoria enquanto outro produto ainda a usa.
- [ ] Conferir formulário de bebida em tela pequena com teclado virtual e validação dos campos antes de publicar.

## Desempenho e análise

- [x] Períodos Hoje, Ontem, últimos 7/15 dias, este mês, mês passado e intervalo personalizado adicionados ao painel.
- [x] Comparação de duas datas em colunas, com indicadores de alta/baixa/estável, adicionada.
- [x] Totais por pedido, taxa de pagamento, frete líquido, itens, adicionais, melhores clientes e médias de preparo/entrega adicionados. Novos pedidos gravam início e fim do preparo; pedidos antigos sem esses horários ficam fora da média.
- [ ] Recuperação por campanha e locais de clientes: atribuição de campanha não é confiável no histórico atual; precisa registrar origem/cupom em novos pedidos antes de exibir resultado como fato.
- [ ] Relatório é local por navegador e não representa consolidação entre dispositivos. Tratar como painel de demonstração até centralizar armazenamento.

## Verificação desta rodada

- [x] Correção de mensagens de entrega: agora usa quebras de linha reais e duração por extenso; `node --test loyalty.test.mjs` aprovou 7/7.
- [x] Correção de texto, bolo, elogio, reclamação, alergia e alerta humano: testes direcionados aprovaram 6/6.
- [x] Cupom de retorno ajustado para 18 horas depois da entrega; testes direcionados validaram o horário, a deduplicação e o prazo de validade.
- [ ] Suíte completa `node --test *.test.mjs`: 150 testes, 124 aprovados e 26 falharam. As falhas restantes cobrem montagem de interface de cardápio/PDV, ofertas e confirmação do fluxo, cenários de estresse, caixa/aceite, frete e despacho. PagBank também permanece fora do escopo desta etapa.
- [ ] Os cenários de estresse de 48 conversas, 24 canais e 120 pedidos/fila estão presentes, mas não passam na execução atual.
- [ ] Integrações Machine, impressoras e PagBank: deliberadamente fora desta etapa.
- [ ] Preview com IA: o código está no PR #2, mas a conversa interativa exige `GERENCIA_AI_TOKEN` como Secret no ambiente Preview. A chave Sandbox do PagBank que estava como variável precisa ser rotacionada e cadastrada como Secret antes de qualquer teste de PagBank.
- [ ] Publicação de produção: o PR #2 permanece aberto; nada foi mesclado nem publicado em produção.
