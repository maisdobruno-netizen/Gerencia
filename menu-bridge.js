// The store remains the authority for prices, freight, coupons and confirmation.
const siteLinks=new WeakMap();
function siteDraft(){
  return JSON.stringify([chatCustomerIdentity(),basket,channel,cep,address,payment,attachedReturnCoupon,confirmedChatOrderId]);
}
async function siteApi(key,op,fields={}){
  if(training)return training.menu({key,op,...fields});
  const res=await fetch('/api/menu-session',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+aiToken},body:JSON.stringify({key,op,...fields}),signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error('Não foi possível conectar o cardápio. Continue pelo WhatsApp.');
  return res.json();
}
function siteControl(){
  if(confirmedChatOrderId!==null||!storeIsOpen())return '';
  return '<button type="button" onclick="offerSite()" '+(aiBusy?'disabled':'')+'>Continuar pelo site</button>';
}
function siteMenuUrl(key){return '/cardapio?v=prensa-3'+(training?'&simulacao=1':'')+'#'+key;}
function siteCard(message){
  if(!message.siteKey)return '';
  const link=siteLinks.get(chat);
  if(!link||link.key!==message.siteKey||link.expires<Date.now()||confirmedChatOrderId!==null)return '<small>Link encerrado</small>';
  return '<a class="pickup-route" href="'+esc(siteMenuUrl(link.key))+'" target="_blank" rel="noopener noreferrer">Abrir cardápio digital</a>';
}
function closeSite(session){
  const link=siteLinks.get(session);
  if(!link)return;
  siteLinks.delete(session);clearInterval(link.timer);
  if(!link.done)siteApi(link.key,'close').catch(()=>{});
}
async function offerSite(openImmediately=false){
  if(aiBusy||confirmedChatOrderId!==null||!storeIsOpen())return;
  const opened=openImmediately?window.open('about:blank','_blank'):null;
  if(opened)opened.opener=null;
  if(!training&&!aiToken){opened?.close();say('Sistema','Conecte o atendimento para gerar um link individual.');refreshChat();return}
  const session=chat,key=crypto.randomUUID(),draft=siteDraft();
  aiBusy=true;refreshChat();
  try{
    const products=activeCatalog().map(p=>({...p,category:typeof categoryLabel==='function'?categoryLabel(p.category):p.category,photo:menu.find(row=>row.id===p.id)?.photo||''}));
    const catalog={products,items:validateLocalCart(basket),channel,payment,storeAddress,whatsapp:chatCustomerPhone(),
      onlinePaymentAvailable:checkoutOnlineReady()};
    const {expires}=await siteApi(key,'create',{catalog});
    if(session!==chat||siteDraft()!==draft){opened?.close();return;}
    closeSite(session);
    const link={key,expires,draft,session,index:contactIndex,identity:chatCustomerIdentity(),phone:chatCustomerPhone(),name:customer};
    siteLinks.set(session,link);
    if(opened)opened.location.href=siteMenuUrl(key);
    say('IA Prensa',basket.length?'Você pode continuar por aqui ou abrir o cardápio com os itens que já escolheu.':'Você pode pedir por aqui ou pelo nosso cardápio digital.');
    chat.at(-1).siteKey=key;
    let activeUntil=Date.now()+5*60000,nextCheck=0;
    link.timer=setInterval(async()=>{
      if(Date.now()>=expires){closeSite(session);return}
      if(link.running||aiBusy||(!link.answer&&Date.now()<nextCheck))return;
      nextCheck=Date.now()+(training?250:Date.now()>activeUntil?14000:3500);
      link.running=true;
      try{
        if(!link.answer){
          const {job}=await siteApi(key,'poll');
          if(!job||aiBusy||siteLinks.get(session)!==link)return;
          activeUntil=Date.now()+5*60000;nextCheck=0;
          const value=await handleSiteJob(link,job);
          link.answer={id:job.id,value};
          if(value.done)link.done=true;
        }
        await siteApi(key,'answer',link.answer);
        link.answer=null;
        if(link.done)closeSite(session);
      }catch{}finally{link.running=false}
    },training?250:3500);
  }catch(e){opened?.close();say('Sistema',e.message)}
  finally{aiBusy=false;refreshChat()}
}
function normalizeSiteWhatsApp(value){
  let digits=String(value||'').replace(/\D/g,'');
  if(digits.startsWith('55')&&(digits.length===12||digits.length===13))digits=digits.slice(2);
  if(digits.startsWith('0')&&(digits.length===11||digits.length===12))digits=digits.slice(1);
  return digits;
}
function validSiteWhatsApp(value){
  return /^[1-9]\d(?:9\d{8}|[2-5]\d{7})$/.test(normalizeSiteWhatsApp(value));
}
function siteOrderMessage(summary,orderId,whatsapp){
  const moneyCents=value=>money((value||0)/100);
  const phone=String(whatsapp||'').replace(/\D/g,'');
  const phoneLabel=phone.length===11?'('+phone.slice(0,2)+') '+phone.slice(2,7)+'-'+phone.slice(7):phone.length===10?'('+phone.slice(0,2)+') '+phone.slice(2,6)+'-'+phone.slice(6):phone;
  const lines=summary.items.map(item=>{
    const options=[...(item.adds||[]).map(add=>'+ '+add.name),...(item.removes||[]).map(remove=>'Sem '+remove)];
    return '• '+item.quantity+'× '+item.name+' — '+moneyCents(item.cents)+(options.length?'\n  '+options.join(', '):'');
  }).join('\n');
  const parts=['📲 Pedido via cardápio digital'+(orderId?' · #'+orderId:''),'','🧾 Pedido',...lines,''];
  if(summary.channel==='Delivery'){
    parts.push('🛵 Entrega','📍 '+summary.address,'📮 CEP '+formatCep(summary.cep));
    if(summary.deliveryNotes)parts.push('📝 Motoboy: '+summary.deliveryNotes);
  }else parts.push('🏪 Retirada no balcão','📍 '+storeAddress);
  if(phoneLabel)parts.push('📱 WhatsApp: '+phoneLabel);
  parts.push('','💳 Pagamento: '+(summary.payment==='Online'?'Online via PagBank · recomendado':summary.payment));
  if(summary.channel==='Delivery')parts.push('🚚 Frete: '+moneyCents(summary.freight));
  if(summary.payment==='Dinheiro')parts.push(summary.cashTenderedCents?'💵 Troco para '+moneyCents(summary.cashTenderedCents)+' · devolver '+moneyCents(summary.cashTenderedCents-summary.total):'💵 Sem troco');
  if(summary.fee)parts.push('💳 Taxa da maquininha: '+moneyCents(summary.fee));
  if(summary.discount)parts.push('🎟️ Desconto: −'+moneyCents(summary.discount));
  parts.push('💰 Total: '+moneyCents(summary.total));
  return parts.join('\n');
}
async function handleSiteJob(link,job){
  const session=link.session||chat;
  const active=session===chat;
  const saved=active?null:contactSessions.get(link.index);
  const identity=link.identity||chatCustomerIdentity();
  const codeCoupon=active?attachedReturnCoupon:saved?.attachedReturnCoupon;
  const stale=()=>{
    if(siteLinks.get(session)!==link||!storeIsOpen()||active!==(chat===session))return true;
    if(active)return siteDraft()!==link.draft||confirmedChatOrderId!==null;
    if(saved?.chat!==session||saved.confirmedChatOrderId!==null||normalizeCustomerPhone(chatCustomerPhones[link.index])!==link.phone)return true;
    return JSON.stringify([identity,saved.basket,saved.channel,saved.cep,saved.address,saved.payment,saved.attachedReturnCoupon,saved.confirmedChatOrderId])!==link.draft;
  };
  function updateOther(fields,text,speaker='Cliente'){
    Object.assign(saved,{pending:false,pendingCancel:false,pendingFingerprint:'',pendingReviewId:'',question:'',checkout:false,...fields});
    session.push({w:speaker,t:text,time:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})});
    demoContacts[link.index].unread=true;
  }
  const conflict={error:'A conversa mudou ou a loja fechou. Volte ao WhatsApp para conferir o pedido.'};
  if(stale()||Date.now()-job.at>60000)return conflict;
  const d=job.data||{};
  aiBusy=true;
  try{
    const items=validateLocalCart(d.items);
    if(!items.length)throw Error('Adicione pelo menos um produto.');
    if(job.action==='back'){
      const text='Atualizei meu carrinho pelo site: '+items.map(i=>i.quantity+'× '+i.name).join(', ')+'.';
      if(active){basket=items;clearReview();question='';checkout=false;say('Cliente',text)}
      else updateOther({basket:items},text);
      return {done:'Carrinho atualizado. Volte à conversa para continuar.'};
    }
    if(active?question:saved.question)throw Error('Resolva a dúvida pendente no WhatsApp antes de finalizar.');
    if(!['Delivery','Balcão'].includes(d.channel)||!['Pix','Dinheiro','Crédito','Débito','Online'].includes(d.payment))throw Error('Confira a modalidade e o pagamento.');
    if(d.payment==='Online'&&!checkoutOnlineReady())throw Error('O pagamento online está indisponível agora. Escolha Pix, dinheiro ou maquininha.');
    const whatsapp=normalizeSiteWhatsApp(d.whatsapp);
    if(!validSiteWhatsApp(whatsapp))throw Error('Informe um celular com DDD. Ex.: (19) 99999-9999.');
    if(Object.entries(chatCustomerPhones).some(([i,p])=>Number(i)!==link.index&&normalizeCustomerPhone(p)===whatsapp))throw Error('Esse WhatsApp já está associado a outra conversa de teste.');
    const delivery=d.channel==='Delivery';
    const dest=delivery?String(d.address||'').trim():'',code=delivery?String(d.cep||'').replace(/\D/g,''):'';
    let area,freight=0;
    if(delivery){
      if(!validCep(code)||!dest||dest.length>240)throw Error('Preencha CEP e endereço com número.');
      area=await fetchDeliveryArea(dest,code,true);
      if(stale())return conflict;
      if(area.status==='outside')return {error:'Fora da área de entrega. Venha nos visitar! '+storeAddress,visit:true};
      if(area.suggestion)throw Error('O CEP corresponde a '+area.actual+'. Confira se é '+area.label+', CEP '+formatCep(area.suggestion)+'.');
      freight=freightForResult(area);
      if(freight==null)throw Error('Não consegui confirmar o frete. Confira o endereço ou continue pelo WhatsApp para marcar no mapa.');
    }
    const subtotal=items.reduce((s,i)=>s+i.cents,0);
    const fee=paymentFeeCents(d.channel,d.payment);
    const discount=returnCouponDiscount(codeCoupon,identity,d.channel,subtotal,freight);
    const notes=String(d.deliveryNotes||'').trim();
    if(notes.length>300)throw Error('A observação para o motoboy deve ter até 300 caracteres.');
    const summary={items,channel:d.channel,payment:d.payment,whatsapp,address:dest,cep:code,deliveryNotes:notes,subtotal,freight,fee,discount,total:subtotal+freight+fee-discount};
    if(job.action==='quote'){
      link.quote=JSON.stringify(summary);link.review=crypto.randomUUID();
      return {summary,review:link.review};
    }
    if(job.action!=='confirm'||!link.review||d.review!==link.review||link.quote!==JSON.stringify(summary)||stale())throw Error('O pedido mudou. Confira o resumo novamente.');
    const reference=link.review;
    if(d.payment==='Dinheiro'){
      const cash=d.cashTenderedCents;
      if(!Number.isSafeInteger(cash)||cash<0||cash>999999999||cash>0&&cash<summary.total)throw Error('Informe se precisa de troco e confira o valor.');
      summary.cashTenderedCents=cash;
    }
    link.review=null;
    if(!active){
      const coupon=codeCoupon?findReturnCoupon(codeCoupon,identity):null;
      const order=persistConfirmedOrder({basket:items,channel:d.channel,address:dest,cep:code,payment:d.payment,customer:link.name,phone:whatsapp,deliveryNotes:notes,simContact:identity.startsWith('sim:')?identity:'',point:area?.point,attachedReturnCoupon:codeCoupon,coupon,pendingReviewId:reference,cashTenderedCents:summary.cashTenderedCents,quote:{total:summary.total/100,freightCents:freight,discountCents:discount}});
      updateOther({basket:[],channel:'',cep:'',address:'',payment:'',attachedReturnCoupon:'',confirmedChatOrderId:order.id},siteOrderMessage(summary,order.id,whatsapp),'IA Prensa');
      updateOther({},order.payment==='Online'?'✅ Pedido recebido. Aguardando a aprovação do pagamento online.':'✅ Pedido recebido. '+(order.stage===2?'Já está em preparo.':'Aguardando o aceite da equipe.'),'IA Prensa');
      chatCustomerPhones[link.index]=whatsapp;
      try{localStorage.setItem('gerencia-chat-customer-phones',JSON.stringify(chatCustomerPhones))}catch{}
      if(order.payment!=='Online')queuePrint(order);
      let paymentUrl='',paymentStatus='';
      if(order.practicePayment&&training){
        session.at(-1).practiceId=order.id;
      }else if(order.payment==='Online'){
        await updateOnlinePayment(order.id,true);
        const current=orders.find(entry=>entry.id===order.id);
        paymentUrl=current?.onlineCheckoutUrl||'';
        paymentStatus=current?.onlineStatus||'needs_review';
        updateOther({},paymentUrl?'Para concluir, pague pelo link seguro do PagBank.':'Não consegui abrir o link de pagamento agora. Seu pedido está salvo e não foi enviado à produção. A equipe vai verificar.','IA Prensa');
        if(paymentUrl&&session.at(-1))session.at(-1).paymentUrl=paymentUrl;
      }
      if(tab==='Pedidos'&&typeof boardView==='function')boardView();
      return {done:'Pedido #'+order.id+(order.payment==='Online'?' recebido.':' confirmado!')+' Acompanhe pelo WhatsApp.',
        ...(order.practicePayment?{practiceId:order.onlinePaymentId}:{}),...(paymentUrl?{paymentUrl}:{}),...(paymentStatus?{paymentStatus}:{})};
    }
    basket=items;channel=d.channel;payment=d.payment;address=dest;cep=code;deliveryNotes=notes;checkout=true;clearReview();
    cashAnswer=payment==='Dinheiro'?{totalCents:summary.total,cents:summary.cashTenderedCents}:null;
    if(delivery)checkedDeliveryArea={key:deliveryKey(dest,code),result:area};
    aiBusy=false;
    chatReview();
    if(!pending)throw Error('Não foi possível validar o pedido. Confira a conversa.');
    say('IA Prensa',siteOrderMessage(summary,'',whatsapp));
    await finishChatOrder(whatsapp,true);
    if(confirmedChatOrderId===null)throw Error('Confira o pedido no WhatsApp.');
    chatCustomerPhones[link.index]=whatsapp;
    try{localStorage.setItem('gerencia-chat-customer-phones',JSON.stringify(chatCustomerPhones))}catch{}
    refreshChat();
    const finished=orders.find(entry=>entry.id===confirmedChatOrderId);
    return {done:'Pedido #'+confirmedChatOrderId+(finished?.payment==='Online'?' recebido.':' confirmado!')+' Acompanhe pelo WhatsApp.',
      ...(finished?.practicePayment?{practiceId:finished.onlinePaymentId}:{}),...(finished?.onlineCheckoutUrl?{paymentUrl:finished.onlineCheckoutUrl}:{}),
      ...(finished?.payment==='Online'?{paymentStatus:finished.onlineStatus||'needs_review'}:{})};
  }catch(e){return {error:e instanceof TypeError?'Revise os itens e as opções.':e.message}}
  finally{aiBusy=false;refreshChat()}
}
