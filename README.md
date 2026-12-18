# Gerência | Prensa Americana

Protótipo operacional. Cardápio, pedidos e cupons permanecem locais no navegador; WhatsApp, Machine e impressoras de rede ainda não estão integrados.

## Workers AI (teste)
Implantação: Cloudflare Worker **gerencia**, comando `npx wrangler deploy` (raiz deste repositório). A configuração liga Workers AI e o contador diário via Durable Object SQLite. Os assets públicos são apenas index.html, icon.svg e chat-ui.js.

1. No Cloudflare, verifique se o projeto está no plano Free (não habilite plano pago).
2. Em Workers & Pages → gerencia → Settings → Variables and Secrets, crie um **Secret** chamado `GERENCIA_AI_TOKEN`, com uma chave aleatória e forte de pelo menos 20 caracteres. Não use a senha da conta, não publique a chave no GitHub e não a compartilhe em chat. Ex.: gere na sua máquina com `openssl rand -hex 32`. A chave não é uma API key Cloudflare.
3. Depois da publicação, abra a aba Atendimento, clique em Verificar conexão e informe a mesma chave em Conectar IA. A chave ficará apenas na memória da página.
4. Use somente dados fictícios no ambiente de testes.

Modelo: `@cf/zai-org/glm-4.7-flash`. O Worker limita globalmente a 50 chamadas por dia UTC, não é uma garantia de cota disponível (outros Workers também podem consumir neurônios). Não há mudança de plano nem contratação de serviço. Se a IA estiver indisponível, assuma o atendimento manual.

Teste automatizado local: `node --test order-ai.test.mjs`. O teste usa uma resposta simulada do modelo para verificar regras e autenticação, não chama o serviço de IA real. A validação real depende de publicação e configuração da chave.

O modelo interpreta o pedido, mas nunca cria um pedido final ou define preços: o Worker valida IDs, quantidades e alterações contra o cardápio recebido do operador, calcula valores e produz mensagens baseadas nas fichas. O navegador ainda exige um resumo completo e aprovação explícita do cliente antes de gerar um pedido (em ambiente local). Para produção, migrar o catálogo e pedidos a um backend autenticado, validar o webhook do WhatsApp, usar cotação real do frete e persistir histórico.
