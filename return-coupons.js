const dayMs=24*3600000;
const returnOffer={freightCapCents:800,minimumCents:6000,delayMs:3600000,validityMs:7*dayMs};
const couponDateTime=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
let returnCouponTimer;

function customerFrequency(customerName,now=Date.now()) {
  const purchaseHistory=orders.filter(order=>order.customer===customerName && order.stage===5);
  const recentStart=now-28*dayMs;
  const previousStart=recentStart-28*dayMs;
  const recent=purchaseHistory.filter(order=>order.completedAt>=recentStart && order.completedAt<=now).length;
  const previous=purchaseHistory.filter(order=>order.completedAt>=previousStart && order.completedAt<recentStart).length;
  const frequent=recent>=3 || previous>=3;
  return {recent,previous,segment:frequent?'frequent':purchaseHistory.length<=1?'new':'occasional',
    slowing:previous>=3 && (previous-recent)*4>=previous};
}

function customerBadge(customerName) {
  if(!customerName) return '';
  const {segment}=customerFrequency(customerName);
  if(segment==='frequent') return '<span role="img" aria-label="Cliente frequente">❤️</span>';
  if(segment==='new') return '<span role="img" aria-label="Cliente novo">⭐</span>';
  return '';
}

function completeOrder(order,now=Date.now()) {
  if(Number.isFinite(order.completedAt)) return;
  order.completedAt=now;
  if(order.channel!=='Delivery' || order.stage!==5 || !order.customer || order.returnCoupon) return;
  if(!customerFrequency(order.customer,now).slowing) return;
  const active=orders.some(other=>other.customer===order.customer && other.returnCoupon &&
    (!other.returnCoupon.sentAt || other.returnCoupon.expiresAt>now));
  if(active) return;
  order.returnCoupon={code:'FRETE-'+crypto.randomUUID().slice(0,8).toUpperCase(),
    scheduledAt:now+returnOffer.delayMs,freightCapCents:returnOffer.freightCapCents,minimumCents:returnOffer.minimumCents};
}

function persistedOrderList() {
  try{
    const saved=JSON.parse(localStorage.getItem('gerencia-demo-v1')||'null');
    if(Array.isArray(saved))return saved;
  }catch{}
  return orders;
}

function processReturnCoupons(now=Date.now()) {
  const latest=persistedOrderList();
  const pending=latest.map(order=>order.returnCoupon).filter(coupon=>coupon && !coupon.sentAt);
  const due=pending.filter(coupon=>coupon.scheduledAt<=now);
  for(const coupon of due){
    coupon.sentAt=now;
    coupon.expiresAt=now+returnOffer.validityMs;
    coupon.message='Obrigado por pedir no Prensa! Use '+coupon.code+' no próximo delivery. O cupom dá até '+money(coupon.freightCapCents/100)+' de desconto no frete, em pedidos a partir de '+money(coupon.minimumCents/100)+' em produtos. Válido até '+couponDateTime.format(coupon.expiresAt)+'.';
  }
  if(due.length){
    localStorage.setItem('gerencia-demo-v1',JSON.stringify(latest));
    orders=latest;
    refreshChat();
  }
  clearTimeout(returnCouponTimer);
  const next=Math.min(...pending.filter(coupon=>!coupon.sentAt).map(coupon=>coupon.scheduledAt));
  if(Number.isFinite(next)) returnCouponTimer=setTimeout(processReturnCoupons,Math.max(0,next-Date.now()));
}

function findReturnCoupon(code,customerName,now=Date.now()) {
  const coupon=orders.find(order=>order.customer===customerName && order.returnCoupon?.code===code)?.returnCoupon;
  if(!coupon || !coupon.sentAt || coupon.sentAt>now) throw Error('O cupom ainda não foi disponibilizado para esta conversa.');
  if(coupon.redeemedOrderId) throw Error('Este cupom já foi usado.');
  if(coupon.expiresAt<=now) throw Error('Este cupom expirou.');
  return coupon;
}

function returnCouponDiscount(code,customerName,orderChannel,subtotalCents,freightCents,now=Date.now()) {
  if(!code) return 0;
  const coupon=findReturnCoupon(code,customerName,now);
  if(orderChannel!=='Delivery') throw Error('Este cupom vale para pedidos de entrega.');
  if(subtotalCents<coupon.minimumCents) throw Error('O cupom vale a partir de '+money(coupon.minimumCents/100)+' em produtos.');
  if(freightCents<=0) throw Error('Informe o frete cotado antes de aplicar o cupom.');
  return Math.min(freightCents,coupon.freightCapCents);
}

function returnCouponPanel(customerName,now=Date.now()) {
  const sources=orders.filter(order=>order.customer===customerName && order.returnCoupon).slice().reverse();
  const frequency=customerFrequency(customerName,now);
  const cards=sources.map(({id,returnCoupon:coupon})=>{
    if(!coupon.sentAt) return '<p>Pedido #'+id+' · Envio simulado agendado para '+esc(couponDateTime.format(coupon.scheduledAt))+'</p>';
    const status=coupon.redeemedOrderId?'Usado':coupon.expiresAt<=now?'Expirado':'Disponível';
    return '<p><b>Pedido #'+id+' · '+status+'</b><br>'+esc(coupon.message)+'</p>';
  });
  const comparison=frequency.previous+' pedidos nos 28 dias anteriores e '+frequency.recent+' nos últimos 28 dias.';
  return '<details><summary>Cupom de retorno</summary><p>'+comparison+'</p>'+(frequency.slowing?'<p>Queda de frequência detectada.</p>':'')+(cards.join('')||'<p>Nenhum cupom agendado.</p>')+'</details>';
}
