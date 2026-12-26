// Keep the established local key for 19 so earlier orders and coupons still match.
function normalizeCustomerPhone(value){
  const input=String(value??'').trim();
  if(!/^[0-9 ().-]+$/.test(input))return '';
  const digits=input.replace(/\D/g,'');
  if(/^\d{8,9}$/.test(digits))return digits;
  if(!/^[1-9]\d{9,10}$/.test(digits))return '';
  return digits.startsWith('19')?digits.slice(2):digits;
}
function customerPhoneParts(value){
  const key=normalizeCustomerPhone(value);
  return key.length>9?{ddd:key.slice(0,2),number:key.slice(2)}:{ddd:'19',number:key};
}
function phoneWithDDD(ddd,value){
  const local=String(value).trim().replace(/[ .-]/g,'');
  return /^[1-9]\d$/.test(ddd)&&/^\d{8,9}$/.test(local)?normalizeCustomerPhone(ddd+local):'';
}
function customerIdentity(order){
  if(order?.demoBatch)return '';
  const phone=normalizeCustomerPhone(order?.customerPhone);
  return phone?'tel:'+phone:(order?.simContact||order?.customer||'');
}
function matchesCustomer(order,key){return Boolean(key)&&customerIdentity(order)===key;}
const dayMs=24*3600000;
const returnOffer={freightCapCents:800,minimumCents:6000,delayMs:18*3600000,validityMs:7*dayMs};
const inactivityMinimum=14*dayMs;
const couponDateTime=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
let returnCouponTimer;

function customerFrequency(customerName,now=Date.now(),history=orders) {
  const purchaseHistory=history.filter(order=>matchesCustomer(order,customerName) && order.stage===5);
  const recentStart=now-28*dayMs;
  const previousStart=recentStart-28*dayMs;
  const recent=purchaseHistory.filter(order=>order.completedAt>=recentStart && order.completedAt<=now).length;
  const previous=purchaseHistory.filter(order=>order.completedAt>=previousStart && order.completedAt<recentStart).length;
  const frequent=recent>=3 || previous>=3;
  return {recent,previous,segment:frequent?'frequent':purchaseHistory.length<=1?'new':'occasional',
    slowing:previous>=3 && (previous-recent)*4>=previous};
}

function inactivityProfile(customerName,now=Date.now(),history=orders) {
  const completed=history.filter(order=>matchesCustomer(order,customerName) && order.stage===5 &&
    Number.isFinite(order.completedAt) && order.completedAt<=now).sort((a,b)=>a.completedAt-b.completedAt);
  const last=completed.at(-1);
  if(!last || customerFrequency(customerName,last.completedAt,history).segment!=='frequent') return null;
  const recent=completed.filter(order=>order.completedAt>=last.completedAt-56*dayMs).slice(-6);
  const gaps=recent.slice(1).map((order,index)=>order.completedAt-recent[index].completedAt).sort((a,b)=>a-b);
  if(gaps.length<2) return null;
  const middle=Math.floor(gaps.length/2);
  const cadence=gaps.length%2 ? gaps[middle] : (gaps[middle-1]+gaps[middle])/2;
  const dueAt=last.completedAt+Math.max(inactivityMinimum,2*cadence);
  return {last,cadence,dueAt};
}

function customerBadge(customerName) {
  if(!customerName) return '';
  const {segment}=customerFrequency(customerName);
  const now=Date.now();
  const inactive=inactivityProfile(customerName,now);
  if(inactive?.dueAt<=now) return '<span role="img" aria-label="Cliente frequente inativo">❤️</span>';
  if(segment==='frequent') return '<span role="img" aria-label="Cliente frequente">❤️</span>';
  if(segment==='new') return '<span role="img" aria-label="Cliente novo">⭐</span>';
  return '';
}

function orderCoupons(order) {
  return [order.returnCoupon,order.reactivationCoupon,...(order.birthdayCoupons||[])].filter(Boolean);
}

function couponScheduledFor(at) {
  return {code:'FRETE-'+crypto.randomUUID().slice(0,8).toUpperCase(),scheduledAt:at,
    freightCapCents:returnOffer.freightCapCents,minimumCents:returnOffer.minimumCents};
}

function hasPendingComplaint(customerName,history=orders){
  return history.some(order=>matchesCustomer(order,customerName)&&order.complaintPending===true);
}
function setCouponComplaint(id,pending){
  const latest=persistedOrderList();
  const order=latest.find(entry=>entry.id===id);
  if(!order)return;
  order.complaintPending=Boolean(pending);
  // Resolving the hold is an explicit operator action.
  localStorage.setItem('gerencia-demo-v1',JSON.stringify(latest));orders=latest;
  processReturnCoupons();refreshChat();
}

