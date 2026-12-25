const pendingPaymentChecks=new Set();

function awaitingOnlinePayment(order) {
  return Boolean(order?.onlinePaymentId && order.onlineStatus!=='paid');
}

function paymentActions(order) {
  if(!order?.onlinePaymentId)return '';
  if(order.onlineStatus==='paid')return '<p><b>Pagamento aprovado · teste</b></p>';
  if(order.onlineStatus==='needs_review'){
    const errors={pagbank_http_401:'O PagBank recusou o token de Sandbox. Confira o Secret PAGBANK_SANDBOX_TOKEN.',pagbank_http_403:'A conta ou o token não tem permissão para criar checkout Sandbox.',pagbank_http_400:'O PagBank rejeitou os dados enviados para criar o checkout.',pagbank_http_429:'O PagBank limitou as tentativas. Aguarde e tente novamente.',pagbank_network_error:'A conexão com o PagBank falhou; não foi possível confirmar se a cobrança foi criada.',pagbank_invalid_response:'O PagBank respondeu sem um link de checkout válido.',gerencia_request_failed:'A solicitação ao sistema falhou. Tente novamente; o PagBank vai reutilizar a mesma cobrança de teste.'};
    const detail=errors[order.onlineErrorCode]||'Não foi possível obter um link de pagamento. Gere um novo checkout de teste.';
    return '<p><b>Link de teste indisponível</b></p><small>'+esc(detail)+'</small><p><button onclick="retryOnlinePayment('+order.id+')">Tentar novamente com segurança</button></p>';
  }
  if(order.onlineStatus==='creating'||order.onlineStatus==='preparing')return '<p><b>Gerando link seguro do PagBank…</b></p><small>Esta etapa pode levar alguns segundos.</small>';
  const status='Aguardando pagamento · teste';
  const url=order.onlineCheckoutUrl;
  const link=url?'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Pagar agora pelo PagBank</a></p>':'';
  return '<p><b>'+status+'</b></p>'+link+'<button onclick="updateOnlinePayment('+order.id+', false, true)">Consultar pagamento</button>';
}

async function updateOnlinePayment(id,create=false,showError=false) {
  let order=orders.find(item=>item.id===id);
  if(!awaitingOnlinePayment(order) || pendingPaymentChecks.has(id))return;
  if(!aiToken){if(showError)alert('Conecte a chave do Gerência na aba Atendimento para consultar o PagBank.');return;}
  const headers={Authorization:'Bearer '+aiToken};
  const path=create?'/api/pagbank/checkout':'/api/pagbank/'+order.onlinePaymentId;
  const options=create?{method:'POST',headers:{...headers,'content-type':'application/json'},
    body:JSON.stringify({id:order.onlinePaymentId,amountCents:Math.round(order.total*100)})}:{headers};
  pendingPaymentChecks.add(id);
  try{
    const response=await fetch(path,options);
    const result=await response.json();
    if(!response.ok)throw Error(result.error==='pagbank_not_configured'?'Configure o token de teste do PagBank.':'Não foi possível consultar o PagBank agora.');
    order=orders.find(item=>item.id===id && item.onlinePaymentId===order.onlinePaymentId);
    if(!awaitingOnlinePayment(order))return;
    if(result.id!==order.onlinePaymentId || result.environment!=='sandbox' || result.amountCents!==Math.round(order.total*100))throw Error('O pagamento precisa de conferência.');
    const status=result.status==='creating'?'creating':result.status;
    const checkoutUrl=result.url||'';
    const changed=order.onlineStatus!==status || (order.onlineCheckoutUrl||'')!==checkoutUrl;
    if(changed){
      order.onlineStatus=status;
      order.onlineCheckoutUrl=checkoutUrl;
      order.onlineErrorCode=result.errorCode||'';
      if(status==='paid' && autoAcceptEnabled()){order.stage=2;recordOrderUpdate(order,'preparing');queuePrint(order);}
      if(status==='pending'&&checkoutUrl&&!order.onlineLinkAnnounced&&confirmedChatOrderId===id){
        order.onlineLinkAnnounced=true;
        say('IA Prensa','Para concluir seu pedido, pague pelo link seguro do PagBank.');
        chat.at(-1).paymentUrl=checkoutUrl;
      }
      save();
      if(confirmedChatOrderId===id)refreshChat();
    }
    if(status==='creating')setTimeout(()=>updateOnlinePayment(id,false),4000);
    if(status==='pending'){
      if(!order.onlinePollingStartedAt){order.onlinePollingStartedAt=Date.now();save();}
      if(Date.now()-order.onlinePollingStartedAt<30*60*1000)setTimeout(()=>updateOnlinePayment(id,false),15000);
    }
  }catch(error){
    order=orders.find(item=>item.id===id);
    if(order&&awaitingOnlinePayment(order)&&['preparing','creating'].includes(order.onlineStatus)){
      order.onlineStatus='needs_review';
      order.onlineErrorCode='gerencia_request_failed';
      save();
    }
    if(showError)alert(error.message||'Não foi possível consultar o PagBank agora.');
  }finally{pendingPaymentChecks.delete(id);}
}

async function retryOnlinePayment(id) {
  const order=orders.find(item=>item.id===id);
  if(!order || order.payment!=='Online' || order.onlineStatus!=='needs_review')return;
  if(!aiToken){alert('Conecte a chave do Gerência antes de tentar novamente.');return;}
  order.onlineStatus='creating';
  order.onlineErrorCode='';
  save();
  await updateOnlinePayment(id,true,true);
}
function refreshPendingPayments() {
  if(!aiToken)return;
  let migrated=false;
  for(const order of orders){
    if(awaitingOnlinePayment(order)&&order.onlineStatus==='preparing'){order.onlineStatus='creating';migrated=true;}
  }
  if(migrated)save();
  for(const order of orders){
    if(!awaitingOnlinePayment(order))continue;
    if(order.onlineStatus==='creating')updateOnlinePayment(order.id,true);
    else if(order.onlineStatus==='pending')updateOnlinePayment(order.id);
  }
}
