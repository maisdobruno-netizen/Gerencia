# Robozeenho — plano de melhoria e prompts de execução

Versão do plano: 22/12/2026. Base: Inventário oficial V1 (Jotajá, PedeBot e Delivery Direto) e código do Robozeenho na revisão a2d4b3f9db0e6ccfcc710fd7389208d762a5fde9. As referências indicam funcionalidades documentadas, não superioridade comprovada. O inventário de 220 itens é referência, NÃO um backlog aprovado.

## Diretriz comum a todos os prompts

Trabalhe sobre o código existente. Priorize a comunicação correta e rápida do cliente à cozinha, sem novos módulos, novos cadastros de usuários, automações de marketing complexas, contratação de serviços ou expansão para ERP. Preserve identidade Robozeenho, cor laranja, cardápio, preços históricos, telefone sem DDD, link /garcom, layout Kanban com WhatsApp à direita, prioridade da cozinha e regras de cupons. Nunca invente produtos, valores, ETAs, status de pagamento ou impressão. Em todos os casos, reproduza a falha, escreva teste de regressão, corrija, rode todos os testes e relate separadamente o que foi validado em simulação e em serviço real. Não publique credenciais, dados pessoais ou envie mensagens/cobranças reais durante testes.

## Etapa 1 — Atendimento inteligente (PedeBot / Jotajá)

**Prompt de desenvolvimento:** Aprimore a IA existente para preservar o carrinho e as opções em pedidos coloquiais, correções, troca de produto e pedidos simultâneos; mantenha cálculo determinístico pelo catálogo, confirmação explícita e nenhum envio duplo. Se a IA estiver desconectada, atingir limite, falhar, ou detectar alergia/pedido de atendente, encaminhe a conversa para fila de intervenção humana, identificando motivo e mantendo os itens. Permita retomar o automático. Recupere rascunho após recarga da mesma aba sem reutilizar confirmação antiga ou credenciais. Priorize regras locais antes de chamar o modelo. Teste indisponibilidade, erros, isolamento por contato, mudança de preço, confirmação antiga e estresse.

**Executado:** fila no atendimento atual; contingência com preservação do pedido; recuperação do simulador na sessão da aba. Validação do catálogo e confirmação já existentes mantidas. A IA real exige conexão e avaliação de respostas reais.

## Etapa 2 — Áudio e custo de IA (PedeBot / Jotajá)

**Prompt de desenvolvimento:** Reutilize Whisper em português e o mesmo fluxo validado de texto. Preserve limite de dois minutos/8 MB e encaminhe áudio incerto ao humano. Proteja chamadas ao modelo com reserva diária atômica, preservando operações determinísticas; registre apenas totais de chamadas, falhas, esclarecimentos, intervenção e latência, sem áudio, texto, telefone ou chave. Use a leitura compartilhada de neurônios quando configurada e bloqueie novas chamadas ao modelo ao atingir 98% ou se a leitura configurada ficar indisponível. Avise a partir de 80%. Relate a natureza estimada e atrasada da leitura, sem prometer custo zero. Proteja diagnósticos que consomem IA.

**Executado:** reserva de texto, métricas agregadas, proteção de diagnósticos, contingência e sinalização no painel; limite piloto configurável GERENCIA_CHAT_DAILY_LIMIT (padrão 500 chamadas ao modelo/dia UTC, não pedidos; regras locais não descontam). Mantido limite de 100 áudios/dia. Não há contratação ou consumo real neste teste. Valide os limites com a carga observada no Prensa e considere que diagnóstico autenticado é separado do contador do atendimento.

## Etapa 3 — Cardápio, disponibilidade e horários (Jotajá / PedeBot)

**Prompt de desenvolvimento:** Preserve o catálogo existente e edição de ficha. Quando o salão estiver compartilhado, publique alterações de disponibilidade/preço antes de confirmar a edição local; em erro, não trate a publicação como concluída. Preserve valores confirmados. Sincronize abertura/fechamento e horário em São Paulo entre painel e garçom, incluindo expediente que cruza a meia-noite. Novos pedidos devem respeitar o fechamento; mesas existentes continuam servindo e recebendo. Bloqueie confirmação se o item mudou/desapareceu. Teste a pausa do último produto, conflito de versão e fechamento no meio de uma conta.

