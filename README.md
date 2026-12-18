# Gerência | Prensa Americana

Protótipo operacional. Cardápio, pedidos e cupons permanecem locais no navegador; WhatsApp, Machine e impressoras de rede ainda não estão integrados.

## Workers AI (teste)
Implantação do Cloudflare Worker **gerencia** com `npx wrangler deploy` na raiz do repositório. A configuração liga Workers AI, o contador diário e a integração de teste com o PagBank. Os assets públicos são `index.html`, `icon.svg`, `chat-ui.js`, `order-workflow.js`, `return-coupons.js` e `online-payments.js`.

1. No Cloudflare, verifique se o projeto está no plano Free (não habilite plano pago).
2. Em Workers & Pages → gerencia → Settings → Variables and Secrets, crie um **Secret** chamado `GERENCIA_AI_TOKEN`, com uma chave aleatória e forte de pelo menos 20 caracteres. Não use a senha da conta, não publique a chave no GitHub e não a compartilhe em chat. Ex.: gere na sua máquina com `openssl rand -hex 32`. A chave não é uma API key Cloudflare.
3. Depois da publicação, abra a aba Atendimento, clique em Verificar conexão e informe a mesma chave em Conectar IA. A chave ficará apenas na memória da página.
4. Use somente dados fictícios no ambiente de testes.

O simulador usa `@cf/openai/gpt-oss-120b`. O atendimento usa a cota do plano Workers AI da Cloudflare. Outros Workers podem consumir a mesma cota da conta. Se a IA estiver indisponível, assuma o atendimento manual.

Teste automatizado local: `node --test order-ai.test.mjs`. O teste usa uma resposta simulada do modelo para verificar regras e autenticação, não chama o serviço de IA real. A validação real depende de publicação e configuração da chave.

O Worker interpreta a conversa, valida os itens e calcula os valores a partir do cardápio. O simulador apresenta o resumo com **Confirmar pedido** e **Corrigir pedido**, usando botões interativos `reply` do WhatsApp Cloud API. As respostas `button_reply` são vinculadas à versão do resumo. Um resumo anterior ou já confirmado não registra outro pedido. Depois da confirmação, a operação só pode ajustar bebidas até o pedido sair.

Para conectar o WhatsApp real, a integração precisa enviar a mensagem ao destinatário, verificar a assinatura do webhook da Meta, vincular o `button_reply` ao destinatário e ao resumo persistido e processar a confirmação uma única vez no servidor. O fluxo de demonstração permanece no navegador.

No delivery, crédito e débito na maquininha somam R$ 2,00 uma vez por pedido, já no resumo de confirmação. Dinheiro é isento da taxa de retorno. Ao simular a solicitação da moto, o Gerência registra o aviso da maquininha no formato de `info_antes_aceite` da Machine. O pedido continua em **Pronto para entrega** até a coleta simulada.

O perfil do cliente compara as compras concluídas nos últimos 28 dias com os 28 dias anteriores. Com menos de duas compras, o cliente aparece com ⭐. Com pelo menos três compras em uma dessas janelas, aparece com ❤️. A oferta só é agendada após uma entrega concluída se a janela anterior tiver pelo menos três pedidos e a contagem cair pelo menos 25%. Um cupom ainda válido ou agendado impede outro disparo para o mesmo cliente.

No simulador, o cupom é disponibilizado uma hora após a entrega com o navegador aberto, ou quando o navegador é reaberto após esse horário. Vale por sete dias após a disponibilização e cobre até R$ 8,00 do frete de um próximo delivery com pelo menos R$ 60,00 em produtos. Para testar o resgate, informe o frete fictício cotado na aba Atendimento e aplique o código. Na operação real, será preciso agendar o envio no servidor, identificar o cliente pelo contato autenticado e conectar o modelo de marketing aprovado no WhatsApp.

Para recuperar clientes que eram frequentes, o simulador considera o maior prazo entre 14 dias e o dobro do intervalo mediano entre as compras recentes. Disponibiliza um cupom de recuperação por período de inatividade, depois de expirar qualquer oferta anterior e se não houver pedido em andamento. A avaliação é independente da conclusão de uma nova entrega.

## PagBank (teste)

1. No Portal do Desenvolvedor PagBank, copie o token da aba **Tokens** do ambiente Sandbox.
2. No Worker **gerencia**, em **Settings → Variables and Secrets**, crie o Secret `PAGBANK_SANDBOX_TOKEN` com esse token de teste.
3. Reconecte a chave do Gerência em **Atendimento**, selecione **Online via PagBank**, confira o resumo e confirme. O link abre o checkout hospedado pelo PagBank com Pix e crédito à vista. Habilite a variável `PAGBANK_DEBIT_ENABLED=true` quando o PagBank liberar débito no checkout.

O Worker cria o checkout apenas no sandbox e usa a referência do resumo para impedir duplicatas. A rota `/api/pagbank/webhook` recebe notificações assinadas. A aprovação exige a referência certa e o valor integral capturado em reais. O simulador mantém o pedido aguardando e consulta a aprovação para liberar o aceite ou a cozinha, de acordo com o aceite automático escolhido. Trocas de bebida com o mesmo valor seguem disponíveis, e alterações de valor requerem ajuste da cobrança. Passos de homologação e produção ficam separados deste piloto.
