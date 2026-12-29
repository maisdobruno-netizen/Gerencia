let chat=[],basket=[],pending=false,human=false,auto=false,customer='Cliente teste',address='',cep='',payment='',channel='',checkout=false,question='',pendingCancel=false,deliveryNotes='',declinedOffers=[];
let pendingFingerprint='',aiStatus=null,aiToken='',aiBusy=false,aiEpoch=0,aiError='',aiStatusBusy=false;
let pendingReviewId='',confirmedChatOrderId=null;
try{auto=localStorage.getItem('gerencia-auto-accept')==='true';aiToken=localStorage.getItem('gerencia-ai-access-token')||'';}catch{}
function setAutoAccept(enabled){
  try{localStorage.setItem('gerencia-auto-accept',String(enabled));}
  catch{alert('Não foi possível salvar a configuração do aceite automático.');render();return;}
  auto=enabled;boardNewOverride=null;render();
}
function autoAcceptEnabled(){
  try{
    const saved=localStorage.getItem('gerencia-auto-accept');
    if(saved==='true'||saved==='false')return saved==='true';
  }catch{}
  return auto;
}
function autoAcceptControl(){
  return '<label class="auto-accept"><input type="checkbox" role="switch" '+(autoAcceptEnabled()?'checked':'')+' onchange="setAutoAccept(this.checked)"> Aceite automático</label>';
}
const defaultClosedMessage='Olá! O Prensa está fechado no momento. Assim que reabrirmos, voltaremos a receber pedidos. Obrigado pela compreensão!';
const storeAddress='Rua das Paineiras, 225, Jardim São Paulo, Americana - SP, 13468-060';
function deliveryMapLink(order){
  if(order.channel!=='Delivery'||!validDeliveryPoint(order.deliveryPoint))return '';
  return '<button type="button" class="store-map" onclick="showDeliveryMap('+order.id+')">Ver ponto da entrega</button>';
}
const storeDays=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const storeClock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
let storeSettings={open:true,message:defaultClosedMessage,radius:8,hours:storeDays.map(()=>['','']),scheduled:false};
try{
  const saved=JSON.parse(localStorage.getItem('gerencia-store-settings'));
  if(typeof saved?.open==='boolean'&&typeof saved.message==='string'&&saved.message.trim())storeSettings={...storeSettings,...saved};
}catch{}
function storeMode(){return storeSettings.mode??(!storeSettings.open?'closed':storeSettings.scheduled?'auto':'open');}
function storeIsOpen(){
  const mode=storeMode();
  if(mode==='closed')return false;
  if(mode==='open')return true;
  const clock=Object.fromEntries(storeClock.formatToParts(new Date()).map(({type,value})=>[type,value]));
  const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(clock.weekday);
  const now=clock.hour+':'+clock.minute;
  const [start,end]=storeSettings.hours[day];
  const [previousStart,previousEnd]=storeSettings.hours[(day+6)%7];
  return Boolean((start&&end&&now>=start&&(start>end||now<end))||
    (previousStart&&previousEnd&&previousStart>previousEnd&&now<previousEnd));
}
// Opening-hours questions are answered from the same settings as the store badge.
function storeHoursInquiry(t){
  const n=String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
  if(/\b(?:fechar|fecha|fechou|fechado) (?:o |meu |esse |este )?(?:pedido|carrinho|pagamento|conta|comanda)\b|\b(?:horario|hora|horas) (?:da |de |do )?(?:entrega|chegada|retirada|pedido)\b|\b(?:meu pedido|minha entrega|quanto tempo|prazo de entrega)\b/.test(n))return false;
  if(/\b(?:atende|atendem|atendimento|entrega|entregam) (?:em|no|na|aqui|ai|nesse|nessa|pra|para|ate o bairro)\b/.test(n)&&!/\b(?:horas?|horarios?|abert[oa]s?|fechad[oa]s?)\b/.test(n))return false;
  return /\b(?:horarios? (?:de funcionamento|de atendimento|da loja|de abertura|de fechamento)|(?:qual|quais|que) (?:e |sao |o |os |seu |seus |nosso |nossos )*(?:horarios?)|(?:a |ate |desde )?(?:que|qual|quantas) horas? (?:voces |vcs |a loja |o prensa )?(?:abre|abrem|fecha|fecham|fechou|funciona|funcionam|atende|atendem|encerra|encerram|comeca|começam|ta|esta|estao|fica|ficam)|ate (?:que|qual) horas?|(?:abrem?|fecham?|atendem?|funcionam?|encerram?) (?:a |ate )?(?:que|qual) horas?|(?:esta|estao|ta|tao|continua[m]?|ainda) (?:abert[oa]s?|fechad[oa]s?|atendendo|funcionando|trabalhando)|(?:ja|ainda) (?:abriu|abriram|fechou|fecharam|encerrou|encerraram|atende[m]?|funciona[m]?)|(?:abert[oa]s?|fechad[oa]s?|atendendo|funcionando|trabalhando) (?:ainda|agora|hoje|amanha)|(?:tem|ha) atendimento (?:hoje|agora|ainda)|(?:ainda )?(?:da pra|da para|posso|pode) (?:fazer (?:um |o )?pedido|pedir) (?:hoje|agora|ainda)|(?:abre[m]?|fecha[m]?|funciona[m]?|atende[m]?) (?:hoje|amanha|depois de amanha|no domingo|na segunda|na terca|na quarta|na quinta|na sexta|no sabado|domingo|segunda|terca|quarta|quinta|sexta|sabado)|(?:hoje|amanha|domingo|segunda|terca|quarta|quinta|sexta|sabado) (?:abre[m]?|fecha[m]?|funciona[m]?|atende[m]?)|(?:qual|que) (?:o )?horario|horario de funcionamento)\b/.test(n)||
    /^(?:(?:oi|ola|boa noite|boa tarde|bom dia) )?(?:(?:vcs|voces|vc|a loja|o prensa) )?(?:(?:ja|ainda) )?(?:abert[oa]s?|fechad[oa]s?|abriu|abriram|fechou|fecharam|atendendo|funcionando|trabalhando|funciona[m]?|atende[m]?|horarios?)(?: (?:hoje|agora|ainda))?$/.test(n);
}
function storeHoursAnswer(t){
  const n=String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const clock=Object.fromEntries(storeClock.formatToParts(new Date()).map(({type,value})=>[type,value]));
  const today=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(clock.weekday),now=clock.hour+':'+clock.minute;
  const hours=storeSettings.hours,configured=hours.some(([start,end])=>start&&end);
  const names=['domingo','segunda','terca','quarta','quinta','sexta','sabado'];
  const requested=names.findIndex(name=>new RegExp('\\b'+name+'\\b').test(n));
  const offset=/\bdepois de amanha\b/.test(n)?2:/\bamanha\b/.test(n)?1:0;
  const day=requested>=0?requested:(today+offset)%7;
  const future=offset>0||requested>=0&&requested!==today;
  const label=requested>=0?storeDays[day]:offset===2?'Depois de amanhã':offset===1?'Amanhã':'Hoje';
  const range=([start,end])=>start+' às '+end+(end<start?' do dia seguinte':'');
  const status=storeIsOpen()?'Sim, estamos abertos no momento! 😊':'No momento estamos fechados.';
  const [start,end]=hours[day];
  const prev=hours[(today+6)%7];
  const overnight=prev[0]&&prev[1]&&prev[0]>prev[1]&&now<prev[1];
  const weekly=!future&&!/\b(?:hoje|agora|ainda|ja|abre[m]?|fecha[m]?|abert[oa]s?|fechad[oa]s?|atendendo)\b/.test(n)&&/\bhorarios?\b/.test(n)||/\b(?:semana|todos os dias|dias de funcionamento|horario de funcionamento)\b/.test(n)&&!future;
  if(weekly){
    if(!configured)return status+' Ainda não tenho os horários semanais cadastrados. Nossa equipe pode confirmar essa informação.';
    return status+'\nNosso horário de funcionamento:\n'+hours.map((pair,i)=>storeDays[i]+': '+(pair[0]&&pair[1]?range(pair):'Fechado')).join('\n');
  }
  if(future){
    return configured?(start&&end?label+', nosso horário previsto é das '+range([start,end])+'.':label+', a loja não tem atendimento previsto.')+' O horário pode mudar excepcionalmente.':'Ainda não tenho o horário de '+label.toLowerCase()+' cadastrado. Nossa equipe pode confirmar.';
  }
  if(storeIsOpen()){
    if(overnight)return status+' O horário previsto de fechamento deste turno é às '+prev[1]+'.';
    if(start&&end)return status+' Hoje, o horário cadastrado é das '+range([start,end])+'.';
    return status+' Ainda não tenho o horário de fechamento cadastrado.';
  }
  if(!configured)return status+' Ainda não tenho o próximo horário de abertura cadastrado.';
  if(start&&end&&now<start)return status+' A abertura prevista para hoje é às '+start+'.';
  for(let i=1;i<=7;i++){const next=(today+i)%7;if(hours[next][0]&&hours[next][1])return status+' A próxima abertura prevista é '+(i===1?'amanhã':storeDays[next].toLowerCase())+' às '+hours[next][0]+'.';}
  return status;
}
function saveStoreSettings(open,form){
  const message=form.elements.closedMessage.value.trim();
  const radius=8;
  const mode=form.elements.storeMode?.value??(!open?'closed':form.elements.useHours?.checked?'auto':'open');
  const scheduled=mode==='auto';
  const hours=storeDays.map((_,i)=>[form.elements['from'+i].value,form.elements['to'+i].value]);
  if(!message||message.length>1000){alert('Revise a mensagem de fechamento.');return;}
  if(hours.some(([start,end])=>Boolean(start)!==Boolean(end)||(start&&start===end))||
    (scheduled&&!hours.some(([start])=>start))){alert('Preencha abertura e fechamento dos dias de funcionamento. Deixe os dois campos vazios nos dias fechados.');return;}
  const next={open:mode!=='closed',mode,message,radius,scheduled,hours};
  try{localStorage.setItem('gerencia-store-settings',JSON.stringify(next));}
  catch{alert('Não foi possível salvar a configuração da loja.');return;}
  storeSettings=next;
  if(!storeIsOpen()){aiEpoch++;aiBusy=false;clearReview();}
  render();
}
function refreshStoreBadge(){
  const badge=document.querySelector('#storeStatus');
  if(!badge)return;
  const open=storeIsOpen();
  badge.textContent=open?'Loja aberta':'Loja fechada';
  const detail=document.querySelector('#storeModeLabel');
  if(detail){
    const clock=Object.fromEntries(storeClock.formatToParts(new Date()).map(({type,value})=>[type,value]));
    const today=storeSettings.hours[['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(clock.weekday)]||[];
    detail.textContent=(storeMode()==='auto'?'Horário automático':storeMode()==='open'?'Aberta manualmente':'Fechada manualmente')+(today[0]?' · Hoje '+today[0]+'–'+today[1]:'');
  }
  badge.className=open?'store-open':'store-closed';
  const cashBadge=document.querySelector('#cashStatus');
  if(cashBadge){const cash=readCash(),cashOpen=cashIsOpen(),pending=cash?.status==='open'&&!cashOpen;cashBadge.textContent=cashOpen?'Caixa aberto':pending?'Caixa pendente':'Caixa fechado';cashBadge.className=cashOpen?'cash-open':'cash-closed';}
}
function cashDailySummary(c){
  const day=c?.status==='open'?c.businessDate:localBusinessDate(),sales=orders.filter(order=>Number.isFinite(order.completedAt)&&localBusinessDate(order.createdAt||order.completedAt)===day&&!awaitingOnlinePayment(order)),revenueCents=sales.reduce((sum,order)=>sum+Math.round(Number(order.total||0)*100),0),channels=new Map();
  for(const order of sales){const raw=String(order.channel||'Outros'),key=/^delivery$/i.test(raw)?'Delivery':/^mesa$/i.test(raw)?'Salão · mesas':/^balc[aã]o$/i.test(raw)?'Balcão':/^retirada$/i.test(raw)?'Retirada':'Outros';const row=channels.get(key)||{count:0,cents:0};row.count++;row.cents+=Math.round(Number(order.total||0)*100);channels.set(key,row)}
  const hasSession=Boolean(c&&c.businessDate===day),cashCents=hasSession?(c.status==='closed'&&Number.isFinite(c.closingCents)?c.closingCents:cashExpectedCents(c)):null,cashLabel=hasSession&&c.status==='closed'?'Dinheiro contado no fechamento':hasSession?'Saldo atual em dinheiro':'Caixa ainda não aberto';
  return `<section class="cash-day-summary"><div class="cash-day-total"><span>Faturamento confirmado · ${esc(day.split('-').reverse().join('/'))}</span><b>${money(revenueCents/100)}</b></div><div class="cash-day-cash"><span>${cashLabel}</span><b>${cashCents===null?'—':money(cashCents/100)}</b></div><h3>Vendas por canal</h3><div class="cash-channel-grid">${[...channels].sort((a,b)=>b[1].cents-a[1].cents).map(([name,row])=>`<div><span>${esc(name)} · ${row.count} ${row.count===1?'pedido':'pedidos'}</span><b>${money(row.cents/100)}</b></div>`).join('')||'<p>Nenhum pedido finalizado hoje.</p>'}</div></section>`;
}
function cashHeaderPanel(){
  const c=readCash(),today=localBusinessDate(),active=cashIsOpen(),pending=c?.status==='open'&&!active,closedToday=c?.status==='closed'&&c.businessDate===today;
  let body='';
  if(active){
    const expected=cashExpectedCents(c);
    body=`<p class="cash-header-date">Turno de ${esc(c.businessDate.split('-').reverse().join('/'))} · ${esc(c.operator)}</p>${cashDailySummary(c)}<p class="cash-header-cash-detail">Fundo inicial ${money(c.openingCents/100)} · Vendas em dinheiro ${money(cashReceivedCents(c)/100)} · Movimentações ${money(c.entries.reduce((n,e)=>n+(e.type==='in'?e.cents:-e.cents),0)/100)}</p><form class="cash-header-entry" onsubmit="event.preventDefault();cashEntry(this)"><b>Registrar movimentação</b><div><select name="type" aria-label="Tipo de movimentação"><option value="in">Entrada de dinheiro</option><option value="out">Retirada de dinheiro</option></select><input name="amount" type="number" min="0.01" step="0.01" placeholder="Valor (R$)" aria-label="Valor em reais" required></div><input name="reason" maxlength="120" placeholder="Motivo obrigatório" aria-label="Motivo da movimentação" required><button type="submit">Registrar</button></form><details class="cash-header-close"><summary>Fechar caixa</summary><form onsubmit="event.preventDefault();closeCash(this)"><label>Dinheiro contado (R$)<input name="counted" type="number" min="0" step="0.01" required></label><button class="primary">Confirmar fechamento</button></form></details>`;
  }else if(pending){
    const sales=cashSales(c),expected=cashExpectedCents(c);
    body=`<p class="cash-alert"><b>Fechamento pendente</b><br>O caixa de ${esc(c.businessDate.split('-').reverse().join('/'))} precisa ser fechado antes de iniciar o turno de hoje.</p><p>Operador · <b>${esc(c.operator)}</b></p>${cashDailySummary(c)}<form class="cash-header-close-form" onsubmit="event.preventDefault();closeCash(this)"><label>Dinheiro contado (R$)<input name="counted" type="number" min="0" step="0.01" required></label><button class="primary">Fechar caixa pendente</button></form>`;
  }else if(closedToday){
    body=`<p>Caixa de hoje fechado por <b>${esc(c.operator)}</b>.</p>${cashDailySummary(c)}<p>Diferença do fechamento · <b>${money(c.differenceCents/100)}</b></p><small>Um novo turno poderá ser aberto amanhã.</small>`;
  }else{
    body=`${cashDailySummary(null)}<p>Abra o caixa no início do dia. A abertura registra o operador e o fundo inicial.</p><form class="cash-header-open" onsubmit="event.preventDefault();openCash(this)"><label>Operador<input name="operator" maxlength="80" autocomplete="name" required></label><label>Fundo inicial (R$)<input name="opening" type="number" min="0" step="0.01" value="0" required></label><button class="primary">Abrir caixa</button></form>`;
  }
  return `<details class="cash-header"><summary id="cashStatus"></summary><section class="cash-dropdown">${body}<button class="cash-full-link" type="button" onclick="tab='Caixa';render()">Ver fechamento completo</button></section></details>`;
}
function storeSettingsPanel(){
  return `<div class="header-controls"><details class="store-settings"><summary id="storeStatus"></summary>
    <form onsubmit="event.preventDefault();saveStoreSettings(storeSettings.open,this)">
      <label>Mensagem quando a loja estiver fechada<textarea name="closedMessage" maxlength="1000" required>${esc(storeSettings.message)}</textarea></label>
      <fieldset><legend>Horário de funcionamento</legend>
        <label>Modo da loja<select name="storeMode">${[['open','Manter aberta'],['auto','Seguir horário de funcionamento'],['closed','Manter fechada']].map(([value,label])=>'<option value="'+value+'" '+(storeMode()===value?'selected':'')+'>'+label+'</option>').join('')}</select></label>
        ${storeDays.map((name,i)=>`<div class="store-hours"><span>${name}</span><input type="time" name="from${i}" aria-label="Abertura de ${name}" value="${esc(storeSettings.hours[i][0])}"><input type="time" name="to${i}" aria-label="Fechamento de ${name}" value="${esc(storeSettings.hours[i][1])}"></div>`).join('')}
      </fieldset>
      <fieldset><legend>Área de entrega</legend>
        <p>Raio máximo de entrega de 8 km</p><button type="button" onclick="tab='Frete';render()">Configurar valores do frete</button>
        <small>Distância em linha reta a partir do ponto da loja.</small>
      </fieldset>
      <button type="submit" class="primary">Salvar e aplicar</button>
    </form></details>${cashHeaderPanel()}</div><small id="storeModeLabel" class="store-mode-label"></small>`;
}
let freightRates=[1090,1090,1290,1390,1590,1690,2500,2900];
try{
  const saved=JSON.parse(localStorage.getItem('gerencia-freight-rates'));
  if(Array.isArray(saved)&&saved.length===8)freightRates=saved.map(cents=>Number.isSafeInteger(cents)&&cents>=0&&cents<=1000000?cents:null);
}catch{}
function deliveryFreight(address,cep){
  return freightForResult(deliveryAreaResult(address,cep));
}
function freightForResult(result){
  if(result?.status!=='inside'||!Number.isFinite(result.distanceKm)||result.distanceKm<0||result.distanceKm>8)return null;
  const lastBand=Math.max(1,Math.ceil(result.distanceKm));
  const rate=freightRates[lastBand-1];
  if(result.estimated){
    const firstBand=Math.max(1,Math.ceil(result.minDistanceKm));
    if(freightRates.slice(firstBand-1,lastBand).some(value=>value!==rate))return null;
  }
  return rate;
}
function freightSettingsView(){
  screen.innerHTML=`<article class="freight-settings"><h2>Frete por distância</h2>
    <div class="freight-coverage"><div><b>Cobertura de até 8 km</b><p>${esc(storeAddress)}</p><button type="button" onclick="pickStorePoint()">${storePoint?'Alterar ponto da loja':'Marcar ponto da loja'}</button> <button type="button" onclick="showDeliveryMap()">Ver mapa de entregas</button></div></div>
    <form onsubmit="event.preventDefault();saveFreightRates(this)">
      <table><thead><tr><th scope="col">Faixa</th><th scope="col">Distância</th><th scope="col">Frete (R$)</th></tr></thead>
        <tbody>${freightRates.map((cents,i)=>`<tr><th scope="row">${String(i+1).padStart(2,'0')}</th>
          <td>${i===0?'Até 1 km':'Mais de '+i+' até '+(i+1)+' km'}</td>
          <td><input name="rate${i}" aria-label="Frete da faixa ${i+1}" inputmode="decimal" placeholder="0,00" value="${cents===null?'':(cents/100).toFixed(2).replace('.',',')}"></td></tr>`).join('')}</tbody>
      </table>
      <small>Campo vazio deixa a faixa sem preço. Digite 0,00 para oferecer frete grátis.</small>
      <button type="submit" class="primary">Salvar valores</button>
    </form><p role="status" id="freightSaveStatus"></p></article>`;
}
function saveFreightRates(form){
  const values=freightRates.map((_,i)=>form.elements['rate'+i].value.trim());
  const invalid=values.findIndex(value=>value&&!/^\d{1,5}(?:[,.]\d{1,2})?$/.test(value));
  if(invalid!==-1){alert('Informe um valor em reais na faixa '+(invalid+1)+'.');return;}
  const rates=values.map(value=>value?Math.round(Number(value.replace(',','.'))*100):null);
  if(rates.some(cents=>cents>1000000)){alert('O valor máximo por faixa é R$ 10.000,00.');return;}
  try{localStorage.setItem('gerencia-freight-rates',JSON.stringify(rates));}
  catch{alert('Não foi possível salvar os valores do frete.');return;}
  freightRates=rates;
  clearReview();
  const status=document.querySelector('#freightSaveStatus');
  if(status)status.textContent='Valores salvos.';
}
function freightLabel(address,cep){
  const rate=deliveryFreight(address,cep);
  if(rate!==null)return money(rate/100)+(deliveryAreaResult(address,cep)?.estimated?' · por trecho da rua':'');
  const result=deliveryAreaResult(address,cep);
  return result?.status&&result.status!=='inside'?deliveryAreaMessage(result):'Aguardando validação do endereço e da faixa.';
}
let attachedReturnCoupon='';
let manualCategory='',manualSearch='',manualSelection=null;
const money=n=>'R$ '+new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(n)||0);
function say(w,t,card,buttons){chat.push({w,t,card,buttons,time:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})})}
function chatQuote(items=basket,requireDiscount=false){
  const subtotalCents=items.reduce((sum,item)=>sum+item.cents,0);
  const freightCents=channel==='Delivery'?(deliveryFreight(address,cep)??0):0;
  let discountCents=0;
  try{discountCents=returnCouponDiscount(attachedReturnCoupon,chatCustomerIdentity(),channel,subtotalCents,freightCents);}
  catch(error){if(requireDiscount)throw error;}
  return {freightCents,discountCents,total:(subtotalCents+freightCents-discountCents+paymentFeeCents(channel,payment))/100};
}
function customerOrderAmountLine(){
  const subtotalCents=basket.reduce((sum,item)=>sum+item.cents,0);
  if(channel==='Delivery'){
    const area=deliveryAreaResult(address,cep),freight=deliveryFreight(address,cep);
    return area?.status==='inside'&&freight!==null
      ?'Total atual com entrega: '+money(chatQuote().total)+'.'
      :'Subtotal dos itens, sem entrega: '+money(subtotalCents/100)+'.';
  }
  return channel==='Balcão'
    ?'Total atual: '+money(chatQuote().total)+'.'
    :'Subtotal dos itens: '+money(subtotalCents/100)+'. A modalidade e o frete ainda não foram definidos.';
}
function replaceCustomerOrderAmount(reply){
  if(typeof reply!=='string')return reply;
  return reply.replace(/(?:Subtotal dos itens(?:, sem entrega)?|Total atual(?: com entrega)?): R\$ [\d.,]+\./,customerOrderAmountLine());
}
function total(){return chatQuote().total;}
function refreshChat(){if(tab==='Atendimento'||tab==='Pedidos'&&document.querySelector('#boardChat'))chatView();if(typeof updateBoardChatAttention==='function')updateBoardChatAttention()}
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
    aliases:p.aliases??(knownAliases[p.id]?.[0]===p.name?knownAliases[p.id].slice(1):[])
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
function missingPaymentDetails(){return channel!=='Balcão'&&(!payment||channel==='Delivery'&&payment==='Cartão');}
function fingerprint(items=validateLocalCart(basket),quote=chatQuote(items,true)){
  return JSON.stringify([items,channel,address,cep,deliveryNotes,payment,attachedReturnCoupon,quote]);
}
let checkedDeliveryArea=null;
let storePoint={lat:-22.753889,lng:-47.339191};
let leafletPromise;
let activeDeliveryMap;
try{
  const saved=JSON.parse(localStorage.getItem('gerencia-freight-origin-v1'));
  if(validDeliveryPoint(saved))storePoint=saved;
}catch{}