function deliveryElapsed(start,end) {
  if(!Number.isFinite(start)||!Number.isFinite(end))return 'não disponível';
  const minutes=Math.max(0,Math.floor((end-start)/60000));
  if(minutes<1)return 'menos de 1 minuto';
  const hours=Math.floor(minutes/60),remaining=minutes%60;
  if(!hours)return minutes+(minutes===1?' minuto':' minutos');
  return hours+(hours===1?' hora':' horas')+(remaining?' e '+remaining+(remaining===1?' minuto':' minutos'):'');
}

function completeOrder(order,now=Date.now(),history=orders) {
  if(!Number.isFinite(order.completedAt)) order.completedAt=now;
  now=order.completedAt;
  if(order.channel==='Delivery'&&order.stage===5&&customerIdentity(order)){
    order.customerUpdates??=[];
    if(!order.customerUpdates.some(update=>update.event==='purchase_thanks')){
      const elapsed=deliveryElapsed(order.createdAt,now);
      order.customerUpdates.push({event:'purchase_thanks',text:'Obrigado por pedir no Prensa! ❤️\n⏱️ O tempo total, do pedido até a entrega, foi de '+elapsed+'.\nBom apetite e uma ótima noite! 🌙',at:now});
    }
  }
  if(order.channel!=='Delivery' || order.stage!==5 || !customerIdentity(order) || order.returnCoupon) return;
  const purchases=history.filter(other=>matchesCustomer(other,customerIdentity(order))&&other.stage===5&&Number.isFinite(other.completedAt)&&other.completedAt<=now);
  if(hasPendingComplaint(customerIdentity(order),history)||(purchases.length!==1&&!customerFrequency(customerIdentity(order),now,history).slowing)) return;
  const active=history.some(other=>matchesCustomer(other,customerIdentity(order)) &&
    orderCoupons(other).some(coupon=>!coupon.redeemedOrderId&&(!coupon.sentAt || coupon.expiresAt>now)));
  if(active) return;
  order.returnCoupon=couponScheduledFor(now+returnOffer.delayMs);
}

function persistedOrderList() {
  try{
    const saved=JSON.parse(localStorage.getItem('gerencia-demo-v1')||'null');
    if(Array.isArray(saved))return saved;
  }catch{}
  return orders;
}

function processReturnCoupons(now=Date.now(),queued=[]) {
  const latest=persistedOrderList();
  const before=JSON.stringify(latest);
  if(typeof processLoyalty==='function')processLoyalty(latest,now,queued);
  // Reconcile recent completed deliveries from versions that omitted first-purchase offers.
  for(const order of latest){
    if(!order.demoBatch&&order.stage===5&&order.channel==='Delivery'&&Number.isFinite(order.completedAt)&&order.completedAt<=now&&now-order.completedAt<=returnOffer.validityMs){
      completeOrder(order,order.completedAt,latest);
      if(order.customer&&now>=order.completedAt+returnOffer.delayMs){
        order.customerUpdates??=[];
        if(!order.customerUpdates.some(update=>update.event==='purchase_thanks'))order.customerUpdates.push({event:'purchase_thanks',text:'Obrigado por pedir no Prensa! Esperamos que tenha aproveitado sua refeição. ❤️',at:now});
      }
    }
  }
  const customers=new Set(latest.map(customerIdentity).filter(Boolean));
  const nextChecks=[];
  for(const customerName of customers){
    const profile=inactivityProfile(customerName,now,latest);
    if(hasPendingComplaint(customerName,latest)||!profile || profile.last.reactivationCoupon || latest.some(order=>matchesCustomer(order,customerName) && order.stage<5))continue;
    const coupons=latest.filter(order=>matchesCustomer(order,customerName)).flatMap(orderCoupons);
    const nextEligible=Math.max(profile.dueAt,...coupons.map(coupon=>coupon.expiresAt??coupon.scheduledAt+returnOffer.validityMs));
    if(now>=nextEligible)profile.last.reactivationCoupon=couponScheduledFor(nextEligible);
    else nextChecks.push(nextEligible);
  }
  const reactivation=new Set(latest.map(order=>order.reactivationCoupon).filter(Boolean));
  const pending=latest.filter(order=>!hasPendingComplaint(customerIdentity(order),latest)).flatMap(orderCoupons).filter(coupon=>!coupon.sentAt);
  const due=pending.filter(coupon=>coupon.scheduledAt<=now);
  for(const coupon of due){
    coupon.sentAt=now;
    coupon.expiresAt=now+returnOffer.validityMs;
    const greeting=reactivation.has(coupon)?'Que tal pedir no Prensa de novo?':'Você ganhou um cupom para o próximo pedido!';
    coupon.message=greeting+' Use '+coupon.code+' no próximo delivery. O cupom dá até '+money(coupon.freightCapCents/100)+' de desconto no frete, em pedidos a partir de '+money(coupon.minimumCents/100)+' em produtos. Válido até '+couponDateTime.format(coupon.expiresAt)+'.';
  }
  for(const order of latest){
    for(const coupon of orderCoupons(order).filter(offer=>due.includes(offer))){
      order.customerUpdates??=[];
      if(!order.customerUpdates.some(update=>update.event==='return_coupon'&&update.couponCode===coupon.code)){
        order.customerUpdates.push({event:'return_coupon',couponCode:coupon.code,text:coupon.message,at:now});
      }
    }
  }
  if(JSON.stringify(latest)!==before){
    localStorage.setItem('gerencia-demo-v1',JSON.stringify(latest));
    orders=latest;
    refreshChat();
  }
  clearTimeout(returnCouponTimer);
  const thanksChecks=latest.filter(order=>order.channel==='Delivery'&&order.stage===5&&order.customer&&Number.isFinite(order.completedAt)&&!order.customerUpdates?.some(update=>update.event==='purchase_thanks')).map(order=>order.completedAt+returnOffer.delayMs).filter(at=>at>now);
  const next=Math.min(...thanksChecks,...nextChecks,...pending.filter(coupon=>!coupon.sentAt).map(coupon=>coupon.scheduledAt));
  if(Number.isFinite(next)) returnCouponTimer=setTimeout(processReturnCoupons,Math.min(2147483647,Math.max(0,next-Date.now())));
}

