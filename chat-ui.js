let chat=[],basket=[],pending=false,human=false,auto=false,customer='Cliente teste',address='',cep='',payment='',channel='',checkout=false,question='',pendingCancel=false;
let pendingFingerprint='',aiStatus=null,aiToken='',aiBusy=false,aiEpoch=0,aiError='',aiStatusBusy=false;
let pendingReviewId='',confirmedChatOrderId=null;
let quotedFreightCents=0,attachedReturnCoupon='';
const money=n=>'R$ '+n.toFixed(2).replace('.',',');
function say(w,t,card,buttons){chat.push({w,t,card,buttons,time:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})})}
function chatQuote(items=basket,requireDiscount=false){
  const subtotalCents=items.reduce((sum,item)=>sum+item.cents,0);
  const freightCents=channel==='Delivery'?quotedFreightCents:0;
  let discountCents=0;
  try{discountCents=returnCouponDiscount(attachedReturnCoupon,customer,channel,subtotalCents,freightCents);}
  catch(error){if(requireDiscount)throw error;}
  return {freightCents,discountCents,total:(subtotalCents+freightCents-discountCents+paymentFeeCents(channel,payment))/100};
}
function total(){return chatQuote().total;}
function refreshChat(){if(tab==='Atendimento')chatView()}
const knownAliases={
  1:['Classic Burger','classic'],2:['Bacon Burger','bacon'],3:['Salada Burger','salada'],4:['Double Burger','double'],
  5:['Chicken Crispy','chicken'],6:['Veggie Burger','veggie'],7:['Batata frita','batata'],8:['Anéis de cebola','anel de cebola'],
  9:['Refrigerante cola','coca cola','coca-cola','coca','cola'],10:['Brownie'],
  11:['Fanta Uva','fanta de uva','fanta','refrigerante de uva'],12:['Fanta Laranja','fanta de laranja','fanta','refrigerante de laranja'],
  13:['Sprite','refrigerante de limão'],14:['Guaraná','refrigerante de guaraná']
};
function activeCatalog(){
  return menu.filter(p=>p.active&&Number.isFinite(p.price)&&p.price>=0).map(p=>({
    id:p.id,name:p.name,category:p.category,priceCents:Math.round(p.price*100),ingredients:p.ingredients,description:p.description,portion:p.portion,allergens:p.allergens,
    additions:(p.additions||'').split(';').map(s=>s.split('|')).filter(a=>a.length===2&&a[0].trim()&&a[1].trim()&&Number.isFinite(Number(a[1]))&&Number(a[1])>=0).map(([name,price])=>({name:name.trim(),cents:Math.round(Number(price)*100)})),
    removals:(p.removals||'').split(';').map(s=>s.trim()).filter(Boolean),
    aliases:knownAliases[p.id]?.[0]===p.name?knownAliases[p.id].slice(1):[]
  }));
}
function validateLocalCart(items){
  if(!Array.isArray(items)||items.length>30)throw Error('Pedido inválido.');
  const cat=activeCatalog();
  return items.map(x=>{
    const p=cat.find(p=>p.id===x.productId);
    if(!p||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>99||!Array.isArray(x.adds)||!Array.isArray(x.removes))throw Error('Um item não está mais disponível. Revise o pedido.');
    const adds=x.adds.map(a=>{const found=p.additions.find(b=>b.name===a.name);if(!found)throw Error('Adicional indisponível.');return found;});
    const removes=x.removes.map(a=>{if(!p.removals.includes(a))throw Error('Retirada não cadastrada.');return a;});
    if(new Set(adds.map(a=>a.name)).size!==adds.length||new Set(removes).size!==removes.length||adds.some(a=>removes.includes(a.name)))throw Error('Opções conflitantes.');
    return {productId:p.id,name:p.name,quantity:x.quantity,cents:x.quantity*(p.priceCents+adds.reduce((n,a)=>n+a.cents,0)),adds,removes};
  });
}
function clearReview(){pending=false;pendingFingerprint='';pendingReviewId='';pendingCancel=false;}
const validCep = value => typeof value==='string' && /^\d{8}$/.test(value) && value!=='00000000';
const formatCep = value => validCep(value) ? value.slice(0,5)+'-'+value.slice(5) : '';
function missingDeliveryDetails(){return channel==='Delivery' && (!address.trim() || !validCep(cep));}
function missingPaymentDetails(){return !payment||channel==='Delivery'&&payment==='Cartão';}
function fingerprint(items=validateLocalCart(basket),quote=chatQuote(items,true)){
  return JSON.stringify([items,channel,address,cep,payment,attachedReturnCoupon,quote]);
}
function chatReview(){
  if(aiBusy||confirmedChatOrderId!==null)return;
  if(question){alert('Esclareça a dúvida do cliente antes de finalizar.');return;}
  if(!basket.length||!channel||missingDeliveryDetails()||missingPaymentDetails()){alert('Complete os itens, a modalidade, o endereço com CEP na entrega e a forma de pagamento.');return;}
  if(payment==='Online'&&!(aiStatus?.authenticated&&aiStatus.pagBank?.available&&aiToken)){
    say('Sistema','O pagamento on-line depende da configuração de teste do PagBank.');refreshChat();return;
  }
  let quote;
  try{basket=validateLocalCart(basket);quote=chatQuote(basket,true);pendingFingerprint=fingerprint(basket,quote);}catch(e){alert(e.message);return;}
  checkout=true;pending=true;pendingCancel=false;pendingReviewId=crypto.randomUUID();
  const summary=basket.map(x=>x.quantity+'× '+x.name+x.adds.map(a=>' + '+a.name).join('')+x.removes.map(a=>' SEM '+a).join('')+' — '+money(x.cents/100)).join('\n');
  const fee=paymentFeeCents(channel,payment);
  const paymentDetail=fee?'\nMaquininha na entrega: '+money(fee/100):channel==='Delivery'&&payment==='Dinheiro'?' (sem taxa de retorno)':'';
  const deliverySummary='Entrega: '+address+'\nCEP: '+formatCep(cep)+'\nFrete demonstrativo: '+money(quote.freightCents/100);
  const couponSummary=quote.discountCents?'\nCupom '+attachedReturnCoupon+': −'+money(quote.discountCents/100):'';
  const text='Confira seu pedido:\n'+summary+'\n'+(channel==='Delivery'?deliverySummary:'Retirada no balcão')+couponSummary+'\nPagamento: '+paymentLabel(channel,payment)+paymentDetail+'\nTotal '+money(quote.total)+'\nApós a confirmação, apenas bebidas podem ser alteradas.';
  for(const message of reviewMessages(text,pendingReviewId)){
    say(human?'Atendente':'IA Prensa',message.text?.body??message.interactive.body.text,'review',message.interactive?.action.buttons);
  }
  refreshChat();
}