function validDeliveryPoint(point){
  return Number.isFinite(point?.lat)&&Math.abs(point.lat)<=90&&
    Number.isFinite(point?.lng)&&Math.abs(point.lng)<=180;
}
function deliveryKey(address,cep){
  return JSON.stringify([address.trim().toLocaleLowerCase('pt-BR'),formatCep(cep)]);
}
function deliveryAreaResult(address,cep){
  return checkedDeliveryArea?.key===deliveryKey(address,cep)?checkedDeliveryArea.result:null;
}
let deliveryLookup=null;
const deliveryText=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function streetKey(s){
  return deliveryText(String(s||'').replace(/\s+-\s+(?:de |até |do |lado |a partir ).*$/i,'')).replace(/^av /,'avenida ').replace(/^r /,'rua ');
}
function postalRangeOk(row,n){
  const detail=deliveryText(row.complemento);
  if(/\bimpar\b/.test(detail)&&n%2===0||/\bpar\b/.test(detail)&&n%2!==0)return false;
  const start=detail.match(/\b(?:de|do|partir de) (\d+)/);
  const end=detail.match(/\b(?:a|ate) (\d+)/);
  return (!start||n>=Number(start[1]))&&(!end||n<=Number(end[1]));
}
async function postalMismatch(raw,postal,code){
  const match=raw.trim().match(/^(.+?)(?:,\s*|\s+)(?:(?:n[º°.]?|número|numero)\s*)?(\d{1,6})[a-z]?(?:\s*[,;-]|\s*$)/i);
  if(!match||!postal.localidade||!postal.uf||!postal.logradouro)return {status:'address_not_found'};
  const street=streetKey(match[1]),number=Number(match[2]);
  const conflict={status:'postal_mismatch',code,actual:[postal.logradouro,postal.bairro,postal.localidade].filter(Boolean).join(', '),raw};
  try{
    const path=[postal.uf,postal.localidade,street].map(encodeURIComponent).join('/');
    const res=await fetch('https://viacep.com.br/ws/'+path+'/json/',{signal:AbortSignal.timeout(6500)});
    if(!res.ok)return conflict;
    const rows=await res.json();
    const candidates=rows.filter(r=>streetKey(r.logradouro)===street&&r.uf===postal.uf&&deliveryText(r.localidade)===deliveryText(postal.localidade)&&postalRangeOk(r,number)&&validCep(r.cep?.replace(/\D/g,'')));
    if(candidates.length===1){
      const row=candidates[0],suggestion=row.cep.replace(/\D/g,'');
      if(suggestion!==code)Object.assign(conflict,{suggestion,label:[row.logradouro,match[2],row.bairro,row.localidade].filter(Boolean).join(', ')});
    }
  }catch{}
  return conflict;
}
function explainPostalConflict(result,key){
  const text='O CEP '+formatCep(result.code)+' corresponde a '+result.actual+'. ';
  say('IA Prensa',text+(result.suggestion?'Você quis dizer '+result.label+', CEP '+formatCep(result.suggestion)+'?':'Pode conferir o CEP do endereço de entrega?'),'postal');
  chat.at(-1).postal={...result,key};
}
async function confirmPostal(last,text){
  const {suggestion,key,raw}=last.postal;
  if(!key)return answerCoverage(raw.replace(/\b\d{5}-?\d{3}\b/g,'')+', CEP '+formatCep(suggestion),null);
  if(key!==deliveryKey(address,cep)||channel!=='Delivery'||pending)return;
  say('Cliente',text);cep=suggestion;clearReview();refreshChat();
  return validateChatDelivery();
}
async function useCheckoutPin(pin,t){
  const key=deliveryKey(address,cep),epoch=++aiEpoch,origin=storePoint;
  say('Cliente',t);aiBusy=true;refreshChat();
  try{
    const result=await pointCoverage(pin);
    if(epoch!==aiEpoch||key!==deliveryKey(address,cep)||origin!==storePoint)return;
    checkedDeliveryArea={key,result:{...result,point:pin}};
    aiBusy=false;
    return await validateChatDelivery();
  }catch{if(epoch===aiEpoch)say('IA Prensa','Não consegui calcular a distância. Pode enviar a localização novamente?','checkoutPin')}
  finally{if(epoch===aiEpoch){aiBusy=false;refreshChat()}}
}
async function fetchDeliveryArea(orderAddress,orderCep,inquiry=false,knownPostal=null){
  if(!storePoint)return {status:'store_pin_required'};
  const origin=storePoint;
  const key=deliveryKey(orderAddress,orderCep);
  if(!inquiry&&deliveryLookup?.key===key&&deliveryLookup.origin===origin)return deliveryLookup.promise;
  const promise=(async()=>{
    try{
      const cep=orderCep.replace(/\D/g,'');
      if(!validCep(cep))return {status:'address_not_found'};
      const postal=knownPostal||await coveragePostal(cep);
      const street=streetKey(postal.logradouro);
      const entered=streetKey(orderAddress.replace(/\b(?:número|numero|n[º°])\s*/gi,' '));
      const number=entered.startsWith(street+' ')?entered.slice(street.length).trim().match(/^\d+[a-z]?\b/)?.[0]:null;
      if(!street||!postal.localidade)return {status:'address_not_found'};
      if(!number||!postalRangeOk(postal,parseInt(number,10)))return postalMismatch(orderAddress,postal,cep);
      const params=new URLSearchParams({q:[postal.logradouro+' '+number,postal.localidade,postal.uf,'Brasil'].join(', '),limit:'15',lat:String(origin.lat),lon:String(origin.lng)});
      const response=await fetch('https://photon.komoot.io/api/?'+params,{signal:AbortSignal.timeout(8500)});
      if(!response.ok)throw Error('Geocoder');
      const {deliveryDistanceKm,DELIVERY_LIMIT_KM}=await loadCoverageMath();
      const data=await response.json();
      const matches=(data.features??[]).filter(({properties:p})=>p?.countrycode?.toUpperCase()==='BR'&&
        deliveryText(p.city).replace(/ /g,"")===deliveryText(postal.localidade).replace(/ /g,"")&&streetKey(p.street??p.name)===street);
      const exact=matches.filter(({properties:p})=>deliveryText(p.housenumber)===number&&
        (!p.postcode||p.postcode.replace(/\D/g,'')===cep));
      let result={status:'address_not_found'};
      if(exact.length===1){
        const [lng,lat]=exact[0].geometry.coordinates;
        const point={lat,lng};
        if(validDeliveryPoint(point)){
          const distanceKm=deliveryDistanceKm(origin,point);
          result={status:distanceKm<=DELIVERY_LIMIT_KM?'inside':'outside',distanceKm,point};
        }
      }else if(exact.length===0){
        const segments=matches.filter(({properties:p})=>p.type==='street');
        const sameCep=segments.filter(({properties:p})=>p.postcode?.replace(/\D/g,'')===cep);
        const district=deliveryText(postal.bairro);
        const candidates=sameCep.length?sameCep:segments.filter(({properties:p})=>district&&[p.district,p.locality].some(value=>deliveryText(value)===district));
        const ranges=candidates.map(({properties:p})=>{
          if(!Array.isArray(p.extent)||p.extent.length!==4)return null;
          const [west,south,east,north]=p.extent;
          const center={lat:(south+north)/2,lng:(west+east)/2};
          const corner={lat:north,lng:east};
          if(!validDeliveryPoint(center)||!validDeliveryPoint(corner))return null;
          const distance=deliveryDistanceKm(origin,center);
          const uncertainty=deliveryDistanceKm(center,corner);
          return [Math.max(0,distance-uncertainty),distance+uncertainty];
        });
        if(ranges.length&&ranges.every(Boolean)){
          const min=Math.min(...ranges.map(range=>range[0]));
          const max=Math.max(...ranges.map(range=>range[1]));
          const band=km=>Math.max(1,Math.ceil(km));
          const price=freightRates[band(max)-1];
          const samePrice=freightRates.slice(band(min)-1,band(max)).every(rate=>rate===price);
          if(min>DELIVERY_LIMIT_KM)result={status:'outside'};
          else if(max<=DELIVERY_LIMIT_KM&&samePrice)result={status:'inside',distanceKm:max,minDistanceKm:min,estimated:true};
          else result={status:'ambiguous_freight'};
        }
      }
      if(!inquiry&&storePoint===origin)checkedDeliveryArea={key,result};
      return storePoint===origin?result:{status:'maps_unavailable'};
    }catch{return {status:'maps_unavailable'};}
  })();
  if(inquiry)return promise;
  deliveryLookup={key,origin,promise};
  try{return await promise;}
  finally{if(deliveryLookup?.promise===promise)deliveryLookup=null;}
}
function deliveryAreaMessage(result){
  return ({
    outside:'Esse endereço fica fora do raio de entrega de 8 km. O cliente pode retirar no balcão.',
    address_not_found:'Não localizamos esse endereço com precisão. Confira CEP, rua e número.',
    ambiguous_freight:'O endereço pode cair em faixas diferentes. Confira CEP, rua e número.',
    store_pin_required:'Configure o ponto da loja na aba Frete para calcular o frete.'
  })[result?.status]||'A consulta de localização está indisponível. Tente novamente.';
}
function loadDeliveryMap(){
  if(window.L)return Promise.resolve(window.L);
  if(!leafletPromise){
    const base='https://unpkg.com/leaflet@1.9.4/dist/';
    const css=document.createElement('link');
    css.rel='stylesheet';
    css.href=base+'leaflet.css';
    const script=document.createElement('script');
    script.src=base+'leaflet.js';
    script.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
    css.integrity='sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
    css.crossOrigin=script.crossOrigin='anonymous';
    const loaded=element=>new Promise((resolve,reject)=>{
      element.onload=resolve;
      element.onerror=reject;
      document.head.append(element);
    });
    leafletPromise=Promise.all([loaded(css),loaded(script)]).then(()=>window.L).catch(error=>{
      leafletPromise=null;
      css.remove();
      script.remove();
      throw error;
    });
  }
  return leafletPromise;
}
async function openDeliveryMap({title,point,points=[],onSave}){
  activeDeliveryMap?.close();
  const dialog=document.createElement('dialog');
  activeDeliveryMap=dialog;
  dialog.style.width='min(760px, 94vw)';
  dialog.innerHTML='<h2>'+esc(title)+'</h2><p role="status">Carregando mapa…</p><div style="height:min(55vh, 450px)"></div><button type="button">Fechar</button>';
  const status=dialog.querySelector('p');
  dialog.querySelector('button').onclick=()=>dialog.close();
  let map;
  dialog.addEventListener('close',()=>{
    map?.remove();
    dialog.remove();
    if(activeDeliveryMap===dialog)activeDeliveryMap=null;
  });
  document.body.append(dialog);
  dialog.showModal();
  try{
    const L=await loadDeliveryMap();
    if(!dialog.open)return;
    const center=point??storePoint??{lat:-22.74,lng:-47.33};
    map=L.map(dialog.querySelector('div')).setView(center,point?16:storePoint?12:13);
    const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    tiles.on('tileerror',()=>{status.textContent='Parte do mapa está indisponível. Aguarde os detalhes antes de marcar.';});
    if(storePoint){
      L.circle(storePoint,{radius:8000,weight:2,fillOpacity:0.06}).addTo(map);
      L.circleMarker(storePoint,{radius:7}).addTo(map).bindTooltip('Prensa Americana');
    }
    for(const order of points){
      L.circleMarker(order.deliveryPoint,{radius:7,color:'#b45309'}).addTo(map).bindTooltip('Pedido #'+Number(order.id));
    }
    status.textContent=onSave?'Amplie o mapa e toque no local exato.':'Os marcadores mostram os pontos registrados nos pedidos.';
    if(!onSave)return;
    let selection=point;
    let marker=selection?L.circleMarker(selection,{color:'#b45309'}).addTo(map):null;
    const savePoint=document.createElement('button');
    savePoint.type='button';
    savePoint.className='primary';
    savePoint.textContent='Salvar ponto';
    savePoint.disabled=!selection;
    dialog.append(savePoint);
    map.on('click',event=>{
      const wrapped=map.wrapLatLng(event.latlng);
      selection={lat:wrapped.lat,lng:wrapped.lng};
      if(marker)marker.setLatLng(selection);
      else marker=L.circleMarker(selection,{color:'#b45309'}).addTo(map);
      savePoint.disabled=false;
    });
    savePoint.onclick=async()=>{
      savePoint.disabled=true;
      try{
        await onSave(selection);
        dialog.close();
      }catch{
        status.textContent='Não foi possível salvar o ponto. Tente novamente.';
        savePoint.disabled=false;
      }
    };
  }catch{
    status.textContent='Não foi possível carregar o mapa. Tente novamente.';
  }
}
function pickStorePoint(){
  return openDeliveryMap({title:'Marcar ponto da loja',point:storePoint,onSave(point){
    localStorage.setItem('gerencia-freight-origin-v1',JSON.stringify(point));
    storePoint=point;
    checkedDeliveryArea=null;
    render();
  }});
}
function showDeliveryMap(id){
  const located=orders.filter(order=>order.channel==='Delivery'&&validDeliveryPoint(order.deliveryPoint)&&(id===undefined?order.stage<5:order.id===id));
  return openDeliveryMap({title:id===undefined?'Mapa de entregas':'Entrega #'+id,point:id===undefined?null:located[0]?.deliveryPoint,points:located});
}
async function validateChatDelivery(){
  const key=deliveryKey(address,cep);
  const epoch=aiEpoch;
  const result=deliveryAreaResult(address,cep)??await fetchDeliveryArea(address,cep);
  if(epoch!==aiEpoch||channel!=='Delivery'||deliveryKey(address,cep)!==key||confirmedChatOrderId!==null||pending)return;
  if(result.status==='inside'){
    if(missingPaymentDetails()){
      const freight=deliveryFreight(address,cep);
      if(freight===null){
        say('IA Prensa','O endereço está dentro da área de entrega, mas essa faixa de frete ainda não tem valor cadastrado. A equipe precisa confirmar o total antes de fechar o pedido.');
        window.whatsappAttention?.('O endereço foi validado, mas não há valor de frete cadastrado para essa faixa. Confirme o total antes de fechar o pedido.');
        refreshChat();return;
      }
      const quote=chatQuote(),fee=paymentFeeCents(channel,payment);
      const amount='Endereço validado. O frete é '+money(freight/100)+' e o total atual com entrega é '+money(quote.total)+(fee?' (inclui '+money(fee/100)+' da maquininha)':'')+'. ';
      const nextPayment=payment==='Cartão'
        ?'Na entrega, você prefere crédito ou débito? O pagamento na maquininha acrescenta R$ 2,00.'
        :'Qual será a forma de pagamento? Recomendamos pagamento online via PagBank. Também aceitamos Pix, dinheiro, crédito ou débito na entrega.';
      say('IA Prensa',amount+nextPayment);
      refreshChat();return;
    }
    return chatReview();
  }
  if(result.status==='outside'){inviteToStore();refreshChat();return;}
  if(result.status==='postal_mismatch'){explainPostalConflict(result,key);refreshChat();return;}
  const message='Recebi seu endereço, mas ainda não consegui confirmar o valor do frete. A equipe vai validar isso antes de fechar o pedido.';
  say('IA Prensa',message);
  window.whatsappAttention?.('O endereço foi recebido, mas o frete ainda precisa ser confirmado antes de fechar o pedido.');
  refreshChat();
}
function chatReview(){
  if(aiBusy||confirmedChatOrderId!==null)return;
  if(!storeIsOpen()){alert('A loja está fechada para novos pedidos.');return;}
  if(question){alert('Esclareça a dúvida do cliente antes de finalizar.');return;}
  if(channel==='Balcão')payment='Na loja';
  if(!basket.length||!channel||missingDeliveryDetails()||missingPaymentDetails()){alert('Complete os itens, a modalidade, o endereço com CEP na entrega e a forma de pagamento.');return;}
  if(channel==='Delivery'&&deliveryAreaResult(address,cep)?.status!=='inside'){
    return validateChatDelivery();
  }
  if(channel==='Delivery'&&deliveryFreight(address,cep)===null){
    const message='A faixa de distância desse endereço está sem valor na tabela de frete.';
    if(chat.at(-1)?.t!==message)say('Sistema',message);
    window.whatsappAttention?.('O frete desse endereço não tem valor configurado. Confirme o total com o cliente.');
    refreshChat();return;
  }
  if(payment==='Online'&&!(aiStatus?.authenticated&&aiStatus.pagBank?.available&&aiToken)){
    say('Sistema','O pagamento on-line depende da configuração de teste do PagBank.');
    window.whatsappAttention?.('O cliente escolheu pagamento online, mas o PagBank não está disponível. Ajude a escolher como continuar.');
    refreshChat();return;
  }
  let quote;
  try{basket=validateLocalCart(basket);quote=chatQuote(basket,true);pendingFingerprint=fingerprint(basket,quote);}catch(e){say('Sistema','Não foi possível validar o pedido: '+e.message);window.whatsappAttention?.('Não foi possível validar o pedido para continuar. Ajude o cliente a revisar os dados.');refreshChat();return;}
  checkout=true;pending=true;pendingCancel=false;pendingReviewId=crypto.randomUUID();
  const itemLabels=basket.map(item=>item.quantity+'× '+item.name+item.adds.map(add=>' + '+add.name).join('')+item.removes.map(remove=>' SEM '+remove).join(''));
  const labelWidth=Math.max(18,...itemLabels.map(label=>label.length))+2;
  const itemLines=itemLabels.map((label,index)=>label.padEnd(labelWidth,' ')+money(basket[index].cents/100)).join('\n');
  const fee=paymentFeeCents(channel,payment);
  const paymentDetail=fee?'\n💳 Taxa da maquininha: '+money(fee/100):channel==='Delivery'&&payment==='Dinheiro'?'\n💵 Sem taxa de retorno para pagamento em dinheiro':'';
  const deliverySummary=channel==='Delivery'
    ?'\n\n📍 *Endereço de entrega*\n'+address+'\nCEP: '+formatCep(cep)+'\n🚚 Frete: '+money(quote.freightCents/100)+(deliveryNotes?'\n📝 Observação para o motoboy: '+deliveryNotes:'')
    :'\n\n📦 *Retirada no balcão*';
  const couponSummary=quote.discountCents?'\n🎟️ Cupom '+attachedReturnCoupon+': −'+money(quote.discountCents/100):'';
  const text='🧾 *RESUMO DO PEDIDO*\n\n```\n'+itemLines+'\n```'+deliverySummary+couponSummary+'\n\n💳 *Pagamento:* '+(channel==='Balcão'?'Escolhido na loja ao retirar':paymentLabel(channel,payment))+paymentDetail+'\n\n💰 *TOTAL: '+money(quote.total)+'*'+(typeof orderWindowLabel==='function'&&orderWindowLabel(channel)?'\n⏱️ Prazo estimado: '+orderWindowLabel(channel):'')+'\n\nApós a confirmação, apenas bebidas podem ser alteradas.';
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

function persistConfirmedOrder({basket,channel,address,cep,deliveryNotes,payment,customer,phone,simContact,point,attachedReturnCoupon,pendingReviewId,quote,coupon}){
  const id=Math.max(0,...orders.map(o=>o.id))+1;
  const orderPayment=channel==='Balcão'?'Na loja':payment;
  const online=channel==='Delivery'&&orderPayment==='Online';
  const createdAt=Date.now(),order={id,channel,...(simContact&&!phone?{simContact}:{}),stage:autoAcceptEnabled()&&!online?2:1,createdAt,deadline:createdAt+orderEtaMinutes(channel)*60000,items:confirmedItems(basket),total:quote.total,customer,...(phone?{customerPhone:phone}:{}),address:channel==='Delivery'?address:'',cep:channel==='Delivery'?formatCep(cep):'',...(channel==='Delivery'&&deliveryNotes?{deliveryNotes}:{}),deliveryPoint:channel==='Delivery'?point:undefined,payment:orderPayment,paymentFeeCents:paymentFeeCents(channel,orderPayment),freightCents:quote.freightCents};
  if(online)Object.assign(order,{onlinePaymentId:pendingReviewId,onlineStatus:'creating'});
  if(coupon){order.couponCode=attachedReturnCoupon;order[coupon.kind==='birthday'?'productDiscountCents':'freightDiscountCents']=quote.discountCents;coupon.redeemedOrderId=id;}
  if(order.stage===2)recordOrderUpdate(order,'preparing');
  orders.push(order);
  try{localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));}
  catch{
    orders.pop();
    if(coupon)delete coupon.redeemedOrderId;
    throw Error('Não foi possível salvar o pedido. Tente confirmar novamente.');
  }
  return order;
}
function finishChatOrder(phoneOverride,siteOrder=false){
  if(confirmedChatOrderId!==null || !pending)return;
  if(!storeIsOpen()){clearReview();say('Resposta automática',storeSettings.message);refreshChat();return;}
  if(channel==='Delivery'&&(deliveryAreaResult(address,cep)?.status!=='inside'||deliveryFreight(address,cep)===null)){
    clearReview();return chatReview();
  }
  let quote,coupon;
  try{
    if(attachedReturnCoupon)orders=persistedOrderList();
    const items=validateLocalCart(basket);
    quote=chatQuote(items,true);
    const current=fingerprint(items,quote);
    if(current!==pendingFingerprint||!pending||question||!basket.length||!channel||missingDeliveryDetails()||missingPaymentDetails()){clearReview();say('Sistema','O pedido mudou. Confira o novo resumo antes de confirmar.');chatReview();return;}
    if(attachedReturnCoupon)coupon=findReturnCoupon(attachedReturnCoupon,chatCustomerIdentity());
    basket=items;
  }catch(e){clearReview();say('Sistema',e.message);refreshChat();return;}
  let order;
  try{
    order=persistConfirmedOrder({basket,channel,address,cep,deliveryNotes,payment,customer,phone:normalizeCustomerPhone(phoneOverride)||chatCustomerPhone(),simContact:typeof simulationKey==='function'?simulationKey():'',point:deliveryAreaResult(address,cep)?.point,attachedReturnCoupon,pendingReviewId,quote,coupon});
  }catch(error){say('Sistema',error.message);window.whatsappAttention?.('O pedido não pôde ser finalizado por um erro ao salvar. Confira a conversa antes de pedir uma nova tentativa.');refreshChat();return}
  const {id}=order,online=order.payment==='Online';
  confirmedChatOrderId=id;
  queuePrint(order);
  say(human?'Atendente':'IA Prensa',online?'Pedido #'+id+' recebido. Para concluir, pague pelo link seguro do PagBank. O pedido só seguirá para a produção após a aprovação.':'Pedido #'+id+' confirmado! '+(order.stage===2?(siteOrder?'Já está em preparo.':'Enviado à produção.'):'Aguardando aceite da equipe.'));
  basket=[];clearReview();checkout=false;question='';channel='';address='';cep='';deliveryNotes='';payment='';attachedReturnCoupon='';declinedOffers=[];
  if(tab==='Pedidos'&&typeof boardView==='function')boardView();else refreshChat();
  if(online)return updateOnlinePayment(id,true,true);
}
const archivedUpdatesKey='gerencia-archived-chat-updates-v1';
const archivedUpdates=new Set();
// The conversation starts empty on reload. Keep prior order events in the
// Kanban, without marking them read in other tabs that are still in use.
const updatesBeforeOpen=new Set();
for(const order of (typeof orders!=='undefined'&&Array.isArray(orders)?orders:[])){
  for(const event of order.customerUpdates||[]){
    updatesBeforeOpen.add(chatUpdateKey({...event,orderId:order.id}));
  }
}
function readArchivedUpdates(){
  try{
    const saved=JSON.parse(localStorage.getItem(archivedUpdatesKey)||'[]');
    if(Array.isArray(saved))for(const id of saved)archivedUpdates.add(id);
  }catch{}
}
if(typeof window!=='undefined'&&window.addEventListener){
  window.addEventListener('storage',event=>{
    if(event.key===archivedUpdatesKey){readArchivedUpdates();refreshChat()}
  });
}
function chatUpdateKey(update){
  return JSON.stringify([update.orderId,update.event,update.at,update.couponCode]);
}
function resetChat(){
  if(aiBusy||(typeof voiceBusy==='function'&&voiceBusy())||!confirm('Iniciar nova conversa de teste? O rascunho atual será descartado.'))return;
  if(typeof closeSite==='function')closeSite(chat);
  const identity=chatCustomerIdentity();
  // A second tab may have advanced orders without refreshing this tab's Kanban.
  const previous=[...simulatedCustomerUpdates(identity,orders,true),...simulatedCustomerUpdates(identity,persistedOrderList(),true)];
  if(previous.length){
    for(const update of previous)archivedUpdates.add(chatUpdateKey(update));
    try{localStorage.setItem(archivedUpdatesKey,JSON.stringify([...archivedUpdates]))}
    catch{alert('Os avisos antigos podem reaparecer ao recarregar a página.')}
  }
  manualCategory='';manualSearch='';manualSelection=null;
  const input=document.querySelector('#chatText');
  if(input)input.value='';
  if(typeof boardChatDraft!=='undefined')boardChatDraft='';
  if(typeof boardCartOpen!=='undefined')boardCartOpen=false;
  contactSessions.delete(contactIndex);
  aiEpoch++;
  chat=[];basket=[];human=false;address='';cep='';deliveryNotes='';payment='';channel='';checkout=false;question='';confirmedChatOrderId=null;attachedReturnCoupon='';declinedOffers=[];clearReview();aiError='';refreshChat();
}
function toggleHuman(){
  if(typeof cancelVoice==='function'&&voiceBusy())cancelVoice();
  aiEpoch++;aiBusy=false;human=!human;clearReview();
  say('Sistema',human?'Atendimento humano assumido. A IA foi pausada.':'Atendimento devolvido à IA.');
  refreshChat();
}
function humanReply(){
  if(!human)return;
  const e=document.querySelector('#chatText'),t=e?.value.trim();if(!t)return;
  e.value='';say('Atendente',t);refreshChat();
  if(t.startsWith('Cardápio do Prensa Americana\n')&&typeof offerSite==='function')return offerSite();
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
    if(token&&s.authenticated){aiToken=token;aiError='';try{localStorage.setItem('gerencia-ai-access-token',token);}catch{}if(typeof processLoyalty==='function')processReturnCoupons();if(typeof refreshVoiceUsage==='function')refreshVoiceUsage();}
    else if(token){aiToken='';try{if(localStorage.getItem('gerencia-ai-access-token')===token)localStorage.removeItem('gerencia-ai-access-token');}catch{}aiError=s.available?'Chave de acesso incorreta.':'IA ainda não configurada na Cloudflare.';}
  }catch{aiStatus={available:false};aiError='O serviço de IA ainda não está publicado ou está indisponível.';}
  finally{aiStatusBusy=false;refreshChat();}
}
function connectAi(){const e=document.querySelector('#aiAccessToken');const token=e?.value.trim();if(!token||token.length<20){alert('Informe a chave de acesso configurada na Cloudflare.');return;}checkAi(token);}
function aiPanel(){
  const active=aiStatus?.authenticated&&aiStatus?.available&&aiToken;
  if(active)return '<div class="ai-state ai-online"><b>● Workers AI conectada</b><small>'+esc(aiStatus.model)+' · cota do plano Cloudflare</small>'+(typeof voiceUsageLabel==='function'?voiceUsageLabel():'')+'</div>';
  const waiting=aiStatus===null||aiStatusBusy;
  return '<div class="ai-state"><b>'+(waiting?'Verificando conexão…':aiStatus?.available?'IA disponível · acesso protegido':'IA ainda não ativada')+'</b><small>'+(aiStatus?.available?'Insira a chave de acesso do robozeenho.':'O Worker precisa estar publicado com a ligação AI e a chave secreta.')+'</small>'+(aiError?'<small style="color:#b91c1c">'+esc(aiError)+'</small>':'')+(aiStatus?.available?'<input type="password" id="aiAccessToken" placeholder="Chave de acesso" autocomplete="current-password" value="'+esc(aiToken)+'"><small>A chave de teste fica lembrada neste navegador.</small><button onclick="connectAi()" '+(waiting?'disabled':'')+'>Conectar IA</button>':'')+'<button onclick="checkAi()" '+(waiting?'disabled':'')+'>Verificar conexão</button></div>';
}
function deliveryInquiry(t){
  const n=deliveryText(t);
  if(/\b(entrega (no|na|em) (cartao|pix|dinheiro|credito|debito)|quero (um|uma|dois|duas|\d+)|me ve|pedido saiu)\b/.test(n))return false;
  if(/\b(meu pedido|ja saiu|demora|tempo de entrega|prazo de entrega|quanto tempo|atrasou|nao chegou)\b/.test(n))return false;
  return /^(?:(?:oi|ola|boa noite|boa tarde|bom dia) )?(?:(?:vcs|voces|vc|voce) )?(?:entrega|entregam|faz delivery|tem delivery|qual o frete|qual a taxa|frete)$/.test(n)&&n!=='entrega'||/\b(delivery (em|pra|para|no|na)|entregam|entrega(m)? (ai|aqui|em|na|no|pro|pra|para|ate|nesse|nessa)|faz(em)? (a |as )?(entregas?|delivery)|tem (entrega|delivery)|atende(m)? (aqui|em|na|no|o bairro|a regiao)|area de (entrega|atendimento)|raio de entrega|taxa de entrega|valor d[ao] (entrega|frete)|quanto (fica|custa|e|da|sai|voces cobram|cobram) (a |o |de |pra |para )?(entrega|entregar|frete|delivery)|frete (pra|para|pro|em)|entregaria(m)?)\b/.test(n)||
    (/\b(frete|delivery|entrega)\b/.test(n)&&/\?$/.test(t)&&n.split(' ').length<=3);
}
function deliveryPin(t){
  const m=t.match(/(?:^|geo:|[?&](?:q|query|ll|destination)=|!3d|localiza[çc][ãa]o:\s*)(-?\d{1,2}\.\d+)(?:\s*[,;]\s*|%2C|!4d)(-?\d{1,3}\.\d+)/i);
  if(!m)return null;
  const p={lat:Number(m[1]),lng:Number(m[2])};
  return validDeliveryPoint(p)?p:null;
}
function splitOrderOffers(reply){
  const text=String(reply||'');
  const pattern=/(?:quer batata frita como acompanhamento\?|quer alguma bebida\?(?:\s*se sim,\s*me diga qual e quantas unidades\.?)?|(?:deseja|(?:você\s+)?gostaria de) adicionar(?: (?:uma|alguma))? bebidas? ao pedido\??(?:\s*se sim[^\n.!?]*(?:[.!?]|$))?|(?:quer [^.!?\n]{1,100} como sobremesa|(?:(?:quer|deseja)(?: (?:uma|alguma))? sobremesas?|(?:você\s+)?gostaria de(?: (?:uma|alguma))? sobremesas?|(?:quer|deseja|(?:você\s+)?gostaria de) adicionar(?: (?:uma|alguma))? sobremesas?(?: ao pedido)?))\?)/gi;
  const parts=[];let cursor=0,match;
  while((match=pattern.exec(text))){
    const before=text.slice(cursor,match.index).trim();
    if(before)parts.push(before);
    const offer=deliveryText(match[0]);
    if(/\b(?:bebida|bebidas)\b/.test(offer))parts.push('Deseja adicionar bebida ao pedido?');
    else if(/\b(?:sobremesa|sobremesas|doce|doces)\b/.test(offer))parts.push('Deseja adicionar sobremesa ao pedido?');
    else parts.push(match[0].trim());
    cursor=pattern.lastIndex;
  }
  const after=text.slice(cursor).trim();
  if(after)parts.push(after);
  return parts.length?parts:[text];
}