**Executado:** publicação das alterações do painel conectado, horário compartilhado e bloqueio no servidor. Outras estações com catálogo local independente ainda precisam de uma fonte de dados unificada antes de produção.

## Etapa 4 — Garçom e contas (Jotajá)

**Prompt de desenvolvimento:** Preserve /garcom como acesso exclusivo, instalável e sem cadastro individual. Aperfeiçoe mapa, grupos, adicionais, observações, rodadas, transferências, pagamentos parciais e fechamento, mantendo a operação idempotente e transacional. Não exponha ao garçom a chave de IA ou históricos fechados quando a chave exclusiva de salão estiver configurada. Garçom deve funcionar independentemente da disponibilidade da IA. Mostre claramente a suspensão de novos pedidos e mantenha contas abertas disponíveis. Teste dois aparelhos simultâneos, resposta perdida, redução de mesas livres, transferência com pagamento, fechamento parcial e loja fechada.

**Executado:** servidor aceita chave exclusiva opcional GERENCIA_WAITER_TOKEN, de escopo salão; não precisa de AI binding para operar. Chave atual permanece compatível. Quando configurada, a chave do garçom não permite bootstrap, catálogo, horário global, avanço de produção nem leitura de contas fechadas; organização do salão continua disponível. Ainda exige código compartilhado ao abrir/recarregar, não cadastro de funcionário. O teste físico PWA em iPhone/Android e dois aparelhos reais continua pendente.

## Etapa 5 — Kanban, KDS, expedição e impressão (Jotajá / Delivery Direto)

**Prompt de desenvolvimento:** Aperfeiçoe o KDS já existente: número como maior elemento, cronômetro legível de atraso, prioridade atrasados → mesa → rota, ingredientes/retiradas/observações completos; preserve as quatro grandes etapas e WhatsApp à direita. Conte o prazo de preparação a partir da liberação à cozinha, não durante espera de pagamento/aceite. Mantenha impressão por estação sem duplicação local e confirme impressão física separadamente de abrir diálogo. Teste ordem de prioridade, pagamento pendente, preparo, transferência, impressão e perda de conexão.

**Executado:** contador visível no KDS e atualização por segundo, início de preparação ao aceitar (inclusive depois do pagamento e no salão compartilhado); número grande e estações mantidos; sem mudança de SLA de 20 min para pedidos locais, e prazo configurável existente no salão mantido. Impressão física em Elgin e múltiplas estações requerem teste de equipamento; a fila ainda é local.

## Etapa 6 — Identificação, cupons e indicadores (Delivery Direto / Jotajá)

**Prompt de desenvolvimento:** Preserve o telefone sem DDD na interface, cadastro local, histórico, primeiro pedido e queda de frequência, e oferta de até R$ 8 exclusivamente sobre o frete com mínimo de R$ 60, uso único e sete dias. Não conte venda de mesa ainda não paga/encerrada, online não aprovado ou lote demonstrativo. Mantenha agradecimento a toda entrega concluída após uma hora, suspenda oferta em reclamação e não duplique ao reabrir. Teste compra inicial, frequência, expiração, desconto menor que frete, reclamação, pagamento e reabertura. Não envie campanha real sem configuração de destinatário e consentimento aplicável.

**Executado:** compras de mesa ainda abertas e online não pagas não alimentam a frequência; lote de exemplo excluído do desempenho. Regras de agradecimento e cupom permanecem. CRM e agendamento de mensagens atuais continuam locais/simulados; persistência central e envio real não estão homologados.

## Etapa 7 — Pagamento on-line e entrega (PedeBot / Delivery Direto)

**Prompt de desenvolvimento:** Revise os adaptadores já existentes sem mudar de fornecedor. Use PagBank sandbox: referência idempotente, assinatura e valor exato, pedido só liberado em pagamento validado; método presencial permanece manual e taxa na entrega somente quando aplicável. Valide CEP/frete por raio de 8 km, preserve endereço e recuse fora da área. No adaptador Machine, se e quando credenciais e contrato estiverem autorizados, envie uma vez quando estiver pronto, aceite apenas eventos autenticados, use confirmação de coleta e entrega e URL de rastreio devolvida pelo provedor; nunca marque sucesso simulado como real. Teste pagamento correto, divergente, duplicado, sem resposta, atraso e falha de entrega. Não efetue cobrança real.

