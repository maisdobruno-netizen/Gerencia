const pendingPaymentChecks=new Set();
if(globalThis.orderPractice)window.addEventListener('storage',event=>{
  if(event.key?.startsWith('robozeenho-treino-v1:practice-payment:'))refreshPendingPayments();
});

function awaitingOnlinePayment(order) {
  return Boolean(order?.onlinePaymentId && order.onlineStatus!=='paid');
}

function practiceCheckoutLink(order){
  return '<a class="pickup-route" target="_blank" rel="noopener" href="'+esc(training.paymentLink(order.onlinePaymentId))+'">Abrir pagamento simulado</a>';
}
function paymentActions(order) {
  if(!order?.onlinePaymentId)return '';
  if(order.onlineStatus==='paid')return '<p><b>Pagamento aprovado · teste</b></p>';
  if(order.practicePayment&&training){
    const label=order.onlineStatus==='declined'?'Pagamento simulado recusado. Você pode tentar novamente.':'Aguardando pagamento simulado.';
    return '<p>'+label+'</p>'+practiceCheckoutLink(order);
  }
  if(order.onlineStatus==='needs_review'){
    const errors={pagbank_http_401:'O PagBank recusou o token de Sandbox. Confira o Secret PAGBANK_SANDBOX_TOKEN.',pagbank_http_403:'A conta ou o token não tem permissão para criar checkout Sandbox.',pagbank_http_400:'O PagBank rejeitou os dados enviados para criar o checkout.',pagbank_http_429:'O PagBank limitou as tentativas. Aguarde e tente novamente.',pagbank_timeout:'O PagBank Sandbox demorou para responder. Tente novamente; a mesma referência será reutilizada para evitar duplicidade.',pagbank_redirect_blocked:'O PagBank tentou redirecionar a solicitação da API. O redirecionamento foi bloqueado por segurança.',pagbank_dns_error:'O servidor não conseguiu localizar o endereço da API Sandbox do PagBank.',pagbank_tls_error:'Não foi possível validar a conexão segura com o PagBank.',pagbank_connect_error:'O servidor não conseguiu estabelecer conexão com o PagBank.',pagbank_network_error:'A conexão com o PagBank falhou; a mesma cobrança será reutilizada ao tentar de novo.',pagbank_invalid_response:'O PagBank respondeu sem um link de checkout válido.',gerencia_request_failed:'A solicitação ao sistema falhou. O PagBank vai reutilizar a mesma cobrança de teste ao tentar novamente.'};
    const detail=errors[order.onlineErrorCode]||'Não foi possível obter um link de pagamento. Gere um novo checkout de teste.';
    const diagnostic=order.onlineErrorDiagnostic;
    const diagnosticParts=diagnostic?[diagnostic.name,diagnostic.cause,diagnostic.code].filter(Boolean):[];
    const diagnosticLine=diagnosticParts.length?'<small>Diagnóstico técnico: '+esc(diagnosticParts.join(' · '))+'</small>':'';
    return '<p><b>Link de teste indisponível</b></p><small>'+esc(detail)+'</small>'+diagnosticLine+'<p><button onclick="retryOnlinePayment('+order.id+')">Tentar novamente com segurança</button></p>';
  }
  if(order.onlineStatus==='creating'||order.onlineStatus==='preparing')return '<p><b>Gerando link seguro do PagBank…</b></p><small>Esta etapa pode levar alguns segundos.</small>';
  const url=order.onlineCheckoutUrl;
  const link=url?'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Pagar agora pelo PagBank</a></p>':'';
  return '<p><b>Aguardando pagamento · teste</b></p>'+link+'<button onclick="updateOnlinePayment('+order.id+', false, true)">Consultar pagamento</button>';
}

function announceOnlinePaymentFailure(order) {
  if(!order||order.onlineFailureAnnounced||confirmedChatOrderId!==order.id)return false;
  order.onlineFailureAnnounced=true;
  say('IA Prensa','Não consegui abrir o pagamento agora. Seu pedido está salvo e não foi enviado para a produção. Toque abaixo para tentar novamente. Se o problema continuar, não refaça o pedido.', 'payment');
  if(chat.at(-1))chat.at(-1).paymentRetryOrderId=order.id;
  return true;
}

