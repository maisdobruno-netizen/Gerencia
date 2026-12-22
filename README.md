# robozeenho | Prensa Americana

Protótipo operacional. Cardápio, pedidos e cupons permanecem locais no navegador; WhatsApp, Machine e impressoras de rede ainda não estão integrados.

## Workers AI (teste)
Implantação do Cloudflare Worker **gerencia** com `npx wrangler deploy` na raiz do repositório. A configuração liga Workers AI, o contador diário e a integração de teste com o PagBank. Os assets públicos são `index.html`, `icon.svg`, `chat-ui.js`, `order-workflow.js`, `return-coupons.js` , `audio-ui.js` e `online-payments.js`.

1. No Cloudflare, verifique se o projeto está no plano Free (não habilite plano pago).
2. Em Workers & Pages → gerencia → Settings → Variables and Secrets, crie um **Secret** chamado `GERENCIA_AI_TOKEN`, com uma chave aleatória e forte de pelo menos 20 caracteres. Não use a senha da conta, não publique a chave no GitHub e não a compartilhe em chat. Ex.: gere na sua máquina com `openssl rand -hex 32`. A chave não é uma API key Cloudflare.
3. Depois da publicação, abra a aba Atendimento, clique em Verificar conexão e informe a mesma chave em Conectar IA. A chave ficará apenas na memória da página.
4. Use somente dados fictícios no ambiente de testes.

O simulador usa `@cf/openai/gpt-oss-120b`. O atendimento usa a cota do plano Workers AI da Cloudflare. Outros Workers podem consumir a mesma cota da conta. Se a IA estiver indisponível, assuma o atendimento manual.

Teste automatizado local: `node --test order-ai.test.mjs`. O teste usa uma resposta simulada do modelo para verificar regras e autenticação, não chama o serviço de IA real. A validação real depende de publicação e configuração da chave.

O Worker interpreta a conversa, valida os itens e calcula os valores a partir do cardápio. O simulador apresenta o resumo com **Confirmar pedido** e **Corrigir pedido**, usando botões interativos `reply` do WhatsApp Cloud API. As respostas `button_reply` são vinculadas à versão do resumo. Um resumo anterior ou já confirmado não registra outro pedido. Depois da confirmação, a operação só pode ajustar bebidas até o pedido sair.

Para conectar o WhatsApp real, a integração precisa enviar a mensagem ao destinatário, verificar a assinatura do webhook da Meta, vincular o `button_reply` ao destinatário e ao resumo persistido e processar a confirmação uma única vez no servidor. O fluxo de demonstração permanece no navegador.

No delivery, crédito e débito na maquininha somam R$ 2,00 uma vez por pedido, já no resumo de confirmação. Dinheiro é isento da taxa de retorno. Ao simular a solicitação da moto, o robozeenho registra o aviso da maquininha no formato de `info_antes_aceite` da Machine. O pedido continua em **Pronto para entrega** até a coleta simulada.

O perfil do cliente compara as compras concluídas nos últimos 28 dias com os 28 dias anteriores. Com menos de duas compras, o cliente aparece com ⭐. Com pelo menos três compras em uma dessas janelas, aparece com ❤️. A oferta só é agendada após uma entrega concluída se a janela anterior tiver pelo menos três pedidos e a contagem cair pelo menos 25%. Um cupom ainda válido ou agendado impede outro disparo para o mesmo cliente.

No simulador, o cupom é disponibilizado uma hora após a entrega com o navegador aberto, ou quando o navegador é reaberto após esse horário. Vale por sete dias após a disponibilização e cobre até R$ 8,00 do frete de um próximo delivery com pelo menos R$ 60,00 em produtos. Para testar o resgate, informe o frete fictício cotado na aba Atendimento e aplique o código. Na operação real, será preciso agendar o envio no servidor, identificar o cliente pelo contato autenticado e conectar o modelo de marketing aprovado no WhatsApp.

Para recuperar clientes que eram frequentes, o simulador considera o maior prazo entre 14 dias e o dobro do intervalo mediano entre as compras recentes. Disponibiliza um cupom de recuperação por período de inatividade, depois de expirar qualquer oferta anterior e se não houver pedido em andamento. A avaliação é independente da conclusão de uma nova entrega.

## PagBank (teste)

