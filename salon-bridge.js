import {SalonClient} from './salon-client.js?v=salao-sync-1';
const shared=new SalonClient(()=>{
  if(shared.connected&&shared.state)applySharedState();
  if(!shared.connected&&tab==='Salão'&&document.querySelector('#sharedSalonFrame'))salonView();
  updateSharedStatus();
},'desktop');
window.sharedSalon=shared;
let lastApplied=-1,refreshing=false,bridgeError='';
let sharedEnabled=false;try{sharedEnabled=localStorage.getItem('gerencia-salon-shared')==='true';}catch{}
const legacySalonView=salonView,legacyAdvance=advance,legacyPosFinish=posFinish,legacyClose=closeSalonTable,legacyDrinks=canEditDrinks,legacySetAutoAccept=setAutoAccept;
const sharedEsc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
salonSyncLabel=()=>shared.online?'Garçom sincronizado':shared.connected?'Garçom reconectando…':'Conectar garçom';
const sharedStatus=()=>bridgeError||(!shared.connected?'Conecte para receber os pedidos do garçom.':shared.online?'Salão sincronizado.':'Conexão interrompida. Reconectando…');
function sharedConnectionPanel(){
  return '<section class="card shared-salon-connect"><h2>Garçom · salão compartilhado</h2><p>Pedidos na mesa, comandas, pagamentos parciais e fechamento sincronizados com este painel.</p><p id="sharedSalonStatus" role="status">'+sharedEsc(sharedStatus())+'</p>'+
    (!shared.connected?'<form onsubmit="event.preventDefault();connectSharedSalon(this.elements.key.value);this.elements.key.value=\'\'"><label>Chave do robozeenho<input type="password" name="key" minlength="20" autocomplete="off" required></label><button class="primary">Conectar salão</button></form>':'')+
    (typeof aiToken==='string'&&aiToken&&!shared.connected?'<button onclick="connectSharedSalon(aiToken)">Usar conexão da IA</button>':'')+
    (shared.connected&&shared.state?.initialized?'<button onclick="publishSharedMenu()">Publicar cardápio atual no salão</button>':'')+
    (shared.connected?'<button onclick="disconnectSharedSalon()">Desconectar deste navegador</button>':'')+
    '<a class="button" href="/garcom" target="_blank" rel="noopener">Abrir no celular / tablet</a>'+
    (shared.pending?'<button onclick="retrySharedCommand()">Verificar operação pendente</button>':'')+'</section>';
}
function updateSharedStatus(){
  const status=document.querySelector('#sharedSalonStatus');
  if(status)status.textContent=sharedStatus();
  const boardStatus=document.querySelector('#kanbanSalonStatus');
  if(boardStatus)boardStatus.textContent=salonSyncLabel();
}
window.connectSharedSalon=async function(token){
  bridgeError='';
  try{
    await shared.connect(token);
    if(!shared.state.initialized){
      const existing=orders.filter(o=>o.channel==='Mesa'&&!o.tableClosedAt&&!o.demoBatch);
      const maxTable=Math.max(salonTableCount,...existing.map(o=>Number(o.table)||0));
      await shared.command({type:'bootstrap',menu:activeCatalog(),tableCount:maxTable,groups:activeSalonGroups(),orders:existing,autoAccept:autoAcceptEnabled()});
    }
    sharedEnabled=true;
    localStorage.setItem('gerencia-salon-shared','true');
    try{await shared.saveSession();}catch{bridgeError='Sincronização ativa nesta aba. A sessão do navegador não pôde ser salva.';}
    shared.start(2000);lastApplied=-1;applySharedState();if(tab==='Salão')salonView();
  }catch(error){bridgeError=error.message;if(tab==='Salão')salonView();else alert(error.message);}
};
window.disconnectSharedSalon=async function(){
  if(shared.busy)return;
  try{await shared.closeSession();bridgeError='';salonView();}catch(error){bridgeError=error.message;updateSharedStatus();}
};
window.publishSharedMenu=async function(){
  if(!confirm('Publicar os produtos e preços atuais para os próximos pedidos do salão? Pedidos já enviados mantêm seus valores.'))return;
  try{await shared.command({type:'catalog',menu:activeCatalog()});bridgeError='Cardápio publicado para o garçom.';}catch(error){bridgeError=error.message;}updateSharedStatus();
};
window.retrySharedCommand=async function(){try{await shared.command({},true);bridgeError='Operação confirmada.';}catch(error){bridgeError=error.message;}if(tab==='Salão')salonView();};
function applySharedState(){
  if(refreshing||!shared.state?.initialized||shared.state.version===lastApplied)return;
  refreshing=true;
  try{
    const remote=shared.state;
    for(const source of remote.orders){
      let local=orders.find(o=>o.salonOrderId===source.id);
      if(!local&&source.legacyLocalId)local=orders.find(o=>o.id===source.legacyLocalId&&o.channel==='Mesa'&&!o.salonOrderId);
      const previousStage=local?.stage;
      if(!local){local={id:Math.max(0,...orders.map(o=>o.id))+1};orders.push(local);}
      const internalId=local.id;
      const account=remote.accounts.find(a=>a.id===source.accountId);
      const payments=remote.payments.filter(p=>p.accountId===source.accountId);
      const paid=payments.reduce((sum,p)=>sum+p.amountCents,0);
      const itemIds=new Set(source.items.map(item=>item.id));
      const receipts=payments.flatMap(p=>{const cents=(p.allocations||[]).filter(a=>itemIds.has(a.itemId)).reduce((sum,a)=>sum+a.cents,0);return cents?[{id:p.id,method:p.method,cents,at:p.at}]:[];});
      const total=remote.orders.filter(o=>o.accountId===source.accountId).reduce((sum,o)=>sum+Math.round(o.total*100),0);
      Object.assign(local,{...source,id:internalId,salonOrderId:source.id,salonNumber:String(source.number),salonAccountId:source.accountId,
        table:String(source.table),customer:source.customerPhone?source.customer:(account?.customer||'Mesa '+(account?.tables.join(' + ')||source.table)),payment:'Na mesa',receipts,paymentStatus:paid>=total?'paid':'pending',
        tableClosedAt:account?.closedAt,items:source.items.map(item=>({...item,adds:item.adds.map(a=>({...a,name:a.name+(a.quantity>1?' ×'+a.quantity:'')}))}))});
      if(local.crmPhoneOverride)local.customerPhone=local.crmPhoneOverride;
      if(source.stage===2&&previousStage!==2)queuePrint(local);
      for(const job of printJobs.filter(j=>j.orderId===internalId&&j.status==='Pendente')){job.table=local.table;job.salonNumber=local.salonNumber;}
    }
    auto=remote.autoAccept;localStorage.setItem('gerencia-auto-accept',String(auto));
    salonTableCount=remote.tableCount;salonCountConfigured=true;
    salonTables=remote.accounts.filter(a=>!a.closedAt&&a.tables.length>1).map(a=>a.tables.map(String));
    localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));
    localStorage.setItem('gerencia-salon-count',JSON.stringify(salonTableCount));localStorage.setItem('gerencia-salon-tables',JSON.stringify(salonTables));printSave();
    lastApplied=remote.version;
    if(tab==='Salão'){
      // Keep the embedded waiter page alive while it edits an order.
      if(!document.querySelector('#sharedSalonFrame'))salonView();
    }else if(tab==='Pedidos')refreshKanbanOrders();
    else if(['KDS','Expedição','Desempenho','Impressão'].includes(tab))render();
  }finally{refreshing=false;}
}
salonView=function(){
  if(shared.connected&&shared.state?.initialized){
    screen.innerHTML='<iframe id="sharedSalonFrame" src="/garcom.html?embed=1&v=checkout-items-2" title="Fechamento e pedidos do salão" style="display:block;width:100%;height:calc(100vh - 160px);min-height:680px;border:0;border-radius:14px;background:#f1f5fa"></iframe>';
  }else if(sharedEnabled){screen.innerHTML=sharedConnectionPanel()+'<p>Conecte o salão para consultar e atualizar as mesas compartilhadas.</p>';}else{legacySalonView();screen.insertAdjacentHTML('afterbegin',sharedConnectionPanel());}
};
window.addEventListener('message',event=>{
  const frame=document.querySelector('#sharedSalonFrame');
  if(event.origin!==location.origin||event.source!==frame?.contentWindow||event.data?.type!=='salon-ready'||!shared.connected)return;
  frame.contentWindow.postMessage(shared.session?{type:'salon-connect',session:true}:{type:'salon-connect',token:shared.token},location.origin);
});
advance=function(id){
  const order=orders.find(o=>o.id===id);
  if(!order?.salonOrderId)return legacyAdvance(id);
  if(!shared.online){alert('Conecte o salão na aba Salão para atualizar este pedido compartilhado.');return;}
  if(shared.busy)return;
  const stage={1:2,2:3,3:5}[order.stage];if(!stage)return;
  return shared.command({type:'stage',orderId:order.salonOrderId,stage}).catch(error=>{bridgeError=error.message;alert(error.message);});
};
posFinish=function(){
  if(posChannel!=='Mesa')return legacyPosFinish();
  if(!shared.online){if(sharedEnabled){alert('Conecte o salão antes de enviar um pedido de mesa.');return;}return legacyPosFinish();}
  if(!posItems.length||shared.busy)return;
  let identity;try{identity=posCustomerData()}catch(error){alert(error.message);return;}
  if(!confirm('Enviar este pedido de mesa para o salão compartilhado?'))return;
  const account=shared.state.accounts.find(a=>!a.closedAt&&a.tables.includes(Number(posTable)));
  return shared.command({type:'createOrder',...identity,table:Number(posTable),accountId:account?.id??null,items:posItems,quotedCents:posItems.reduce((sum,i)=>sum+i.cents,0)}).then(()=>{posItems=[];tab=posReturnTab;render();}).catch(error=>{bridgeError=error.message;alert(error.message);});
};
closeSalonTable=function(id){
  if(!shared.online){if(sharedEnabled){alert('Conecte o salão para receber e fechar esta mesa.');return;}return legacyClose(id);}
  tab='Salão';render();
};
canEditDrinks=function(order){return order?.salonOrderId?false:legacyDrinks(order);};
// A previous shared order can never be silently edited through local-only controls.
if(tab==='Salão')salonView();

setAutoAccept=function(enabled){
  if(!shared.online){if(sharedEnabled){alert('Conecte o salão para alterar o aceite compartilhado.');return;}return legacySetAutoAccept(enabled);}
  if(shared.busy)return;
  return shared.command({type:'configure',tableCount:shared.state.tableCount,preparationMinutes:shared.state.preparationMinutes,acceptingOrders:shared.state.acceptingOrders,autoAccept:Boolean(enabled)}).then(()=>legacySetAutoAccept(enabled)).catch(error=>alert(error.message));
};
if(sharedEnabled){
  shared.start(2000);
  shared.resumeSession().catch(()=>{if(tab==='Salão')salonView();});
}
window.addEventListener('focus',()=>shared.refresh());
window.addEventListener('online',()=>shared.refresh());
document.addEventListener?.('visibilitychange',()=>{if(!document.hidden)shared.refresh();});
updateSharedStatus();