function isDessertOffer(text){
  const normalized=deliveryText(text||'');
  return /\b(?:(?:quer|deseja)(?: (?:uma|alguma))? sobremesas?|(?:voce )?gostaria de(?: (?:uma|alguma))? sobremesas?|(?:quer|deseja|(?:voce )?gostaria de) adicionar(?: (?:uma|alguma))? sobremesas?(?: ao pedido)?)\b/.test(normalized)||/\bquer\b[^.!?\n]{1,100}\bcomo sobremesa\b/.test(normalized);
}

function chatQuestionActions(message,last){
  if(!last||human||aiBusy||message.w!=='IA Prensa')return '';
  const text=deliveryText(message.t||'');
  if(Array.isArray(message.accompanimentChoices)&&message.accompanimentChoices.length){
    return '<div class="chat-choice-actions" role="group" aria-label="Escolha o acompanhamento">'+message.accompanimentChoices.map(item=>'<button type="button" class="pickup-route" onclick="addChatAccompaniment('+Number(item.id)+')">'+esc(item.name)+' · '+money(item.priceCents/100)+'</button>').join('')+'</div>';
  }
  if(/\b(?:quer alguma bebida|(?:deseja|(?:voce )?gostaria de) adicionar(?: (?:uma|alguma))? bebidas? ao pedido)\b/.test(text)){
    return '<div class="chat-choice-actions" role="group" aria-label="Deseja adicionar bebida ao pedido?"><button type="button" class="pickup-route" onclick="chatSend(\'Sim\')">Sim</button><button type="button" class="pickup-route" onclick="chatSend(\'Não\')">Não</button></div>';
  }
  if(isDessertOffer(text)){
    return '<div class="chat-choice-actions" role="group" aria-label="Deseja adicionar sobremesa ao pedido?"><button type="button" class="pickup-route" onclick="chatSend(\'Sim\')">Sim</button><button type="button" class="pickup-route" onclick="chatSend(\'Não\')">Não</button></div>';
  }
  if(/quer batata frita como acompanhamento/.test(text)){
    return '<div class="chat-choice-actions" role="group" aria-label="Deseja batata frita como acompanhamento?"><button type="button" class="pickup-route" onclick="chatSend(\'Sim\')">Sim</button><button type="button" class="pickup-route" onclick="chatSend(\'Não\')">Não</button></div>';
  }
  if(/\b(entrega|delivery)\b/.test(text)&&/\b(retirada|retirar|balcao)\b/.test(text)&&/[?¿]/.test(message.t||'')){
    return '<div class="chat-choice-actions" role="group" aria-label="Escolha como receber o pedido"><button type="button" class="pickup-route" onclick="chatSend(\'Entrega\')">Entrega</button><button type="button" class="pickup-route" onclick="chatSend(\'Retirada no balcão\')">Retirada</button></div>';
  }
  if(/\b(pagamento|forma de pagar|forma de pagamento)\b/.test(text)&&/\b(pix|dinheiro|credito|debito|online|cartao)\b/.test(text)&&/[?¿]/.test(message.t||'')){
    const onlineReady=Boolean(aiStatus?.authenticated&&aiStatus.pagBank?.available&&aiToken);
    return '<div class="chat-choice-actions" role="group" aria-label="Escolha a forma de pagamento">'+
      (onlineReady?'<button type="button" class="pickup-route recommended-payment" onclick="chatSend(\'Online\')">Pagamento online · recomendado</button>':'')+
      '<button type="button" class="pickup-route" onclick="chatSend(\'Pix\')">Pix</button><button type="button" class="pickup-route" onclick="chatSend(\'Dinheiro\')">Dinheiro</button><button type="button" class="pickup-route" onclick="chatSend(\'Débito\')">Maquininha débito</button><button type="button" class="pickup-route" onclick="chatSend(\'Crédito\')">Maquininha crédito</button></div>';
  }
  if(/\b(cardapio|menu)\b/.test(text)&&/\b(posso mostrar|mostrar|quer ver|quer conhecer|nosso cardapio|menu digital)\b/.test(text)){
    return '<button type="button" class="pickup-route" onclick="showMenuAndOpen()">Ver cardápio</button>';
  }
  return '';
}
function addChatAccompaniment(productId){
  const product=activeCatalog().find(item=>item.id===Number(productId));
  if(!product||aiBusy||human)return;
  try{
    basket=appendManualItem(basket,{productId:product.id,quantity:1,adds:[],removes:[]});
    clearReview();
    say('Cliente',product.name);
    say('IA Prensa','Adicionei '+product.name+' ao pedido.');
    say('IA Prensa','Deseja adicionar bebida ao pedido?');
    refreshChat();
  }catch(error){say('Sistema',error.message);refreshChat();}
}
function showMenuAndOpen(){
  if(aiBusy||human||!storeIsOpen())return;
  const products=activeCatalog();
  if(!products.length){say('IA Prensa','O cardápio está indisponível no momento.');refreshChat();return;}
  say('IA Prensa',prensaMenuText(products));
  refreshChat();
  return offerSite(true);
}
function inquiryCard(message,last){
  if(message.card==='visit')return '<a class="pickup-route" href="/api/rota" target="_blank" rel="noopener noreferrer">Como chegar lá</a>';
  if(!last||human||aiBusy)return '';
  if(message.card==='postal'&&message.postal?.suggestion)return '<button type="button" onclick="chatSend(&quot;Confirmar CEP&quot;)">Confirmar CEP '+formatCep(message.postal.suggestion)+'</button>';
  if(!['coverage','checkoutPin'].includes(message.card))return '';
  return '<button type="button" onclick="chooseDeliveryPin()">Enviar localização pelo mapa</button>';
}
function chooseDeliveryPin(){
  const session=chat;
  return openDeliveryMap({title:'Marque onde quer receber seu pedido',onSave:point=>{
    if(session===chat&&!aiBusy&&!human)return chatSend(point.lat.toFixed(7)+','+point.lng.toFixed(7));
  }});
}
function inviteToStore(){
  say('IA Prensa','Esse endereço fica fora da nossa área de atendimento. Que tal vir nos visitar? ❤️ Você pode comer aqui no Prensa ou retirar seu pedido no balcão.\n📍 '+storeAddress,'visit');
}
function loadCoverageMath(){return import('./delivery-area.mjs')}
async function pointCoverage(point){
  const {deliveryDistanceKm,DELIVERY_LIMIT_KM}=await loadCoverageMath();
  const distanceKm=deliveryDistanceKm(storePoint,point);
  return {status:distanceKm<=DELIVERY_LIMIT_KM?'inside':'outside',distanceKm};
}
async function coveragePostal(code){
  const res=await fetch('https://viacep.com.br/ws/'+code+'/json/',{signal:AbortSignal.timeout(7000)});
  if(!res.ok)throw Error('CEP');
  return res.json();
}
async function addressCoverage(raw,code){
  const street=raw.match(/\b(?:rua|r\.|av\.?|avenida|alameda|travessa|estrada|rodovia|praça)\s+.+/i)?.[0];
  const clean=(street||raw).replace(/\bcep\b/ig,'').replace(/\b\d{5}-?\d{3}\b/g,'').replace(/\b(?:número|numero|nº|n°)\s*/ig,' ').trim();
  if(code){
    let entered=clean;
    if(!street){
      const number=clean.match(/^\D*?(\d{1,6}[a-z]?)\b/i)?.[1];
      if(!number)return null;
      const postal=await coveragePostal(code);
      if(!postal.logradouro)return null;
      return fetchDeliveryArea(postal.logradouro+', '+number,code,true,postal);
    }
    entered=entered.replace(/^r\. /i,'Rua ').replace(/^av\.? /i,'Avenida ');
    return fetchDeliveryArea(entered,code,true);
  }
  if(!street||!/\d/.test(clean))return null;
  const params=new URLSearchParams({q:clean+', Brasil',limit:'15',lat:String(storePoint.lat),lon:String(storePoint.lng)});
  const res=await fetch('https://photon.komoot.io/api/?'+params,{signal:AbortSignal.timeout(8500)});
  if(!res.ok)throw Error();
  const input=deliveryText(clean.replace(/^r\. /i,'Rua ').replace(/^av\.? /i,'Avenida '));
  const exact=(await res.json()).features.filter(({properties:p})=>p?.countrycode?.toUpperCase()==='BR'&&p.type==='house'&&p.street&&p.city&&p.housenumber&&
    (' '+input+' ').includes(' '+deliveryText(p.city)+' ')&&
    (input+' ').startsWith(deliveryText(p.street+' '+p.housenumber)+' '));
  if(exact.length!==1)return null;
  const [lng,lat]=exact[0].geometry.coordinates;
  return validDeliveryPoint({lat,lng})?pointCoverage({lat,lng}):null;
}
async function answerCoverage(t,pin){
  const previous=chat.at(-1);
  const code=t.match(/\b\d{5}-?\d{3}\b/)?.[0].replace('-','')||(!deliveryInquiry(t)&&previous?.coverageCep)||'';
  const raw=previous?.coverageStreet&&/^(?:cep\s*)?\d{5}-?\d{3}$/i.test(t)?previous.coverageStreet:t;
  const epoch=++aiEpoch;
  say('Cliente',t);aiBusy=true;refreshChat();
  try{
    const result=pin?await pointCoverage(pin):await addressCoverage(raw,code);
    if(epoch!==aiEpoch)return;
    if(result?.status==='postal_mismatch')return explainPostalConflict(result,null);
    if(result?.status==='outside')return inviteToStore();
    if(result?.status==='inside'){
      const rate=freightForResult(result);
      if(rate!=null){
        say('IA Prensa','Sim, entregamos nesse endereço! 😊 '+(rate?'A taxa de entrega é de '+money(rate/100)+'.':'A entrega é grátis!'));
        return;
      }
    }
    const prompt=code&&!/\d/.test(raw.replace(/\b\d{5}-?\d{3}\b/g,''))?'Qual é o número do imóvel? Você também pode marcar sua localização no mapa.':
      result||pin||/\d|https?:/.test(t)?'Não consegui confirmar o frete com precisão. Pode marcar o local no mapa ou enviar rua, número, bairro, cidade e CEP?':
      'Posso conferir pra você! 😊 Me envie sua localização ou o endereço completo com rua, número, bairro, cidade e CEP. Assim consigo verificar se entregamos aí e quanto fica o frete.';
    say('IA Prensa',prompt,'coverage');
    if(validCep(code))chat.at(-1).coverageCep=code;
    if(!code&&/\d/.test(raw))chat.at(-1).coverageStreet=raw;
  }catch{
    if(epoch===aiEpoch){say('IA Prensa','Não consegui consultar o endereço agora. Pode marcar o ponto no mapa ou chamar um atendente?','coverage');window.whatsappAttention?.('Não foi possível consultar o endereço e o frete. Ajude o cliente a concluir essa etapa.');}
  }finally{if(epoch===aiEpoch){aiBusy=false;refreshChat()}}
}

