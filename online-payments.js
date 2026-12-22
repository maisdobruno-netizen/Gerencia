const pendingPaymentChecks=new Set();

function awaitingOnlinePayment(order) {
  return Boolean(order?.onlinePaymentId && order.onlineStatus!=='paid');
}

function paymentActions(order) {
  if(!order?.onlinePaymentId)return '';
  if(order.onlineStatus==='paid')return '<p><b>Pagamento aprovado · teste</b></p>';
  const status=order.onlineStatus==='needs_review'?'Cobrança precisa de conferência no PagBank':'Aguardando pagamento · teste';
  const url=order.onlineCheckoutUrl;
  const link=url?'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Abrir link de pagamento de teste</a></p>':'';
  const button=order.onlineStatus==='preparing'?'Gerar link de teste':'Consultar pagamento';
  return '<p><b>'+status+'</b></p>'+link+'<button onclick="updateOnlinePayment('+order.id+', '+(order.onlineStatus==='preparing')+', true)">'+button+'</button>';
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
    const status=result.status==='creating'?'preparing':result.status;
    const checkoutUrl=result.url||'';
    if(order.onlineStatus===status && (order.onlineCheckoutUrl||'')===checkoutUrl)return;
    order.onlineStatus=status;
    order.onlineCheckoutUrl=checkoutUrl;
    if(status==='paid' && autoAcceptEnabled()){order.stage=2;markPreparationStart(order);recordOrderUpdate(order,'preparing');queuePrint(order);}
    save();
  }catch(error){if(showError)alert(error.message);}
  finally{pendingPaymentChecks.delete(id);}
}

function refreshPendingPayments() {
  if(!aiToken)return;
  for(const order of orders){
    if(awaitingOnlinePayment(order) && order.onlineStatus!=='preparing')updateOnlinePayment(order.id);
  }
}

