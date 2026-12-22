import {SalonClient} from './salon-client.js?v=pilot-3';
const shared=new SalonClient(()=>{try{if(shared.state)applySharedState();}catch(error){bridgeError='Operação registrada no servidor; falha ao atualizar o painel. Aguardando sincronização.';updateSharedStatus();throw error;}updateSharedStatus();},'desktop');
window.sharedSalon=shared;
let lastApplied=-1,refreshing=false,bridgeError='';
let sharedEnabled=false;try{sharedEnabled=localStorage.getItem('gerencia-salon-shared')==='true';}catch{}
const legacySalonView=salonView,legacyAdvance=advance,legacyPosFinish=posFinish,legacyClose=closeSalonTable,legacyDrinks=canEditDrinks,legacySetAutoAccept=setAutoAccept;
window.syncStoreSettings=async function(next){
  if(!sharedEnabled&&!shared.token)return applyStoreSettings(next);
  if(!shared.token||!shared.online){alert('Conecte o salão antes de salvar o horário compartilhado.');return;}
  try{await shared.command({type:'storeSettings',settings:next});applyStoreSettings(shared.state.storeSettings); }
  catch(error){alert('Horário não confirmado no salão: '+error.message);}
};
let pendingCatalogCommit=null;
window.syncCatalogChanges=async function(next,commit){
  if(!sharedEnabled&&!shared.token){commit();return;}
  if(!shared.token||!shared.online){alert('Conecte o salão antes de alterar disponibilidade ou preços compartilhados.');return;}
  if(shared.pending||shared.busy){alert('Confirme a operação anterior no salão antes de editar.');return;}
  try{
    pendingCatalogCommit=commit;
    await shared.command({type:'catalog',menu:activeCatalog(next)});
    pendingCatalogCommit=null;commit();
  }catch(error){
    if(!shared.pending)pendingCatalogCommit=null;
    alert('Cardápio não confirmado no salão: '+error.message+' Confira a operação pendente na aba Salão.');
  }
};
const sharedEsc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function sharedConnectionPanel(){
  return '<section class="card shared-salon-connect"><h2>Garçom · salão compartilhado</h2><p>Pedidos na mesa, comandas, pagamentos parciais e fechamento sincronizados com este painel.</p><p id="sharedSalonStatus" role="status">'+sharedEsc(bridgeError||(!shared.token?'Conecte para usar entre aparelhos.':shared.online?'Salão sincronizado.':'Conexão interrompida. Reconectando…'))+'</p>'+
    (!shared.token?'<form onsubmit="event.preventDefault();connectSharedSalon(this.elements.key.value);this.elements.key.value=\'\'"><label>Chave do robozeenho<input type="password" name="key" minlength="20" autocomplete="off" required></label><button class="primary">Conectar salão</button></form>':'')+
    (typeof aiToken==='string'&&aiToken&&!shared.token?'<button onclick="connectSharedSalon(aiToken)">Usar conexão da IA</button>':'')+
    (shared.token?'<button onclick="publishSharedMenu()">Publicar cardápio atual no salão</button>':'')+
    '<a class="button" href="/garcom" target="_blank" rel="noopener">Abrir no celular / tablet</a>'+
    (shared.pending?'<button onclick="retrySharedCommand()">Verificar operação pendente</button>':'')+'</section>';
}
function updateSharedStatus(){const el=document.querySelector('#sharedSalonStatus');if(el)el.textContent=bridgeError||(!shared.token?'Conecte para usar entre aparelhos.':shared.online?'Salão sincronizado.':'Sem conexão. Operações aguardam confirmação do servidor.');}
window.connectSharedSalon=async function(token){
  bridgeError='';
  try{
    await shared.connect(token);
    if(!shared.state.initialized){
      const existing=orders.filter(o=>o.channel==='Mesa'&&!o.tableClosedAt&&!o.demoBatch);
      const maxTable=Math.max(salonTableCount,...existing.map(o=>Number(o.table)||0));
      await shared.command({type:'bootstrap',menu:activeCatalog(),tableCount:maxTable,groups:activeSalonGroups(),orders:existing,autoAccept:autoAcceptEnabled(),storeSettings:{...storeSettings,mode:storeMode()}});
    }else if(!shared.state.storeSettings&&!shared.pending){
      await shared.command({type:'storeSettings',settings:{...storeSettings,mode:storeMode()}});
    }
    sharedEnabled=true;localStorage.setItem('gerencia-salon-shared','true');shared.start();lastApplied=-1;applySharedState();if(tab==='Salão')salonView();
  }catch(error){bridgeError=error.message;if(tab==='Salão')salonView();else alert(error.message);}
};
window.publishSharedMenu=async function(){
  if(!confirm('Publicar os produtos e preços atuais para os próximos pedidos do salão? Pedidos já enviados mantêm seus valores.'))return;
  try{await shared.command({type:'catalog',menu:activeCatalog()});bridgeError='Cardápio publicado para o garçom.';}catch(error){bridgeError=error.message;}updateSharedStatus();
};
window.retrySharedCommand=async function(){
  const pending=shared.pending;if(!pending)return;
  try{
    const result=await shared.command({},true);
    if(pending.type==='catalog'&&pendingCatalogCommit){const commit=pendingCatalogCommit;pendingCatalogCommit=null;commit();}
    if(pending.type==='createOrder'&&posChannel==='Mesa'&&String(posTable)===String(pending.table)&&JSON.stringify(posItems)===JSON.stringify(pending.items)){posItems=[];tab=posReturnTab;render();}
    if(pending.type==='bootstrap'&&shared.state?.initialized){sharedEnabled=true;localStorage.setItem('gerencia-salon-shared','true');shared.start();}
    bridgeError=shared.syncError||('Operação confirmada.'+(pending.type==='createOrder'?' Pedido #M'+result.number+'.':''));
  }catch(error){if(error.confirmedFailure&&pending.type==='catalog')pendingCatalogCommit=null;bridgeError=error.message;}
  if(tab==='Salão')salonView();else updateSharedStatus();
};
function applySharedState(){
  if(refreshing||!shared.state?.initialized||shared.state.version===lastApplied)return;
  refreshing=true;
  try{
    const remote=shared.state;
    if(remote.storeSettings&&JSON.stringify(remote.storeSettings)!==JSON.stringify(storeSettings))applyStoreSettings(remote.storeSettings,false);
    for(const source of remote.orders){
      let local=orders.find(o=>o.salonOrderId===source.id);
      if(!local&&source.legacyLocalId)local=orders.find(o=>o.id===source.legacyLocalId&&o.channel==='Mesa'&&!o.salonOrderId);
      const previousStage=local?.stage;
      if(!local){local={id:Math.max(0,...orders.map(o=>o.id))+1};orders.push(local);}
      const internalId=local.id;
      const account=remote.accounts.find(a=>a.id===source.accountId);
      const payments=remote.payments.filter(p=>p.accountId===source.accountId);
      const paid=payments.reduce((sum,p)=>sum+p.amountCents,0);
      const total=remote.orders.filter(o=>o.accountId===source.accountId).reduce((sum,o)=>sum+Math.round(o.total*100),0);
      Object.assign(local,{...source,id:internalId,salonOrderId:source.id,salonNumber:'M'+source.number,salonAccountId:source.accountId,
        table:String(source.table),customer:source.customerPhone?source.customer:(account?.customer||'Mesa '+(account?.tables.join(' + ')||source.table)),payment:'Na mesa',paymentStatus:paid>=total?'paid':'pending',
        tableClosedAt:account?.closedAt,items:source.items.map(item=>({...item,adds:item.adds.map(a=>({...a,name:a.name+(a.quantity>1?' ×'+a.quantity:'')}))}))});
      // Bind previous local queue entries to the immutable server order ID before deduplication.
      for(const job of printJobs.filter(j=>j.salonOrderId===source.id||(!j.salonOrderId&&j.orderId===internalId&&previousStage!==undefined))){
        job.salonOrderId=source.id;job.orderId=internalId;job.salonNumber=local.salonNumber;
        if(job.status==='Pendente')job.table=local.table;
      }
      if(source.stage===2&&(previousStage!==2||!source.legacyLocalId)&&!printJobs.some(j=>j.salonOrderId===source.id&&!j.drinkUpdate))queuePrint(local);
      for(const job of printJobs.filter(j=>j.salonOrderId===source.id&&j.status==='Pendente')){job.table=local.table;job.salonNumber=local.salonNumber;}
    }
    auto=remote.autoAccept;localStorage.setItem('gerencia-auto-accept',String(auto));
    salonTableCount=remote.tableCount;salonCountConfigured=true;
    salonTables=remote.accounts.filter(a=>!a.closedAt&&a.tables.length>1).map(a=>a.tables.map(String));
    localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));
    localStorage.setItem('gerencia-salon-count',JSON.stringify(salonTableCount));localStorage.setItem('gerencia-salon-tables',JSON.stringify(salonTables));printSave();
    if(tab==='Salão'){
      // Keep the embedded waiter page alive while it edits an order.
      if(!document.querySelector('#sharedSalonFrame'))salonView();
    }else if(['Pedidos','KDS','Expedição','Desempenho','Impressão'].includes(tab))render();
    lastApplied=remote.version;if(bridgeError.startsWith('Operação registrada no servidor;'))bridgeError='';
  }finally{refreshing=false;}
}
salonView=function(){
  if(shared.token&&shared.state?.initialized){
    screen.innerHTML=sharedConnectionPanel()+'<iframe id="sharedSalonFrame" src="/garcom.html?embed=1" title="Pedidos e contas do salão" style="width:100%;height:78vh;min-height:600px;border:1px solid #dce4f0;border-radius:16px;background:#f1f5fa"></iframe>';
  }else if(sharedEnabled){screen.innerHTML=sharedConnectionPanel()+'<p>Conecte o salão para consultar e atualizar as mesas compartilhadas.</p>';}else{legacySalonView();screen.insertAdjacentHTML('afterbegin',sharedConnectionPanel());}
};
window.addEventListener('message',event=>{
  const frame=document.querySelector('#sharedSalonFrame');
  if(event.origin!==location.origin||event.source!==frame?.contentWindow||event.data?.type!=='salon-ready'||!shared.token)return;
  frame.contentWindow.postMessage({type:'salon-connect',token:shared.token},location.origin);
});
advance=function(id){
  const order=orders.find(o=>o.id===id);
  if(!order?.salonOrderId)return legacyAdvance(id);
  if(!shared.token){alert('Conecte o salão na aba Salão para atualizar este pedido compartilhado.');return;}
  if(shared.busy)return;
  const stage={1:2,2:3,3:5}[order.stage];if(!stage)return;
  return shared.command({type:'stage',orderId:order.salonOrderId,stage}).catch(error=>{bridgeError=error.message;alert(error.message);});
};
posFinish=function(){
  if(posChannel!=='Mesa')return legacyPosFinish();
  if(!storeIsOpen()){alert('A loja está fechada para novos pedidos.');return;}
  if(!shared.token){if(sharedEnabled){alert('Conecte o salão antes de enviar um pedido de mesa.');return;}return legacyPosFinish();}
  if(!posItems.length||shared.busy)return;
  let identity;try{identity=posCustomerData()}catch(error){alert(error.message);return;}
  if(!confirm('Enviar este pedido de mesa para o salão compartilhado?'))return;
  const account=shared.state.accounts.find(a=>!a.closedAt&&a.tables.includes(Number(posTable)));
  return shared.command({type:'createOrder',...identity,table:Number(posTable),accountId:account?.id??null,items:posItems,quotedCents:posItems.reduce((sum,i)=>sum+i.cents,0)}).then(()=>{posItems=[];tab=posReturnTab;render();}).catch(error=>{bridgeError=error.message;alert(error.message);});
};
closeSalonTable=function(id){
  if(!shared.token){if(sharedEnabled){alert('Conecte o salão para receber e fechar esta mesa.');return;}return legacyClose(id);}
  tab='Salão';render();
};
canEditDrinks=function(order){return order?.salonOrderId?false:legacyDrinks(order);};
// A previous shared order can never be silently edited through local-only controls.
if(tab==='Salão')salonView();

setAutoAccept=function(enabled){
  if(!shared.token){if(sharedEnabled){alert('Conecte o salão para alterar o aceite compartilhado.');return;}return legacySetAutoAccept(enabled);}
  if(shared.busy)return;
  return shared.command({type:'configure',tableCount:shared.state.tableCount,preparationMinutes:shared.state.preparationMinutes,acceptingOrders:shared.state.acceptingOrders,autoAccept:Boolean(enabled)}).then(()=>legacySetAutoAccept(enabled)).catch(error=>alert(error.message));
};
