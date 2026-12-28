import {SalonClient} from './salon-client.js?v=salao-sync-1';
const root=document.querySelector('#app');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=cents=>'R$ '+(cents/100).toFixed(2).replace('.',',');
const ui={view:'map',mapTab:'tables',search:'',table:1,accountId:'',category:'',cart:[],cartTable:null,edit:null,editIndex:-1,notice:'',error:'',selection:{},split:1,amount:'',tendered:'',customer:'',ddd:'19',customerPhone:'',comanda:'',people:1,method:'Crédito'};
const client=new SalonClient(()=>{if(!document.activeElement?.matches('input,textarea,select')||client.busy||!client.connected)render();});
const state=()=>client.state;
const currentAccount=()=>state()?.accounts.find(a=>a.id===ui.accountId&&!a.closedAt);
const ordersFor=account=>state().orders.filter(o=>o.accountId===account.id);
const hasConsumption=account=>Boolean(account&&(ordersFor(account).length||state().payments.some(p=>p.accountId===account.id)));
const atTable=table=>state()?.accounts.find(a=>!a.closedAt&&a.tables.includes(table));
const accountTitle=account=>account?'Mesa '+account.tables.join(' + '):'Mesa '+ui.table;
function currentBill(account=currentAccount()){
  if(!account)return {items:[],payments:[],total:0,paid:0,balance:0};
  const payments=state().payments.filter(p=>p.accountId===account.id),paid=new Map();
  for(const payment of payments)for(const allocation of payment.allocations)paid.set(allocation.itemId,(paid.get(allocation.itemId)||0)+allocation.cents);
  const items=ordersFor(account).flatMap(order=>order.items.filter(item=>!item.removedAt).map(item=>({...item,orderId:order.id,number:order.number,stage:order.stage,paidCents:paid.get(item.id)||0,remaining:item.cents-(paid.get(item.id)||0)})));
  const total=items.reduce((sum,item)=>sum+item.cents,0),received=payments.reduce((sum,p)=>sum+p.amountCents,0);
  return {items,payments,total,paid:received,balance:total-received};
}
const action=(name,...args)=>'w.'+name+'('+args.map(v=>JSON.stringify(v)).join(',')+')';
const confirmAction=text=>typeof window.roboConfirm==='function'?window.roboConfirm(text):Promise.resolve(window.confirm(text));
const button=(label,code,kind='')=>'<button type="button" class="'+kind+'" onclick="'+esc(code)+'" '+(client.busy?'disabled':'')+'>'+esc(label)+'</button>';
const cartTotal=()=>ui.cart.reduce((sum,item)=>sum+item.cents,0);
const currencyInput=cents=>(cents/100).toFixed(2).replace('.',',');
function parseMoney(value){const match=String(value).trim().replace(',','.').match(/^(\d{1,7})(?:\.(\d{1,2}))?$/);if(!match)return null;return Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));}
const modifiers=item=>'<ul>'+item.adds.map(a=>'<li>+ '+esc(a.name)+(a.quantity>1?' ×'+a.quantity:'')+'</li>').join('')+item.removes.map(r=>'<li><strong>SEM '+esc(r)+'</strong></li>').join('')+(item.notes?'<li>Observação: '+esc(item.notes)+'</li>':'')+'</ul>';
function footer(content){return '<footer class="footer"><div>'+content+'</div></footer>';}
function title(){return {map:'Mesas e comandas',categories:accountTitle(currentAccount()),products:ui.category,edit:ui.edit?.name||'Personalizar',cart:accountTitle(currentAccount()),account:accountTitle(currentAccount()),orders:'Pedidos da mesa',checkout:'Fechar conta',items:'Pagamento por itens',labels:'Pessoas e identificação',transfer:'Transferir entre mesas',join:'Juntar mesas',settings:'Organizar salão'}[ui.view]||'Robozeenho · Garçom';}
function render(){
  document.body.classList.toggle('embedded',new URLSearchParams(location.search).get('embed')==='1');document.body.classList.toggle('settlement',ui.view==='checkout');
  const connected=client.connected&&client.state;
  let content='';
  if(!connected){
    content='<section class="card stack login"><h2>Robozeenho · Garçom</h2><p>Pedidos na mesa, consumo e recebimentos compartilhados com a cozinha e o caixa.</p><form class="stack" onsubmit="event.preventDefault();w.login(this)"><label>Chave de acesso<input name="token" type="password" required autocomplete="off" placeholder="Chave do Gerência"></label><button class="primary">Conectar salão</button></form><small>A chave fica apenas nesta página. Use uma conexão protegida.</small></section>';
  }else if(!state().initialized){content='<div class="notice">Abra <b>Salão</b> no painel principal e conecte o salão compartilhado para publicar o cardápio e a quantidade de mesas.</div><a class="button" href="/'+(globalThis.orderPractice?'?simulacao=1':'')+'">Abrir painel principal</a>';}
  else{
    content=({map:mapView,categories:categoriesView,products:productsView,edit:editView,cart:cartView,account:accountView,orders:ordersView,checkout:checkoutView,items:itemsView,labels:labelsView,transfer:transferView,join:joinView,settings:settingsView}[ui.view]||mapView)();
  }
  const pending=client.pending&&!client.busy?'<div class="notice error">Uma operação ficou sem confirmação. Verifique o resultado antes de continuar. '+button('Verificar operação anterior',action('retry'))+'</div>':'';
  const message=(ui.error?'<div class="notice error" role="alert">'+esc(ui.error)+'</div>':'')+(ui.notice?'<div class="notice success toast" role="status">'+esc(ui.notice)+'</div>':'');
  const home=connected&&ui.view==='map';
  const front=home||!connected;
  const heading=front?'Robozeenho':title();
  const brand=front?'<img class="waiter-brand-icon" src="/garcom-icon-48.png?v=2" alt="">':'<button type="button" class="header-back" aria-label="Voltar" onclick="w.back()">‹</button>';
  const headingMarkup=front?'Roboz<span>ee</span>nho':esc(heading);
  root.innerHTML='<header class="waiter-header"><div class="header-inner"><div class="header-identity">'+brand+'<div class="header-copy"><h1 class="'+(front?'wordmark':'')+'">'+headingMarkup+'</h1><small>Prensa Americana</small></div></div><div class="header-tools">'+(connected?'<span class="status '+(client.online?'':'off')+'" role="status" title="'+(client.online?'Sincronizado':'Sem conexão')+'"><i aria-hidden="true"></i>'+ (client.online?'Online':'Offline')+'</span>'+(!home?'<button type="button" class="header-map" onclick="w.map()">Mesas</button>':''):'')+'</div></div></header><main class="wrap '+(home?'map-wrap':'')+'">'+message+pending+content+'</main>';
}
function tableInfo(account){
  if(!hasConsumption(account))return {status:'free',label:'Livre',balance:0};
  const balance=currentBill(account).balance;
  return {status:balance===0?'settled':account.paying?'paying':'occupied',label:balance===0?'Quitada':account.paying?'Em pagamento':'Ocupada',balance};
}
function mapTabButton(label,value){
  return '<button type="button" aria-pressed="'+(ui.mapTab===value)+'" onclick="'+esc(action('mapTab',value))+'">'+label+'</button>';
}
function mapView(){
  const query=ui.search.toLocaleLowerCase('pt-BR');
  const accounts=state().accounts.filter(a=>!a.closedAt);
  const infoByAccount=new Map(accounts.map(a=>[a.id,tableInfo(a)]));
  const freeInfo={status:'free',label:'Livre',balance:0};
  let rows='',visible=0;
  if(ui.mapTab==='accounts'){
    const matches=accounts.filter(a=>[a.customer,a.comanda,...a.tables.map(t=>'mesa '+t)].join(' ').toLocaleLowerCase('pt-BR').includes(query));
    visible=matches.length;
    rows='<div class="stack map-accounts">'+matches.map(a=>{
      const info=infoByAccount.get(a.id),name=a.comanda?'Comanda '+a.comanda:accountTitle(a);
      return '<button type="button" class="product account-tile '+info.status+'" onclick="'+esc(action('openAccount',a.id))+'"><span><b>'+esc(name)+'</b><small>'+esc(accountTitle(a)+(a.customer?' · '+a.customer:''))+'</small></span><span class="account-tile-balance"><small class="table-status">'+info.label+'</small>'+(info.status==='settled'?'<strong>Liberar ›</strong>':info.status!=='free'?'<strong>'+money(info.balance)+'</strong>':'')+'</span></button>';
    }).join('')+'</div>';
  }else{
    const hidden=new Set(accounts.flatMap(a=>a.tables.slice(1)));
    rows='<div class="tables map-tables">'+Array.from({length:state().tableCount},(_,i)=>i+1).filter(table=>!hidden.has(table)).map(table=>{
      const account=atTable(table),label=accountTitle(account||{tables:[table]});
      if(![label,...(account?.tables||[table]).map(t=>'Mesa '+t),account?.customer,account?.comanda].join(' ').toLocaleLowerCase('pt-BR').includes(query))return '';
      visible++;
      const info=account?infoByAccount.get(account.id):freeInfo;
      const numbers=(account?.tables||[table]).join(' + ');
      const accessible=label+' — '+(info.status==='settled'?'Quitada · liberar':info.label)+(info.balance>0?' — '+money(info.balance):'');
      return '<button type="button" class="table table-tile '+info.status+'" aria-label="'+esc(accessible)+'" onclick="'+esc(action('openTable',table))+'"><span class="table-top"><span class="table-caption">'+((account?.tables.length||1)>1?'Mesas':'Mesa')+'</span><i aria-hidden="true"></i></span><b class="table-number '+(numbers.length>3?'grouped':'')+'">'+esc(numbers)+'</b><span class="table-bottom"><small class="table-status">'+info.label+'</small>'+(info.status==='settled'?'<strong class="table-release">Liberar ›</strong>':info.status!=='free'?'<strong class="table-amount">'+money(info.balance)+'</strong>':'')+'</span></button>';
    }).join('')+'</div>';
  }
  const heading=ui.mapTab==='accounts'?'Comandas abertas':'Mesas e comandas';
  const caption=ui.mapTab==='accounts'?accounts.length+' comanda(s) aberta(s)':state().tableCount+' mesa'+(state().tableCount===1?'':'s')+' no salão';
  return '<section class="map-heading"><div><h2>'+heading+'</h2><p>'+caption+'</p></div><button type="button" class="map-settings" onclick="w.go(\'settings\')"><span aria-hidden="true">⚙︎</span> Organizar</button></section><div class="map-tabs" role="group" aria-label="Mesas ou comandas">'+mapTabButton('Mesas','tables')+mapTabButton('Comandas','accounts')+'</div><label class="map-search"><span class="search-symbol" aria-hidden="true"></span><input type="search" aria-label="Buscar mesa, comanda ou cliente" placeholder="Buscar mesa, comanda ou cliente" value="'+esc(ui.search)+'" oninput="w.search(this.value)"></label>'+rows+(!visible?'<div class="map-empty"><strong>'+(ui.mapTab==='accounts'?'Nenhuma comanda encontrada':'Nenhuma mesa encontrada')+'</strong><p>'+(query?'Tente outro termo.':'Os pedidos em aberto aparecem aqui.')+'</p></div>':'');
}
function categoryList(){return [...new Set(state().menu.map(p=>p.category))];}
function categoriesView(){
  return '<label class="search">Buscar produto<input type="search" value="'+esc(ui.search)+'" oninput="w.productSearch(this.value)"></label><div class="categories">'+categoryList().map((name,index)=>'<button class="category" onclick="'+esc(action('category',name))+'"><span>'+String(index+1).padStart(2,'0')+'</span>'+esc(name||'Outros')+'</button>').join('')+'</div>'+cartFooter();
}
function productsView(){
  const query=ui.search.toLocaleLowerCase('pt-BR');
  const products=state().menu.filter(p=>(!ui.category||p.category===ui.category)&&(!query||p.name.toLocaleLowerCase('pt-BR').includes(query)));
  return '<label class="search">Buscar produto<input type="search" value="'+esc(ui.search)+'" oninput="w.productSearch(this.value)"></label><div class="stack">'+products.map(p=>'<button class="product" onclick="'+esc(action('choose',p.id))+'"><span><b>'+esc(p.name)+'</b>'+(p.portion?'<small style="display:block">'+esc(p.portion)+'</small>':'')+'</span><strong>'+money(p.priceCents)+'</strong></button>').join('')+'</div>'+(products.length?'':'<p class="empty">Nenhum produto encontrado.</p>')+cartFooter();
}
function cartFooter(){return footer('<span>'+ui.cart.reduce((sum,item)=>sum+item.quantity,0)+' itens · <b>'+money(cartTotal())+'</b></span>'+button('Revisar pedido',action('go','cart'),'primary'));}
function editPrice(){
  const product=state().menu.find(p=>p.id===ui.edit.productId);
  if(!product)return 0;
  return (product.priceCents+product.additions.reduce((sum,a)=>sum+a.cents*(ui.edit.additions[a.name]||0),0))*ui.edit.quantity;
}
function editView(){
  const product=state().menu.find(p=>p.id===ui.edit?.productId);
  if(!product)return '<p>O produto não está mais disponível.</p>'+button('Voltar',action('cancelBillEdit'));
  const productPicker=ui.billEdit?'<label class="bill-edit-product">Produto<select onchange="w.billProduct(this.value)">'+state().menu.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===product.id?'selected':'')+'>'+esc(p.name)+' · '+money(p.priceCents)+'</option>').join('')+'</select></label>':'';
  return '<section class="card bill-edit-main"><div class="row between"><div><h2>'+esc(product.name)+'</h2><small>'+money(product.priceCents)+' por unidade</small></div><div class="counter">'+button('−',action('quantity',-1))+'<output>'+ui.edit.quantity+'</output>'+button('+',action('quantity',1))+'</div></div>'+productPicker+'<p class="muted">'+esc(product.ingredients||product.description||'Confira as opções abaixo.')+'</p></section>'+
    (product.additions.length?'<section class="card"><h3>Adicionais</h3><small>Até 15 adicionais por unidade</small>'+product.additions.map((a,index)=>'<div class="option"><div><b>'+esc(a.name)+'</b><small>'+money(a.cents)+'</small></div><div class="counter">'+button('−',action('addition',index,-1))+'<output>'+Number(ui.edit.additions[a.name]||0)+'</output>'+button('+',action('addition',index,1))+'</div></div>').join('')+'</section>':'')+
    (product.removals.length?'<section class="card"><h3>Retirar ingredientes</h3>'+product.removals.map((name,index)=>'<label class="remove"><input type="checkbox" '+(ui.edit.removes.includes(name)?'checked':'')+' onchange="w.removal('+index+',this.checked)"> SEM '+esc(name)+'</label>').join('')+'</section>':'')+
    '<section class="card"><label>Observações<textarea maxlength="300" oninput="w.note(this.value)" placeholder="Ex.: cortar ao meio">'+esc(ui.edit.notes)+'</textarea></label></section>'+footer('<b class="total">'+money(editPrice())+'</b>'+(ui.billEdit?button('Cancelar',action('cancelBillEdit')):'')+button(ui.billEdit?'Salvar na conta':ui.editIndex>=0?'Salvar alterações':'Adicionar ao pedido',action('saveItem'),'primary'));
}
function cartView(){
  return '<div class="row between"><h2>Confira o pedido</h2>'+button('Limpar',action('clearCart'),'danger')+'</div><section class="card">'+ui.cart.map((item,index)=>'<div class="line"><div class="row between"><b>'+item.quantity+'× '+esc(item.name)+'</b><strong>'+money(item.cents)+'</strong></div>'+modifiers(item)+'<div class="row">'+button('Editar',action('editItem',index))+button('Excluir',action('removeItem',index),'danger')+'</div></div>').join('')+(ui.cart.length?'':'<p class="empty">Seu pedido está vazio.</p>')+'</section>'+button('+ Adicionar itens',action('go','categories'),'full')+'<section class="card stack"><label>Comanda (opcional)<input maxlength="40" value="'+esc(ui.comanda)+'" oninput="w.set(\'comanda\',this.value)"></label><label>Cliente (opcional)<input maxlength="80" value="'+esc(ui.customer)+'" oninput="w.set(\'customer\',this.value)"></label><label>DDD<input inputmode="numeric" maxlength="2" value="'+esc(ui.ddd)+'" oninput="w.set(\'ddd\',this.value)"></label><label>Telefone (opcional)<input type="tel" inputmode="numeric" maxlength="10" value="'+esc(ui.customerPhone)+'" oninput="w.set(\'customerPhone\',this.value)"></label></section>'+footer('<b class="total">'+money(cartTotal())+'</b>'+button('Gerar pedido',action('sendOrder'),'primary'));
}
function accountView(){
  const account=currentAccount();if(!account)return closedView();
  const b=currentBill();
  return '<section class="card"><h2>'+esc(accountTitle(account))+'</h2><div class="bill-values"><span>Consumo</span><b>'+money(b.total)+'</b><span>Recebido</span><b>'+money(b.paid)+'</b><span>Saldo</span><b class="total">'+money(b.balance)+'</b></div><p class="muted">'+account.people+' pessoa(s)'+(account.customer?' · '+esc(account.customer):'')+(account.comanda?' · Comanda '+esc(account.comanda):'')+'</p></section><div class="actions">'+button('Ver pedidos',action('go','orders'))+button('Imprimir conferência',action('print'))+button('Pessoas, comanda e cliente',action('labels'))+button('Transferir entre mesas',action('go','transfer'))+button('Juntar outra mesa livre',action('go','join'))+button(b.balance===0?'Encerrar conta quitada':'Fechar conta / receber',action('checkout'))+button('+ Novo pedido',action('newOrder'),'primary')+'</div>';
}
function closedView(){return '<div class="notice">Esta conta foi encerrada ou transferida. Atualize a seleção de mesa.</div>'+button('Voltar às mesas',action('map'));}
function ordersView(){
  const account=currentAccount();if(!account)return closedView();
  return '<div class="stack">'+ordersFor(account).map(order=>'<section class="card"><div class="row between"><h3>Pedido #'+order.number+'</h3><span>'+({1:'Aguardando aceite',2:'Em preparo',3:'Pronto para servir',5:'Servido'})[order.stage]+'</span></div>'+order.items.filter(item=>!item.removedAt).map(item=>'<div class="line"><div class="row between"><b>'+item.quantity+'× '+esc(item.name)+'</b><strong>'+money(item.cents)+'</strong></div>'+modifiers(item)+'</div>').join('')+(order.stage===3?button('Confirmar entrega à mesa',action('serve',order.id),'primary'):'')+'</section>').join('')+'</div>'+footer(button('+ Novo pedido',action('newOrder'),'primary'));
}
function billSummary(b){return '<section class="card"><h2>'+esc(accountTitle(currentAccount()))+'</h2><div class="bill-values"><span>Subtotal</span><b>'+money(b.total)+'</b><span>Recebido</span><b>'+money(b.paid)+'</b><span>Falta receber</span><b class="total">'+money(b.balance)+'</b></div></section>';}
function paymentHistory(b){return b.payments.length?'<section class="card wide"><h3>Recebimentos registrados</h3>'+b.payments.map(p=>'<p class="payment-list">'+esc(p.method)+' · <b>'+money(p.amountCents)+'</b> · '+esc(new Date(p.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}))+(p.changeCents?' · Troco '+money(p.changeCents):'')+'</p>').join('')+'</section>':'';}
function paymentButtons(){const card=['Crédito','Débito'].includes(ui.method);return '<div class="payments">'+button('Pix',action('selectMethod','Pix'),'primary '+(ui.method==='Pix'?'selected':''))+button('Dinheiro',action('selectMethod','Dinheiro'),'primary '+(ui.method==='Dinheiro'?'selected':''))+button('Cartão',action('selectCard'),'primary '+(card?'selected':''))+'</div>'+(card?'<label>Tipo do cartão<select onchange="w.set(\'method\',this.value)"><option '+(ui.method==='Crédito'?'selected':'')+'>Crédito</option><option '+(ui.method==='Débito'?'selected':'')+'>Débito</option></select></label>':'');}