function receiveReviewReply(message) {
  const action=reviewAction(message,pendingReviewId);
  if(!pending || aiBusy || !action) return false;
  if(action==='confirm'){
    say('Cliente','Confirmar pedido');
    finishChatOrder();
  }else{
    clearReview();
    say('Cliente','Corrigir pedido');
    say(human?'Atendente':'IA Prensa','O que você gostaria de corrigir no pedido?');
    refreshChat();
  }
  return true;
}

function simulateReviewButton(id) {
  receiveReviewReply({type:'interactive',interactive:{type:'button_reply',button_reply:{id}}});
}

function renderReviewButtons(buttons) {
  if(!pending || aiBusy || !buttons?.some(button=>reviewAction({type:'interactive',interactive:{type:'button_reply',button_reply:button.reply}},pendingReviewId))) return '';
  return '<div class="review-actions">'+buttons.map(button=>'<button '+(button.reply.id.endsWith(':confirm')?'class="primary" ':'')+'data-review-id="'+esc(button.reply.id)+'" onclick="simulateReviewButton(this.dataset.reviewId)">'+esc(button.reply.title)+'</button>').join('')+'</div>';
}

function finishChatOrder(){
  if(confirmedChatOrderId!==null || !pending)return;
  let quote,coupon;
  try{
    if(attachedReturnCoupon)orders=persistedOrderList();
    const items=validateLocalCart(basket);
    quote=chatQuote(items,true);
    const current=fingerprint(items,quote);
    if(current!==pendingFingerprint||!pending||question||!basket.length||!channel||missingDeliveryDetails()||missingPaymentDetails()){clearReview();say('Sistema','O pedido mudou. Confira o novo resumo antes de confirmar.');chatReview();return;}
    if(attachedReturnCoupon)coupon=findReturnCoupon(attachedReturnCoupon,customer);
    basket=items;
  }catch(e){clearReview();say('Sistema',e.message);refreshChat();return;}
  const id=Math.max(0,...orders.map(o=>o.id))+1;
  const online=payment==='Online';
  const order={id,channel,route:channel==='Delivery'?'A':'',stage:auto&&!online?2:1,deadline:Date.now()+20*60000,items:confirmedItems(basket),total:quote.total,customer,address:channel==='Delivery'?address:'',cep:channel==='Delivery'?formatCep(cep):'',payment,paymentFeeCents:paymentFeeCents(channel,payment),freightCents:quote.freightCents};
  if(online)Object.assign(order,{onlinePaymentId:pendingReviewId,onlineStatus:'preparing',onlineAutoAccept:auto});
  if(coupon){order.couponCode=attachedReturnCoupon;order.freightDiscountCents=quote.discountCents;coupon.redeemedOrderId=id;}
  orders.push(order);
  try{localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));}
  catch{
    orders.pop();
    if(coupon)delete coupon.redeemedOrderId;
    say('Sistema','Não foi possível salvar o pedido. Tente confirmar novamente.');refreshChat();return;
  }
  confirmedChatOrderId=id;
  queuePrint(order);
  say(human?'Atendente':'IA Prensa','Pedido #'+id+' confirmado! '+(online?'Aguardando pagamento on-line.':auto?'Enviado à produção.':'Aguardando aceite da equipe.'));
  basket=[];clearReview();checkout=false;question='';channel='';address='';cep='';payment='';quotedFreightCents=0;attachedReturnCoupon='';
  refreshChat();
  if(online)return updateOnlinePayment(id,true,true);
}
function resetChat(){
  if(aiBusy||!confirm('Iniciar nova conversa de teste? O rascunho atual será descartado.'))return;
  chat=[];basket=[];human=false;address='';cep='';payment='';channel='';checkout=false;question='';confirmedChatOrderId=null;quotedFreightCents=0;attachedReturnCoupon='';clearReview();aiError='';refreshChat();
}
function toggleHuman(){
  aiEpoch++;aiBusy=false;human=!human;clearReview();
  say('Sistema',human?'Atendimento humano assumido. A IA foi pausada.':'Atendimento devolvido à IA.');
  refreshChat();
}
function humanReply(){
  if(!human)return;
  const e=document.querySelector('#chatText'),t=e?.value.trim();if(!t)return;
  e.value='';say('Atendente',t);refreshChat();
}
async function checkAi(token=aiToken){
  if(aiStatusBusy)return;
  aiStatusBusy=true;
  try{
    const r=await fetch('/api/ai/status',{cache:'no-store',headers:token?{Authorization:'Bearer '+token}:{}});
    if(!r.ok)throw Error('status');
    const s=await r.json();
    if(s.version!=='workers-ai-v1')throw Error('status');
    aiStatus=s;
    if(token&&s.authenticated){aiToken=token;aiError='';}
    else if(token){aiToken='';aiError=s.available?'Chave de acesso incorreta.':'IA ainda não configurada na Cloudflare.';}
  }catch{aiStatus={available:false};aiError='O serviço de IA ainda não está publicado ou está indisponível.';}
  finally{aiStatusBusy=false;refreshChat();}
}
function connectAi(){const e=document.querySelector('#aiAccessToken');const token=e?.value.trim();if(!token||token.length<20){alert('Informe a chave de acesso configurada na Cloudflare.');return;}e.value='';checkAi(token);}
function aiPanel(){
  const active=aiStatus?.authenticated&&aiStatus?.available&&aiToken;
  if(active)return '<div class="ai-state ai-online"><b>● Workers AI conectada</b><small>'+esc(aiStatus.model)+' · até '+esc(aiStatus.limit)+' mensagens de IA/dia neste teste</small></div>';
  const waiting=aiStatus===null||aiStatusBusy;
  return '<div class="ai-state"><b>'+(waiting?'Verificando conexão…':aiStatus?.available?'IA disponível · acesso protegido':'IA ainda não ativada')+'</b><small>'+(aiStatus?.available?'Insira a chave de acesso do Gerência.':'O Worker precisa estar publicado com a ligação AI e a chave secreta.')+'</small>'+(aiError?'<small style="color:#b91c1c">'+esc(aiError)+'</small>':'')+(aiStatus?.available?'<input type="password" id="aiAccessToken" placeholder="Chave de acesso" autocomplete="off"><button onclick="connectAi()" '+(waiting?'disabled':'')+'>Conectar IA</button>':'')+'<button onclick="checkAi()" '+(waiting?'disabled':'')+'>Verificar conexão</button></div>';
}
async function chatSend(message){
  if(aiBusy)return;
  const e=document.querySelector('#chatText');
  const t=(typeof message==='string' ? message : e?.value)?.trim();
  if(!t)return;
  if(confirmedChatOrderId!==null){
    if(e)e.value='';
    say('Cliente',t);
    const order=orders.find(entry=>entry.id===confirmedChatOrderId);
    say('Sistema',canEditDrinks(order)
      ? 'O pedido #'+confirmedChatOrderId+' já foi confirmado. A equipe pode ajustar as bebidas antes da saída.'
      : 'O pedido #'+confirmedChatOrderId+' já foi confirmado e a edição está encerrada.');
    refreshChat();return;
  }
  const n=t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!?\s]+$/,'').trim();
  const couponMatch=n.match(/^(?:(?:(?:quero usar|usar|aplicar) )?cupom )?(frete-[0-9a-f]{8})$/);
  if(couponMatch){
    if(e)e.value='';
    say('Cliente',t);
    applyChatReturnCoupon(couponMatch[1]);
    return;
  }
  if(!human&&!pending&&!pendingCancel&&!(aiStatus?.authenticated&&aiToken)){alert('Conecte o Workers AI para testar o atendimento inteligente.');return;}
  if(e)e.value='';
  say('Cliente',t);
  if(pending&&/^(confirmo|sim|sim,? confirmo|pode confirmar|confirmado|tudo certo|esta correto|esta tudo certo|pode fechar|(?:sim,? )?pode mandar)$/.test(n))return finishChatOrder();
  if(pendingCancel&&n==='cancelar pedido'){
    basket=[];clearReview();checkout=false;question='';channel='';address='';cep='';payment='';quotedFreightCents=0;attachedReturnCoupon='';
    say(human?'Atendente':'IA Prensa','Tudo bem, o rascunho do pedido foi cancelado.');refreshChat();return;
  }
  clearReview();
  if(human){refreshChat();return;}
  if(!(aiStatus?.authenticated&&aiToken)){say('Sistema','IA indisponível. Conecte a IA ou assuma o atendimento.');refreshChat();return;}
  // Preserve the order state while the request is running.
  const epoch=++aiEpoch;aiBusy=true;aiError='';refreshChat();
  try{
    const payload={message:t,menu:activeCatalog(),cart:validateLocalCart(basket),channel,address,cep,payment,question,checkout,history:chat.slice(0,-1).slice(-16).map(m=>({role:m.w==='Cliente'?'customer':'assistant',text:m.t}))};
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),45000);
    let r;
    try{r=await fetch('/api/ai/chat',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+aiToken},body:JSON.stringify(payload),signal:controller.signal});}finally{clearTimeout(timer);}
    const result=await r.json();
    if(epoch!==aiEpoch||human)return;
    if(!r.ok){
      if(r.status===401){aiToken='';if(aiStatus)aiStatus.authenticated=false;}
      throw Error(({daily_limit:'Limite diário de teste atingido. Atendimento manual disponível.',unauthorized:'Acesso expirado ou chave incorreta. Reconecte a IA.',not_configured:'A IA não está configurada na Cloudflare.',invalid_request:'Revise o cadastro do cardápio ou tente uma mensagem menor.',ai_unavailable:'A IA não conseguiu interpretar a mensagem agora. Tente novamente.'})[result.error]||'Serviço de IA indisponível.');
    }
    const validatedCart=validateLocalCart(result.cart);
    if(!['','Delivery','Balcão'].includes(result.channel)||!['','Pix','Cartão','Crédito','Débito','Dinheiro','Online'].includes(result.payment)||typeof result.address!=='string'||typeof result.question!=='string')throw Error('Resposta inválida. Revise manualmente.');
    if(result.channel!=='Delivery'||result.address!==address||result.cep!==cep)quotedFreightCents=0;
    basket=validatedCart;channel=result.channel;address=result.address;cep=validCep(result.cep)?result.cep:'';payment=result.payment;question=result.question;checkout=!!result.checkout;
    if(result.next==='human'){human=true;}
    if(result.next==='cancel')pendingCancel=true;
    if(result.reply)say('IA Prensa',result.reply,['address','cep'].includes(result.next)?'delivery':'');
    aiBusy=false;
    if(result.next==='review')chatReview();
  }catch(err){
    if(epoch!==aiEpoch)return;
    aiError=err.name==='AbortError'?'A resposta demorou demais. Tente novamente.':err.message;
    say('Sistema',aiError+' Nenhum pedido foi confirmado.');
  }finally{
    if(epoch===aiEpoch){aiBusy=false;refreshChat();}
  }
}
function chatAdd(){
  if(aiBusy||confirmedChatOrderId!==null)return;
  const p=activeCatalog().find(x=>x.id===Number(document.querySelector('#chatProduct')?.value));if(!p)return;
  const q=Number(document.querySelector('#chatQuantity')?.value||1);
  if(!Number.isInteger(q)||q<1||q>99)return alert('Informe uma quantidade válida.');
  const adds=[...document.querySelectorAll('.chatAdd:checked')].map(e=>({name:e.dataset.name,cents:Number(e.value)}));
  const removes=[...document.querySelectorAll('.chatRemove:checked')].map(e=>e.value);
  try{basket=validateLocalCart([...basket,{productId:p.id,quantity:q,adds,removes}]);}catch(e){return alert(e.message);}
  clearReview();say('Sistema','Atendente adicionou '+q+'× '+p.name+'.');refreshChat();
}
function chatOptions(){
  const p=activeCatalog().find(x=>x.id===Number(document.querySelector('#chatProduct')?.value));const v=document.querySelector('#chatOptions');if(!v)return;
  v.innerHTML=p?p.additions.map(a=>'<label><input type="checkbox" class="chatAdd" data-name="'+esc(a.name)+'" value="'+a.cents+'"> + '+esc(a.name)+' '+money(a.cents/100)+'</label>').join('')+p.removals.map(n=>'<label><input type="checkbox" class="chatRemove" value="'+esc(n)+'"> SEM '+esc(n)+'</label>').join(''):'';
}
function deliveryCard() {
  const needsAddress = !address.trim();
  const cepInput = '<label>CEP<input name="cep" required inputmode="numeric" maxlength="9" pattern="[0-9]{5}-?[0-9]{3}" placeholder="00000-000" value="'+esc(formatCep(cep))+'"></label>';
  const addressInputs = needsAddress
    ? '<label>Rua ou avenida<input name="street" required maxlength="120"></label><label>Número<input name="number" required maxlength="12" placeholder="Ex.: 42 ou s/n"></label><label>Bairro<input name="district" required maxlength="80"></label><label>Complemento (opcional)<input name="extra" maxlength="60"></label>'
    : '';
  return '<details class="delivery-card"><summary>'+(needsAddress?'Preencher endereço':'Informar CEP')+'</summary><form onsubmit="event.preventDefault();sendDeliveryCard(this)">'+cepInput+addressInputs+'<button class="primary" type="submit">Enviar dados da entrega</button></form></details>';
}
async function sendDeliveryCard(form) {
  if (aiBusy || human || !checkout || channel!=='Delivery') return;
  const data = new FormData(form);
  const read = field => String(data.get(field)??'').trim();
  const rawCep = read('cep');
  const code = /^\d{5}-?\d{3}$/.test(rawCep) ? rawCep.replace('-','') : '';
  if (!validCep(code)) {alert('Informe um CEP com 8 dígitos.');return;}
  let message = 'CEP '+formatCep(code);
  if (data.has('street')) {
    const street = read('street'), number = read('number'), district = read('district'), extra = read('extra');
    if (!street || !/^(?:\d{1,8}[a-z]?|s\s*\/\s*n)$/i.test(number) || !district) {
      alert('Informe a rua, o número ou s/n, e o bairro.');return;
    }
    const parts = [street,number,district];
    if (extra) parts.push(extra);
    message = 'Endereço: '+parts.join(', ')+'; '+message;
  }
  await chatSend(message);
}
function setManualCep(value) {
  const code = /^\d{5}-?\d{3}$/.test(value.trim()) ? value.trim().replace('-','') : '';
  if(code!==cep)quotedFreightCents=0;
  cep=validCep(code)?code:'';
  clearReview();
}
function setChatFreight(value) {
  const cents=Math.round(Number(value.replace(',','.'))*100);
  if(!Number.isSafeInteger(cents)||cents<0||cents>1000000){alert('Informe um valor válido de frete.');return;}
  quotedFreightCents=cents;
  clearReview();refreshChat();
}
function applyChatReturnCoupon(value) {
  if(aiBusy||confirmedChatOrderId!==null)return;
  const code=value.trim().toUpperCase();
  try{findReturnCoupon(code,customer);}
  catch(error){say('Sistema',error.message);refreshChat();return;}
  attachedReturnCoupon=code;
  clearReview();
  const quote=chatQuote();
  if(quote.discountCents && checkout && !question && !missingDeliveryDetails() && !missingPaymentDetails()){
    chatReview();return;
  }
  say('Sistema',quote.discountCents?'Cupom aplicado ao frete.':'Cupom registrado. Vou validar o frete e o valor mínimo na revisão.');
  refreshChat();
}
function returnCouponControls(){
  const quote=chatQuote();
  return '<label>Cupom de retorno<input id="returnCouponInput" value="'+esc(attachedReturnCoupon)+'" placeholder="FRETE-…"></label><button onclick="applyChatReturnCoupon(document.querySelector(\'#returnCouponInput\').value)">Aplicar cupom</button>'+
    (attachedReturnCoupon?'<p>'+(quote.discountCents?'Desconto no frete: '+money(quote.discountCents/100):'Cupom aguardando validação')+'</p><button onclick="attachedReturnCoupon=\'\';clearReview();chatView()">Remover cupom</button>':'');
}
function chatView(){
  const draft=document.querySelector('#chatText')?.value||'';
  const locked=aiBusy?' disabled':'';
  const active=aiStatus?.authenticated&&aiStatus?.available&&aiToken;
  screen.innerHTML='<div class="chat-title"><h2>Central de atendimento</h2><span>Ambiente de teste · WhatsApp desconectado</span></div><div class="chat-grid"><article><h3>Conversas</h3><p><b>'+esc(customer)+'</b> '+customerBadge(customer)+'</p><small>'+(human?'Intervenção humana':active?'IA ativa':'IA desconectada')+'</small>'+aiPanel()+'<hr><button onclick="toggleHuman()">'+(human?'Devolver à IA':'Assumir atendimento')+'</button><button onclick="resetChat()"'+locked+'>Nova conversa de teste</button><label><input type="checkbox" '+(auto?'checked':'')+' onchange="auto=this.checked"> Aceite automático</label></article><article><div class="chat-header"><div class="chat-avatar">CT</div><div><b>'+esc(customer)+'</b> '+customerBadge(customer)+'<small> '+(human?'Atendimento humano':active?'Workers AI ativa':'Aguardando IA')+'</small></div></div><div class="chat-log">'+chat.map((m,i)=>'<div class="bubble '+(m.w==='Cliente'?'client':'')+'"><small>'+esc(m.w)+'</small><div>'+esc(m.t)+'</div>'+renderReviewButtons(m.buttons)+(m.card==='delivery'&&i===chat.length-1&&!aiBusy&&!human&&missingDeliveryDetails()?deliveryCard():'')+'<time>'+esc(m.time||'')+'</time></div>').join('')+(aiBusy?'<div class="bubble"><small>IA Prensa</small><div>Digitando…</div></div>':'')+'</div><input id="chatText" placeholder="Digite uma mensagem de teste…" value="'+esc(draft)+'"'+locked+' onkeydown="if(event.key===\'Enter\')chatSend()"><button class="primary" onclick="chatSend()"'+locked+'>'+(aiBusy?'Aguarde…':'Enviar como cliente')+'</button>'+(human?'<button onclick="humanReply()">Responder como atendente</button>':'')+'</article><article>'+returnCouponPanel(customer)+(confirmedChatOrderId!==null?'<h3>Pedido #'+confirmedChatOrderId+' confirmado</h3><p>Itens da cozinha travados.</p>'+paymentActions(orders.find(order=>order.id===confirmedChatOrderId))+(canEditDrinks(orders.find(order=>order.id===confirmedChatOrderId))?'<button onclick="openDrinkEditor('+confirmedChatOrderId+')">Alterar bebidas</button>':''):'<h3>Pedido em andamento</h3>'+(question?'<div class="ai-warning">Pedido com dúvida pendente.'+(human?'<button onclick="question=\'\';clearReview();chatView()">Marcar dúvida resolvida</button>':'')+'</div>':'')+couponPanel()+'<fieldset '+locked+'><legend>Edição manual</legend><select id="chatProduct" onchange="chatOptions()">'+menu.filter(p=>p.active).map(p=>'<option value="'+p.id+'">'+esc(p.name)+' · '+money(p.price)+'</option>').join('')+'</select><label>Quantidade<input id="chatQuantity" type="number" value="1" min="1" max="99"></label><div id="chatOptions"></div><button onclick="chatAdd()">Adicionar item</button>'+basket.map((x,i)=>'<p>'+(x.quantity||1)+'× '+esc(x.name)+' '+money(x.cents/100)+x.adds.map(a=>'<br>+ '+esc(a.name)).join('')+x.removes.map(a=>'<br><b style="color:#b91c1c">SEM '+esc(a)+'</b>').join('')+' <button onclick="basket.splice('+i+',1);clearReview();chatView()">Remover</button></p>').join('')+'<label>Modalidade<select onchange="channel=this.value;if(channel!==\'Delivery\'){address=\'\';cep=\'\';quotedFreightCents=0;}clearReview();chatView()">'+[['','Selecione'],['Delivery','Entrega'],['Balcão','Retirada']].map(([value,label])=>'<option value="'+value+'" '+(channel===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+(channel==='Delivery'?'<label>Endereço fictício<input value="'+esc(address)+'" oninput="if(address!==this.value)quotedFreightCents=0;address=this.value;clearReview()" onchange="chatView()"></label><label>CEP<input value="'+esc(formatCep(cep))+'" maxlength="9" inputmode="numeric" placeholder="00000-000" oninput="setManualCep(this.value)"></label><label>Frete cotado (simulação)<input type="number" min="0" step="0.01" value="'+(quotedFreightCents/100).toFixed(2)+'" onchange="setChatFreight(this.value)"></label>':'')+returnCouponControls()+'<label>Pagamento<select onchange="payment=this.value;clearReview()">'+paymentOptions(channel,payment,true,Boolean(aiStatus?.pagBank?.available&&aiToken))+'</select></label>'+(!aiStatus?.pagBank?.available?'<small>PagBank online · aguardando o token de teste</small>':'')+(paymentFeeCents(channel,payment)?'<p>Maquininha na entrega · '+money(paymentFeeCents(channel,payment)/100)+'</p>':'')+'<h3>Total interno '+money(total())+'</h3><button class="primary" onclick="chatReview()">Enviar resumo para confirmação</button></fieldset><small>'+(pending?'Aguardando confirmação do cliente':'Frete e rota fictícios')+'</small>')+'</article></div>';
  chatOptions();const log=document.querySelector('.chat-log');if(log)log.scrollTop=log.scrollHeight;
  if(aiStatus===null&&!aiStatusBusy)checkAi();
}
