function itemCategory(item) {
  return item.category ?? menu.find(product=>product.id===item.productId)?.category ?? '';
}

function isDrink(item) {
  return itemCategory(item)==='Bebidas';
}

function confirmedItems(items) {
  return items.map(item=>({...item,category:itemCategory(item),adds:item.adds.map(addition=>({...addition})),removes:[...item.removes]}));
}

function reviewMessages(summary,reviewId) {
  const buttons=[['confirm','Confirmar pedido'],['edit','Corrigir pedido']]
    .map(([action,title])=>({type:'reply',reply:{id:reviewId+':'+action,title}}));
  const interactive={type:'button',body:{text:summary},action:{buttons}};
  if(summary.length<=1024) return [{type:'interactive',interactive}];
  const pages=summary.match(/[\s\S]{1,2000}/gu).map(body=>({type:'text',text:{body}}));
  interactive.body.text='Confira o resumo acima antes de confirmar o pedido.';
  return [...pages,{type:'interactive',interactive}];
}

function reviewAction(message,reviewId) {
  if(!reviewId || message?.type!=='interactive' || message.interactive?.type!=='button_reply') return '';
  const id=message.interactive.button_reply?.id;
  if(id===reviewId+':confirm') return 'confirm';
  if(id===reviewId+':edit') return 'edit';
  return '';
}

let drinkDraft=null;

function canEditDrinks(order) {
  return Boolean(order && [1,2,3].includes(order.stage) && order.items?.length);
}

function drinkDraftVersion(order) {
  return JSON.stringify([order.items,order.total]);
}

function drinksForOrder(order) {
  const kitchenIds=new Set(order.items.filter(item=>!isDrink(item)).map(item=>item.productId));
  return activeCatalog().filter(product=>product.category==='Bebidas' && !kitchenIds.has(product.id));
}

function prepareDrinkChange(order,rows) {
  if(!canEditDrinks(order)) throw Error('O pedido já saiu da operação ou ainda não foi confirmado.');
  const catalog=drinksForOrder(order);
  const before=order.items.filter(isDrink);
  const food=order.items.filter(item=>!isDrink(item));
  if(!Array.isArray(rows) || rows.length+food.length>30 || !rows.length && !food.length) throw Error('O pedido deve ter entre 1 e 30 linhas de itens.');
  const used=new Set();
  const after=rows.map(({index,productId,quantity})=>{
    if(!Number.isInteger(quantity) || quantity<1 || quantity>99) throw Error('Informe uma quantidade entre 1 e 99.');
    let original;
    if(index!==null){
      original=before[index];
      if(!original || !Number.isInteger(index) || used.has(index)) throw Error('A lista de bebidas mudou. Abra a edição novamente.');
      used.add(index);
    }
    if(original?.productId===productId && original.quantity===quantity) return original;
    const product=catalog.find(entry=>entry.id===productId);
    if(!product) throw Error('Selecione uma bebida disponível no cardápio.');
    if(original?.productId===productId) return {...original,category:'Bebidas',quantity,cents:Math.round(original.cents/original.quantity)*quantity};
    return {productId,name:product.name,category:'Bebidas',quantity,adds:[],removes:[],cents:product.priceCents*quantity};
  });
  const totalCents=items=>items.reduce((sum,item)=>sum+item.cents,0);
  const difference=totalCents(after)-totalCents(before);
  const total=(Math.round(order.total*100)+difference)/100;
  return {before,after,items:[...food,...after],total};
}

function openDrinkEditor(id) {
  const order=orders.find(entry=>entry.id===id);
  if(!canEditDrinks(order)) return alert('A edição de bebidas está disponível até a saída do pedido.');
  drinkDraft={id,version:drinkDraftVersion(order),rows:order.items.filter(isDrink).map((item,index)=>({index,productId:item.productId,quantity:item.quantity}))};
  renderDrinkEditor();
}

function closeDrinkEditor() {
  drinkDraft=null;
  renderDrinkEditor();
}