function checkoutView(){
  if(!currentAccount())return closedView();
  const b=currentBill(),grouped=new Map();
  for(const item of b.items){const row=grouped.get(item.name)||{quantity:0,cents:0};row.quantity+=item.quantity;row.cents+=item.cents;grouped.set(item.name,row);}
  const unpaid=b.items.filter(item=>item.remaining>0),allSelected=unpaid.length>0&&unpaid.every(item=>ui.selection[item.id]===1);
  const selected=b.items.filter(item=>ui.selection[item.id]&&item.remaining>0).reduce((sum,item)=>sum+Math.min(item.remaining,Math.ceil(item.cents/ui.selection[item.id])),0);
  const summary='<section class="card checkout-summary"><div class="checkout-summary-heading"><div><small>RESUMO DO CONSUMO</small><h2>'+esc(accountTitle(currentAccount()))+'</h2></div><div class="checkout-summary-items">'+[...grouped].map(([name,row])=>'<div class="summary-chip"><b>'+row.quantity+' × '+esc(name)+'</b><span>'+money(row.cents)+'</span></div>').join('')+'</div></div></section>';
  const cards=b.items.map(item=>{
    const locked=item.paidCents>0,options=[...(item.adds||[]).map(a=>'+'+a.name+(a.quantity>1?' ×'+a.quantity:'')),...(item.removes||[]).map(name=>'SEM '+name),...(item.notes?['Obs.: '+item.notes]:[])];
    const splitCount=ui.selection[item.id]||1,splitBadge=splitCount>1?'<span class="checkout-split-badge" title="Dividido em '+splitCount+' partes"><span class="checkout-split-icon" aria-hidden="true"></span><span>'+splitCount+' partes</span></span>':'';
    const divide=ui.selection[item.id]&&item.remaining>0?'<label class="checkout-divide">Dividir em<select class="fraction" onchange="w.parts(\''+item.id+'\',Number(this.value))">'+Array.from({length:20},(_,i)=>i+1).map(n=>'<option value="'+n+'" '+((ui.selection[item.id]||1)===n?'selected':'')+'>'+n+' parte(s)</option>').join('')+'</select></label>':'<button type="button" class="checkout-divide-link" onclick="w.parts(\''+item.id+'\',2)">Dividir</button>';
    return '<article class="checkout-tile '+(ui.selection[item.id]?'selected ':'')+(item.remaining<=0?'paid ':'')+(options.length?'has-modifiers':'')+'"><label><input type="checkbox" '+(item.remaining<=0?'disabled ':'')+(ui.selection[item.id]?'checked ':'')+'onchange="w.selectItem(\''+item.id+'\',this.checked)"><span class="checkout-tile-name">'+esc(item.name)+'</span></label><b>'+money(item.cents)+'</b><small class="checkout-item-quantity">'+item.quantity+' '+(item.quantity===1?'unidade':'unidades')+(locked?' · Pagamento parcial registrado':item.remaining<=0?' · Pago':'')+splitBadge+'</small>'+divide+(options.length?'<small class="checkout-item-modifiers">'+options.map(esc).join(' · ')+'</small>':'')+'<div class="checkout-item-actions">'+button('Editar',action('editBillItem',item.id),'checkout-edit-button')+button('Excluir',action('removeBillItem',item.id),'checkout-delete-button')+'</div></article>';
  }).join('');
  const details='<section class="card checkout-selection"><div class="checkout-section-head"><div><h2>Itens da comanda</h2><p>Confira e ajuste com o cliente antes de receber.</p></div>'+button('+ Adicionar item',action('addBillItem'),'checkout-add-button')+'</div><label class="checkout-select-all"><input type="checkbox" '+(allSelected?'checked ':'')+(unpaid.length?'':'disabled ')+'onchange="w.selectAll(this.checked)"><span><b>Selecionar todos em aberto</b><small>'+unpaid.length+' itens · '+money(b.balance)+'</small></span></label><div class="checkout-item-grid">'+cards+'</div></section>';
  const editor=ui.billEdit?'<div class="bill-edit-overlay"><div class="bill-edit-dialog"><div class="bill-edit-heading"><div><small>AJUSTAR CONSUMO</small><h2>'+(ui.billEdit.itemId?'Editar item':'Adicionar item')+'</h2></div>'+button('×',action('cancelBillEdit'),'bill-edit-close')+'</div>'+editView()+'</div></div>':'';
  if(b.balance===0){
    const pending=ordersFor(currentAccount()).filter(o=>o.stage!==5);
    return '<div class="checkout-shell">'+summary+details+'<section class="card checkout-payment"><div class="notice success">Conta quitada.</div>'+(pending.length?'<p>Confirme que todos os pedidos foram servidos antes de liberar a mesa.</p>':'')+button('Encerrar conta e liberar mesa',action('closeAccount'),'primary full')+button('Imprimir conferência',action('print'))+'</section>'+editor+'</div>';
  }
  const payment=`<section class="card checkout-payment"><h2>Fechar conta</h2><p>Divisão e pagamento</p><label>Dividir por pessoas<select onchange="w.split(Number(this.value))">${Array.from({length:99},(_,i)=>i+1).map(n=>'<option value="'+n+'" '+(ui.split===n?'selected':'')+'>'+n+' pessoa(s)</option>').join('')}</select></label><div class="checkout-due"><small>${selected?'ITENS SELECIONADOS':'VALOR SUGERIDO POR PESSOA'}</small><b>${money(selected||Math.ceil(b.balance/ui.split))}</b><small>Saldo total · ${money(b.balance)}</small></div><h3>Forma de pagamento</h3>${paymentButtons()}<label>Valor recebido (R$)<input inputmode="decimal" value="${esc(selected?currencyInput(selected):ui.amount||currencyInput(Math.ceil(b.balance/ui.split)))}" oninput="w.set('amount',this.value)"></label>${ui.method==='Dinheiro'?'<label>Dinheiro entregue<input inputmode="decimal" value="'+esc(ui.tendered)+'" oninput="w.set(&#39;tendered&#39;,this.value)"></label>':''}${button('Registrar pagamento',action('pay',ui.method),'primary full')}<div class="checkout-balance">Saldo após o pagamento <b>${money(Math.max(0,b.balance-(selected||parseMoney(ui.amount)||0)))}</b></div>${button('Quitar saldo total · '+money(b.balance),action('set','amount',currencyInput(b.balance)))}</section>`;
  return '<div class="checkout-shell">'+summary+details+payment+editor+'</div>';
}
function itemsView(){
  if(!currentAccount())return closedView();
  const b=currentBill();
  if(b.balance===0)return checkoutView();
  const unpaid=b.items.filter(item=>item.remaining>0);
  const allSelected=unpaid.length>0&&unpaid.every(item=>ui.selection[item.id]===1);
  const selected=b.items.filter(item=>ui.selection[item.id]&&item.remaining>0).reduce((sum,item)=>sum+Math.min(item.remaining,Math.ceil(item.cents/ui.selection[item.id])),0);
  const rows=b.items.map(item=>{
    const selectAction='w.selectItem('+JSON.stringify(item.id)+',this.checked)';
    const partsAction='w.parts('+JSON.stringify(item.id)+',Number(this.value))';
    const options=Array.from({length:20},(_,index)=>index+1).map(n=>'<option value="'+n+'" '+((ui.selection[item.id]||1)===n?'selected':'')+'>'+n+' parte(s)</option>').join('');
    return '<div class="line"><label class="remove"><input type="checkbox" '+(item.remaining<=0?'disabled ':'')+(ui.selection[item.id]?'checked ':'')+'onchange="'+esc(selectAction)+'"><span>'+item.quantity+'× '+esc(item.name)+' · Pedido #'+item.number+'</span></label>'+modifiers(item)+'<div class="row between"><small>Restante: '+money(item.remaining)+'</small><label>Dividir este item em<select class="fraction" '+(item.remaining<=0?'disabled ':'')+'onchange="'+esc(partsAction)+'">'+options+'</select></label></div></div>';
  }).join('');
  const selectAllAction='w.selectAll(this.checked)';
  const payment=paymentButtons()+(ui.method==='Dinheiro'?'<label>Dinheiro entregue (R$)<input inputmode="decimal" value="'+esc(ui.tendered)+'" oninput="w.set(&#39;tendered&#39;,this.value)" placeholder="Para calcular o troco"></label>':'');
  return billSummary(b)+'<section class="card"><h3>Selecione o que esta pessoa vai pagar</h3><label class="remove"><input type="checkbox" '+(allSelected?'checked ':'')+(unpaid.length?'':'disabled ')+'onchange="'+esc(selectAllAction)+'"> Selecionar todos os itens em aberto</label>'+rows+'</section><section class="card stack"><div class="balance">Selecionado a pagar: '+money(selected)+'</div>'+payment+button('Registrar pagamento',action('pay',ui.method),'primary full')+'</section>'+paymentHistory(b)+footer(button('Voltar ao fechamento',action('go','checkout'),'primary'));
}
function labelsView(){return '<form class="card stack" onsubmit="event.preventDefault();w.saveLabels(this)"><label>Quantidade de pessoas<input name="people" type="number" min="1" max="99" required value="'+ui.people+'"></label><label>Comanda (opcional)<input name="comanda" maxlength="40" value="'+esc(ui.comanda)+'"></label><label>Cliente (opcional)<input name="customer" maxlength="80" value="'+esc(ui.customer)+'"></label><button class="primary">Salvar identificação</button></form>';}
function tableOptions(freeOnly=false){const account=currentAccount();return Array.from({length:state().tableCount},(_,i)=>i+1).filter(t=>!account?.tables.includes(t)&&(!freeOnly||!atTable(t))).map(t=>'<option value="'+t+'">Mesa '+t+(atTable(t)?' · ocupada':' · livre')+'</option>').join('');}
function transferView(){return '<form class="card stack" onsubmit="event.preventDefault();w.transfer(Number(this.elements.destination.value))"><p>Transferir toda a conta para outra mesa. Uma mesa ocupada recebe os pedidos desta conta. Contas com recebimentos só podem ser transferidas para mesa livre.</p><label>Mesa de destino<select name="destination" required>'+tableOptions()+'</select></label><button class="primary">Revisar transferência</button></form>';}
function joinView(){return '<form class="card stack" onsubmit="event.preventDefault();w.join(Number(this.elements.destination.value))"><p>Compartilhar a mesma conta com outra mesa livre.</p><label>Mesa para juntar<select name="destination" required>'+tableOptions(true)+'</select></label><button class="primary">Juntar mesas</button></form>';}
function settingsView(){return '<form class="card stack" onsubmit="event.preventDefault();w.configure(this)"><label>Quantidade de mesas<input name="count" type="number" min="1" max="999" value="'+state().tableCount+'" required></label><label>Prazo de preparo (minutos)<input name="minutes" type="number" min="1" max="240" value="'+state().preparationMinutes+'" required></label><label class="remove"><input type="checkbox" name="auto" '+(state().autoAccept?'checked':'')+'> Aceite automático: enviar direto à produção</label><label class="remove"><input type="checkbox" name="open" '+(state().acceptingOrders?'checked':'')+'> Salão aberto para novos pedidos</label><button class="primary">Salvar organização</button><small>Mesas livres são ajustadas automaticamente. Contas quitadas podem ser encerradas ao reduzir as mesas. Contas com saldo pendente precisam ser pagas ou transferidas.</small></form>';}
async function perform(payload,after){
  ui.error='';ui.notice='';
  try{const result=await client.command(payload);if(after)after(result);render();return result;}catch(error){ui.error=error.message;render();return null;}
}
function resetCheckout(){const b=currentBill();ui.split=Math.max(1,currentAccount()?.people||1);ui.amount=currencyInput(Math.ceil(b.balance/ui.split));ui.tendered='';ui.selection={};}
function openAccount(id){ui.accountId=id;const account=currentAccount();if(account){ui.table=account.tables[0];ui.customer=account.customer;ui.comanda=account.comanda;ui.view='account';}else ui.view='map';ui.search='';render();}
window.w={
  async login(form){const token=form.elements.token.value;form.elements.token.value='';ui.error='';try{await client.connect(token);client.start();render();}catch(error){ui.error=error.message;render();}},
  set(name,value){if(['amount','tendered','customer','ddd','customerPhone','comanda','method'].includes(name))ui[name]=value;},
  selectMethod(method){if(['Pix','Dinheiro'].includes(method)){ui.method=method;ui.error='';render();}},
  selectCard(){if(!['Crédito','Débito'].includes(ui.method))ui.method='Crédito';ui.error='';render();},
  go(view){ui.view=view;ui.search='';ui.error='';render();},
  map(){if(ui.cart.length&&!confirm('Voltar às mesas? O rascunho será mantido nesta página.'))return;ui.view='map';ui.search='';ui.error='';render();},
  mapTab(value){ui.mapTab=value;ui.search='';render();},
  search(value){ui.search=value;const start=document.querySelector('input[type=search]')?.selectionStart;render();const input=document.querySelector('input[type=search]');input?.focus();input?.setSelectionRange(start,start);},
  productSearch(value){ui.category='';ui.view='products';this.search(value);},
  openTable(table){const account=atTable(table);if(account){openAccount(account.id);return;}if(ui.cart.length&&ui.cartTable!==table&&!confirm('Trocar de mesa e descartar o rascunho anterior?'))return;if(ui.cartTable!==table){ui.cart=[];ui.cartTable=table;}ui.table=table;ui.accountId='';ui.customer='';ui.ddd='19';ui.customerPhone='';ui.comanda='';ui.view='categories';ui.search='';ui.error='';render();},
  openAccount,
  newOrder(){const table=currentAccount()?.tables[0]||ui.table;if(ui.cart.length&&ui.cartTable!==table){if(!confirm('Descartar o rascunho da mesa '+ui.cartTable+' e iniciar nesta mesa?'))return;ui.cart=[];}ui.table=table;ui.cartTable=table;ui.customer=currentAccount()?.customer||'';ui.ddd='19';ui.customerPhone='';ui.comanda=currentAccount()?.comanda||'';ui.view='categories';ui.search='';render();},
  category(name){ui.category=name;ui.search='';ui.view='products';render();},
  choose(id){const product=state().menu.find(p=>p.id===id);if(!product)return;ui.edit={productId:id,name:product.name,quantity:1,additions:{},removes:[],notes:''};ui.editIndex=-1;ui.view='edit';render();},
  editItem(index){const item=ui.cart[index];if(!item)return;ui.edit={productId:item.productId,name:item.name,quantity:item.quantity,additions:Object.fromEntries(item.adds.map(a=>[a.name,a.quantity||1])),removes:[...item.removes],notes:item.notes};ui.editIndex=index;ui.view='edit';render();},
  quantity(delta){ui.edit.quantity=Math.max(1,Math.min(99,ui.edit.quantity+delta));render();},
  addition(index,delta){const p=state().menu.find(p=>p.id===ui.edit.productId),a=p?.additions[index];if(!a)return;const current=ui.edit.additions[a.name]||0;if(delta>0&&Object.values(ui.edit.additions).reduce((sum,n)=>sum+n,0)>=15){ui.error='Máximo de 15 adicionais por unidade.';render();return;}ui.edit.additions[a.name]=Math.max(0,current+delta);if(ui.edit.additions[a.name])ui.edit.removes=ui.edit.removes.filter(r=>r!==a.name);ui.error='';render();},
  removal(index,checked){const name=state().menu.find(p=>p.id===ui.edit.productId)?.removals[index];if(!name)return;ui.edit.removes=ui.edit.removes.filter(r=>r!==name);if(checked){ui.edit.removes.push(name);delete ui.edit.additions[name];}render();},
  note(value){ui.edit.notes=value;},
  async saveItem(){
    if(ui.cart.length&&ui.cartTable!==ui.table){ui.error='O rascunho pertence a outra mesa.';render();return;}
    const p=state().menu.find(p=>p.id===ui.edit?.productId);if(!p)return;
    const item={productId:p.id,name:p.name,quantity:ui.edit.quantity,adds:p.additions.filter(a=>ui.edit.additions[a.name]>0).map(a=>({name:a.name,quantity:ui.edit.additions[a.name],cents:a.cents*ui.edit.additions[a.name]})),removes:[...ui.edit.removes],notes:ui.edit.notes,cents:editPrice()};
    if(ui.billEdit){
      const type=ui.billEdit.itemId?'billItemUpdate':'billItemAdd';
      await perform({type,accountId:ui.accountId,itemId:ui.billEdit.itemId||undefined,item},()=>{ui.selection={};ui.amount=currencyInput(currentBill().balance);ui.billEdit=null;ui.edit=null;ui.notice=type==='billItemAdd'?'Item adicionado à conta.':'Item atualizado na conta.';});
      return;
    }
    ui.cartTable=ui.table;if(ui.editIndex>=0)ui.cart[ui.editIndex]=item;else ui.cart.push(item);ui.edit=null;ui.view='cart';ui.error='';render();
  },
  addBillItem(){
    if(!currentAccount()||!state().menu.length)return;
    const product=state().menu[0];ui.billEdit={itemId:null};ui.edit={productId:product.id,name:product.name,quantity:1,additions:{},removes:[],notes:''};ui.editIndex=-1;ui.error='';render();
  },
  editBillItem(id){
    const item=currentBill().items.find(i=>i.id===id);if(!item)return;
    if(item.paidCents>0){ui.error='Este item já tem pagamento registrado e não pode ser alterado.';render();return;}
    ui.billEdit={itemId:id};ui.edit={productId:item.productId,name:item.name,quantity:item.quantity,additions:Object.fromEntries((item.adds||[]).map(a=>[a.name,a.quantity||1])),removes:[...(item.removes||[])],notes:item.notes||''};ui.editIndex=-1;ui.error='';render();
  },
  billProduct(id){
    const product=state().menu.find(p=>p.id===id);if(!product)return;
    ui.edit.productId=id;ui.edit.name=product.name;ui.edit.additions={};ui.edit.removes=[];ui.edit.notes='';render();
  },
  cancelBillEdit(){ui.billEdit=null;ui.edit=null;ui.error='';render();},
  async removeBillItem(id){
    const item=currentBill().items.find(i=>i.id===id);if(!item)return;
    if(item.paidCents>0){ui.error='Este item já tem pagamento registrado e não pode ser excluído.';render();return;}
    if(!await confirmAction('Excluir '+item.quantity+' × '+item.name+' ('+money(item.cents)+') da conta?'))return;
    await perform({type:'billItemDelete',accountId:ui.accountId,itemId:id},()=>{delete ui.selection[id];ui.amount=currencyInput(currentBill().balance);ui.notice='Item removido da conta.';});
  },
  removeItem(index){ui.cart.splice(index,1);render();},
  clearCart(){if(!ui.cart.length||confirm('Limpar os itens deste rascunho?'))ui.cart=[];render();},
  async sendOrder(){if(ui.customerPhone.trim()&&(!/^[1-9]\d$/.test(ui.ddd)||!/^\d{8,9}$/.test(ui.customerPhone.replace(/[ .-]/g,'')))){ui.error='Confira o DDD e o telefone.';render();return;}if(ui.cartTable!==ui.table){ui.error='Confira a mesa deste rascunho.';render();return;}if(!ui.cart.length){ui.error='Inclua pelo menos um item.';render();return;}if(!confirm('Enviar '+ui.cart.reduce((sum,i)=>sum+i.quantity,0)+' item(ns) para a mesa '+ui.table+'? Total '+money(cartTotal())+'.'))return;await perform({type:'createOrder',table:ui.table,accountId:ui.accountId||null,items:ui.cart,quotedCents:cartTotal(),customer:ui.customer,customerPhone:ui.customerPhone.trim()?ui.ddd+' '+ui.customerPhone.trim():'',comanda:ui.comanda},result=>{ui.cart=[];ui.notice='Pedido #'+result.number+' gerado com sucesso!';openAccount(result.accountId);});},
  async checkout(){await perform({type:'requestBill',accountId:ui.accountId},()=>{resetCheckout();ui.view='checkout';});},
  split(number){ui.split=number;ui.amount=currencyInput(Math.ceil(currentBill().balance/number));render();},
  labels(){const a=currentAccount();if(!a)return;ui.people=a.people;ui.customer=a.customer;ui.comanda=a.comanda;ui.view='labels';render();},
  async saveLabels(form){await perform({type:'labels',accountId:ui.accountId,people:Number(form.elements.people.value),customer:form.elements.customer.value,comanda:form.elements.comanda.value},()=>{ui.view='account';});},
  async transfer(table){if(!confirm('Transferir a conta inteira para a mesa '+table+'?'))return;await perform({type:'transfer',accountId:ui.accountId,table},result=>{openAccount(result.accountId);ui.notice='Conta transferida.';});},
  async join(table){await perform({type:'join',accountId:ui.accountId,table},()=>{ui.view='account';ui.notice='Mesas unidas na mesma conta.';});},
  async serve(orderId){await perform({type:'stage',orderId,stage:5},()=>{ui.notice='Entrega à mesa confirmada.';});},
  async configure(form){
    const tableCount=Number(form.elements.count.value);
    const affected=state().accounts.filter(a=>!a.closedAt&&a.tables.some(t=>t>tableCount)&&hasConsumption(a));
    const settled=affected.filter(a=>currentBill(a).balance===0);
    const pending=settled.filter(a=>ordersFor(a).some(o=>o.stage!==5));
    if(settled.length&&!confirm('Ao salvar, serão encerradas as contas quitadas de '+settled.map(accountTitle).join('; ')+'.'+(pending.length?' Confirma que TODOS os pedidos de '+pending.map(accountTitle).join('; ')+' já foram servidos?':'')+' Os recebimentos e pedidos serão mantidos no histórico.'))return;
    await perform({type:'configure',tableCount,preparationMinutes:Number(form.elements.minutes.value),autoAccept:form.elements.auto.checked,acceptingOrders:form.elements.open.checked,confirmServedAccounts:pending.map(a=>a.id)},()=>{ui.notice='Organização do salão salva.';ui.view='map';});
  },
  selectItem(id,checked){if(checked)ui.selection[id]=1;else delete ui.selection[id];render();},
  selectAll(checked){ui.selection=checked?Object.fromEntries(currentBill().items.filter(i=>i.remaining>0).map(i=>[i.id,1])):{};render();},
  parts(id,parts){ui.selection[id]=parts;render();},
  payCard(){return this.pay(ui.method);},
  async pay(method){
    if(currentBill().balance===0){ui.view='checkout';ui.error='';render();return;}
    const byItems=ui.view==='items'||Object.values(ui.selection).some(Boolean);
    const selection=byItems?currentBill().items.filter(i=>ui.selection[i.id]&&i.remaining>0).map(i=>({itemId:i.id,parts:ui.selection[i.id]})):undefined;
    const amount=byItems?currentBill().items.filter(i=>ui.selection[i.id]&&i.remaining>0).reduce((sum,i)=>sum+Math.min(i.remaining,Math.ceil(i.cents/ui.selection[i.id])),0):parseMoney(ui.amount||currencyInput(Math.ceil(currentBill().balance/ui.split)));
    if(!amount||amount>currentBill().balance){ui.error='Confira o valor a receber ou selecione os itens.';render();return;}
    const tendered=method==='Dinheiro'&&ui.tendered?parseMoney(ui.tendered):amount;
    if(tendered===null||tendered<amount){ui.error='Confira o dinheiro entregue pelo cliente.';render();return;}
    const closeOnFullPayment=amount===currentBill().balance&&ordersFor(currentAccount()).every(o=>o.stage===5);

    await perform({type:'pay',accountId:ui.accountId,method,amountCents:amount,selection,tenderedCents:tendered,closeOnFullPayment},result=>{ui.selection={};ui.tendered='';ui.split=Math.max(1,ui.split-1);ui.amount=currencyInput(Math.ceil(currentBill().balance/ui.split));ui.notice='Recebimento de '+money(result.amountCents)+' registrado.'+(result.changeCents?' Troco: '+money(result.changeCents):'');if(result.closed){ui.view='map';ui.notice+=' Mesa liberada.';}else if(currentBill().balance===0)ui.view='checkout';});
  },
  async closeAccount(){
    const account=currentAccount();if(!account||currentBill().balance!==0)return;
    const pending=ordersFor(account).filter(o=>o.stage!==5);
    if(!await confirmAction(pending.length?'Confirma que TODOS os '+pending.length+' pedido(s) desta conta já foram servidos? Se confirmar, a entrega será registrada e a mesa liberada.':'Encerrar a conta quitada e liberar a mesa?'))return;
    await perform({type:'close',accountId:ui.accountId,confirmServed:pending.length>0},()=>{ui.view='map';ui.notice='Conta encerrada. Mesa liberada.';});
  },
  async retry(){const type=client.pending?.type;await performRetry(type);},
  print(){const b=currentBill();if(!currentAccount())return;document.querySelector('#printout').innerHTML='<h1>Prensa Americana</h1><h2>'+esc(accountTitle(currentAccount()))+'</h2><p>Conferência de consumo · sem valor fiscal</p>'+b.items.map(i=>'<div class="line"><b>'+i.quantity+'× '+esc(i.name)+'</b><p>'+money(i.cents)+'</p>'+modifiers(i)+'</div>').join('')+'<p>Consumo: '+money(b.total)+'</p><p>Recebido: '+money(b.paid)+'</p><h2>Saldo: '+money(b.balance)+'</h2>'+b.payments.map(p=>'<p>'+esc(p.method)+': '+money(p.amountCents)+'</p>').join('');window.print();},
  back(){ui.error='';ui.view=({edit:ui.editIndex>=0?'cart':'products',products:'categories',categories:ui.accountId?'account':'map',cart:'categories',checkout:'account',items:'checkout',orders:'account',labels:'account',transfer:'account',join:'account',settings:'map',account:'map'})[ui.view]||'map';render();}
};
async function performRetry(type){ui.error='';try{const result=await client.command({},true);if(type==='createOrder'){ui.cart=[];openAccount(result.accountId);ui.notice='Pedido #'+result.number+' confirmado.';}else if(type==='close'){ui.view='map';ui.notice='Conta encerrada.';}else if(type==='pay'){resetCheckout();ui.view=result.closed?'map':'checkout';ui.notice='Recebimento confirmado.'+(result.closed?' Mesa liberada.':'');}else if(type==='configure'){ui.view='map';ui.notice='Organização do salão salva.';}render();}catch(error){ui.error=error.message;render();}}
window.addEventListener('message',async event=>{
  if(window.parent===window||event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='salon-connect')return;
  if(event.data.session!==true&&typeof event.data.token!=='string')return;
  try{
    if(event.data.session===true)await client.resumeSession();
    else await client.connect(event.data.token);
    client.start();render();
  }catch(error){ui.error=error.message;render();}
});
if(globalThis.orderPractice&&window.parent===window){
  client.resumeSession().then(()=>{client.start();render()}).catch(error=>{ui.error=error.message;render()});
}else if(window.parent!==window)window.parent.postMessage({type:'salon-ready'},location.origin);
render();