async function chatSend(message,source='text'){
  if(aiBusy||(typeof voiceBusy==='function'&&voiceBusy()))return;
  const e=document.querySelector('#chatText');
  const t=(typeof message==='string' ? message : e?.value)?.trim();
  if(!t)return;
  if(!human&&(storeHoursInquiry(t)||chat.at(-1)?.storeHours&&/^(?:e\s+)?(?:hoje|amanh[ãa]|depois de amanh[ãa]|domingo|segunda(?:-feira)?|ter[çc]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|s[áa]bado)[?!. ]*$/i.test(t))){
    if(e)e.value='';
    say('Cliente',t);
    say('IA Prensa',storeHoursAnswer(t));
    chat.at(-1).storeHours=true;
    refreshChat();return;
  }
  if(source==='audio'&&pending){
    say('Cliente',t);say('Sistema','Áudio transcrito. Confira o resumo e use o botão Confirmar pedido ou Corrigir pedido.');refreshChat();return;
  }
  if(confirmedChatOrderId!==null){
    if(e)e.value='';
    say('Cliente',t);
    if(/(?:reclama|pedido errado|veio errado|faltou|faltando|não chegou|nao chegou|não recebi|nao recebi|quero reclamar)/i.test(t)){
      setCouponComplaint(confirmedChatOrderId,true);
      if(!human){toggleHuman();window.whatsappAttention?.('O cliente informou um problema no pedido e precisa de ajuda da equipe.');}
      say('Sistema','Reclamação sinalizada para a equipe. Ofertas automáticas suspensas até a resolução.');
      refreshChat();return;
    }

    const order=orders.find(entry=>entry.id===confirmedChatOrderId);
    say('Sistema',canEditDrinks(order)
      ? 'O pedido #'+confirmedChatOrderId+' já foi confirmado. A equipe pode ajustar as bebidas antes da saída.'
      : 'O pedido #'+confirmedChatOrderId+' já foi confirmado e a edição está encerrada.');
    refreshChat();return;
  }
  if(!storeIsOpen()){
    if(e)e.value='';
    clearReview();
    say('Cliente',t);
    say('Resposta automática',storeSettings.message);
    refreshChat();return;
  }
  const n=t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!?\s]+$/,'').trim();
  const lastMessage=chat.at(-1);
  if(!human&&lastMessage?.w==='IA Prensa'&&/\b(?:quer alguma bebida|(?:deseja|(?:voce )?gostaria de) adicionar(?: (?:uma|alguma))? bebidas? ao pedido)\b/.test(deliveryText(lastMessage.t))&&/^(?:sim(?: por favor)?|quero|pode(?: ser)?|claro|isso)$/.test(n)){
    if(e)e.value='';
    say('Cliente',t);
    const drinks=activeCatalog().filter(item=>item.category==='Bebidas');
    if(drinks.length){
      question='product';
      const list=drinks.map(item=>'• '+item.name+' — '+money(item.priceCents/100)).join('\n');
      say('IA Prensa','Claro! Estas são as bebidas disponíveis:\n'+list+'\n\nQual bebida você quer e quantas unidades?');
    }else{
      question='';
      declinedOffers=[...new Set([...declinedOffers,'drink'])];
      say('IA Prensa','No momento, não há bebidas disponíveis no cardápio. Vou seguir sem bebida.');
    }
    refreshChat();return;
  }
  if(!human&&lastMessage?.w==='IA Prensa'&&isDessertOffer(lastMessage.t)&&/^(?:sim(?: por favor)?|quero|pode(?: ser)?|claro|isso)$/.test(n)){
    if(e)e.value='';
    say('Cliente',t);
    const desserts=activeCatalog().filter(item=>/\b(?:sobremesas?|doces?)\b/.test(deliveryText(item.category)));
    if(desserts.length){
      question='product';
      const list=desserts.map(item=>'• '+item.name+' — '+money(item.priceCents/100)).join('\n');
      say('IA Prensa','Claro! Estas são as sobremesas disponíveis:\n'+list+'\n\nQual sobremesa você quer e quantas unidades?');
    }else{
      question='';
      declinedOffers=[...new Set([...declinedOffers,'dessert'])];
      say('IA Prensa','No momento, não há sobremesas disponíveis no cardápio. Vou seguir sem sobremesa.');
    }
    refreshChat();return;
  }
  if(!human&&lastMessage?.w==='IA Prensa'&&/quer batata frita como acompanhamento/.test(deliveryText(lastMessage.t))&&/^(sim|quero|pode ser|claro)$/.test(n)){
    if(e)e.value='';
    say('Cliente',t);
    const options=activeCatalog().filter(item=>/fritas|batata.*frita|frita.*batata/.test(deliveryText(item.name))).slice(0,2);
    if(options.length){
      say('IA Prensa','Temos estas duas opções de batata frita:');
      chat.at(-1).accompanimentChoices=options.map(item=>({id:item.id,name:item.name,priceCents:item.priceCents}));
    }else say('IA Prensa','Não encontrei as opções de batata frita no cardápio agora. Um atendente pode ajudar.');
    refreshChat();return;
  }
  const paymentChoice=/^(pix|dinheiro|debito|cartao de debito|credito|cartao de credito|online|pagamento online)\b/.test(n);
  if(!human&&lastMessage?.w==='IA Prensa'&&/forma de pagamento|forma de pagar/.test(deliveryText(lastMessage.t))&&paymentChoice&&basket.length&&channel){
    if(e)e.value='';
    say('Cliente',t);
    payment=n==='pix'?'Pix':n.includes('dinheiro')?'Dinheiro':n.includes('debito')?'Débito':n.includes('credito')?'Crédito':'Online';
    clearReview();
    if(channel==='Delivery'&&!deliveryAreaResult(address,cep)){
      aiBusy=true;refreshChat();
      try{await fetchDeliveryArea(address,cep)}catch{}
      finally{aiBusy=false}
    }
    if(channel==='Delivery'&&deliveryAreaResult(address,cep)?.status!=='inside'){
      const area=deliveryAreaResult(address,cep);
      if(area?.status==='outside'){inviteToStore();refreshChat();return;}
      if(area?.status==='postal_mismatch'){explainPostalConflict(area,deliveryKey(address,cep));refreshChat();return;}
      say('IA Prensa','Anotei a forma de pagamento. O endereço está registrado, mas a equipe ainda precisa confirmar o valor do frete antes de concluir o pedido.');
      window.whatsappAttention?.('Pagamento escolhido, mas o frete do endereço ainda precisa ser confirmado antes de concluir o pedido.');
      refreshChat();return;
    }
    if(channel==='Delivery'&&deliveryFreight(address,cep)===null){
      say('IA Prensa','A faixa de frete desse endereço ainda não tem valor cadastrado. Nossa equipe precisa confirmar o total.');
      window.whatsappAttention?.('O frete desse endereço não tem valor configurado. Confirme o total com o cliente.');
      refreshChat();return;
    }
    const quote=chatQuote(),fee=paymentFeeCents(channel,payment);
    say('IA Prensa',payment==='Dinheiro'
      ?'O total do pedido'+(channel==='Delivery'?' com frete':'')+' é '+money(quote.total)+(fee?' (inclui '+money(fee/100)+' da maquininha)':'')+'. Vai precisar de troco? Se sim, para qual valor?'
      :'O total do pedido'+(channel==='Delivery'?' com frete':'')+' é '+money(quote.total)+'.');
    refreshChat();return;
  }
  if(!human&&typeof offerSite==='function'&&/^(?:(?:oi|ola|bom dia|boa tarde|boa noite) )?(?:(?:me )?(?:manda|envia|quero|tem|pode mandar|pode enviar) )?(?:o |ver o )?(?:cardapio|menu|site|link do cardapio|cardapio digital|pedir pelo site|continuar pelo site)(?: por favor)?$/.test(deliveryText(t))){
    if(e)e.value='';
    say('Cliente',t);
    if(/\b(cardapio|menu)\b/.test(deliveryText(t))){
      const products=activeCatalog();
      if(!products.length){say('IA Prensa','O cardápio está indisponível no momento.');refreshChat();return}
      say('IA Prensa',prensaMenuText(products));
    }
    return offerSite();
  }
  const pin=deliveryPin(t);
  const last=chat.at(-1);
  if(!human&&last?.postal?.suggestion&&(/^(sim|isso|correto|confirmar cep|confirmo|pode ser|isso mesmo)$/.test(n)||n.replace('-','')===last.postal.suggestion)){
    if(e)e.value='';
    return confirmPostal(last,t);
  }
  if(!human&&pin&&last?.card==='checkoutPin'&&last.checkoutKey===deliveryKey(address,cep)){
    if(e)e.value='';
    return useCheckoutPin(pin,t);
  }
  const waiting=last?.card==='coverage';
  const locationReply=waiting&&(/\b(rua|avenida|av|bairro|cep|localizacao|travessa|alameda|estrada|rodovia|praca|jardim|vila)\b|https?:|\b\d{5}-?\d{3}\b|^\d{1,6}$|^numero \d+|^r\. /i.test(n)||/^[a-z ]+,? \d+[,] /.test(n));
  if(!human&&(pin||deliveryInquiry(t)||locationReply)){
    if(e)e.value='';
    return answerCoverage(t,pin);
  }
  const couponMatch=n.match(/^(?:(?:(?:quero usar|usar|aplicar) )?cupom )?(frete-[0-9a-f]{8})$/);
  if(couponMatch){
    if(e)e.value='';
    say('Cliente',t);
    applyChatReturnCoupon(couponMatch[1]);
    return;
  }
  if(!human&&!pending&&!pendingCancel&&!(aiStatus?.authenticated&&aiToken)){window.whatsappAttention?.('A IA não está conectada. O cliente não consegue continuar o atendimento automático.');return;}
  if(e)e.value='';
  say('Cliente',t);
  if(pending&&/^(confirmo|sim|sim,? confirmo|pode confirmar|confirmado|tudo certo|esta correto|esta tudo certo|pode fechar|(?:sim,? )?pode mandar)$/.test(n))return finishChatOrder();
  if(pendingCancel&&n==='cancelar pedido'){
    basket=[];clearReview();checkout=false;question='';channel='';address='';cep='';payment='';attachedReturnCoupon='';declinedOffers=[];
    say(human?'Atendente':'IA Prensa','Tudo bem, o rascunho do pedido foi cancelado.');refreshChat();return;
  }
  clearReview();
  if(human){refreshChat();return;}
  if(!(aiStatus?.authenticated&&aiToken)){say('Sistema','IA indisponível. Conecte a IA ou assuma o atendimento.');refreshChat();return;}
  // Preserve the order state while the request is running.
  const epoch=++aiEpoch;aiBusy=true;aiError='';refreshChat();
  try{
    const payload={message:t,menu:activeCatalog(),cart:validateLocalCart(basket),channel,address,cep,deliveryNotes,payment,question,checkout,declinedOffers,history:chat.slice(0,-1).slice(-16).map(m=>({role:m.w==='Cliente'?'customer':'assistant',text:m.t}))};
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
    basket=validatedCart;channel=result.channel;address=result.address;cep=validCep(result.cep)?result.cep:'';deliveryNotes=String(result.deliveryNotes??deliveryNotes);payment=channel==='Balcão'?'Na loja':result.payment;question=result.question;checkout=!!result.checkout;
    if(channel==='Balcão'&&result.next==='payment'){result.next='review';result.reply='';}
    else if(channel==='Balcão'&&result.reply&&/forma de pagamento|forma de pagar|como vai pagar|qual.*pagamento/i.test(result.reply))result.reply='Você escolhe a forma de pagamento quando chegar à loja.';
    if(Array.isArray(result.declinedOffers))declinedOffers=result.declinedOffers.filter(stage=>['side','drink','dessert'].includes(stage));
    if(result.next==='human'){human=true;window.whatsappAttention?.('Um cliente pediu para falar com um atendente. Abra a conversa para assumir o atendimento.');}
    if(result.next==='cancel')pendingCancel=true;
    let deliveryReply=null,deliveryCard='';
    if(result.next==='payment'&&channel==='Delivery'){
      let area=deliveryAreaResult(address,cep);
      if(!area)area=await fetchDeliveryArea(address,cep);
      if(epoch!==aiEpoch||human)return;
      const freight=deliveryFreight(address,cep);
      if(area?.status==='inside'&&freight!==null){
        const quote=chatQuote(),fee=paymentFeeCents(channel,payment);
        deliveryReply='Endereço validado. O frete é '+money(quote.freightCents/100)+' e o total atual com entrega é '+money(quote.total)+(fee?' (inclui '+money(fee/100)+' da maquininha)':'')+'. '+
          (payment==='Cartão'?'Na entrega, você prefere crédito ou débito?':'Qual será a forma de pagamento? Recomendamos o pagamento online via PagBank. Também aceitamos Pix, dinheiro, crédito ou débito na entrega.');
      }else if(area?.status==='outside')deliveryReply='Esse endereço fica fora do raio de entrega de 8 km. Podemos continuar com retirada no balcão.';
      else if(area?.status==='postal_mismatch')deliveryReply='O CEP informado não corresponde ao endereço. Confira a rua e o CEP antes de escolher o pagamento.';
      else{
        deliveryReply='Recebi o endereço. O frete ainda precisa ser confirmado pela equipe antes de fechar o pedido. Qual será a forma de pagamento? Recomendamos pagamento online via PagBank; também aceitamos Pix, dinheiro, crédito ou débito na entrega.';
        window.whatsappAttention?.('Endereço recebido, mas o frete não pôde ser confirmado. A equipe precisa validar o valor antes de fechar o pedido.');
      }
    }
    if(result.reply&&!(result.next==='review'&&channel==='Delivery')){
      const reply=deliveryReply||(/\bacompanhamento\b/i.test(result.reply)&&! /\bbatata frita\b/i.test(result.reply)
        ?'Quer batata frita como acompanhamento?'
        :/pagamento|forma de pagar/i.test(result.reply)&&/pix|dinheiro|credito|debito|maquininha/i.test(result.reply)
          ?'Qual será a forma de pagamento?'+(aiStatus?.authenticated&&aiStatus.pagBank?.available&&aiToken?' O pagamento online via PagBank é nossa opção recomendada.':'')+'\nPagamentos via maquininha acrescentam R$ 2,00.\nDinheiro é isento da taxa de retorno.'
          :replaceCustomerOrderAmount(result.reply));
      const replyParts=splitOrderOffers(reply);
      const replyCard=deliveryCard||(['address','cep'].includes(result.next)?'delivery':'');
      replyParts.forEach((part,index)=>{
        const card=index===0?replyCard:'';
        say('IA Prensa',part,card);
        if(card==='checkoutPin')chat.at(-1).checkoutKey=deliveryKey(address,cep);
      });
    }
    aiBusy=false;
    if(result.next==='review')await chatReview();
    else if(!human&&typeof offerSite==='function'&&(result.intent==='menu'||result.reply?.startsWith('Estas são as opções disponíveis:')))await offerSite();
  }catch(err){
    if(epoch!==aiEpoch)return;
    aiError=err.name==='AbortError'?'A resposta demorou demais. Tente novamente.':err.message;
    say('Sistema',aiError+' Nenhum pedido foi confirmado.');
    window.whatsappAttention?.('O atendimento automático não conseguiu concluir esta etapa. Abra a conversa para ajudar o cliente.');
  }finally{
    if(epoch===aiEpoch){aiBusy=false;refreshChat();}
  }
}
function manualOrderEditable(){
  return human&&!aiBusy&&confirmedChatOrderId===null;
}
function manualSearchKey(value){
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
}
function manualCatalogMatches(catalog=activeCatalog()){
  const terms=manualSearchKey(manualSearch).split(/\s+/).filter(Boolean);
  return catalog.filter(product=>{
    const searchable=manualSearchKey([product.name,product.category,...product.aliases].join(' '));
    return (!manualCategory||product.category===manualCategory)&&terms.every(term=>searchable.includes(term));
  });
}
function manualCatalogRows(products){
  return products.length?products.map(product=>`
    <div class="manual-product">
      <div><b>${esc(product.name)}</b><small>${money(product.priceCents/100)}</small></div>
      ${product.additions.length||product.removals.length?`<button type="button" onclick="openManualItem(${product.id})" aria-label="Personalizar ${esc(product.name)}">Personalizar</button>`:''}
      <button type="button" class="manual-add" onclick="addManualItem(${product.id})" aria-label="Adicionar ${esc(product.name)}">+</button>
    </div>`).join(''):'<p class="manual-empty">Nenhum produto encontrado.</p>';
}
function manualCatalogPanel(){
  const catalog=activeCatalog();
  const categories=[...new Set(catalog.map(product=>product.category).filter(Boolean))];
  if(!categories.includes(manualCategory))manualCategory='';
  return `<section class="manual-catalog" aria-label="Cardápio para o pedido">
    <div class="manual-filters">
      <input type="search" id="manualProductSearch" aria-label="Buscar no cardápio" placeholder="Buscar produto…" value="${esc(manualSearch)}" oninput="filterManualCatalog(this.value,manualCategory)" onkeydown="manualCatalogKey(event)">
      <select aria-label="Categoria do cardápio" onchange="filterManualCatalog(manualSearch,this.value)">
        <option value="">Todas</option>
        ${categories.map(category=>`<option value="${esc(category)}" ${category===manualCategory?'selected':''}>${esc(category)}</option>`).join('')}
      </select>
    </div>
    <div id="manualCatalogRows" class="manual-products">${manualCatalogRows(manualCatalogMatches(catalog))}</div>
  </section>`;
}
function filterManualCatalog(search,category){
  manualSearch=search;manualCategory=category;
  const products=document.querySelector('#manualCatalogRows');
  if(products){products.innerHTML=manualCatalogRows(manualCatalogMatches());products.scrollTop=0;}
}
function manualCatalogKey(event){
  if(event.key!=='Enter'||event.isComposing)return;
  const products=manualCatalogMatches();
  if(products.length===1){event.preventDefault();addManualItem(products[0].id);}
}
function manualCartRows(){
  return basket.length?basket.map((item,index)=>{
    const name=esc(item.name);
    return `<div class="manual-cart-row">
      <div class="manual-cart-title"><b>${item.quantity}× ${name}</b><span>${money(item.cents/100)}</span></div>
      ${item.adds.map(add=>`<strong class="manual-modifier">+ ${esc(add.name)}</strong>`).join('')}
      ${item.removes.map(remove=>`<strong class="manual-modifier manual-removal">SEM ${esc(remove)}</strong>`).join('')}
      ${manualOrderEditable()?`<div class="manual-cart-actions">
        <button type="button" onclick="stepManualItem(${index},-1)" aria-label="Reduzir quantidade de ${name}, linha ${index+1}" ${item.quantity<=1?'disabled':''}>−</button>
        <button type="button" onclick="stepManualItem(${index},1)" aria-label="Aumentar quantidade de ${name}, linha ${index+1}" ${item.quantity>=99?'disabled':''}>+</button>
        <button type="button" onclick="openManualItem(${item.productId},${index})" aria-label="Editar ${name}, linha ${index+1}">Editar</button>
        <button type="button" onclick="removeManualItem(${index})" aria-label="Remover ${name}, linha ${index+1}">Remover</button>
      </div>`:''}
    </div>`;
  }).join(''):'<p class="manual-empty">O pedido está vazio.</p>';
}
function syncChatQuote(){
  const quote=chatQuote();
  const totalLabel=document.querySelector('#chatTotal');
  if(totalLabel)totalLabel.textContent='Total interno '+money(quote.total);
  const discount=document.querySelector('#returnCouponStatus');
  if(discount)discount.textContent=returnCouponStatus(quote);
  const feeLabel=document.querySelector('#chatFee');
  const fee=paymentFeeCents(channel,payment);
  if(feeLabel){
    feeLabel.hidden=!fee;
    feeLabel.textContent=fee?'Maquininha na entrega · '+money(fee/100):'';
  }
  if(!pending){
    document.querySelectorAll('.review-actions').forEach(element=>element.remove());
    const status=document.querySelector('#chatReviewStatus');
    if(status)status.textContent='Ambiente de demonstração';
  }
}
function setManualCart(items){
  if(items.length>30)throw Error('O pedido comporta até 30 linhas de produtos.');
  basket=items;
  clearReview();
  const cart=document.querySelector('#manualCart');
  if(cart)cart.innerHTML=manualCartRows();
  const count=document.querySelector('#manualCartCount');
  if(count)count.textContent=manualCartCount();
  syncChatQuote();
}
function manualCartCount(){
  const count=basket.reduce((sum,item)=>sum+item.quantity,0);
  return count+(count===1?' item':' itens');
}
function appendManualItem(items,entry){
  const [item]=validateLocalCart([entry]);
  const index=items.findIndex(row=>row.productId===item.productId&&row.quantity+item.quantity<=99&&
    row.adds.length===item.adds.length&&row.adds.every(add=>item.adds.some(option=>option.name===add.name))&&
    row.removes.length===item.removes.length&&row.removes.every(remove=>item.removes.includes(remove)));
  if(index<0)return [...items,item];
  return items.map((row,i)=>i===index?{...item,quantity:row.quantity+item.quantity,cents:(row.quantity+item.quantity)*(item.cents/item.quantity)}:row);
}
function addManualItem(productId){
  if(!manualOrderEditable())return;
  try{setManualCart(appendManualItem(basket,{productId,quantity:1,adds:[],removes:[]}));}
  catch(error){alert(error.message);}
}
function stepManualItem(index,amount){
  if(!manualOrderEditable()||!basket[index]||![1,-1].includes(amount))return;
  const entry=basket[index],quantity=entry.quantity+amount;
  if(quantity<1||quantity>99)return;
  try{
    const [item]=validateLocalCart([{...entry,quantity}]);
    setManualCart(basket.map((row,i)=>i===index?item:row));
  }catch(error){alert(error.message);}
}
function removeManualItem(index){
  if(manualOrderEditable()&&basket[index])setManualCart(basket.filter((_,i)=>i!==index));
}
function openManualItem(productId,index){
  if(!manualOrderEditable())return;
  const product=activeCatalog().find(entry=>entry.id===productId);
  const line=index===undefined?null:basket[index];
  if(!product||index!==undefined&&line?.productId!==productId){alert('Este produto não está mais disponível.');return;}
  const dialog=document.querySelector('#manualItemDialog');
  manualSelection={productId,line};
  dialog.innerHTML=`<form onsubmit="event.preventDefault();saveManualItemForm(this)">
    <h2 id="manualItemTitle">${esc(product.name)}</h2>
    ${line?.quantity>1?`<label>Aplicar alterações a <select name="quantity"><option value="1">Somente 1 unidade</option><option value="${line.quantity}">Todas as ${line.quantity} unidades</option></select></label>`:''}
    ${!line?'<label>Quantidade <input name="quantity" type="number" min="1" max="99" value="1" required></label>':''}
    ${product.additions.length?`<fieldset><legend>Adicionais</legend>${product.additions.map(add=>`<label><input type="checkbox" name="addition" value="${esc(add.name)}" ${line?.adds.some(option=>option.name===add.name)?'checked':''}> + ${esc(add.name)} · ${money(add.cents/100)}</label>`).join('')}</fieldset>`:''}
    ${product.removals.length?`<fieldset><legend>Retiradas</legend>${product.removals.map(remove=>`<label class="manual-removal"><input type="checkbox" name="removal" value="${esc(remove)}" ${line?.removes.includes(remove)?'checked':''}> Sem ${esc(remove)}</label>`).join('')}</fieldset>`:''}
    <p id="manualItemError" role="alert" hidden></p>
    <div class="manual-dialog-actions">
      <button type="button" onclick="this.closest('dialog').close()">Cancelar</button>
      <button type="submit" class="primary">${line?'Salvar alterações':'Adicionar ao pedido'}</button>
    </div>
  </form>`;
  dialog.showModal();
}
function saveManualCustomization(productId,line,quantity,adds,removes){
  if(!manualOrderEditable())throw Error('Assuma o atendimento para editar o pedido.');
  if(line&&(!basket.includes(line)||line.productId!==productId||quantity!==1&&quantity!==line.quantity))throw Error('O item mudou. Feche a edição e abra o item novamente.');
  let updated=basket;
  if(line){
    updated=quantity===line.quantity?basket.filter(row=>row!==line):basket.map(row=>row===line?
      {...row,quantity:row.quantity-quantity,cents:(row.quantity-quantity)*(row.cents/row.quantity)}:row);
  }
  setManualCart(appendManualItem(updated,{productId,quantity,adds,removes}));
}
function saveManualItemForm(form){
  const dialog=form.closest('dialog');
  if(!dialog.open||!manualSelection)return;
  const data=new FormData(form);
  const {productId,line}=manualSelection;
  const errorLabel=form.querySelector('#manualItemError');
  try{
    saveManualCustomization(productId,line,Number(data.get('quantity')??1),data.getAll('addition').map(name=>({name})),data.getAll('removal'));
    dialog.close();
  }catch(error){
    errorLabel.textContent=error.message;
    errorLabel.hidden=false;
  }
}
function deliveryCard() {
  const needsAddress = !address.trim();
  const detailsFields=needsAddress
    ? '<label>Rua ou avenida<input name="street" maxlength="120" readonly></label><label>Número<input name="number" required maxlength="12" placeholder="Ex.: 42 ou s/n"></label><label>Bairro<input name="district" maxlength="80" readonly></label><label>Cidade e UF<input name="city" maxlength="100" readonly></label><label>Complemento (opcional)<input name="extra" maxlength="60" placeholder="Bloco, apartamento ou referência"></label><label>Observação para o motoboy (opcional)<textarea name="deliveryNotes" maxlength="300" rows="2"></textarea></label>'
    : '<label>Observação para o motoboy (opcional)<textarea name="deliveryNotes" maxlength="300" rows="2" placeholder="Referência para encontrar o endereço"></textarea></label>';
  return '<details class="delivery-card"><summary>'+(needsAddress?'Informar endereço':'Informar CEP')+'</summary><form onsubmit="event.preventDefault();sendDeliveryCard(this)"><label>CEP<input name="cep" required inputmode="numeric" maxlength="9" pattern="[0-9]{5}-?[0-9]{3}" placeholder="00000-000" value="'+esc(formatCep(cep))+'" oninput="lookupChatPostal(this.form)" onchange="lookupChatPostal(this.form)"></label>'+(needsAddress?'<small name="postalInfo" role="status" aria-live="polite">Informe o CEP para buscar rua, bairro e cidade.</small>'+detailsFields:detailsFields)+'<button class="primary" type="submit">Enviar dados da entrega</button></form></details>';
}
let chatPostalSequence=0;
async function lookupChatPostal(form){
  if(!form?.elements?.cep)return;
  const ticket=++chatPostalSequence,digits=form.elements.cep.value.replace(/\D/g,'').slice(0,8),info=form.querySelector('[name="postalInfo"]');
  if(digits.length!==8){if(info)info.textContent='Informe os oito dígitos do CEP para buscar o endereço.';return;}
  if(info)info.textContent='Buscando endereço pelo CEP…';
  try{
    const response=await fetch('https://viacep.com.br/ws/'+digits+'/json/',{signal:AbortSignal.timeout(7000),referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(ticket!==chatPostalSequence||!form.isConnected)return;
    if(data.erro||!data.localidade)throw Error();
    for(const [name,value] of [['street',data.logradouro||''],['district',data.bairro||''],['city',[data.localidade,data.uf].filter(Boolean).join(' - ')]])if(form.elements[name]){form.elements[name].value=value;form.elements[name].readOnly=Boolean(value);}
    if(info)info.textContent='Endereço localizado. Preencha número, complemento e observação para o motoboy.';
  }catch{
    if(ticket!==chatPostalSequence||!form.isConnected)return;
    for(const name of ['street','district','city'])if(form.elements[name])form.elements[name].readOnly=false;
    if(info)info.textContent='Não foi possível localizar o CEP. Preencha rua, bairro e cidade manualmente.';
  }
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
    const street = read('street'), number = read('number'), district = read('district'), city=read('city'), extra = read('extra');
    if (!street || !/^(?:\d{1,8}[a-z]?|s\s*\/\s*n)$/i.test(number) || !district || !city) {
      alert('Informe número, e confira os dados de rua, bairro e cidade.');return;
    }
    const parts = [street,number,district,city,extra].filter(Boolean);
    message = 'Endereço: '+parts.join(', ')+'; '+message;
  }
  deliveryNotes=read('deliveryNotes');
  await chatSend(message);
}
function setManualCep(value) {
  const code = /^\d{5}-?\d{3}$/.test(value.trim()) ? value.trim().replace('-','') : '';
  const next=validCep(code)?code:'';
  if(next===cep)return;
  cep=next;
  resetChatFreight();
}
function setChatAddress(value){
  if(address===value)return;
  address=value;
  resetChatFreight();
}
function resetChatFreight(){
  const label=document.querySelector('#chatFreight');
  if(label)label.textContent=freightLabel(address,cep);
  clearReview();syncChatQuote();
}
function applyChatReturnCoupon(value) {
  if(aiBusy||confirmedChatOrderId!==null)return;
  const code=value.trim().toUpperCase();
  try{findReturnCoupon(code,chatCustomerIdentity());}
  catch(error){say('Sistema',error.message);refreshChat();return;}
  attachedReturnCoupon=code;
  clearReview();
  const quote=chatQuote();
  if(quote.discountCents && checkout && !question && !missingDeliveryDetails() && !missingPaymentDetails()){
    chatReview();return;
  }
  say('Sistema',quote.discountCents?'Cupom aplicado.':'Cupom registrado. Vou validar o desconto na revisão.');
  refreshChat();
}
function returnCouponStatus(quote){
  return quote.discountCents?'Desconto: '+money(quote.discountCents/100):'Cupom aguardando validação';
}
function returnCouponControls(){
  return '<label>Cupom de retorno<input id="returnCouponInput" value="'+esc(attachedReturnCoupon)+'" placeholder="FRETE-… ou NIVER-…"></label><button onclick="applyChatReturnCoupon(document.querySelector(\'#returnCouponInput\').value)">Aplicar cupom</button>'+
    (attachedReturnCoupon?'<p id="returnCouponStatus">'+returnCouponStatus(chatQuote())+'</p><button onclick="attachedReturnCoupon=\'\';clearReview();chatView()">Remover cupom</button>':'');
}
function chatOrderPanel(locked){
  if(confirmedChatOrderId!==null){
    const order=orders.find(entry=>entry.id===confirmedChatOrderId);
    return `<h3>Pedido #${confirmedChatOrderId} confirmado</h3><p>Itens da cozinha travados.</p>
      ${paymentActions(order)}
      ${canEditDrinks(order)?`<button onclick="openDrinkEditor(${confirmedChatOrderId})">Alterar bebidas</button>`:''}`;
  }
  const fee=paymentFeeCents(channel,payment);
  return `<h3>Pedido em andamento</h3>
    ${question?`<div class="ai-warning">Pedido com dúvida pendente.
      ${human?'<button onclick="question=\'\';clearReview();chatView()">Marcar dúvida resolvida</button>':''}
    </div>`:''}
    ${couponPanel()}
    <fieldset${locked}>
      ${human?manualCatalogPanel():'<button type="button" class="manual-takeover" onclick="toggleHuman()">Assumir para editar</button>'}
      <div class="manual-cart">
        <div class="manual-cart-heading"><b>Itens do pedido</b><small id="manualCartCount" role="status">${manualCartCount()}</small></div>
        <div id="manualCart">${manualCartRows()}</div>
      </div>
      <label>Modalidade <select onchange="channel=this.value;if(channel!=='Delivery'){address='';cep='';}payment=channel==='Balcão'?'Na loja':'';clearReview();chatView()">
        ${[['','Selecione'],['Delivery','Entrega'],['Balcão','Retirada']].map(([value,label])=>`<option value="${value}" ${channel===value?'selected':''}>${label}</option>`).join('')}
      </select></label>
      ${channel==='Delivery'?`<label>Endereço fictício <input value="${esc(address)}" oninput="setChatAddress(this.value)"></label>
        <label>CEP <input value="${esc(formatCep(cep))}" maxlength="9" inputmode="numeric" placeholder="00000-000" oninput="setManualCep(this.value)"></label>
        <p>Frete por distância <strong id="chatFreight">${freightLabel(address,cep)}</strong></p>`:''}
      ${returnCouponControls()}
      ${channel==='Balcão'?'<p class="pickup-payment-note">Pagamento escolhido ao chegar à loja.</p>':'<label>Pagamento <select onchange="payment=this.value;clearReview();syncChatQuote()">'+paymentOptions(channel,payment,true,Boolean(aiStatus?.pagBank?.available&&aiToken))+'</select></label>'}
      ${!aiStatus?.pagBank?.available?'<small>PagBank online · aguardando o token de teste</small>':''}
      <p id="chatFee" ${fee?'':'hidden'}>${fee?'Maquininha na entrega · '+money(fee/100):''}</p>
      <h3 id="chatTotal">Total interno ${money(total())}</h3>
      <button class="primary" onclick="chatReview()">Enviar resumo para confirmação</button>
    </fieldset>
    <small id="chatReviewStatus">${pending?'Aguardando confirmação do cliente':'Ambiente de demonstração'}</small>`;
}
const demoContacts=[
  {key:'teste',name:'Cliente teste',unread:false,seed:''},
  {key:'mariana',name:'Mariana Lopes',unread:true,seed:'Oi! Podem me mandar o cardápio?'},
  {key:'rafael',name:'Rafael Dias',unread:true,seed:'Boa noite! Vocês entregam no meu bairro?'}
];
const contactSessions=new Map();
let chatCustomerPhones={};try{chatCustomerPhones=JSON.parse(localStorage.getItem('gerencia-chat-customer-phones')||'{}')||{};}catch{}
function chatCustomerPhone(){return normalizeCustomerPhone(chatCustomerPhones[contactIndex]);}
function chatCustomerIdentity(){const p=chatCustomerPhone();return p?'tel:'+p:typeof simulationKey==='function'?simulationKey():customer;}
function setChatCustomerPhone(phone){
  if(aiBusy||pending||basket.length||confirmedChatOrderId!==null)throw Error('Encerre ou reinicie a conversa antes de mudar o cliente.');
  const key=normalizeCustomerPhone(phone);if(!key)throw Error('Telefone inválido.');
  if(Object.entries(chatCustomerPhones).some(([i,p])=>Number(i)!==contactIndex&&p===key))throw Error('Este telefone já está associado a outra conversa de teste.');
  localStorage.setItem('gerencia-chat-customer-phones',JSON.stringify({...chatCustomerPhones,[contactIndex]:key}));
  if(!chatCustomerPhone()&&typeof linkSimulation==='function')linkSimulation(key);
  chatCustomerPhones[contactIndex]=key;
  attachedReturnCoupon='';customer=customerProfile(key)?.name||customer;
}
function chatProfileControl(){
  return '<button type="button" onclick="openCustomerProfile(chatCustomerPhone(),null,true)">'+(chatCustomerPhone()?'Ver cadastro · '+customerPhoneLabel(chatCustomerPhone()):'Identificar cliente')+'</button>';
}
let contactIndex=0,contactSearch='',unreadOnly=false,quickOpen=false;
let quickReplies=['Olá! Como posso ajudar?','Pode me informar o CEP, a rua e o número?','Seu pedido está levando um pouco mais de tempo. Avisaremos assim que sair.'];
try{
  const saved=JSON.parse(localStorage.getItem('gerencia-quick-replies'));
  if(Array.isArray(saved)&&saved.length===3&&saved.every(value=>typeof value==='string'&&value.length<=500))quickReplies=saved;
}catch{}
function contactRows(){
  const search=manualSearchKey(contactSearch);
  const rows=demoContacts.map((entry,index)=>{
    if((unreadOnly&&!entry.unread)||!manualSearchKey(entry.name).includes(search))return '';
    const session=contactSessions.get(index);
    const preview=index===contactIndex?chat.at(-1)?.t:session?.chat.at(-1)?.t;
    return '<button class="board-person '+(index===contactIndex?'current':'')+'" aria-current="'+(index===contactIndex)+'" onclick="selectBoardContact('+index+')">'+
      '<b>'+esc(entry.name)+'</b>'+(entry.unread?'<span aria-label="Não lida"> ●</span>':'')+'<small>'+esc((preview||entry.seed||'Conversa de teste').slice(0,72))+'</small></button>';
  }).join('');
  return rows||'<p>Nenhuma conversa encontrada.</p>';
}
function filterBoardContacts(search){
  contactSearch=search;
  const list=document.querySelector('#boardContactRows');
  if(list)list.innerHTML=contactRows();
}
function selectBoardContact(index){
  document.querySelector('.board-inbox')?.classList?.remove('show-contacts');
  if(aiBusy||(typeof voiceBusy==='function'&&voiceBusy())||!demoContacts[index]||index===contactIndex)return;
  contactSessions.set(contactIndex,{chat,basket,pending,human,address,cep,payment,channel,checkout,question,pendingCancel,pendingFingerprint,pendingReviewId,confirmedChatOrderId,attachedReturnCoupon,declinedOffers,manualCategory,manualSearch,cart:boardCartOpen,draft:document.querySelector('#chatText')?.value??''});
  contactIndex=index;
  const contact=demoContacts[index],saved=contactSessions.get(index);
  contact.unread=false;
  aiEpoch++;
  customer=(typeof customerProfile==='function'&&chatCustomerPhone()?customerProfile(chatCustomerPhone())?.name:'')||contact.name;
  ({chat=[],basket=[],pending=false,human=false,address='',cep='',payment='',channel='',checkout=false,question='',pendingCancel=false,pendingFingerprint='',pendingReviewId='',confirmedChatOrderId=null,attachedReturnCoupon='',declinedOffers=[],manualCategory='',manualSearch='',cart:boardCartOpen=false}=saved??{});
  if(!saved&&contact.seed)say('Cliente',contact.seed);
  boardChatDraft=saved?.draft??'';
  quickOpen=false;
  chatView(boardChatDraft);
}
function fillBoardReply(value){
  quickOpen=false;
  const panel=document.querySelector('.board-quick>details');
  if(panel)panel.open=false;
  const input=document.querySelector('#chatText');
  if(!input||aiBusy)return;
  if(!human)toggleHuman();
  const draft=document.querySelector('#chatText');
  if(draft){draft.value=value;draft.focus?.();}
}
function chatBody(message){
  return esc(String(message?.t??''));
}

function chatPaymentAction(message){
  if(message.paymentRetryOrderId)return '<button type="button" class="pickup-route" onclick="retryOnlinePayment('+Number(message.paymentRetryOrderId)+')">Tentar pagamento novamente</button>';
  if(!message.paymentUrl)return '';
  try{
    const url=new URL(message.paymentUrl);
    const hosts=['pagamento.pagbank.com.br','sandbox.pagamento.pagbank.com.br','pagamento.sandbox.pagbank.com.br','sandbox.pagseguro.uol.com.br','pagamento.sandbox.pagseguro.uol.com.br','pagamento.pagseguro.uol.com.br'];
    if(url.protocol!=='https:'||!hosts.includes(url.hostname)||url.username||url.password||url.port)return '';
    return '<a class="pickup-route" href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">Pagar agora pelo PagBank</a>';
  }catch{return ''}
}
function draftBoardMenu(){
  const products=activeCatalog();
  if(!products.length){alert('O cardápio ainda não tem itens disponíveis.');return;}
  if(aiBusy)return;
  fillBoardReply(prensaMenuText(products,true));
  return humanReply();
}
function saveBoardReplies(form){
  const replies=quickReplies.map((_,index)=>form.elements['reply'+index].value.trim());
  if(replies.some(value=>!value||value.length>500)){alert('Preencha as três respostas com até 500 caracteres.');return;}
  if(!saveOperationSetting('gerencia-quick-replies',replies))return;
  quickReplies=replies;
  chatView();
}
function quickReplyPanel(){
  const names=['Saudação','Pedir CEP','Avisar atraso'];
  return `<div class="board-quick"><details ${quickOpen?'open':''} ontoggle="quickOpen=this.open"><summary>Respostas rápidas</summary>
    ${names.map((name,index)=>`<button type="button" onclick="fillBoardReply(quickReplies[${index}])">${name}</button>`).join('')}
    <details><summary>Editar respostas</summary><form onsubmit="event.preventDefault();saveBoardReplies(this)">
      ${names.map((name,index)=>`<label>${name}<textarea name="reply${index}" maxlength="500" required>${esc(quickReplies[index])}</textarea></label>`).join('')}
      <button class="primary">Salvar respostas</button></form></details>
    </details><button onclick="draftBoardMenu()">Enviar cardápio</button></div>`;
}
function simulatedCustomerUpdates(name,history=orders,includeEarlier=false){
  readArchivedUpdates();
  return history.flatMap(order=>{
    const recipient=customerIdentity(order)||(!order.demoBatch&&order.channel==='Delivery'&&!order.customer?'Cliente teste':'');
    if(recipient!==name)return [];
    return (order.customerUpdates??[]).map(update=>({...update,orderId:order.id}));
  }).filter(update=>{
    const key=chatUpdateKey(update);
    return !archivedUpdates.has(key)&&(includeEarlier||!updatesBeforeOpen.has(key));
  }).sort((first,second)=>first.at-second.at);
}
let boardExpanded=false;
const boardReading=new WeakMap();
function expandConversation(){
  const panel=document.querySelector('#boardChat');
  boardExpanded=!boardExpanded;
  panel.classList.toggle('chat-wide',boardExpanded);
  panel.querySelector('.expand-chat').textContent=boardExpanded?'Restaurar':'Ampliar';
  panel.querySelector('.board-inbox').classList.remove('show-contacts');
  const log=panel.querySelector('.chat-log');
  if(!boardReading.has(chat))log.scrollTop=log.scrollHeight;
}
function restoreReading(log,session,button){
  const remember=()=>{
    const reading=log.scrollHeight-log.clientHeight-log.scrollTop>36;
    if(reading)boardReading.set(session,log.scrollTop);
    else boardReading.delete(session);
    if(button)button.hidden=!reading;
  };
  log.scrollTop=boardReading.get(session)??log.scrollHeight;
  log.onscroll=remember;
  if(button)button.onclick=()=>{log.scrollTop=log.scrollHeight;remember()};
  remember();
}
function installWhatsAppPreviewStyles(){
  if(document.getElementById('whatsapp-preview-styles'))return;
  const style=document.createElement('style');style.id='whatsapp-preview-styles';
  style.textContent=`
    .wa-chat-log{background-color:#efeae2!important;background-image:radial-gradient(circle at 12px 12px,#9aa4a01c 1px,transparent 1.5px),radial-gradient(circle at 28px 26px,#9aa4a012 1px,transparent 1.5px)!important;background-size:38px 38px!important;padding:18px!important;display:flex!important;flex-direction:column!important;gap:8px!important;align-items:stretch!important;}
    .wa-chat-log .wa-message{display:flex!important;flex-direction:column!important;align-self:flex-start!important;gap:3px;position:relative;box-sizing:border-box;width:fit-content;max-width:min(82%,620px);margin:0!important;padding:8px 10px 5px!important;border:0!important;border-radius:9px!important;background:#fff!important;color:#111b21!important;box-shadow:0 1px 1px #00000012!important;font-size:14px!important;line-height:1.42!important;white-space:normal!important;}
    .wa-chat-log .wa-message.wa-outgoing{align-self:flex-end!important;background:#d9fdd3!important;}
    .wa-chat-log .wa-message.wa-system{align-self:center!important;max-width:94%;background:#fff4ce!important;color:#5b512f!important;text-align:center;font-size:12px!important;padding:7px 11px!important;border-radius:8px!important;}
    .wa-message-text{white-space:pre-wrap!important;overflow-wrap:anywhere;min-width:0;}
    .wa-system-note{display:block!important;color:#807144!important;font-size:10px!important;font-weight:700;margin-bottom:3px;}
    .wa-message-meta{display:flex;align-items:center;justify-content:flex-end;gap:4px;min-height:12px;color:#667781;font-size:10px;line-height:1;}
    .wa-message-meta time{display:inline!important;margin:0!important;color:inherit!important;font-size:10px!important;line-height:1!important;text-align:right!important;}
    .wa-message-checks{font-size:12px;letter-spacing:-2px;color:#667781;line-height:1;}
    .wa-chat-log .wa-message-actions{display:grid;gap:6px;min-width:0;margin-top:5px;}
    .wa-chat-log .wa-message-actions>button,.wa-chat-log .wa-message-actions>a{width:100%;min-height:36px;margin:0!important;padding:7px 10px!important;border:1px solid #d8e3e8!important;border-radius:7px!important;background:#f8fbfc!important;color:#087e71!important;text-align:center;text-decoration:none;font-size:13px!important;font-weight:650;}
    .wa-chat-log .wa-message-actions .delivery-card{margin:2px 0!important;padding:6px 8px!important;border:1px solid #e5e8e8!important;border-radius:8px;background:#f8fbfc;}
    .wa-chat-log .wa-day-divider{align-self:center;padding:5px 10px;border-radius:7px;background:#fff;color:#667781;box-shadow:0 1px 1px #00000010;font-size:11px;}
    .wa-chat-log .wa-typing{align-self:flex-start;display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:9px;background:#fff;color:#667781;font-size:13px;box-shadow:0 1px 1px #00000012;}
    .wa-typing-dots{letter-spacing:2px;color:#25a58b;}
    .wa-preview-header{display:flex;align-items:center;gap:10px;min-width:0;}
    .wa-preview-brand{display:flex;align-items:center;gap:10px;min-width:0;}
    .wa-preview-avatar{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%;background:#0b806e;color:#fff;font-size:13px;font-weight:800;}
    .wa-preview-name{display:grid;gap:3px;min-width:0;}
    .wa-preview-name b{font-size:14px;color:#111b21;}
    .wa-preview-name small{font-size:11px;color:#667781;}
    .wa-preview-label{margin-left:auto;flex:none;padding:4px 7px;border-radius:999px;background:#e5f4ed;color:#13735d;font-size:9px;font-weight:800;letter-spacing:.04em;}
    .wa-preview-actions{display:flex;align-items:center;gap:5px;flex-wrap:wrap;}
    .wa-preview-actions button{width:auto!important;margin:0!important;}
    @media(max-width:620px){.wa-chat-log{padding:12px!important}.wa-chat-log .wa-message{max-width:92%;font-size:13px!important}.wa-preview-avatar{width:36px;height:36px}.wa-preview-label{font-size:8px}}
    #boardChat .board-chat-contact.wa-preview-header{justify-content:space-between;flex-wrap:wrap;background:#f7fbfa;border-bottom:1px solid #e5ece9;border-radius:0;padding:8px 10px;}
    #boardChat .wa-chat-log{height:auto!important;min-height:0;flex:1 1 0;margin:0!important;border-radius:0!important;}
    .chat-grid .chat-header.wa-preview-header{padding:0 0 12px;border-bottom:1px solid #e2e8f0;}
    .chat-grid .wa-chat-log{height:480px;margin:0 0 12px;border-radius:0 0 10px 10px;}
  `;
  document.head.append(style);
}

function whatsappPreviewMessage(message,actions=''){
  const outgoing=message.w==='Cliente',internal=message.w==='Sistema';
  const kind=internal?'wa-system':outgoing?'wa-outgoing':'wa-incoming';
  const time=String(message.time||'');
  return `<div class="bubble wa-message ${kind}">${internal?'<small class="wa-system-note">Aviso interno do simulador · não enviado ao cliente</small>':''}<div class="wa-message-text${message.card==='visit'?' pickup-address':''}">${chatBody(message)}</div>${actions?'<div class="wa-message-actions">'+actions+'</div>':''}<div class="wa-message-meta"><time>${esc(time)}</time>${outgoing?'<span class="wa-message-checks" title="Mensagem simulada enviada" aria-label="Mensagem simulada enviada">✓✓</span>':''}</div></div>`;
}

function whatsappPreviewTyping(){return '<div class="wa-typing" role="status"><span>Prensa Americana está digitando</span><span class="wa-typing-dots" aria-hidden="true">•••</span></div>'}
function chatView(savedDraft){
  installWhatsAppPreviewStyles();
  const compact=tab==='Pedidos';
  const target=compact?document.querySelector('#boardChat'):screen;
  if(!target)return;
  const draft=savedDraft??document.querySelector('#chatText')?.value??'';
  const audioOpen=compact&&(document.querySelector('.board-audio')?.open||(typeof voiceBusy==='function'&&voiceBusy()));
  if(compact)target.classList?.toggle('chat-wide',boardExpanded);
  const toolsOpen=compact&&Boolean(document.querySelector('.board-chat-tools details')?.open);
  const productScroll=document.querySelector('#manualCatalogRows')?.scrollTop||0;
  const locked=(aiBusy||(typeof voiceBusy==='function'&&voiceBusy()))?' disabled':'';
  const active=aiStatus?.authenticated&&aiStatus?.available&&aiToken;
  const updates=simulatedCustomerUpdates(chatCustomerIdentity());
  const messages=(chat.length||updates.length?'<div class="wa-day-divider">Hoje</div>':'')+chat.map((message,index)=>{
    const card=message.card==='delivery'&&index===chat.length-1&&!aiBusy&&!human&&missingDeliveryDetails()?deliveryCard():inquiryCard(message,index===chat.length-1);
    const actions=chatPaymentAction(message)+(typeof siteCard==='function'?siteCard(message):'')+chatQuestionActions(message,index===chat.length-1)+renderReviewButtons(message.buttons)+card;
    return whatsappPreviewMessage(message,actions);
  }).join('')+updates.map(update=>{
    const time=update.at?new Date(update.at).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}):'';
    const actions=(typeof loyaltyAction==='function'?loyaltyAction(update):'')+(update.event==='ready_for_pickup'?'<a class="pickup-route" href="/api/rota" target="_blank" rel="noopener noreferrer">Como chegar lá</a>':update.event==='out_for_delivery'&&trackingUrl(update.trackingUrl)?'<a href="'+esc(trackingUrl(update.trackingUrl))+'" target="_blank" rel="noopener noreferrer">Acompanhar minha entrega 🛵</a>':update.event==='out_for_delivery'?'<button type="button" onclick="showSimulatedTracking('+Number(update.orderId)+')">Acompanhar minha entrega 🛵</button>':'');
    return whatsappPreviewMessage({w:'Prensa Americana',t:update.text,time},actions);
  }).join('');
  if(compact)target.innerHTML=`
    <div class="board-chat-title"><h2>WhatsApp</h2><button class="show-people" onclick="document.querySelector('.board-inbox').classList.toggle('show-contacts')">Contatos</button><button class="expand-chat" onclick="expandConversation()">${boardExpanded?'Restaurar':'Ampliar'}</button><button onclick="boardExpanded=false;toggleBoardChat()">Recolher ›</button></div>
    <div class="board-inbox"><section class="board-contacts" aria-label="Contatos">
      <h3>Contatos</h3><input type="search" aria-label="Buscar contato" placeholder="Buscar contato" value="${esc(contactSearch)}" oninput="filterBoardContacts(this.value)">
      <div role="group" aria-label="Filtrar conversas">
        <button aria-pressed="${!unreadOnly}" onclick="unreadOnly=false;chatView()">Todas</button>
        <button aria-pressed="${unreadOnly}" onclick="unreadOnly=true;chatView()">Não lidas ${demoContacts.filter(entry=>entry.unread).length}</button>
      </div><div id="boardContactRows">${contactRows()}</div>
    </section><div class="board-thread">
    <div class="board-chat-contact wa-preview-header">
      <div class="wa-preview-brand"><span class="wa-preview-avatar" aria-hidden="true">PA</span><span class="wa-preview-name"><b>Prensa Americana</b><small>Prévia da conversa de ${esc(customer)}</small></span></div>
      <span class="wa-preview-label">SIMULAÇÃO</span>
      <div class="wa-preview-actions">${chatProfileControl()}${confirmedChatOrderId!==null?'<button onclick="focusBoardOrder('+confirmedChatOrderId+')">Ver pedido</button>':''}</div>
    </div>
    <div class="board-chat-tools">${typeof siteControl==="function"?siteControl():""}
      <button onclick="toggleHuman()">${human?'Devolver à IA':'Assumir atendimento'}</button>
      <details ${toolsOpen?'open':''}><summary>Conversa de teste</summary>${aiPanel()}<button onclick="resetChat()"${locked}>Nova conversa</button></details>
    </div>
    <div class="chat-log wa-chat-log" aria-label="Prévia das mensagens no WhatsApp do cliente">${messages}${aiBusy?whatsappPreviewTyping():''}</div>
    <button hidden class="to-end">↓ Ir ao fim</button>
    <div class="board-actions">${quickReplyPanel()}
    ${typeof audioCompose==='function'?'<details class="board-audio" '+(audioOpen?'open':'')+'><summary>Áudio</summary>'+audioCompose()+'</details>':''}
    <details class="board-cart" ${boardCartOpen?'open':''} ontoggle="boardCartOpen=this.open">
      <summary>${confirmedChatOrderId===null?'Carrinho':'Pedido #'+confirmedChatOrderId}</summary>
      ${returnCouponPanel(chatCustomerIdentity())}${chatOrderPanel(locked)}
    </details></div>
    <div class="board-chat-compose">
      <textarea id="chatText" aria-label="Mensagem de teste" placeholder="Escreva uma mensagem"${locked}>${esc(draft)}</textarea>
      ${human?'<button class="primary" onclick="humanReply()">Enviar como atendente</button>':''}
      <button ${human?'':'class="primary" '}onclick="chatSend()"${locked}>${human?'Simular mensagem do cliente':'Enviar como cliente'}</button>
    </div>
</div></div>`;
  else target.innerHTML=`<div class="chat-title"><h2>Central de atendimento</h2><span>Ambiente de teste · WhatsApp desconectado</span></div>
  <div class="chat-grid">
    <article>
      <h3>Conversas</h3>
      <p><b>${esc(customer)}</b> ${customerBadge(chatCustomerIdentity())}</p>${chatProfileControl()}
      <small>${human?'Intervenção humana':active?'IA ativa':'IA desconectada'}</small>
      ${aiPanel()}<hr>
      <button onclick="toggleHuman()">${human?'Devolver à IA':'Assumir atendimento'}</button>
      ${typeof siteControl==="function"?siteControl():""}<button onclick="resetChat()"${locked}>Nova conversa de teste</button>
      ${autoAcceptControl()}
    </article>
    <article>
      <div class="chat-header wa-preview-header"><span class="wa-preview-avatar" aria-hidden="true">PA</span><span class="wa-preview-name"><b>Prensa Americana</b><small>Prévia da conversa de ${esc(customer)}</small></span><span class="wa-preview-label">SIMULAÇÃO</span></div>
      <div class="chat-log wa-chat-log" aria-label="Prévia das mensagens no WhatsApp do cliente">${messages}${aiBusy?whatsappPreviewTyping():''}</div>
      ${typeof audioCompose==='function'?audioCompose():''}
      <input id="chatText" placeholder="Digite uma mensagem de teste…" value="${esc(draft)}"${locked} onkeydown="if(event.key==='Enter')chatSend()">
      <button class="primary" onclick="chatSend()"${locked}>${aiBusy?'Aguarde…':'Enviar como cliente'}</button>
      ${human?'<button onclick="humanReply()">Responder como atendente</button>':''}
    </article>
    <article>${returnCouponPanel(chatCustomerIdentity())}${chatOrderPanel(locked)}</article>
  </div>`;
  const productList=document.querySelector('#manualCatalogRows');
  if(productList)productList.scrollTop=productScroll;
  const log=document.querySelector('.chat-log');
  if(log&&compact)restoreReading(log,chat,document.querySelector('#boardChat .to-end'));
  else if(log)log.scrollTop=log.scrollHeight;
  if(aiStatus===null&&!aiStatusBusy)checkAi();
}