function findReturnCoupon(code,customerName,now=Date.now()) {
  const coupon=orders.filter(order=>matchesCustomer(order,customerName)).flatMap(orderCoupons).find(offer=>offer.code===code);
  if(!coupon || !coupon.sentAt || coupon.sentAt>now) throw Error('O cupom ainda não foi disponibilizado para esta conversa.');
  if(coupon.redeemedOrderId) throw Error('Este cupom já foi usado.');
  if(coupon.expiresAt<=now) throw Error('Este cupom expirou.');
  return coupon;
}

function returnCouponDiscount(code,customerName,orderChannel,subtotalCents,freightCents,now=Date.now()) {
  if(!code) return 0;
  const coupon=findReturnCoupon(code,customerName,now);
  if(coupon.kind==='birthday'){
    if(!['Delivery','Balcão'].includes(orderChannel))throw Error('Escolha retirada ou entrega.');
    return Math.round(subtotalCents*coupon.percent/100);
  }
  if(orderChannel!=='Delivery') throw Error('Este cupom vale para pedidos de entrega.');
  if(subtotalCents<coupon.minimumCents) throw Error('O cupom vale a partir de '+money(coupon.minimumCents/100)+' em produtos.');
  if(freightCents<=0) throw Error('Informe o frete cotado antes de aplicar o cupom.');
  return Math.min(freightCents,coupon.freightCapCents);
}

function returnCouponPanel(customerName,now=Date.now()) {
  const sources=orders.filter(order=>matchesCustomer(order,customerName)).slice().reverse();
  const frequency=customerFrequency(customerName,now);
  const inactive=inactivityProfile(customerName,now);
  const cards=sources.flatMap(order=>orderCoupons(order).map(coupon=>{
    const id=order.id;
    if(!coupon.sentAt) return '<p>'+(hasPendingComplaint(customerName)?'Suspenso por reclamação · ':'')+'Pedido #'+id+' · Envio simulado agendado para '+esc(couponDateTime.format(coupon.scheduledAt))+'</p>';
    const status=coupon.redeemedOrderId?'Usado':coupon.expiresAt<=now?'Expirado':'Disponível';
    const label=coupon===order.reactivationCoupon?'Recuperação de cliente inativo':'Pedido #'+id;
    return '<p><b>'+label+' · '+status+'</b><br>'+esc(coupon.message)+'</p>';
  }));
  const comparison=frequency.previous+' pedidos nos 28 dias anteriores e '+frequency.recent+' nos últimos 28 dias.';
  const hold=hasPendingComplaint(customerName);
  const controls=sources.filter(order=>Number.isSafeInteger(order.id)).map(order=>'<label><input type="checkbox" '+(order.complaintPending?'checked':'')+' onchange="setCouponComplaint('+order.id+',this.checked)"> Reclamação pendente · Pedido #'+order.id+'</label>').join('');
  const holdNote=hold?'<p role="status">Envio de cupons suspenso: reclamação pendente. Resolva o atendimento antes de liberar a oferta.</p>':'';
  const inactiveNote=inactive?.dueAt<=now?'<p>Cliente frequente inativo há '+Math.floor((now-inactive.last.completedAt)/dayMs)+' dias.</p>':'';
  return '<details><summary>Cupom de retorno</summary>'+holdNote+controls+'<p>'+comparison+'</p>'+inactiveNote+(frequency.slowing?'<p>Queda de frequência detectada.</p>':'')+(cards.join('')||'<p>Nenhum cupom agendado.</p>')+'</details>';
}