async function updateOnlinePayment(id,create=false,showError=false) {
  let order=orders.find(item=>item.id===id);
  if(!awaitingOnlinePayment(order) || pendingPaymentChecks.has(id))return;
  if(order.practicePayment&&training){
    const record=training.paymentRecord(order.onlinePaymentId);
    if(!record||order.onlineStatus===record.status)return;
    order.onlineStatus=record.status;
    if(record.status==='paid'){
      if(autoAcceptEnabled()&&order.stage===1){
        order.stage=2;recordOrderUpdate(order,'preparing');queuePrint(order);
      }
      if(confirmedChatOrderId===id)say('IA Prensa',order.stage===2?'Pagamento simulado aprovado! Seu pedido já está em preparo.':'Pagamento simulado aprovado. Aguardando o aceite da equipe.');
    }else if(record.status==='declined'&&confirmedChatOrderId===id){
      say('IA Prensa','Pagamento simulado recusado. Você pode tentar de novo no mesmo pedido.');
      chat.at(-1).practiceId=id;
    }
    save();refreshChat();return;
  }
  if(!aiToken){if(showError)alert('Conecte a chave do Gerência na aba Atendimento para consultar o PagBank.');return;}
  const paymentId=order.onlinePaymentId;
  const headers={Authorization:'Bearer '+aiToken};
  const path=create?'/api/pagbank/checkout':'/api/pagbank/'+paymentId;
  const options=create?{method:'POST',headers:{...headers,'content-type':'application/json'},
    body:JSON.stringify({id:paymentId,amountCents:Math.round(order.total*100)})}:{headers};
  pendingPaymentChecks.add(id);
  try{
    const response=await fetch(path,options);
    const result=await response.json();
    if(!response.ok)throw Error(result.error==='pagbank_not_configured'?'Configure o token de teste do PagBank.':'Não foi possível consultar o PagBank agora.');
    order=orders.find(item=>item.id===id && item.onlinePaymentId===paymentId);
    if(!awaitingOnlinePayment(order))return;
    if(result.id!==paymentId || result.environment!=='sandbox' || result.amountCents!==Math.round(order.total*100))throw Error('O pagamento precisa de conferência.');
    const status=result.status==='creating'?'creating':result.status;
    const checkoutUrl=result.url||'';
    const errorCode=result.errorCode||'';
    const errorDiagnostic=result.errorDiagnostic||null;
    const changed=order.onlineStatus!==status || (order.onlineCheckoutUrl||'')!==checkoutUrl || (order.onlineErrorCode||'')!==errorCode || JSON.stringify(order.onlineErrorDiagnostic||null)!==JSON.stringify(errorDiagnostic);
    if(changed){
      order.onlineStatus=status;
      order.onlineCheckoutUrl=checkoutUrl;
      order.onlineErrorCode=errorCode;
      order.onlineErrorDiagnostic=errorDiagnostic;
    }
    let announced=false;
    if(status==='paid'&&autoAcceptEnabled()&&order.stage===1){
      order.stage=2;
      recordOrderUpdate(order,'preparing');
      queuePrint(order);
    }
    if(status==='pending'&&checkoutUrl&&!order.onlineLinkAnnounced&&confirmedChatOrderId===id){
      order.onlineLinkAnnounced=true;
      say('IA Prensa','Para concluir seu pedido, pague pelo link seguro do PagBank.');
      if(chat.at(-1))chat.at(-1).paymentUrl=checkoutUrl;
      announced=true;
    }
    if(status==='needs_review')announced=announceOnlinePaymentFailure(order)||announced;
    if(status==='paid'&&!order.onlinePaidAnnounced&&confirmedChatOrderId===id){
      order.onlinePaidAnnounced=true;
      say('IA Prensa',autoAcceptEnabled()?'Pagamento aprovado! Seu pedido já foi enviado para preparo.':'Pagamento aprovado! Seu pedido está aguardando o aceite da equipe.');
      announced=true;
    }
    if(changed||announced)save();
    if(confirmedChatOrderId===id&&(changed||announced))refreshChat();
    if(status==='creating')setTimeout(()=>updateOnlinePayment(id,false),4000);
    if(status==='pending'){
      if(!order.onlinePollingStartedAt){order.onlinePollingStartedAt=Date.now();save();}
      if(Date.now()-order.onlinePollingStartedAt<30*60*1000)setTimeout(()=>updateOnlinePayment(id,false),15000);
    }
  }catch(error){
    order=orders.find(item=>item.id===id);
    let changed=false;
    if(order&&awaitingOnlinePayment(order)&&['preparing','creating'].includes(order.onlineStatus)){
      order.onlineStatus='needs_review';
      order.onlineErrorCode='gerencia_request_failed';
      changed=true;
    }
    const announced=order?.onlineStatus==='needs_review'?announceOnlinePaymentFailure(order):false;
    if(changed||announced)save();
    if(announced&&confirmedChatOrderId===id)refreshChat();
    if(showError)alert(error.message||'Não foi possível consultar o PagBank agora.');
  }finally{pendingPaymentChecks.delete(id);}
}

async function retryOnlinePayment(id) {
  const order=orders.find(item=>item.id===id);
  if(!order || order.payment!=='Online' || order.onlineStatus!=='needs_review')return;
  if(!aiToken){alert('Conecte a chave do Gerência antes de tentar novamente.');return;}
  order.onlineStatus='creating';
  order.onlineErrorCode='';
  order.onlineFailureAnnounced=false;
  order.onlineLinkAnnounced=false;
  save();
  await updateOnlinePayment(id,true,true);
}

function refreshPendingPayments() {
  if(!aiToken&&!training)return;
  let migrated=false;
  for(const order of orders){
    if(awaitingOnlinePayment(order)&&order.onlineStatus==='preparing'){order.onlineStatus='creating';migrated=true;}
  }
  if(migrated)save();
  for(const order of orders){
    if(!awaitingOnlinePayment(order))continue;
    if(order.onlineStatus==='creating')updateOnlinePayment(order.id,true);
    else if(order.onlineStatus==='pending'||order.practicePayment&&order.onlineStatus==='declined')updateOnlinePayment(order.id);
  }
}
