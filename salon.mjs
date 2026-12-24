import {validateCatalog} from './order-ai.mjs';
const clean=(v,n=120)=>typeof v==='string'?v.trim().slice(0,n):'';
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const fail=(message,status=400)=>{const error=new Error(message);error.status=status;throw error;};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
export const emptySalon=()=>({version:0,initialized:false,menu:[],tableCount:6,accounts:[],orders:[],payments:[],nextNumber:1,autoAccept:true,preparationMinutes:20,acceptingOrders:true});
const activeAccount=(s,id)=>s.accounts.find(a=>a.id===id&&!a.closedAt)||fail('Esta conta já foi encerrada ou não existe.',409);
const accountAt=(s,table)=>s.accounts.find(a=>!a.closedAt&&a.tables.includes(table));
const validTable=(s,table)=>{if(!integer(table,1,s.tableCount))fail('Selecione uma mesa ativa.');return table;};
const accountOrders=(s,id)=>s.orders.filter(o=>o.accountId===id);
function salonCustomerPhone(value){
  if(value===undefined||value==='')return '';
  if(typeof value!=='string'||! /^[0-9 ().-]+$/.test(value))fail('Confira o DDD e o telefone.');
  const digits=value.replace(/\D/g,'');
  if(/^\d{8,9}$/.test(digits))return digits;
  if(!/^[1-9]\d{9,10}$/.test(digits))fail('Confira o DDD e o telefone.');
  return digits.startsWith('19')?digits.slice(2):digits;
}
function newAccount(s,table,now){
  const account={id:crypto.randomUUID(),tables:[validTable(s,table)],people:1,customer:'',comanda:'',createdAt:now,paying:false};
  s.accounts.push(account);return account;
}
export function bill(s,accountId){
  const account=s.accounts.find(a=>a.id===accountId)||fail('Conta não encontrada.',404);
  const lines=accountOrders(s,accountId).flatMap(order=>order.items.filter(item=>!item.removedAt).map(item=>({...item,orderId:order.id,orderNumber:order.number,stage:order.stage})));
  const payments=s.payments.filter(p=>p.accountId===accountId);
  const paid=new Map();
  for(const payment of payments)for(const allocation of payment.allocations)paid.set(allocation.itemId,(paid.get(allocation.itemId)||0)+allocation.cents);
  const items=lines.map(line=>({...line,paidCents:paid.get(line.id)||0,remainingCents:line.cents-(paid.get(line.id)||0)}));
  return {account,items,payments,totalCents:items.reduce((sum,item)=>sum+item.cents,0),paidCents:payments.reduce((sum,p)=>sum+p.amountCents,0),remainingCents:items.reduce((sum,item)=>sum+item.remainingCents,0)};
}
// Settlement and service are separate. Only an explicit confirmation of service
// may complete a pending order when the waiter releases a paid table.
const allServed=(s,id)=>accountOrders(s,id).every(order=>order.stage===5);
function settleAccount(s,account,now,confirmServed=false){
  const current=bill(s,account.id);
  if(current.remainingCents!==0||current.paidCents!==current.totalCents)fail('Quite o saldo restante antes de liberar a mesa.',409);
  const orders=accountOrders(s,account.id);
  if(!allServed(s,account.id)&&confirmServed!==true)fail('Confirme que todos os pedidos foram servidos antes de liberar a mesa.',409);
  for(const order of orders){
    if(order.stage!==5){
      order.stage=5;order.completedAt=now;order.servedConfirmedAtClosure=now;
    }
    order.tableClosedAt=now;
  }
  account.closedAt=now;account.paying=false;
  return {closed:true};
}
export function salonCart(raw,menu){
  if(!Array.isArray(raw)||raw.length<1||raw.length>30)fail('Inclua de 1 a 30 itens no pedido.');
  return raw.map(line=>{
    const product=menu.find(p=>p.id===line?.productId);
    if(!product||!integer(line.quantity,1,99))fail('Produto indisponível ou quantidade inválida.');
    if(!Array.isArray(line.adds)||line.adds.length>20||!Array.isArray(line.removes)||line.removes.length>20)fail('Opções inválidas.');
    const seen=new Set();
    const adds=line.adds.map(add=>{
      const option=product.additions.find(a=>a.name===add.name),quantity=add.quantity??1;
      if(!option||seen.has(option.name)||!integer(quantity,1,15))fail('Adicional inválido.');seen.add(option.name);
      return {name:option.name,quantity,cents:option.cents*quantity};
    });
    if(adds.reduce((sum,a)=>sum+a.quantity,0)>15)fail('Escolha até 15 adicionais por unidade.');
    const removes=[...new Set(line.removes)];
    if(removes.some(name=>!product.removals.includes(name)||seen.has(name)))fail('Retirada não cadastrada ou conflitante.');
    const unit=product.priceCents+adds.reduce((sum,add)=>sum+add.cents,0);
    return {id:crypto.randomUUID(),productId:product.id,name:product.name,category:product.category,quantity:line.quantity,adds,removes,notes:clean(line.notes,300),cents:unit*line.quantity};
  });
}
function catalog(raw){
  try{return validateCatalog(raw);}catch{fail('Confira o cardápio. Produtos e opções precisam estar cadastrados.');}
}
function configured(s){if(!s.initialized)fail('Conecte o salão pelo painel principal para publicar o cardápio e as mesas.',409);}
function addOrder(s,account,items,now,stage){
  const order={id:crypto.randomUUID(),number:s.nextNumber++,accountId:account.id,table:account.tables[0],channel:'Mesa',customer:account.customer,items,stage:stage??(s.autoAccept?2:1),createdAt:now,deadline:now+s.preparationMinutes*60000,total:items.reduce((sum,item)=>sum+item.cents,0)/100};
  s.orders.push(order);return order;
}
export function executeSalon(s,command,now=Date.now()){
  const {type}=command;
  if(type==='bootstrap'){
    if(s.initialized)return {alreadyInitialized:true};
    s.menu=catalog(command.menu);
    if(!integer(command.tableCount,1,999))fail('Informe de 1 a 999 mesas.');
    s.tableCount=command.tableCount;s.autoAccept=command.autoAccept!==false;s.initialized=true;
    const imported=Array.isArray(command.orders)?command.orders:[];
    if(imported.length>300)fail('Importe até 300 pedidos em aberto por vez.');
    const groups=Array.isArray(command.groups)?command.groups:[];
    for(const group of groups){
      if(!Array.isArray(group)||group.length<2)continue;
      const tables=[...new Set(group.map(Number))];tables.forEach(table=>validTable(s,table));
      if(tables.some(table=>accountAt(s,table)))fail('Mesas duplicadas na organização.');
      const account=newAccount(s,tables[0],now);account.tables=tables;
    }
    for(const source of imported){
      if(source.channel!=='Mesa'||source.tableClosedAt)continue;
      const table=Number(source.table);validTable(s,table);
      if(!integer(source.id,1,Number.MAX_SAFE_INTEGER)||![1,2,3,5].includes(source.stage))fail('Revise os pedidos antigos antes de importar.');
      const account=accountAt(s,table)||newAccount(s,table,now);
      const items=salonCart(source.items,s.menu);
      // Preserve the historic prices of imported, already confirmed orders.
      items.forEach((item,index)=>{if(!integer(source.items[index].cents,0,100000000))fail('Preço histórico inválido.');item.cents=source.items[index].cents;});
      const order=addOrder(s,account,items,source.createdAt||now,source.stage);
      order.legacyLocalId=source.id;
      if(source.customerPhone){order.customerPhone=salonCustomerPhone(source.customerPhone);order.customer=clean(source.customer,80);}
      if(source.stage===5)order.completedAt=source.completedAt||now;
    }
    return {initialized:true};
  }
  configured(s);
  if(type==='catalog'){s.menu=catalog(command.menu);return {};}
  if(type==='configure'){
    if(!integer(command.tableCount,1,999)||!integer(command.preparationMinutes,1,240))fail('Confira mesas e prazo de preparo.');
    // Layout-only groups created during migration have no sales or receipts.
    const affected=s.accounts.filter(a=>!a.closedAt&&a.tables.some(t=>t>command.tableCount));
    const occupied=affected.filter(a=>accountOrders(s,a.id).length||s.payments.some(p=>p.accountId===a.id));
    const unsettled=occupied.filter(a=>{const b=bill(s,a.id);return b.remainingCents!==0||b.paidCents!==b.totalCents;});
    if(unsettled.length){
      const tables=[...new Set(unsettled.flatMap(a=>a.tables.filter(t=>t>command.tableCount)))].sort((a,b)=>a-b);
      fail('Comandas ainda abertas nas mesas: '+tables.join(', ')+'. Feche a conta ou transfira para uma mesa que ficará ativa.');
    }
    const confirmed=new Set(Array.isArray(command.confirmServedAccounts)?command.confirmServedAccounts:[]);
    const pending=occupied.filter(a=>!allServed(s,a.id)&&!confirmed.has(a.id));
    if(pending.length)fail('Contas quitadas nas mesas '+pending.flatMap(a=>a.tables).join(', ')+'. Confirme que seus pedidos foram servidos para liberar as mesas.',409);
    // Close settled accounts, without deleting orders or receipts; empty groups
    // can be resized normally. Validate all blockers before changing anything.
    for(const account of occupied)settleAccount(s,account,now,confirmed.has(account.id));
    for(const account of affected.filter(a=>!a.closedAt)){
      const remaining=account.tables.filter(t=>t<=command.tableCount);
      if(remaining.length)account.tables=remaining;
      else account.closedAt=now;
    }
    s.tableCount=command.tableCount;s.preparationMinutes=command.preparationMinutes;s.autoAccept=command.autoAccept===true;s.acceptingOrders=command.acceptingOrders!==false;return {};
  }
  if(type==='createOrder'){
    if(!s.acceptingOrders)fail('O salão está fechado para novos pedidos.',409);
    const table=validTable(s,command.table);
    const items=salonCart(command.items,s.menu);
    if(!integer(command.quotedCents,0,100000000)||command.quotedCents!==items.reduce((sum,item)=>sum+item.cents,0))fail('O preço ou as opções mudaram. Revise o pedido antes de enviar.',409);
    let account=accountAt(s,table);
    if(Object.hasOwn(command,'accountId')&&((command.accountId===null&&account)||(command.accountId!==null&&account?.id!==command.accountId)))fail('A conta da mesa mudou. Revise a mesa antes de enviar.',409);
    const phone=salonCustomerPhone(command.customerPhone);
    const isNew=!account;account??=newAccount(s,table,now);
    if(isNew&&command.comanda!==undefined)account.comanda=clean(command.comanda,40);
    if(isNew&&command.customer!==undefined)account.customer=clean(command.customer,80);
    const order=addOrder(s,account,items,now);
    if(phone){order.customerPhone=phone;order.customer=clean(command.customer,80)||account.customer;}
    return {orderId:order.id,accountId:account.id,number:order.number};
  }
  if(type==='stage'){
    const order=s.orders.find(o=>o.id===command.orderId)||fail('Pedido não encontrado.',404);
    activeAccount(s,order.accountId);
    const next={1:2,2:3,3:5}[order.stage];
    if(next!==command.stage)fail('A etapa do pedido mudou. Atualize a tela.',409);
    order.stage=next;if(next===5)order.completedAt=now;return {orderId:order.id};
  }
  const account=activeAccount(s,command.accountId);
  if(type==='labels'){
    if(!integer(command.people,1,99))fail('Informe de 1 a 99 pessoas.');
    account.people=command.people;account.customer=clean(command.customer,80);account.comanda=clean(command.comanda,40);return {};
  }
  if(type==='requestBill'){account.paying=true;return {};}
  if(type==='billItemAdd'){
    if(!account.paying)fail('Abra o fechamento da conta antes de ajustar o consumo.',409);
    const item=salonCart([command.item],s.menu)[0];
    const order=addOrder(s,account,[item],now,5);order.completedAt=now;order.checkoutAdjustment=true;
    return {itemId:item.id,orderId:order.id};
  }
  if(type==='billItemUpdate'){
    if(!account.paying)fail('Abra o fechamento da conta antes de ajustar o consumo.',409);
    const current=bill(s,account.id).items.find(i=>i.id===command.itemId)||fail('Item não encontrado nesta conta.',404);
    if(current.paidCents>0)fail('Itens com pagamento registrado não podem ser alterados.',409);
    const order=s.orders.find(o=>o.id===current.orderId);
    const index=order.items.findIndex(i=>i.id===current.id);
    const revised=salonCart([command.item],s.menu)[0];revised.id=current.id;
    order.itemChanges??=[];order.itemChanges.push({itemId:current.id,at:now,before:{productId:current.productId,name:current.name,quantity:current.quantity,adds:current.adds,removes:current.removes,notes:current.notes,cents:current.cents},after:{productId:revised.productId,name:revised.name,quantity:revised.quantity,adds:revised.adds,removes:revised.removes,notes:revised.notes,cents:revised.cents}});
    order.items[index]=revised;order.total=order.items.filter(i=>!i.removedAt).reduce((sum,i)=>sum+i.cents,0)/100;
    return {itemId:revised.id};
  }
  if(type==='billItemDelete'){
    if(!account.paying)fail('Abra o fechamento da conta antes de ajustar o consumo.',409);
    const current=bill(s,account.id).items.find(i=>i.id===command.itemId)||fail('Item não encontrado nesta conta.',404);
    if(current.paidCents>0)fail('Itens com pagamento registrado não podem ser excluídos.',409);
    const order=s.orders.find(o=>o.id===current.orderId),item=order.items.find(i=>i.id===current.id);
    item.removedAt=now;item.removalReason='Ajuste no fechamento da mesa';
    order.total=order.items.filter(i=>!i.removedAt).reduce((sum,i)=>sum+i.cents,0)/100;
    return {itemId:item.id};
  }
  if(type==='transfer'){
    const destination=validTable(s,command.table),target=accountAt(s,destination);
    if(account.tables.includes(destination))fail('Selecione outra mesa.');
    if(target){
      // Joining accounts with receipts would alter the original payment ledger.
      if(s.payments.some(p=>p.accountId===account.id||p.accountId===target.id))fail('Contas com pagamentos registrados só podem ser transferidas para mesa livre.');
      for(const order of accountOrders(s,account.id)){order.accountId=target.id;order.table=target.tables[0];order.transferredAt=now;}
      account.closedAt=now;account.mergedInto=target.id;target.people=Math.min(99,target.people+account.people);
      return {accountId:target.id};
    }
    account.tables=[destination];for(const order of accountOrders(s,account.id)){order.table=destination;order.transferredAt=now;}
    return {accountId:account.id};
  }
  if(type==='join'){
    const table=validTable(s,command.table);
    if(account.tables.includes(table))fail('Esta mesa já está no grupo.');
    const other=accountAt(s,table);
    if(other)fail('Transfira a conta da mesa ocupada antes de juntar.');
    account.tables.push(table);account.tables.sort((a,b)=>a-b);return {};
  }
  if(type==='pay'){
    if(!['Pix','Dinheiro','Crédito','Débito'].includes(command.method))fail('Selecione a forma de pagamento.');
    const current=bill(s,account.id);
    const allocations=[];
    let amount=command.amountCents;
    if(command.selection){
      if(!Array.isArray(command.selection)||!command.selection.length||command.selection.length>300)fail('Selecione os itens a pagar.');
      const seen=new Set();
      for(const selected of command.selection){
        const item=current.items.find(i=>i.id===selected.itemId);
        if(!item||seen.has(item.id)||!integer(selected.parts,1,99)||item.remainingCents<=0)fail('Um item selecionado já foi pago ou mudou.',409);
        seen.add(item.id);allocations.push({itemId:item.id,cents:Math.min(item.remainingCents,Math.ceil(item.cents/selected.parts))});
      }
      amount=allocations.reduce((sum,a)=>sum+a.cents,0);
    }else{
      if(!integer(amount,1,current.remainingCents))fail('O recebimento deve ser positivo e não ultrapassar o saldo.');
      let left=amount;
      for(const item of current.items){const cents=Math.min(left,item.remainingCents);if(cents>0)allocations.push({itemId:item.id,cents});left-=cents;if(!left)break;}
    }
    if(!integer(amount,1,current.remainingCents))fail('Confira o saldo antes de receber.',409);
    if(command.method==='Dinheiro'&&command.tenderedCents!==undefined&&!integer(command.tenderedCents,amount,100000000))fail('O dinheiro entregue é menor que o valor recebido.');
    const payment={id:crypto.randomUUID(),accountId:account.id,method:command.method,amountCents:amount,tenderedCents:command.method==='Dinheiro'?(command.tenderedCents??amount):amount,allocations,at:now};
    payment.changeCents=payment.tenderedCents-amount;s.payments.push(payment);account.paying=true;
    // The final payment releases the table immediately only if the waiter
    // requests closure and all orders have already been served.
    const closed=command.closeOnFullPayment===true&&amount===current.remainingCents&&allServed(s,account.id);
    if(closed)settleAccount(s,account,now);
    return {paymentId:payment.id,amountCents:amount,changeCents:payment.changeCents,...(closed?{closed:true}:{})};
  }
  if(type==='close'){
    return settleAccount(s,account,now,command.confirmServed===true);
  }
  fail('Operação não reconhecida.');
}
function publicState(state){
  const closed=state.accounts.filter(a=>a.closedAt).sort((a,b)=>b.closedAt-a.closedAt).slice(0,100);
  const ids=new Set([...state.accounts.filter(a=>!a.closedAt),...closed].map(a=>a.id));
  return {...state,accounts:state.accounts.filter(a=>ids.has(a.id)),orders:state.orders.filter(o=>ids.has(o.accountId)),payments:state.payments.filter(p=>ids.has(p.accountId))};
}
async function readState(storage){
  const meta=await storage.get('state-meta');
  if(!meta)return await storage.get('state')||emptySalon();
  const chunks=await Promise.all(Array.from({length:meta.parts},(_,i)=>storage.get('state-part:'+i)));
  const bytes=new Uint8Array(meta.bytes);let offset=0;
  for(const chunk of chunks){if(!(chunk instanceof Uint8Array))throw Error('Missing state chunk');bytes.set(chunk,offset);offset+=chunk.length;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function writeState(storage,state){
  const bytes=new TextEncoder().encode(JSON.stringify(state));
  let parts=0;for(let offset=0;offset<bytes.length;offset+=16384){await storage.put('state-part:'+parts,bytes.slice(offset,offset+16384));parts++;}
  await storage.put('state-meta',{version:state.version,parts,bytes:bytes.length});
}
export class SalonRoom{
  constructor(ctx,env){this.ctx=ctx;this.env=env;}
  async fetch(request){
    if(request.method==='GET'){
      const version=new URL(request.url).searchParams.get('version'),meta=await this.ctx.storage.get('state-meta');
      if(meta&&version!==null&&Number(version)===meta.version)return json({unchanged:true,version:meta.version});
      return json({state:publicState(await readState(this.ctx.storage))});
    }
    let command;
    try{command=await request.json();}catch{return json({error:'Pedido inválido.'},400);}
    if(!/^[a-zA-Z0-9-]{16,80}$/.test(command.requestId||'')||!integer(command.version,0,Number.MAX_SAFE_INTEGER))return json({error:'Identificador ou versão inválida.'},400);
    try{return await this.ctx.storage.transaction(async storage=>{
      const saved=await storage.get('command:'+command.requestId),state=await readState(storage);
      const signature=JSON.stringify(command);
      if(saved){if(saved.signature!==signature)fail('Identificador de operação já usado com outros dados.',409);return json({state:publicState(state),result:saved.result,replayed:true});}
      if(command.version!==state.version)return json({error:'Outra pessoa atualizou o salão. Confira os dados e tente novamente.',state:publicState(state)},409);
      const result=executeSalon(state,command);state.version++;state.updatedAt=Date.now();
      await writeState(storage,state);await storage.put('command:'+command.requestId,{signature,result});return json({state:publicState(state),result});
    });}catch(error){return json({error:error.status?error.message:'Não foi possível salvar. Nenhuma alteração foi confirmada.'},error.status||500);}
  }
}