1. No Portal do Desenvolvedor PagBank, copie o token da aba **Tokens** do ambiente Sandbox.
2. No Worker **gerencia**, em **Settings → Variables and Secrets**, crie o Secret `PAGBANK_SANDBOX_TOKEN` com esse token de teste.
3. Reconecte a chave do robozeenho em **Atendimento**, selecione **Online via PagBank**, confira o resumo e confirme. O link abre o checkout hospedado pelo PagBank com Pix e crédito à vista. Habilite a variável `PAGBANK_DEBIT_ENABLED=true` quando o PagBank liberar débito no checkout.

O Worker cria o checkout apenas no sandbox e usa a referência do resumo para impedir duplicatas. A rota `/api/pagbank/webhook` recebe notificações assinadas. A aprovação exige a referência certa e o valor integral capturado em reais. O simulador mantém o pedido aguardando e consulta a aprovação para liberar o aceite ou a cozinha, de acordo com o aceite automático escolhido. Trocas de bebida com o mesmo valor seguem disponíveis, e alterações de valor requerem ajuste da cobrança. Passos de homologação e produção ficam separados deste piloto.


## Áudio do cliente

O simulador oferece **Gravar áudio**, **Parar e enviar áudio**, **Enviar áudio** e cancelamento. A rota autenticada `POST /api/ai/audio` usa `@cf/openai/whisper-large-v3-turbo`, com português (`pt`), transcrição e filtro de voz. Aceita OGG, WebM, MP4/M4A, MP3, AAC e WAV até 8 MB. A gravação para em dois minutos; a duração devolvida pelo modelo também é conferida no servidor. Transcrições vazias, de baixa confiança ou acima dos 800 caracteres aceitos pelo atendimento passam para a equipe. O áudio não é salvo. A transcrição segue as validações do cardápio; uma confirmação falada não confirma sozinha o pedido: o cliente precisa conferir e confirmar o resumo. Cancelamento e troca de conversa descartam respostas antigas.

Há um limite adicional de 100 tentativas de áudio por dia UTC no Durable Object. Esse contador **não mede a franquia compartilhada de neurônios** e o limite de tamanho não garante duração para arquivos compactados. Mantenha o plano Free; nenhuma alteração de plano ou contratação é feita pelo código.

Para monitorar a conta inteira, configure `CF_ACCOUNT_ID` e o Secret `CF_ANALYTICS_TOKEN`, com permissão de leitura de Account Analytics. A rota autenticada `GET /api/ai/usage` consulta a soma de neurônios da conta, incluindo os outros Workers/modelos. O agendamento de 15 minutos atualiza a leitura; o painel também a consulta durante o uso. A partir de 80% aparece um aviso no painel. Sem essas credenciais ou se a consulta falhar, o consumo fica **desconhecido**, nunca zero. Com monitoramento configurado, uma falha da consulta suspende novas transcrições; uma leitura a partir de 98% também as suspende. A API de analytics pode apresentar atraso; isto não é garantia de teto de cobrança em plano pago. Não há envio de alertas externos.