**Executado localmente:** regressão do fluxo de PagBank sandbox com mocks, proteção da fila de cozinha e prazo após liberação; validações de frete existentes cobertas. Integração Machine permanece simulada. Não foi ativado nenhum serviço externo.

## Etapa 8 — WhatsApp, iFood e homologação do piloto

**Prompt de desenvolvimento:** Não amplie escopo. Homologue primeiro o caminho cliente → pedido confirmado → cozinha → atualização de status, em ambiente separado e com dados fictícios. Para conectar WhatsApp e iFood, confirmar documentação e autorização da conta, proteger webhooks e segredos, persistir a origem e idempotência do evento, manter fila de falhas/reprocessamento, reconciliar pedidos e nunca simular conexão. Para cupom e agradecimento, mover agendamento ao servidor somente junto da integração real e preservar as regras acordadas. Logística Machine, PagBank, impressão USB/rede e instalação PWA são critérios de homologação separados. Não ligar produção sem teste controlado e consentimento. Não adicionar estoque completo; o controle de pão/carne com reserva de 10% fica para depois da estabilização do pedido.

**Bloqueado para teste real:** WhatsApp, Machine, iFood, PagBank, impressoras e navegação em aparelhos físicos. As conexões ainda não estão autorizadas/configuradas aqui; o sistema mantém o simulador claramente identificado.

## Critérios de aceite da revisão

- Nenhuma regressão da suíte anterior (99 testes).
- Testes adicionais de limite de IA, fila humana, recuperação de rascunho, disponibilidade, modo da loja, acesso do garçom sem IA, relógio de produção e indicadores.
- Nenhum pedido, cupom, cobrança ou atualização real disparado.
- Não declarar produto pronto para venda sem homologação no Prensa. Antes de implantação, revisar a diferença no GitHub e testar em ambiente controlado. Medir taxa de pedidos interpretados corretamente, intervenções, falhas/duplicatas, latência da IA e tempo de cozinha; metas de operação a definir com a amostra real.

## Continuação da etapa 4/5 — recuperação e concorrência (revisão piloto 3)

**Prompt:** Endureça os comandos existentes do salão, sem novos módulos. Identifique cada operação por um ID imutável, e confirme somente com recibo do servidor que corresponda a esse ID. Preserve a operação pendente após resposta ambígua (rede, gateway, autenticação, corpo inválido), inclusive após recarga da mesma sessão; não permita outro pedido ou pagamento antes da reconciliação. Registre rejeições definitivas de forma atômica e nunca transforme uma rejeição anterior em aceite tardio. Permita pedidos concorrentes em mesas independentes quando a conta e a configuração permanecem compatíveis; mantenha a validação estrita para pagamentos, fechamento e alterações de configuração. Descarte sincronizações antigas de outra conexão. Vincule as comandas de impressão ao identificador do pedido no servidor, sem prometer confirmação física. Reproduza quedas após gravação, perda da autorização, respostas inválidas, divergência de revisão, recarga e concorrência; confira as quantidades e valores armazenados e rode toda a suíte.

**Executado nesta revisão:** recibos persistidos para sucesso e rejeição; recuperação com rascunho em rejeição definitiva; isolamento da versão da conexão; proteção contra falha de renderização após gravação; concorrência segura no salão e identificação estável na fila local de impressão. Teste automatizado enviou 40 pedidos em mesas diferentes e repetiu as 40 requisições: 40 pedidos distintos, total R$ 1.316,00, nenhum duplicado. Suite completa: 126 testes aprovados. O teste usa armazenamento e transporte simulados, sem carga real, sem impressora conectada ou publicação no endereço principal.

**Limitações:** recuperar operação pendente depende de preservar a sessão do navegador; fechar a aba ou apagar armazenamento pode exigir conferência administrativa. Se o identificador já tiver sido usado com dados divergentes, não liberar automaticamente a fila. O cache de impressão é por estação/navegador; a confirmação física e a coordenação entre várias impressoras continuam pendentes. O piloto precisa medir crescimento de histórico e recibos para planejar retenção segura, sem eliminar históricos ou recibos prematuramente.