function renderDrinkEditor() {
  const panel=document.querySelector('#drinkEditor');
  if(!drinkDraft){panel.innerHTML='';return;}
  const order=orders.find(entry=>entry.id===drinkDraft.id);
  if(!canEditDrinks(order)) return closeDrinkEditor();
  const catalog=drinksForOrder(order);
  const options=(selected,original)=>{
    const products=catalog.slice();
    if(original && !catalog.some(product=>product.id===original.productId)) products.push({id:original.productId,name:original.name});
    return products.map(product=>'<option value="'+product.id+'" '+(selected===product.id?'selected':'')+'>'+esc(product.name)+'</option>').join('');
  };
  panel.innerHTML='<div class="pos-overlay"><article role="dialog" aria-modal="true" aria-labelledby="drinkTitle">'+
    '<h2 id="drinkTitle">Bebidas do pedido #'+order.id+'</h2><p>Itens da cozinha confirmados.</p>'+
    drinkDraft.rows.map((row,index)=>'<div class="drink-row"><label>Bebida<select onchange="drinkDraft.rows['+index+'].productId=Number(this.value)">'+options(row.productId,order.items.filter(isDrink)[row.index])+'</select></label>'+
    '<label>Qtd.<input type="number" min="1" max="99" value="'+row.quantity+'" oninput="drinkDraft.rows['+index+'].quantity=Number(this.value)"></label>'+
    '<button type="button" onclick="drinkDraft.rows.splice('+index+',1);renderDrinkEditor()">Remover</button></div>').join('')+
    (catalog.length?'<button onclick="drinkDraft.rows.push({index:null,productId:'+catalog[0].id+',quantity:1});renderDrinkEditor()">Adicionar bebida</button>':'')+
    '<button class="primary" onclick="saveDrinkEditor()">Revisar e salvar bebidas</button><button onclick="closeDrinkEditor()">Fechar</button></article></div>';
}

function saveDrinkEditor() {
  if(!drinkDraft) return;
  const order=orders.find(entry=>entry.id===drinkDraft.id);
  if(!canEditDrinks(order) || drinkDraft.version!==drinkDraftVersion(order)) {
    closeDrinkEditor();
    return alert('O pedido foi atualizado. Abra a edição de bebidas novamente.');
  }
  let change;
  try {change=prepareDrinkChange(order,drinkDraft.rows);}
  catch(error){return alert(error.message);}
  if(JSON.stringify(change.before)===JSON.stringify(change.after)) return closeDrinkEditor();
  const drinks=change.after.map(item=>item.quantity+'× '+item.name).join('\n') || 'Sem bebidas';
  if(!confirm('Cliente confirmou a alteração?\n\n'+drinks+'\nTotal do pedido: '+money(change.total))) return;
  order.items=change.items;
  order.total=change.total;
  updateDrinkTickets(order,change.before,change.after);
  closeDrinkEditor();
  save();
}

function updateDrinkTickets(order,before,after) {
  if(order.stage===1) return;
  const station=stationMap.Bebidas||'Bar';
  const stations=new Set([station,'Caixa']);
  if(order.channel==='Delivery') stations.add('Delivery');
  const original=printJobs.filter(job=>job.orderId===order.id && !job.drinkUpdate);
  for(const job of original) if(job.items.some(isDrink)) stations.add(job.station);
  for(const name of stations){
    const afterForStation=name===station || name==='Caixa' || name==='Delivery' ? after : [];
    const beforeForStation=afterForStation===after ? before : original.find(job=>job.station===name)?.items.filter(isDrink)||[];
    const ticket=original.find(job=>job.station===name && job.status==='Pendente');
    if(ticket){
      ticket.items=[...ticket.items.filter(item=>!isDrink(item)),...afterForStation];
      ticket.total=order.total;
      if(!ticket.items.length) printJobs.splice(printJobs.indexOf(ticket),1);
      continue;
    }
    const pending=printJobs.find(job=>job.orderId===order.id && job.station===name && job.drinkUpdate && job.status==='Pendente');
    if(pending){
      pending.items=afterForStation;
      pending.total=order.total;
      continue;
    }
    printJobs.push({id:nextPrintJobId(),orderId:order.id,station:name,items:afterForStation,
      beforeDrinks:beforeForStation,drinkUpdate:true,channel:order.channel,table:order.table||'',address:order.address||'',
      cep:order.cep||'',payment:order.payment||'',total:order.total,status:'Pendente',created:Date.now()});
  }
  printSave();
}

function nextPrintJobId() {
  return Math.max(0,...printJobs.map(job=>job.id))+1;
}