Referências: [modelo e parâmetros](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/), [franquia compartilhada e reset UTC](https://developers.cloudflare.com/workers-ai/platform/pricing/).

## Cupons e reclamações

Mantida a oferta de até R$ 8 no frete, com mínimo de R$ 60 em produtos, individual e de uso único, válida por sete dias após disponibilização. O agradecimento e o código aparecem na conversa **simulada** uma hora após a entrega elegível, uma única vez. O painel Cupom de retorno permite sinalizar e resolver reclamação por pedido; enquanto houver reclamação pendente para aquele cliente, ofertas agendadas e recuperação ficam suspensas. Mensagens explícitas de reclamação sobre o pedido confirmado também sinalizam o atendimento e pausam a IA. A resolução exige ação da equipe. Cupom Express agora pertence ao contato selecionado e sua listagem/cancelamento respeitam esse contato; o resgate de crédito Express continua fora do fluxo de frete.

Testes: `node --test salon.test.mjs salon-ui.test.mjs audio.test.mjs order-ai.test.mjs`: 88 testes aprovados. O ambiente simulado suporta o modal real de entrega do PDV; os testes verificam busca de CEP, campos obrigatórios, cancelamento e bloqueio fora do raio de entrega no chat e no PDV. As chamadas de IA nos testes são simuladas; áudio real requer publicação do Worker e chave de acesso, e WhatsApp real ainda requer sua própria integração.

## Garçom, mesas e contas compartilhadas

Abra `/garcom` no celular ou tablet. No primeiro uso, vá a **Salão** no painel principal e conecte a chave existente do robozeenho. O painel publica o cardápio ativo e importa as mesas/pedidos locais ainda em aberto, mantendo IDs locais e preços históricos. Use **Publicar cardápio atual no salão** após alterar produtos/preços; pedidos confirmados preservam seus valores. Em cada aparelho, a chave fica apenas em memória, sem URL, código-fonte ou armazenamento persistente. A mesma chave de teste permite todas as funções do módulo; permissões individuais por funcionário ainda não existem.

O módulo inclui mapa e busca, livres/ocupadas/em pagamento, comandas, categorias e produtos, adicionais com quantidade, retiradas, observações, revisão/edição do rascunho, novas rodadas na mesma mesa, identificação opcional do cliente/comanda, pessoas, pedidos e confirmação de serviço, conferência imprimível, união de mesas livres, transferência da conta, divisão por pessoas ou por item, pagamentos parciais e mistos em Pix/dinheiro/crédito/débito, troco e fechamento. Confirmados os itens, altere a operação com novas rodadas. As alterações locais de bebidas ficam bloqueadas para pedidos compartilhados para preservar o servidor.

Os recebimentos são lançamentos manuais, após conferência da operação presencial. Não há cobrança de cartão nem verificação bancária de Pix por esses botões. O sistema bloqueia excesso de pagamento, repetição do mesmo item quitado e fechamento com saldo ou pedidos não servidos. Contas parcialmente pagas só podem ser transferidas para mesa livre. Transferir para mesa ocupada une contas sem recebimentos; juntar mesa livre mantém uma conta para o grupo. Divisões repartem os centavos restantes sem saldo negativo.

`SalonRoom` é um Durable Object SQLite próprio, persistente, separado da cota de IA e dos checkouts PagBank. Não usa Supabase nem muda o plano Cloudflare. Cada mutação tem identificador persistente de idempotência e versão do salão; concorrência retorna conflito para revisão humana. Um envio sem resposta mantém o identificador para **Verificar operação anterior**, sem novo pedido/recebimento. Estado indisponível nunca vira confirmação de sucesso. O servidor guarda o histórico; as respostas mostram contas abertas e até 100 contas encerradas mais recentes. O estado é armazenado em partes transacionais. A consulta com a mesma versão retorna somente a revisão.

A sincronização ocorre por consulta a cada três segundos enquanto as telas estão abertas e conectadas. Novos pedidos entram no Kanban/KDS e fila local de impressão do painel, identificados por `M` e o número do salão. Os IDs locais são preservados para os controles existentes. Preparo/serviço feitos no painel vão ao servidor. Impressão continua pelo navegador, com confirmação física manual; a conferência não é documento fiscal. O fechamento libera a mesa somente após quitar o consumo e servir todos os pedidos. A disponibilidade de novos pedidos do salão é configurada em **Organizar**; é uma configuração própria do salão.

Testes do módulo: `node --test salon.test.mjs salon-ui.test.mjs` e os dois testes de integração do salão em `order-ai.test.mjs`. Incluem fluxo completo, troco, divisão de item em três partes com arredondamento, mistura de métodos, duas telas concorrentes, nova rodada, notas, importação sem duplicação, Kanban/KDS/impressão, desconexão após gravação e repetição segura. A validação em aparelhos reais requer conectar a chave no painel e no celular.

Cupons pós-entrega: primeira compra concluída ou queda de frequência, sem oferta ativa duplicada. Agradecimento independente para toda entrega concluída após uma hora. Cupom de até R$ 8 no frete, mínimo R$ 60 em produtos, válido por sete dias após disponibilização. O simulador reconcilia entregas concluídas nos últimos sete dias ao abrir o painel; envio externo depende da integração WhatsApp.

Visual: `app-theme.css` centraliza cores, superfícies, campos e botões do painel e do garçom. Todas as abas compartilham o menu recolhível e títulos próprios. O painel usa viewport do aparelho, com ajustes para tablet e celular; Kanban e conversa preservam rolagem independente no desktop.

### Clientes e modo de funcionamento

O cadastro local identifica clientes por 8 ou 9 dígitos sem DDD, com busca, identificação no PDV e garçom, ficha do cliente, histórico, favoritos e indicadores. Pedidos sem telefone não são automaticamente importados para uma ficha por nome; pedidos de teste não entram nas métricas. As conversas simuladas podem ser associadas explicitamente a um cadastro. Cupons de clientes identificados são isolados por telefone. A ficha usa armazenamento local, não um CRM compartilhado; não há integração real com WhatsApp nem tratamento de colisões entre regiões nesta versão. Não inserir dados pessoais reais em um navegador compartilhado durante os testes.

O seletor da loja permite manter aberta, manter fechada ou seguir o horário de funcionamento em São Paulo. A decisão tem efeito no simulador após salvar; isso ainda não aciona a disponibilidade de canais externos nem sincroniza o garçom em outro aparelho.

## Revisão de confiabilidade do piloto

Consulte [PLANO_MELHORIAS.md](PLANO_MELHORIAS.md) para os prompts, limites, critérios de aceite e pendências por etapa. Nenhum módulo novo de ERP foi introduzido. 
- A IA de texto tem uma reserva diária de chamadas ao modelo (500 por padrão; variável opcional GERENCIA_CHAT_DAILY_LIMIT), separada do áudio. As regras determinísticas não descontam. A leitura compartilhada da conta, quando configurada, bloqueia chamadas ao modelo perto do limite ou em caso de falha de leitura; não é garantia de custo zero. Diagnósticos que usam IA exigem chave.
- Falhas da IA e do áudio encaminham a conversa ao atendimento humano mantendo o carrinho. O simulador recupera o rascunho na mesma aba depois de recarga, sem restaurar confirmação antiga nem chave. Use apenas dados fictícios.
- Com o salão compartilhado conectado, edição/pausa de catálogo e horário global são enviados ao servidor. Fechar a loja bloqueia novos pedidos, mas não impede servir ou receber mesas abertas. O catálogo de outros navegadores independentes e o CRM continuam locais.
- Para separar o garçom da chave administrativa, configure opcionalmente o Secret GERENCIA_WAITER_TOKEN com uma chave forte exclusiva de no mínimo 20 caracteres. Não divulgue no URL ou chat. Sem esse Secret, a chave de acesso original continua funcionando. A chave do garçom só acessa o salão; não pode publicar catálogo, mudar horário global, iniciar/concluir etapas de cozinha nem ler contas fechadas. Permite receber, servir e organizar mesas. O garçom não depende do binding de IA.
- KDS mostra o prazo restante; o relógio de preparação começa quando o pedido é liberado à cozinha. Indicadores excluem lotes demonstrativos explícitos; outras vendas simuladas locais podem aparecer. Compras ainda não pagas/fechadas não compõem a frequência de retorno.
- Validação automatizada: node --test *.test.mjs. A suíte utiliza mocks de serviços e testes de lógica/UI em Node; não valida hardware, WhatsApp, Machine, iFood, pagamentos reais nem a qualidade de um modelo ao vivo.

### Estabilização do salão — piloto 3

O cliente mantém o mesmo identificador e o mesmo conteúdo ao reconciliar uma operação sem recibo. Uma resposta HTTP de erro isolada não prova que a gravação não ocorreu. Somente recibos do salão com identificador correspondente podem liberar uma operação como confirmada ou definitivamente recusada. Se houver conflito de conteúdo no identificador, mantenha o bloqueio e confira o pedido/recebimento no painel.

O servidor registra resultados e rejeições em uma transação. Pedidos concorrentes podem usar uma revisão anterior se a configuração de pedidos não mudou e a conta indicada continua compatível com a mesa; pagamentos e fechamento mantêm a verificação estrita de versão. A fila de impressão local usa o ID estável do salão. Não há garantia de impressão física, nem deduplicação de impressão entre navegadores independentes.

Teste de regressão local: `node --test *.test.mjs` (126 testes). Inclui 40 pedidos concorrentes e 40 reenvios: exatamente 40 pedidos e R$ 1.316,00 de consumo fictício. Nenhum serviço externo foi chamado. Homologar com dois celulares, central, KDS e impressoras reais antes de produção; manter a sessão ao verificar uma operação pendente.
