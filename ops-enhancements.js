(()=>{
  'use strict';
  const $=(selector,root=document)=>root.querySelector(selector);
  const escHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const moneyPt=value=>'R$ '+new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value)||0);
  const safeRead=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
  const safeWrite=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
  const minutesSince=value=>Number.isFinite(value)?Math.max(0,Math.floor((Date.now()-value)/60000)):0;
  const when=value=>Number.isFinite(value)?new Date(value).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}):'—';
  const phoneLabel=value=>{const digits=String(value||'').replace(/\D/g,'');return digits.length>=10?'('+digits.slice(0,2)+') '+digits.slice(2,-4)+'-'+digits.slice(-4):(value||'Não informado')};
  const displayStages=['Novos','Novos','Em preparo','Pronto para entrega','Em entrega','Finalizados'];
  stages.splice(0,stages.length,...displayStages);
  window.money=moneyPt;

  let activeLane=Math.min(4,Math.max(0,Number(localStorage.getItem('gerencia-mobile-lane'))||0));
  let showOlderFinalized=false,highlightedOrderId='';
  let toastTimer=0,toastUndo=null,alertAudio=null,repeatTimer=0;
  let seenOrderIds=new Set(orders.map(order=>String(order.id)));
  let alertSettings=safeRead('gerencia-alert-settings-v1',{sound:{new:true,late:true,ready:true},repeatSeconds:60,readyMinutes:12});
  const acknowledged=new Set(safeRead('gerencia-alert-ack-v1',[]));
  const kdsChecks=safeRead('gerencia-kds-checks-v1',{});
  const stageNames=['Novos','Em preparo','Pronto para entrega','Em entrega','Finalizados'];
  const stageAt=(order,key,fallback)=>Number(order?.stageTimes?.[key])||order?.customerUpdates?.find(update=>update.event===key)?.at||fallback;
  const prepStart=order=>stageAt(order,'preparing',order.createdAt||Date.now());
  const readyStart=order=>stageAt(order,'ready',order.stageTimes?.ready||order.customerUpdates?.find(update=>update.event==='ready_for_pickup')?.at||order.createdAt||Date.now());
  const deliveryStart=order=>stageAt(order,'out_for_delivery',order.stageTimes?.out_for_delivery||order.createdAt||Date.now());

  function toast(message,undo){
    let box=$('#opsToast');
    if(!box){box=document.createElement('div');box.id='opsToast';box.className='ops-toast';box.setAttribute('role','status');document.body.append(box)}
    clearTimeout(toastTimer);toastUndo=undo||null;
    box.innerHTML='<span>'+escHtml(message)+'</span>'+(undo?'<button type="button" id="opsUndo">Desfazer</button>':'');
    box.hidden=false;
    if(undo)$('#opsUndo',box).onclick=()=>{const action=toastUndo;toastUndo=null;clearTimeout(toastTimer);box.hidden=true;action?.()};
    toastTimer=setTimeout(()=>{box.hidden=true;toastUndo=null},6500);
  }

  function beep(kind='new'){
    if(!alertSettings.sound?.[kind])return;
    try{
      alertAudio??=new (window.AudioContext||window.webkitAudioContext)();
      if(alertAudio.state==='suspended')alertAudio.resume();
      const oscillator=alertAudio.createOscillator(),gain=alertAudio.createGain();
      oscillator.type='sine';oscillator.frequency.value=kind==='late'?880:kind==='ready'?660:740;
      gain.gain.setValueAtTime(.0001,alertAudio.currentTime);gain.gain.exponentialRampToValueAtTime(.12,alertAudio.currentTime+.015);gain.gain.exponentialRampToValueAtTime(.0001,alertAudio.currentTime+.26);
      oscillator.connect(gain);gain.connect(alertAudio.destination);oscillator.start();oscillator.stop(alertAudio.currentTime+.27);
    }catch{}
  }
  function orderLabel(order){return '#'+escHtml(order.salonNumber||order.id)}
  function pendingOrders(){return orders.filter(order=>order.stage===0&&!order.cancelledAt)}
  function delayedOrders(){return orders.filter(order=>order.stage===2&&Number(order.deadline)<Date.now()&&!order.cancelledAt)}
  function readyOrders(){return orders.filter(order=>order.stage===3&&!order.cancelledAt)}
  function openTables(){return orders.filter(order=>order.channel==='Mesa'&&order.stage===5&&!order.tableClosedAt&&!order.cancelledAt)}
  function printPending(){return printJobs.filter(job=>job.status==='Pendente')}
  function alertRows(){
    return [
      ...pendingOrders().map(order=>({kind:'new',label:'Pedido novo aguardando aceite',detail:orderLabel(order)+' · '+(order.customer||order.channel||'Cliente'),action:()=>{tab='Pedidos';boardNewOverride=true;render();focusBoardOrder(order.id)}})),
      ...delayedOrders().map(order=>({kind:'late',label:'Pedido atrasado',detail:orderLabel(order)+' · '+lateDuration(order.deadline),action:()=>{tab='KDS';render()}})),
      ...readyOrders().map(order=>({kind:'ready',label:order.channel==='Balcão'?'Retirada pronta':'Pronto há '+minutesSince(order.stageTimes?.ready||order.customerUpdates?.find(update=>update.event==='ready_for_pickup')?.at||order.createdAt)+' min',detail:orderLabel(order)+' · '+(order.channel==='Mesa'?'mesa '+order.table:order.channel==='Balcão'?'retirada':'aguardando saída'),action:()=>{tab='Expedição';render()}})),
      ...printPending().map(job=>({kind:'print',label:'Impressão pendente',detail:orderLabel(orders.find(order=>order.id===job.orderId)||{id:job.orderId})+' · '+job.station,action:()=>{tab='Impressão';render()}})),
      ...openTables().map(order=>({kind:'table',label:'Mesa aguardando conta',detail:'Mesa '+(order.table||'—')+' · '+orderLabel(order),action:()=>{tab='Salão';render()}}))
    ];
  }
  function alertCenter(){
    const rows=alertRows();
    let root=$('#opsAlertCenter');
    if(!root){root=document.createElement('details');root.id='opsAlertCenter';root.className='ops-alert-center';$('#storeControls')?.append(root)}
    root.innerHTML='<summary aria-label="Central de alertas">♧ <span>Alertas</span><b>'+rows.length+'</b></summary><div class="ops-alert-popover"><h2>Alertas da operação</h2>'+
      (rows.map((row,index)=>'<button type="button" data-alert-index="'+index+'"><b>'+escHtml(row.label)+'</b><small>'+escHtml(row.detail)+'</small></button>').join('')||'<p>Nenhum alerta ativo.</p>')+
      '<details class="ops-alert-settings"><summary>Som e repetição</summary><label>Repetir avisos<select id="opsRepeat">'+[30,60,120,300].map(seconds=>'<option value="'+seconds+'" '+(Number(alertSettings.repeatSeconds)===seconds?'selected':'')+'>'+seconds+' s</option>').join('')+'</select></label><label>Aviso de pronto parado<select id="opsReadyMinutes">'+[5,10,12,15,20,30].map(minutes=>'<option value="'+minutes+'" '+(Number(alertSettings.readyMinutes)===minutes?'selected':'')+'>'+minutes+' min</option>').join('')+'</select></label>'+[['new','Pedido novo'],['late','Atraso'],['ready','Pedido pronto']].map(([key,label])=>'<label class="ops-sound-row"><input type="checkbox" data-sound="'+key+'" '+(alertSettings.sound?.[key]?'checked':'')+'> Som: '+label+'</label>').join('')+'</details></div>';
    root.querySelectorAll('[data-alert-index]').forEach(button=>button.onclick=()=>{const row=rows[Number(button.dataset.alertIndex)];root.open=false;row?.action()});
    $('#opsRepeat',root)?.addEventListener('change',event=>{alertSettings.repeatSeconds=Number(event.target.value);safeWrite('gerencia-alert-settings-v1',alertSettings)});
    $('#opsReadyMinutes',root)?.addEventListener('change',event=>{alertSettings.readyMinutes=Number(event.target.value);safeWrite('gerencia-alert-settings-v1',alertSettings)});
    root.querySelectorAll('[data-sound]').forEach(input=>input.addEventListener('change',()=>{alertSettings.sound[input.dataset.sound]=input.checked;safeWrite('gerencia-alert-settings-v1',alertSettings);if(input.checked)beep(input.dataset.sound)}));
  }
  function notificationBanner(order){
    let banner=$('#opsIncomingBanner');
    if(!banner){banner=document.createElement('section');banner.id='opsIncomingBanner';banner.className='ops-incoming-banner';banner.setAttribute('role','alert');document.body.append(banner)}
    banner.innerHTML='<div><small>NOVO PEDIDO · aguardando aceite</small><strong>Pedido '+orderLabel(order)+'</strong><span>'+escHtml(order.customer||'Cliente a identificar')+' · '+escHtml(order.channel||'Modalidade não informada')+' · '+moneyPt(Number(order.total)||0)+'</span></div><button class="primary" type="button" id="opsAcceptIncoming">Aceitar pedido</button><button type="button" id="opsDismissIncoming">Dispensar aviso</button>';
    banner.hidden=false;
    $('#opsAcceptIncoming',banner).onclick=()=>acceptIncoming(order.id);
    $('#opsDismissIncoming',banner).onclick=()=>{acknowledged.add(String(order.id));safeWrite('gerencia-alert-ack-v1',[...acknowledged]);banner.hidden=true};
    beep('new');
  }
  function acceptIncoming(id){
    const order=orders.find(item=>item.id===id&&item.stage===0);if(!order)return;
    const before=structuredClone(order);order.stage=autoAcceptEnabled()?2:1;order.stageTimes={...(order.stageTimes||{}),confirmed:Date.now()};
    if(order.stage===2){order.stageTimes.preparing=Date.now();recordOrderUpdate(order,'preparing');queuePrint(order)}
    acknowledged.add(String(id));safeWrite('gerencia-alert-ack-v1',[...acknowledged]);$('#opsIncomingBanner')?.setAttribute('hidden','');tab='Pedidos';highlightedOrderId=String(id);save();
    toast(orderLabel(order)+' aceito — foi para '+displayStages[order.stage],()=>{Object.assign(order,before);save()});
  }
  const baseAdvance=window.advance;
  window.advance=function(id,...args){
    const order=orders.find(item=>item.id===id);if(!order)return baseAdvance.call(this,id,...args);
    const before=structuredClone(order),from=order.stage;const result=baseAdvance.call(this,id,...args);const current=orders.find(item=>item.id===id);
    if(current&&current.stage!==from){
      const key=['created','confirmed','preparing','ready','out_for_delivery','completed'][current.stage]||'changed';current.stageTimes={...(current.stageTimes||{}),[key]:Date.now()};
      const printBefore=safeRead('gerencia-print-v1',[]).map(job=>job.id);
      highlightedOrderId=String(current.id);baseSave.call(window);
      toast(orderLabel(current)+' avançou para '+displayStages[current.stage],()=>{Object.assign(current,before);printJobs=printJobs.filter(job=>printBefore.includes(job.id));printSave();save()});
      if(current.stage===5)processReturnCoupons();
      if(current.stage===3)beep('ready');
    }
    return result;
  };
  const baseSave=window.save;
  window.save=function(...args){const before=seenOrderIds;const result=baseSave.apply(this,args);const fresh=orders.filter(order=>!before.has(String(order.id))&&order.stage===0);seenOrderIds=new Set(orders.map(order=>String(order.id)));fresh.forEach(order=>{if(!acknowledged.has(String(order.id)))notificationBanner(order)});alertCenter();return result};

  function attentionChips(){
    const counts=[['Atrasados',delayedOrders().length,'late'],['Aguardando aceite',pendingOrders().length,'accept'],['Pagamento pendente',orders.filter(order=>awaitingOnlinePayment(order)).length,'payment']].filter(item=>item[1]);
    const existing=$('.ops-attention-chips');existing?.remove();if(!counts.length)return;
    const root=document.createElement('div');root.className='ops-attention-chips';root.innerHTML=counts.map(([label,count,kind])=>'<span class="ops-chip ops-chip-'+kind+'">'+label+' <b>'+count+'</b></span>').join('');$('.kanban-toolbar')?.after(root);
  }
  function mobileLaneTabs(){
    const grid=$('#kanbanColumns');if(!grid)return;
    const lanes=[...grid.children].filter(item=>item.tagName==='SECTION');
    const existing=$('.ops-mobile-lanes');existing?.remove();
    lanes.forEach((lane,index)=>lane.dataset.laneIndex=String(index));
    const counts=stageNames.map((_,index)=>orders.filter(order=>!order.cancelledAt&&(index===0?order.stage<=1:order.stage===index+1)).length);
    const root=document.createElement('div');root.className='ops-mobile-lanes';root.setAttribute('role','tablist');root.setAttribute('aria-label','Etapas do pedido');
    root.innerHTML=stageNames.map((name,index)=>'<button type="button" role="tab" data-lane="'+index+'" aria-selected="'+(index===activeLane)+'"><span>'+name+'</span><b>'+counts[index]+'</b></button>').join('');
    root.querySelectorAll('[data-lane]').forEach(button=>button.onclick=()=>selectLane(Number(button.dataset.lane)));
    $('.kanban-toolbar')?.after(root);
    lanes.forEach((lane,index)=>lane.classList.toggle('ops-lane-active',index===activeLane));
    const scroll=$('.board-lanes-scroll');if(scroll&&!scroll.dataset.opsSwipe){scroll.dataset.opsSwipe='1';let startX=0;scroll.addEventListener('touchstart',event=>{startX=event.changedTouches[0]?.clientX||0},{passive:true});scroll.addEventListener('touchend',event=>{const delta=(event.changedTouches[0]?.clientX||startX)-startX;if(Math.abs(delta)>55)selectLane(activeLane+(delta<0?1:-1))},{passive:true})}
  }
  function selectLane(index){activeLane=Math.max(0,Math.min(4,index));localStorage.setItem('gerencia-mobile-lane',String(activeLane));document.querySelectorAll('#kanbanColumns>section').forEach((lane,i)=>lane.classList.toggle('ops-lane-active',i===activeLane));document.querySelectorAll('.ops-mobile-lanes [data-lane]').forEach(button=>button.setAttribute('aria-selected',String(Number(button.dataset.lane)===activeLane)));}
  function orderCardExtra(order){
    const items=Array.isArray(order.items)?order.items:[],quantity=items.reduce((sum,item)=>sum+(Number(item.quantity)||1),0);
    const summary=items.slice(0,3).map(item=>(item.quantity||1)+'× '+item.name+(item.adds?.length?' + '+item.adds.map(add=>add.name).join(', '):'')+(item.removes?.length?' · sem '+item.removes.join(', '):'')).join('<br>')+(items.length>3?'<br>+'+(items.length-3)+' itens':'');
    const notes=[order.notes,order.observation,order.deliveryNotes,...items.map(item=>item.notes)].filter(Boolean).join(' · ');
    const pay=order.channel==='Balcão'&&order.stage<5&&order.onlineStatus!=='paid'?'Pagamento na loja':order.payment?paymentLabel(order.channel,order.payment):'A informar';
    const paymentStatus=order.channel==='Balcão'&&order.stage<5&&order.onlineStatus!=='paid'?'Escolha ao retirar':order.onlineStatus==='paid'||order.paymentStatus==='paid'||order.paidAt||order.stage===5?'Pago':awaitingOnlinePayment(order)?'Pendente':'A receber';
    const late=order.stage===2&&Number(order.deadline)<Date.now();
    return '<div class="ops-order-meta">'+(order.stage===5?'<span>Pedido de '+new Date(order.completedAt||order.createdAt||Date.now()).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})+'</span>':'<span>Chegou há '+minutesSince(order.createdAt)+' min</span>')+'<span>'+quantity+' '+(quantity===1?'item':'itens')+'</span><b>'+escHtml(pay)+' · '+paymentStatus+'</b><strong>'+moneyPt(order.total||0)+'</strong></div>'+(order.stage===2&&Number(order.deadline)<Date.now()?'<div class="ops-order-note ops-late-time">Atrasado há '+minutesSince(Number(order.deadline))+' min</div>':'')+
      (summary?'<div class="ops-order-items">'+summary+'</div>':'<div class="ops-order-items">Itens não registrados</div>')+
      (notes?'<div class="ops-order-note"><b>OBS</b> '+escHtml(notes)+'</div>':'');
  }
  const baseCard=window.card;
  window.card=function(order,kds=false){
    const html=baseCard.call(this,order,kds);if(kds)return html;
    return html.replace('</article>',orderCardExtra(order)+'</article>');
  };
  const baseBoard=window.boardView;
  window.boardView=function(...args){const result=baseBoard.apply(this,args);enhanceBoard();return result};
  function sortLaneCards(){
    document.querySelectorAll('#kanbanColumns>section').forEach((lane,index)=>{
      if(index===4)return;
      const cards=[...lane.querySelectorAll(':scope>[data-kanban-order]')];cards.sort((left,right)=>{
        const a=orders.find(order=>String(order.id)===left.dataset.kanbanOrder),b=orders.find(order=>String(order.id)===right.dataset.kanbanOrder);if(!a||!b)return 0;
        const lateA=a.stage===2&&a.deadline<Date.now(),lateB=b.stage===2&&b.deadline<Date.now();return Number(lateB)-Number(lateA)||(a.createdAt||0)-(b.createdAt||0);
      });cards.forEach(card=>lane.append(card));
    });
  }
  function enhanceBoard(){
    const workspace=$('.order-workspace');if(!workspace)return;
    attentionChips();mobileLaneTabs();sortLaneCards();
    const reopen=$('.board-chat-reopen');if(reopen){const unread=Array.isArray(demoContacts)?demoContacts.filter(contact=>contact.unread).length:0;reopen.innerHTML='‹ WhatsApp'+(unread?' <b class="ops-nav-badge">'+unread+'</b>':'')}
    if(highlightedOrderId){const highlighted=[...document.querySelectorAll('#kanbanColumns [data-kanban-order]')].find(card=>card.dataset.kanbanOrder===highlightedOrderId);if(highlighted){highlighted.classList.add('ops-order-highlight');setTimeout(()=>highlighted.classList.remove('ops-order-highlight'),4500);highlightedOrderId=''}}
    const status=$('#kanbanSalonStatus');if(status){const label=document.createElement('span');label.id='kanbanSalonStatus';label.className='ops-status-pill';label.setAttribute('role','status');label.textContent=salonSyncLabel();status.replaceWith(label)}
    document.querySelectorAll('.auto-accept').forEach(label=>{
      const input=$('input',label),count=pendingOrders().length;
      label.title=input?.checked?'Os pedidos válidos entram direto em preparo.':'Os pedidos novos aguardam aceite manual.';
      let detail=$('.ops-auto-detail',label);if(!detail){detail=document.createElement('small');detail.className='ops-auto-detail';label.append(detail)}
      detail.textContent=input?.checked&&count?count+' aguardando aceite manual':'';
    });
    const autoCourierLabel=$('#kanbanColumns>section:nth-child(3) .auto-accept');
    if(autoCourierLabel){autoCourierLabel.title='Quando o pedido fica pronto, solicita a moto automaticamente.';let detail=$('.ops-auto-detail',autoCourierLabel);if(!detail){detail=document.createElement('small');detail.className='ops-auto-detail';autoCourierLabel.append(detail)}const count=readyOrders().filter(order=>order.channel==='Delivery'&&!order.requested).length;detail.textContent=autoCourier&&count?count+' pronto(s), sem solicitação confirmada':'';}
    const finalLane=$('#kanbanColumns>section:nth-child(5)');if(finalLane){let older=finalLane.querySelector('.ops-older-toggle');if(!older){older=document.createElement('button');older.className='ops-older-toggle';older.type='button';finalLane.append(older)}const today=localBusinessDate();let oldCount=0;finalLane.querySelectorAll('[data-kanban-order]').forEach(card=>{const order=orders.find(item=>String(item.id)===card.dataset.kanbanOrder),isToday=localBusinessDate(order?.completedAt||order?.createdAt||Date.now())===today;if(!isToday)oldCount++;card.hidden=!isToday&&!showOlderFinalized});older.hidden=!oldCount;older.textContent=showOlderFinalized?'Ocultar anteriores':'Ver anteriores ('+oldCount+')';older.onclick=()=>{showOlderFinalized=!showOlderFinalized;enhanceBoard()};}
  }
  function renderKds(){
    const queue=orders.filter(order=>order.stage===2&&!order.cancelledAt).sort((a,b)=>Number(b.channel==='Mesa')-Number(a.channel==='Mesa')||(a.createdAt||0)-(b.createdAt||0));
    screen.innerHTML='<div class="ops-section-head"><div><h2>Cozinha</h2><p>Fila: mesas primeiro; depois, o pedido mais antigo.</p></div><span>'+queue.length+' na fila</span></div><div class="ops-kds-list">'+(queue.map(order=>{
      const lines=(order.items||[]).map((item,index)=>{const key=order.id+':'+index;return '<label class="ops-kds-item"><input type="checkbox" '+(kdsChecks[key]?'checked':'')+' onchange="window.opsCheckKds(\''+key+'\',this.checked)"><span><b>'+item.quantity+'× '+escHtml(item.name)+'</b>'+item.adds.map(add=>'<small>+ '+escHtml(add.name)+'</small>').join('')+item.removes.map(remove=>'<small class="manual-removal">SEM '+escHtml(remove)+'</small>').join('')+(item.notes?'<small><b>OBS:</b> '+escHtml(item.notes)+'</small>':'')+'</span></label>'}).join('');
      const elapsed=minutesSince(prepStart(order));const observation=[order.notes,order.observation,...(order.items||[]).map(item=>item.notes)].filter(Boolean).join(' · ');
      return '<article class="ops-kds-card '+(order.deadline<Date.now()?'late':'')+'" data-kds-order="'+order.id+'"><header><b>'+orderLabel(order)+'</b><span data-kds-clock="'+order.id+'">em preparo há '+elapsed+' min</span></header><p>'+escHtml(order.channel==='Mesa'?'Mesa '+(order.table||'—'):order.channel==='Balcão'?'Retirada':'Entrega')+'</p>'+(observation?'<div class="ops-order-note"><b>OBS</b> '+escHtml(observation)+'</div>':'')+'<div class="ops-kds-items">'+(lines||'<p>Pedido sem itens cadastrados.</p>')+'</div><button class="primary" onclick="advance('+order.id+')">Marcar preparo concluído</button></article>';
    }).join('')||'<div class="ops-empty"><b>Fila vazia</b><p>Nenhum pedido está em preparo. Pedidos aceitos aparecem aqui.</p></div>')+'</div>';
  }
  window.opsCheckKds=(key,value)=>{kdsChecks[key]=Boolean(value);safeWrite('gerencia-kds-checks-v1',kdsChecks)};
  function renderDispatch(){
    const waiting=orders.filter(order=>order.stage===3&&!order.cancelledAt).sort((a,b)=>(a.stageTimes?.ready||a.createdAt)-(b.stageTimes?.ready||b.createdAt));
    const route=orders.filter(order=>order.stage===4&&!order.cancelledAt).sort((a,b)=>(a.stageTimes?.out_for_delivery||a.createdAt)-(b.stageTimes?.out_for_delivery||b.createdAt));
    const block=(title,list,kind)=>'<section class="ops-dispatch-block"><h3>'+title+' <span>'+list.length+'</span></h3><div class="ops-dispatch-list">'+(list.map(order=>'<article class="ops-dispatch-card"><header><b>'+orderLabel(order)+'</b><span>'+(kind==='ready'?'pronto há '+minutesSince(readyStart(order))+' min':'em rota há '+minutesSince(deliveryStart(order))+' min')+'</span></header><p>'+escHtml(order.customer||'Cliente')+' · '+escHtml(order.channel==='Mesa'?'Mesa '+(order.table||'—'):order.channel==='Balcão'?'Retirada':'Entrega')+'</p>'+(kind==='route'?'<p>Motoboy · '+escHtml(order.courierName||order.driver||'Aguardando identificação')+'</p>':'')+'<ul>'+(order.items||[]).map(item=>'<li>'+item.quantity+'× '+escHtml(item.name)+'</li>').join('')+'</ul><div class="ops-dispatch-actions">'+(kind==='ready'?'<button class="primary" onclick="advance('+order.id+')">'+(order.channel==='Balcão'?'Avisar retirada / entregar':'Chamar moto')+'</button>':'<button onclick="showSimulatedTracking('+order.id+')">Ver entrega</button>')+'<button onclick="openOrderDetail('+order.id+')">Detalhes</button></div></article>').join('')||'<div class="ops-empty"><b>Nenhum pedido '+(kind==='ready'?'aguardando saída':'em rota')+'</b><p>'+(kind==='ready'?'Pedidos marcados como prontos aparecem aqui.':'Pedidos coletados aparecem aqui.')+'</p></div>')+'</div></section>';
    screen.innerHTML='<div class="ops-section-head"><h2>Expedição</h2><span>'+waiting.length+' aguardando · '+route.length+' em rota</span></div><div class="ops-dispatch-grid">'+block('Aguardando saída',waiting,'ready')+block('Em rota',route,'route')+'</div>';
  }

  const baseOpenDetail=window.openOrderDetail;
  window.openOrderDetail=function(id){
    const order=orders.find(item=>item.id===id);if(!order)return baseOpenDetail.call(this,id);
    const dialog=$('#orderDetail'),items=order.items||[],subtotal=items.reduce((sum,item)=>sum+(Number(item.cents)||0),0),fee=order.paymentFeeCents??paymentFeeCents(order.channel,order.payment),freight=order.freightCents??0,total=order.total??(subtotal+freight+fee-(order.freightDiscountCents||0))/100;
    const timeline=[['Recebido',order.createdAt],['Aceito',order.stageTimes?.confirmed],['Em preparo',stageAt(order,'preparing',null)],['Pronto para entrega',stageAt(order,'ready',stageAt(order,'ready_for_pickup',null))],['Em entrega',stageAt(order,'out_for_delivery',null)],['Finalizado',order.completedAt]].filter(([,at])=>Number.isFinite(at));
    const rows=items.map(item=>'<li><b>'+item.quantity+'× '+escHtml(item.name)+'</b> <span>'+moneyPt(item.cents/100)+'</span>'+item.adds.map(add=>'<small>+ '+escHtml(add.name)+'</small>').join('')+item.removes.map(remove=>'<small class="manual-removal">SEM '+escHtml(remove)+'</small>').join('')+(item.notes?'<small><b>Observação:</b> '+escHtml(item.notes)+'</small>':'')+'</li>').join('');
    const payStatus=order.channel==='Balcão'&&order.stage<5&&order.onlineStatus!=='paid'?'Escolha ao retirar':order.onlineStatus==='paid'||order.paymentStatus==='paid'||order.paidAt?'Pago':awaitingOnlinePayment(order)?'Pagamento pendente':order.stage===5?'Pago':'A receber';
    const print=printJobs.filter(job=>job.orderId===order.id),canAdvance=order.stage<5&&!awaitingOnlinePayment(order);
    dialog.innerHTML='<div class="ops-detail-head"><div><h2 id="orderDetailTitle">Pedido '+orderLabel(order)+'</h2><span>'+displayStages[order.stage]+' · '+minutesSince(order.createdAt)+' min desde a chegada</span></div><button type="button" onclick="document.querySelector(\'#orderDetail\').close()">Fechar</button></div><div class="ops-detail-grid"><dl><dt>Cliente</dt><dd>'+escHtml(order.customer||'A informar')+'</dd><dt>Telefone</dt><dd>'+(order.customerPhone?'<a href="tel:'+escHtml(order.customerPhone)+'">'+escHtml(order.customerPhone)+'</a>':'Não informado')+'</dd><dt>Local</dt><dd>'+escHtml(order.channel==='Mesa'?'Mesa '+(order.table||'—'):order.channel==='Delivery'?[order.address,order.cep].filter(Boolean).join(' · '):'Retirada no balcão')+'</dd><dt>Pagamento</dt><dd>'+escHtml(order.payment?paymentLabel(order.channel,order.payment):'A informar')+' · '+payStatus+(order.changeFor?' · Troco para '+moneyPt(order.changeFor):'')+'</dd><dt>Total</dt><dd><b>'+moneyPt(total)+'</b></dd></dl><section><h3>Itens e observações</h3><ul class="ops-detail-items">'+(rows||'<li>Itens não registrados.</li>')+'</ul>'+(order.notes||order.observation||order.deliveryNotes?'<p class="ops-order-note"><b>Observação</b> '+escHtml([order.notes,order.observation,order.deliveryNotes].filter(Boolean).join(' · '))+'</p>':'')+'<h3>Linha do tempo</h3><ol class="ops-timeline">'+timeline.map(([label,at])=>'<li><b>'+label+'</b><time>'+when(at)+'</time></li>').join('')+'</ol></section></div><div class="ops-detail-actions">'+(canAdvance?'<button class="primary" onclick="advance('+order.id+');openOrderDetail('+order.id+')">Avançar para '+escHtml(displayStages[order.stage+1])+'</button>':'')+(print.length?print.map(job=>'<button onclick="printTicket('+job.id+')">Imprimir '+escHtml(job.station)+'</button>').join(''):'<button '+(order.stage<2?'disabled':'')+' onclick="queuePrint(orders.find(item=>item.id==='+order.id+'));render()">Gerar impressão</button>')+(order.customerPhone?'<a class="ops-call-link" href="tel:'+escHtml(order.customerPhone)+'">Chamar cliente</a>':'<span>Telefone do cliente não informado</span>')+'</div>';
    dialog.showModal();
  };

  const baseSalon=window.salonView;
  window.salonView=function(...args){const result=baseSalon.apply(this,args);document.querySelectorAll('.salon-table').forEach(card=>{
    const id=card.querySelector('input[name=tableGroup]')?.value,group=salonGroups().find(tables=>tables[0]===id)||[id],open=openTableOrders(group);if(!open.length)return;
    const oldest=Math.min(...open.map(order=>order.createdAt||Date.now())),people=Math.max(0,...open.map(order=>Number(order.peopleCount||order.people)||0));
    const status=open.every(order=>order.stage===5)?'Aguardando conta':open.some(order=>order.stage===3)?'Pronto para entrega':open.some(order=>order.stage===4)?'Em entrega':'Em preparo';
    const meta=document.createElement('div');meta.className='ops-table-meta';meta.innerHTML='<span>Ocupada há '+minutesSince(oldest)+' min</span><span>'+ (people?people+' pessoas':'Pessoas não informadas')+'</span><b>'+status+'</b>';
    card.querySelector('.salon-status')?.after(meta);if(status==='Aguardando conta')card.classList.add('ops-table-checkout');
  });return result};

  const baseCashView=window.cashView;
  window.cashView=function(...args){const result=baseCashView.apply(this,args),cash=readCash();if(cash?.status!=='open')return result;
    const sales=cashSales(cash),totals={Pix:0,Cartão:0,Dinheiro:0};sales.forEach(order=>{const pay=String(order.payment||'').toLowerCase(),key=pay==='pix'?'Pix':pay==='dinheiro'||pay==='cash'?'Dinheiro':['cartao','crédito','credito','débito','debito'].some(word=>pay.includes(word))?'Cartão':'';if(key)totals[key]+=Math.round((Number(order.total)||0)*100)});
    const expected=cashExpectedCents(cash),open=orders.filter(order=>order.stage<5&&!order.cancelledAt&&localBusinessDate(order.createdAt||Date.now())===cash.businessDate);
    const panel=$('.cash-panel');if(panel){const form=panel.querySelector('form:last-child');if(form){const summary=document.createElement('section');summary.className='ops-cash-review';summary.innerHTML='<h3>Fechamento por pagamento</h3><p><span>Pix</span><b>'+moneyPt(totals.Pix/100)+'</b></p><p><span>Cartão</span><b>'+moneyPt(totals['Cartão']/100)+'</b></p><p><span>Dinheiro</span><b>'+moneyPt(totals.Dinheiro/100)+'</b></p><p><span>Dinheiro esperado</span><b>'+moneyPt(expected/100)+'</b></p><p><span>Divergência com o valor contado</span><b id="opsCashDiff">Informe o valor contado</b></p><div class="ops-cash-open">'+(open.length?'<b>'+open.length+' pedido(s) ainda em aberto</b><span>Ficarão fora deste caixa. O fechamento continua disponível.</span>':'Nenhum pedido em aberto.')+'</div>';form.before(summary);const counted=form.elements.counted;counted?.addEventListener('input',()=>{const cents=Math.round((Number(String(counted.value).replace(',','.'))||0)*100)-expected;$('#opsCashDiff').textContent=moneyPt(cents/100)})}}
    return result};
  const baseCloseCash=window.closeCash;
  window.closeCash=function(form,...args){const c=readCash(),open=c?orders.filter(order=>order.stage<5&&!order.cancelledAt&&localBusinessDate(order.createdAt||Date.now())===c.businessDate):[];if(open.length&&!confirm('Há '+open.length+' pedido(s) ainda em aberto. Eles ficarão fora deste caixa. Deseja continuar com o fechamento?'))return;return baseCloseCash.call(this,form,...args)};

  const basePrintView=window.printView;
  window.printView=function(...args){const result=basePrintView.apply(this,args);document.querySelectorAll('#screen .menu-grid article').forEach(article=>{
    const heading=article.querySelector('h3'),match=heading?.textContent.match(/#(\d+)/),job=match&&printJobs.find(item=>item.orderId===Number(match[1])&&item.station===heading.textContent.split('·').slice(1).join('·').trim());const button=[...article.querySelectorAll('button')].find(item=>item.textContent.includes('Confirmar impressão física'));
    if(button&&job?.status==='Impressão confirmada'){button.disabled=true;button.textContent='Confirmada às '+when(job.confirmedAt||job.confirmedAtMs||job.created);button.classList.add('ops-print-confirmed')}
    else if(button&&job){button.onclick=()=>confirmPrintJob(job.id)}
  });return result};
  window.confirmPrintJob=function(id){const job=printJobs.find(item=>item.id===id);if(!job||job.status==='Impressão confirmada')return;job.status='Impressão confirmada';job.confirmedAt=Date.now();printSave();render()};

  const baseOpenCatalog=window.openCatalogEditor;
  window.openCatalogEditor=function(index,...args){const result=baseOpenCatalog.apply(this,[index,...args]);const product=menu[index],dialog=$('#catalogEditor');if(product?._draft&&dialog){const price=$('[name=price]',dialog),minutes=$('[name=minutes]',dialog),button=$('button.primary',dialog);if(price)price.value='';if(minutes)minutes.value='';if(button)button.textContent='Salvar produto'}return result};

  let posPeopleCount=0;
  const basePosView=window.posView;
  window.posView=function(...args){const result=basePosView.apply(this,args);const fields=$('.pos-order-fields');if(fields){const inputs=[...fields.querySelectorAll('input')],phone=inputs.find(input=>input.type==='tel'),ddd=inputs.find(input=>input.inputMode==='numeric'&&input.maxLength===2),name=$('#posCustomerName');if(phone){phone.id='posPhoneInput';phone.required=true;phone.setAttribute('aria-required','true');phone.setAttribute('autocomplete','tel-national');phone.insertAdjacentHTML('afterend','<small class="ops-field-error" id="posPhoneError"></small>');phone.addEventListener('input',()=>{$('#posPhoneError').textContent='';phone.value=phone.value.replace(/[^0-9]/g,'').slice(0,9)})}if(ddd){ddd.required=true;ddd.setAttribute('aria-required','true');ddd.addEventListener('input',()=>{ddd.value=ddd.value.replace(/[^0-9]/g,'').slice(0,2)})}if(name){name.required=true;name.setAttribute('aria-required','true');name.insertAdjacentHTML('afterend','<small class="ops-field-error" id="posNameError"></small>');name.addEventListener('input',()=>$('#posNameError').textContent='')}const table=fields.querySelector('select:not([onchange*="selectPosChannel"]):not([onchange*="posPayment"])');if(posChannel==='Mesa'&&table){table.required=true;table.id='posTableInput';table.insertAdjacentHTML('afterend','<small class="ops-field-error" id="posTableError"></small>')}fields.querySelectorAll('label').forEach(label=>{const first=label.firstChild;if(first?.nodeType===Node.TEXT_NODE&&label.querySelector('input[required],select[required]'))first.textContent=first.textContent.trim().replace(/\*?$/,'')+' * '})}if(posChannel==='Mesa'&&fields&&!$('#posPeopleCount')){const label=document.createElement('label');label.innerHTML='Pessoas * <input id="posPeopleCount" type="number" min="1" max="99" inputmode="numeric" value="'+(posPeopleCount||'')+'"><small class="ops-field-error" id="posPeopleError"></small>';fields.append(label);$('#posPeopleCount').oninput=event=>{posPeopleCount=Number(event.target.value)||0;$('#posPeopleError').textContent=posPeopleCount<1?'Informe quantas pessoas estão na mesa.':''}}const qty=$('#posQty');if(qty){qty.insertAdjacentHTML('afterend','<small class="ops-field-error" id="posQtyError"></small>');qty.addEventListener('input',()=>$('#posQtyError').textContent=Number(qty.value)>0?'':'A quantidade precisa ser maior que zero.')}return result};
  const baseLookup=window.posCustomerLookup;
  window.posCustomerLookup=function(value,...args){const previous=posCustomerName;const result=baseLookup.call(this,value,...args);if(previous){posCustomerName=previous;const name=$('#posCustomerName');if(name)name.value=previous}return result};
  const basePosAdd=window.posAdd;
  window.posAdd=function(...args){const input=$('#posQty'),q=Number(input?.value),error=$('#posQtyError');if(!Number.isInteger(q)||q<1||q>99){if(error)error.textContent='A quantidade precisa ser um número inteiro entre 1 e 99.';input?.focus();return}return basePosAdd.apply(this,args)};
  const basePosFinish=window.posFinish;
  window.posFinish=function(...args){
    const name=$('#posCustomerName'),phone=posCustomerPhone,ddd=posDDD,table=posChannel==='Mesa'?posTable:'',errors=[];
    document.querySelectorAll('.ops-field-error').forEach(node=>node.textContent='');
    if(!String(posCustomerName||'').trim()){const error=$('#posNameError');if(error)error.textContent='Informe o nome do cliente.';errors.push(name)}
    if(!phoneWithDDD(ddd,phone)){const error=$('#posPhoneError');if(error)error.textContent='Informe DDD e telefone com 8 ou 9 dígitos.';errors.push($('#posPhoneInput'))}
    if(posChannel==='Mesa'&&!table){const error=$('#posTableError');if(error)error.textContent='Selecione a mesa.';errors.push($('#posTableInput'))}
    if(posChannel==='Mesa'&&posPeopleCount<1){const error=$('#posPeopleError');if(error)error.textContent='Informe quantas pessoas estão na mesa.';errors.push($('#posPeopleCount'))}
    if(errors.length){errors.find(Boolean)?.focus?.();return}
    const before=new Set(orders.map(order=>order.id)),result=basePosFinish.apply(this,args);const added=orders.find(order=>!before.has(order.id));if(added&&posChannel==='Mesa')added.peopleCount=posPeopleCount;posPeopleCount=0;if(added){localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));render()}return result;
  };

  const baseFreightSave=window.saveFreightRates;
  const baseFreightView=window.freightSettingsView;
  window.freightSettingsView=function(...args){const result=baseFreightView.apply(this,args),form=$('.freight-settings form'),box=document.createElement('fieldset');if(form)form.querySelectorAll('input[name^="rate"]').forEach(field=>{field.type='text';field.inputMode='decimal';field.addEventListener('input',()=>{const clean=field.value.replace(/[^0-9,.]/g,'').replace(/([,.].*)[,.]/g,'$1').replace(/^([0-9]*[,.][0-9]{0,2}).*$/,'$1');if(clean!==field.value)field.value=clean;const error=field.parentElement.querySelector('.ops-field-error');if(error)error.remove()})});box.className='ops-freight-simulator';box.innerHTML='<legend>Simulador rápido de entrega</legend><label>Endereço ou CEP <input id="opsFreightAddress" autocomplete="street-address" placeholder="Rua e bairro ou CEP"></label><button type="button" id="opsFreightCheck">Calcular frete</button><p id="opsFreightResult" role="status">Informe o endereço ou CEP para consultar.</p>';form?.after(box);$('#opsFreightCheck')?.addEventListener('click',()=>{const value=$('#opsFreightAddress').value.trim(),cep=value.replace(/\D/g,'').length===8?value.replace(/\D/g,''):'';const area=deliveryAreaResult(cep?'':value,cep),cents=deliveryFreight(cep?'':value,cep);$('#opsFreightResult').textContent=area?.status==='inside'&&cents!==null?'Frete estimado: '+moneyPt(cents/100):deliveryAreaMessage(area)});return result};
  window.saveFreightRates=function(form,...args){
    const values=freightRates.map((_,index)=>form.elements['rate'+index].value.trim()),bad=values.findIndex(value=>value&&!/^\d{1,5}(?:[,.]\d{1,2})?$/.test(value));
    if(bad>=0){const field=form.elements['rate'+bad],small=field.closest('td')?.querySelector('.ops-field-error')||document.createElement('small');small.className='ops-field-error';small.textContent='Digite somente um valor em reais, como 12,50.';field.after(small);field.focus();return}
    const nums=values.map(value=>value?Math.round(Number(value.replace(',','.'))*100):null);for(let index=1;index<nums.length;index++)if(nums[index]!==null&&nums[index-1]!==null&&nums[index]>nums[index-1]*2+100){if(!confirm('O frete da faixa '+(index+1)+' é mais que o dobro da faixa anterior. Deseja salvar assim mesmo?'))return}
    return baseFreightSave.call(this,form,...args);
  };
  let movement=safeRead('gerencia-busy-mode-v1',{enabled:false,extraMinutes:10});
  const baseWindowsView=window.orderWindowsView;
  window.orderWindowsView=function(...args){const result=baseWindowsView.apply(this,args),form=$('#screen form');if(form){const check=()=>{for(const key of ['Delivery','Balcão']){const min=form.elements[key+'0'],max=form.elements[key+'1'];let error=max.closest('label')?.querySelector('.ops-field-error');if(!error){error=document.createElement('small');error.className='ops-field-error';max.after(error)}error.textContent=Number(min.value)>Number(max.value)?'O máximo precisa ser igual ou maior que o mínimo.':''}};form.querySelectorAll('input[type="number"]').forEach(field=>field.addEventListener('input',check));check();if(!$('#opsBusyMode')){const block=document.createElement('fieldset');block.innerHTML='<legend>Modo movimento</legend><label><input type="checkbox" id="opsBusyMode" '+(movement.enabled?'checked':'')+'> Cozinha cheia: somar minutos ao prazo informado</label><label>Minutos adicionais <input id="opsBusyMinutes" type="number" min="1" max="120" value="'+Number(movement.extraMinutes||10)+'"></label><p>Aplicado quando há 4 ou mais pedidos em preparo.</p>';form.append(block);$('#opsBusyMode').onchange=saveMovement;$('#opsBusyMinutes').onchange=saveMovement}}return result};
  function saveMovement(){movement={enabled:$('#opsBusyMode').checked,extraMinutes:Math.max(1,Math.min(120,Number($('#opsBusyMinutes').value)||10))};safeWrite('gerencia-busy-mode-v1',movement)}
  const baseWindowLabel=window.orderWindowLabel;
  window.orderWindowLabel=function(...args){const text=baseWindowLabel.apply(this,args);if(movement.enabled&&orders.filter(order=>order.stage===2&&!order.cancelledAt).length>=4)return text+' · movimento intenso, até +'+movement.extraMinutes+' min';return text};
  const baseWindowSave=window.saveOrderWindows;
  window.saveOrderWindows=function(form,...args){const next=Object.fromEntries(['Delivery','Balcão'].map(key=>[key,[Number(form.elements[key+'0'].value),Number(form.elements[key+'1'].value)]]));for(const [key,range] of Object.entries(next))if(!validOrderWindow(...range)){const field=form.elements[key+'1'];let error=field.closest('label')?.querySelector('.ops-field-error');if(!error){error=document.createElement('small');error.className='ops-field-error';field.after(error)}error.textContent='O máximo precisa ser igual ou maior que o mínimo.';field.focus();return}return baseWindowSave.call(this,form,...args)};

  function notificationPass(){
    alertCenter();
    const threshold=Math.max(1,Number(alertSettings.readyMinutes)||12),now=Date.now();
    const events=[...pendingOrders().filter(order=>!acknowledged.has(String(order.id))).map(order=>({kind:'new',id:String(order.id),at:order.createdAt||now})),...delayedOrders().map(order=>({kind:'late',id:String(order.id),at:order.deadline})),...readyOrders().filter(order=>minutesSince(readyStart(order))>=threshold).map(order=>({kind:'ready',id:String(order.id),at:readyStart(order)}))];
    const interval=Math.max(30,Number(alertSettings.repeatSeconds)||60)*1000;
    for(const event of events){const key=event.kind+':'+event.id,last=Number(safeRead('gerencia-alert-last-v1',{})[key]||0);if(now-last>=interval){beep(event.kind);const times=safeRead('gerencia-alert-last-v1',{});times[key]=now;safeWrite('gerencia-alert-last-v1',times)}}
    const pending=pendingOrders().find(order=>!acknowledged.has(String(order.id)));if(pending&&!$('#opsIncomingBanner:not([hidden])'))notificationBanner(pending);
  }
  function attachNavBadges(){
    document.querySelectorAll('#nav>button:not(.board-nav-toggle)').forEach(button=>{
      const name=button.getAttribute('aria-label')||button.textContent.trim(),count=name==='Pedidos'?pendingOrders().length:name==='Impressão'?printPending().length:0;
      button.querySelector('.ops-nav-badge')?.remove();if(count){const badge=document.createElement('b');badge.className='ops-nav-badge';badge.textContent=count;button.append(badge)}
    });
    const nav=$('#nav');nav?.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>setTimeout(()=>{if(tab==='Pedidos')boardChatOpen=false},0),{once:true}));
  }
  function addStageQuickLinks(){
    document.querySelectorAll('#nav>button').forEach(button=>{if(button.getAttribute('aria-label')==='Pedidos')button.setAttribute('aria-label','Pedidos · '+pendingOrders().length+' novos')});
  }
  function routeKey(section){return String(section||'Pedidos').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}
  const byRoute=new Map(tabs.map(section=>[routeKey(section),section]));byRoute.set('pdv','PDV');
  const baseRender=window.render;
  let rendering=false,lastRoute='';
  window.render=function(...args){
    if(rendering)return baseRender.apply(this,args);rendering=true;if(tab==='Pedidos'&&window.matchMedia('(max-width: 900px)').matches)boardChatOpen=false;
    try{
      const result=baseRender.apply(this,args);const title=$('#screenTitle');if(title)title.textContent='Robozeenho';
      if(tab==='KDS')renderKds();else if(tab==='Expedição')renderDispatch();else if(tab==='Pedidos')enhanceBoard();
      if(tab==='Pedidos'&&window.matchMedia('(max-width: 900px)').matches)boardChatOpen=false;
      alertCenter();attachNavBadges();addStageQuickLinks();
      const route='#/'+routeKey(tab);if(location.hash!==route){if(lastRoute&&history.state?.opsSection!==tab)history.pushState({opsSection:tab},'',route);else history.replaceState({opsSection:tab},'',route)}lastRoute=tab;
      return result;
    }finally{rendering=false}
  };
  window.addEventListener('popstate',()=>{const route=location.hash.replace(/^#\/?/,'');if(byRoute.has(route)){tab=byRoute.get(route);render()}});
  const baseReports=window.reportsView;
  window.reportsView=function(...args){const f=window.reportFilters;if(f){const today=localBusinessDate(),invalid=!f.start||!f.end||f.start>f.end||f.end>today||(f.compare&&((f.compareStart&&f.compareStart>today)||(f.compareEnd&&f.compareEnd>today)||f.compareStart&&f.compareEnd&&f.compareStart>f.compareEnd));if(invalid){screen.innerHTML='<section class="ops-empty"><h2>Período inválido</h2><p>A data inicial precisa ser igual ou anterior à data final. Datas futuras não entram no relatório.</p><button type="button" onclick="window.reportFilters.compareStart=\'\';window.reportFilters.compareEnd=\'\';reportsView()">Limpar comparação</button></section>';return}}const result=baseReports.apply(this,args);const range=window.reportFilters||{},from=Date.parse(range.start+'T00:00:00-03:00'),to=Date.parse(range.end+'T23:59:59-03:00'),items=orders.filter(order=>order.stage===5&&(order.completedAt||0)>=from&&(order.completedAt||0)<=to);const median=(values)=>{values.sort((a,b)=>a-b);if(!values.length)return '—';const i=Math.floor(values.length/2);return Math.round(values.length%2?values[i]:(values[i-1]+values[i])/2)+' min'};const prep=items.map(order=>{const start=stageAt(order,'preparing',null),end=stageAt(order,'ready',stageAt(order,'ready_for_pickup',null));return start&&end&&end>=start?(end-start)/60000:null}).filter(Number.isFinite),delivery=items.map(order=>{const start=stageAt(order,'out_for_delivery',null),end=order.completedAt;return start&&end&&end>=start?(end-start)/60000:null}).filter(Number.isFinite);const kpis=$('.report-kpis');if(kpis){const extra=document.createElement('article');extra.innerHTML='<small>Mediana de preparo</small><strong>'+median(prep)+'</strong><em>Tempo até ficar pronto</em>';const extra2=document.createElement('article');extra2.innerHTML='<small>Mediana de entrega</small><strong>'+median(delivery)+'</strong><em>Saída até conclusão</em>';kpis.append(extra,extra2)}return result};

  function installResponsiveStyles(){
    if($('#ops-enhancement-styles'))return;
    const style=document.createElement('style');style.id='ops-enhancement-styles';style.textContent=`
      body{min-width:0!important}body>header{margin-left:var(--ops-nav-width,220px)!important;min-height:72px;height:auto!important;max-width:none!important}main{margin-left:var(--ops-nav-width,220px)!important;max-width:none!important;min-width:0!important}#screen{min-width:0!important}nav{width:var(--ops-nav-width,220px)!important}nav button{position:relative}.ops-nav-badge{float:right;display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 6px;border-radius:999px;background:#e43b32;color:#fff;font-size:12px}
      .order-workspace{display:block!important;width:100%!important}.board-work-area{width:100%!important;min-width:0!important}.board-lanes-scroll{overflow:visible!important}.board-lanes-scroll #kanbanColumns{display:grid!important;grid-template-columns:repeat(5,minmax(210px,1fr))!important;overflow:visible!important;gap:12px!important}.board-lanes-scroll #kanbanColumns>section{min-width:0!important}.board-lanes-scroll #kanbanColumns>section>h3{position:sticky;top:0;z-index:1}.board-divider{display:none!important}#boardChat{position:fixed!important;right:18px!important;bottom:82px!important;z-index:30!important;width:min(440px,calc(100vw - 28px))!important;height:min(720px,calc(100dvh - 150px))!important;box-shadow:0 18px 70px #10223a45;border:2px solid #c44c0b!important;border-radius:18px!important;background:white!important}.board-chat-reopen{position:fixed!important;right:22px!important;bottom:22px!important;z-index:30!important;border-radius:999px!important;box-shadow:0 9px 30px #10223a30!important}.ops-mobile-lanes{display:none}.ops-attention-chips{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px}.ops-chip{padding:6px 10px;border-radius:999px;background:#fff2e4;color:#7c3e0a;font-size:12px;font-weight:750}.ops-chip-late,.ops-chip-payment{background:#fee5e5;color:#9e2525}.ops-status-pill{cursor:default!important;background:#eff6f2!important;color:#216847!important;border-radius:999px!important}.ops-auto-detail{display:block!important;white-space:normal!important;line-height:1.3;color:#9a351d}.ops-order-meta{display:flex;flex-wrap:wrap;gap:6px 10px;margin:8px 0;font-size:11px;color:#48596d}.ops-order-meta b{width:100%;font-size:12px;color:#163c69}.ops-order-items{font-size:12px;line-height:1.42;padding:8px;background:#f6f8fb;border-radius:8px;overflow-wrap:anywhere}.ops-order-note{margin:8px 0;padding:9px 11px;background:#fff1b8;border-left:4px solid #dc8b00;border-radius:7px;color:#513909;font-size:12px;overflow-wrap:anywhere}.ops-toast{position:fixed;z-index:80;left:50%;bottom:22px;transform:translateX(-50%);display:flex;align-items:center;gap:16px;max-width:calc(100vw - 24px);padding:12px 16px;background:#14243c;color:white;border-radius:12px;box-shadow:0 12px 40px #0003}.ops-toast[hidden],.ops-incoming-banner[hidden]{display:none}.ops-toast button{background:#fff;color:#14243c;padding:7px 11px}.ops-incoming-banner{position:fixed;z-index:70;top:12px;left:50%;transform:translateX(-50%);width:min(820px,calc(100vw - 24px));display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px 18px;background:#fff;border:3px solid #d64727;border-radius:16px;box-shadow:0 16px 45px #0e223d44}.ops-incoming-banner>div{display:grid;gap:4px;flex:1;min-width:220px}.ops-incoming-banner>div small{color:#a6361d;font-weight:850}.ops-incoming-banner>div strong{font-size:23px}.ops-alert-center{position:relative;z-index:55;white-space:normal}.ops-alert-center>summary{display:flex;align-items:center;gap:7px;list-style:none;padding:10px 12px;border:1px solid #d8dfeb;border-radius:10px;background:white;cursor:pointer;font-weight:750}.ops-alert-center>summary b{min-width:22px;text-align:center;border-radius:99px;background:#d94336;color:white;padding:2px 6px}.ops-alert-popover{position:absolute;right:0;top:calc(100% + 8px);width:min(390px,calc(100vw - 24px));max-height:75vh;overflow:auto;padding:14px;background:#fff;border:1px solid #dce3ed;border-radius:14px;box-shadow:0 12px 38px #10223a30}.ops-alert-popover h2{font-size:17px;margin:0 0 8px}.ops-alert-popover>button{display:grid;width:100%;text-align:left;margin:6px 0;padding:10px}.ops-alert-popover>button small{display:block;margin-top:4px}.ops-alert-settings{border-top:1px solid #e7ebf0;margin-top:10px;padding-top:8px}.ops-alert-settings label{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}.ops-alert-settings select{padding:6px}.ops-sound-row{justify-content:flex-start!important}.ops-section-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:0 0 12px}.ops-section-head h2{margin:0}.ops-section-head p{margin:5px 0;color:#68778d}.ops-kds-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:10px}.ops-kds-card{margin:0!important;padding:13px!important}.ops-kds-card header,.ops-dispatch-card header{display:flex;align-items:center;justify-content:space-between;gap:8px}.ops-kds-card header>b{font-size:23px}.ops-kds-item{display:flex;align-items:flex-start;gap:9px;padding:8px 0;border-top:1px solid #e6ebf2}.ops-kds-item input{width:20px;height:20px;flex:none}.ops-kds-item span{display:grid;gap:3px}.ops-kds-item small{font-size:12px}.ops-kds-card>button{width:100%;margin-top:8px}.ops-dispatch-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.ops-dispatch-block{min-width:0;padding:12px;background:#edf2f8;border-radius:14px}.ops-dispatch-block>h3{display:flex;justify-content:space-between;margin:2px 4px 10px}.ops-dispatch-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}.ops-dispatch-card{margin:0!important}.ops-dispatch-card ul{padding-left:20px}.ops-dispatch-actions{display:flex;gap:8px;flex-wrap:wrap}.ops-dispatch-actions button{width:auto}.ops-empty{padding:25px;background:#f5f7fa;border:1px dashed #b9c5d4;border-radius:12px}.ops-empty p{margin-bottom:0}.ops-detail-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.ops-detail-head h2{margin:0}.ops-detail-grid{display:grid;grid-template-columns:minmax(210px,.8fr) minmax(0,1.2fr);gap:18px}.ops-detail-grid dl{display:grid;grid-template-columns:max-content 1fr;gap:8px}.ops-detail-grid dt{color:#69778a}.ops-detail-grid dd{margin:0;font-weight:650;overflow-wrap:anywhere}.ops-detail-items{padding-left:20px}.ops-detail-items li{margin:8px 0}.ops-detail-items li small{display:block}.ops-timeline{padding-left:21px}.ops-timeline li{display:flex;justify-content:space-between;gap:12px;padding:4px}.ops-detail-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}.ops-detail-actions button,.ops-call-link{width:auto;padding:9px 12px}.ops-call-link{display:inline-flex;align-items:center;border:1px solid #d5dfef;border-radius:10px;text-decoration:none;color:#14243c}.ops-table-meta{display:flex;gap:7px;flex-wrap:wrap;margin:8px 0;padding:8px;background:#f5f7fa;border-radius:8px;font-size:12px}.ops-table-meta b{width:100%}.ops-table-checkout{border-color:#d88700!important;box-shadow:0 0 0 2px #ffd77c!important}.ops-cash-review{padding:12px;margin:12px 0;background:#f5f7fb;border-radius:10px}.ops-cash-review h3{margin-top:0}.ops-cash-review p{display:flex;justify-content:space-between;margin:5px 0}.ops-cash-open{display:grid;gap:4px;padding:10px;margin-top:8px;background:#fff2d5;border-radius:8px}.ops-field-error{display:block;color:#b42318;font-size:12px;font-weight:700;margin-top:4px}.ops-print-confirmed{background:#e8f5ed!important;color:#17653a!important}.ops-order-highlight{outline:4px solid #f6a826!important;box-shadow:0 0 0 7px #f6a82644!important;animation:ops-highlight 1s ease-in-out 3}.ops-late-time{background:#c92e2e;color:white;border-left-color:#8c1717;font-weight:850}@keyframes ops-highlight{50%{filter:brightness(1.1)}}.ops-field-error:empty{display:none}
      @media(max-width:1100px){:root{--ops-nav-width:76px}nav{padding:12px 7px!important}nav:before{content:'R';font-size:22px!important;margin:4px auto 10px!important}.nav-name{display:none}.board-nav-toggle{display:none!important}nav button{padding:13px 8px!important;text-align:center!important}.ops-nav-badge{position:absolute;right:1px;top:1px}.board-lanes-scroll #kanbanColumns{grid-template-columns:repeat(5,minmax(190px,1fr))!important}.ops-mobile-lanes{display:flex;gap:6px;overflow:auto;padding:5px 0 9px;scrollbar-width:thin}.ops-mobile-lanes button{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:9px 11px;font-size:12px}.ops-mobile-lanes button[aria-selected=true]{background:#c44c0b;color:#fff}.ops-mobile-lanes b{border-radius:99px;padding:2px 6px;background:#ffffff35}.board-lanes-scroll #kanbanColumns>section{display:none}.board-lanes-scroll #kanbanColumns>section.ops-lane-active{display:block;min-height:0}.board-lanes-scroll #kanbanColumns>section>h3{position:static}.board-lanes-scroll #kanbanColumns>section>article{padding:12px!important}.board-lanes-scroll #kanbanColumns>section>article button{min-height:42px}.ops-dispatch-grid{grid-template-columns:1fr}.menu-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}.report-controls{display:none}.report-head:after{content:'Filtros disponíveis';}.crm-scroll,.catalog-table-wrap{overflow:visible!important;border:0!important}.crm-table,.catalog-table{min-width:0!important;width:100%!important}.crm-table thead,.catalog-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}.crm-table tbody,.catalog-table tbody{display:grid;grid-template-columns:1fr;gap:9px}.crm-table tr,.catalog-table tr{display:grid;grid-template-columns:1fr 1fr;gap:3px 9px;padding:11px;background:#fff;border:1px solid #dce3ed;border-radius:12px}.crm-table td,.catalog-table td{display:block!important;border:0!important;padding:4px!important;min-width:0!important;overflow-wrap:anywhere}.crm-table td:first-child,.catalog-table td:first-child{grid-column:1/-1}.crm-table td:nth-child(2):before{content:'Telefone · '}.crm-table td:nth-child(3):before{content:'Compras · '}.crm-table td:nth-child(4):before{content:'Total · '}.crm-table td:nth-child(5):before{content:'Última compra · '}.catalog-table td:nth-child(2):before{content:'Categoria · '}.catalog-table td:nth-child(3):before{content:'Preço · '}.catalog-table td:nth-child(4):before{content:'Preparo · '}.catalog-table td:nth-child(5):before{content:'Status · '}.catalog-table td:nth-child(6){grid-column:1/-1}.catalog-table .catalog-row-product{min-width:0}.catalog-table .catalog-row-product small{max-width:none}.catalog-row-actions{flex-wrap:wrap}.report-row{grid-template-columns:minmax(0,1fr) auto auto!important}.report-row>*{min-width:0;overflow-wrap:anywhere}.report-kpis{grid-template-columns:repeat(2,minmax(0,1fr))!important}.pos-layout{grid-template-columns:1fr!important}.pos-cart{position:static!important}.ops-detail-grid{grid-template-columns:1fr}.header-controls{justify-content:flex-start}.ops-alert-popover{right:auto;left:0}}
      @media(max-width:620px){body>header{margin-left:0!important;padding:10px 12px!important;min-height:0!important;gap:8px}main{margin-left:0!important;padding:10px 10px 80px!important}nav{position:fixed!important;top:auto!important;bottom:0!important;left:0!important;right:0!important;width:100%!important;height:62px!important;z-index:45!important;display:flex!important;flex-direction:row!important;align-items:stretch!important;overflow-x:auto!important;padding:4px!important;background:#102b4e!important}nav:before,nav:after{display:none!important}nav button{flex:1 0 48px!important;min-width:48px!important;padding:7px 4px!important;font-size:10px!important}.nav-name{display:block!important;font-size:9px!important}.nav-letter{font-size:16px!important}.header-controls{width:100%;gap:5px}.store-settings>summary,.cash-header>summary{padding:7px 9px;font-size:11px}.ops-alert-center>summary{padding:7px 9px;font-size:11px}.ops-alert-center>summary span{display:none}.kanban-toolbar{display:grid!important;grid-template-columns:minmax(90px,.7fr) minmax(100px,1.3fr)!important;gap:6px!important;margin:0 0 5px!important;padding:0!important}.kanban-toolbar input{grid-column:auto!important;width:100%!important;min-width:0!important}.kanban-filters{display:flex!important;overflow:auto;grid-column:auto;min-width:0}.kanban-filters button{flex:1 0 auto!important;padding:7px!important;font-size:11px!important}.kanban-toolbar>button:not(.kanban-new){display:none!important}.kanban-toolbar .kanban-new{width:auto!important;padding:8px!important;font-size:12px!important}.kanban-toolbar #kanbanResults{display:none!important}.ops-mobile-lanes button{font-size:11px;padding:8px}.ops-incoming-banner{top:6px;padding:11px}.ops-incoming-banner>div{min-width:100%}.ops-incoming-banner>div strong{font-size:19px}.ops-incoming-banner button{flex:1;font-size:12px;padding:8px}.ops-toast{bottom:70px;width:calc(100vw - 20px);justify-content:space-between}.board-chat-reopen{bottom:72px!important;right:10px!important}.ops-alert-popover{position:fixed;top:auto;bottom:68px;left:8px;right:8px;width:auto;max-height:65vh}.ops-kds-list,.ops-dispatch-list{grid-template-columns:1fr}.ops-section-head{align-items:flex-start}.ops-detail-head h2{font-size:20px}.ops-detail-grid dl{grid-template-columns:1fr}.ops-detail-grid dd{margin-bottom:5px}.ops-detail-actions>*{flex:1 1 45%}.report-kpis{grid-template-columns:1fr 1fr!important;gap:7px!important}.report-kpis article{padding:11px!important}.report-kpis strong{font-size:18px!important}.menu-grid{grid-template-columns:1fr!important}.ops-cash-review{font-size:13px}.pos-order-fields{grid-template-columns:1fr 1fr!important}.pos-order-fields label:nth-child(3){grid-column:1/-1}.ops-dispatch-block{padding:8px}.catalog-row-actions button{font-size:11px;padding:6px!important}}
    `;style.textContent+='.chat-reply-layout{display:grid;gap:9px;min-width:190px;line-height:1.5}.chat-reply-layout>p{margin:0;line-height:1.5}.chat-reply-title{display:block;font-size:14px;line-height:1.35;margin:0 0 1px}.chat-reply-item{display:flex;align-items:baseline;gap:8px;padding:8px 10px;border:1px solid #e5eaf0;border-radius:9px;background:#f7f9fc}.chat-reply-item>span{font-size:16px}.chat-reply-item>b{flex:1}.chat-reply-item>strong{white-space:nowrap}.chat-reply-total{display:flex;align-items:center;gap:8px;padding:9px 11px;border-radius:9px;background:#fff3df;color:#55320a}.chat-reply-total>span:nth-child(2){flex:1}.chat-reply-total strong{white-space:nowrap;font-size:15px}.chat-reply-info,.chat-reply-offer{display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border-radius:9px}.chat-reply-info{background:#f1f5f9;color:#334155}.chat-reply-offer{background:#f3f7e8;color:#405514;font-weight:600}.chat-reply-info>span,.chat-reply-offer>span{flex:none}@media(max-width:620px){.chat-reply-layout{min-width:0;gap:8px}.chat-reply-item{padding:7px 8px;flex-wrap:wrap}.chat-reply-item>b{min-width:120px}.chat-reply-total{flex-wrap:wrap}.chat-reply-total strong{margin-left:25px}}'+
      '.order-workspace{display:flex!important;align-items:stretch!important;gap:8px!important;width:100%!important;height:100%!important;min-height:0!important}.board-work-area{display:flex!important;flex:1 1 0!important;flex-direction:column!important;width:auto!important;min-width:0!important;height:100%!important;min-height:0!important}.board-work-area .kanban-toolbar{flex:none!important}.board-lanes-scroll{flex:1 1 auto!important;height:0!important;min-height:0!important;min-width:0!important;width:100%!important;overflow-y:auto!important;overflow-x:auto!important;overscroll-behavior:contain;scrollbar-gutter:stable}.board-lanes-scroll #kanbanColumns{width:100%!important;min-width:1098px!important;min-height:100%!important;grid-template-columns:repeat(5,minmax(210px,1fr))!important;gap:12px!important;overflow:visible!important;align-items:stretch!important}.board-lanes-scroll #kanbanColumns>section{min-width:210px!important;min-height:0!important}.board-divider{display:grid!important;flex:0 0 11px!important}#boardChat{position:relative!important;top:auto!important;right:auto!important;bottom:auto!important;z-index:3!important;flex:0 0 var(--chat-share,34%)!important;width:auto!important;min-width:360px!important;max-width:45%!important;height:100%!important;min-height:0!important;max-height:100%!important;overflow:auto!important;margin:0!important;box-shadow:0 6px 24px #10223a18!important;border:1px solid #dce3ed!important;border-radius:14px!important;background:#fff!important}.board-chat-reopen{position:fixed!important;right:22px!important;bottom:22px!important;z-index:30!important}@media(max-width:900px){.order-workspace{display:block!important;height:auto!important;min-height:0!important}.board-work-area{display:block!important;width:100%!important;height:auto!important;min-height:0!important}.board-lanes-scroll{height:auto!important;overflow:visible!important}.board-lanes-scroll #kanbanColumns{width:100%!important;min-width:0!important;min-height:0!important;grid-template-columns:1fr!important}.board-lanes-scroll #kanbanColumns>section{min-width:0!important}#boardChat{position:fixed!important;right:12px!important;bottom:74px!important;top:auto!important;width:min(440px,calc(100vw - 24px))!important;min-width:0!important;max-width:none!important;height:min(700px,calc(100dvh - 98px))!important;max-height:min(700px,calc(100dvh - 98px))!important;z-index:35!important}.board-divider{display:none!important}}';document.head.append(style);
  }

  function initialize(){
    installResponsiveStyles();
    const target=byRoute.get(location.hash.replace(/^#\/?/,''));if(target)tab=target;
    boardFinalOpen=true;boardNewOverride=true;
    lastRoute=tab;
    render();
    notificationPass();
    if(!repeatTimer)repeatTimer=setInterval(notificationPass,15000);
  }
  initialize();
})();
