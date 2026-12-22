import {validateCatalog} from './order-ai.mjs';
const clean=(v,n=120)=>typeof v==='string'?v.trim().slice(0,n):'';
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const fail=(message,status=400)=>{const error=new Error(message);error.status=status;throw error;};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const saoPauloClock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function validateStoreSettings(raw){
  if(!raw||!['open','closed','auto'].includes(raw.mode)||typeof raw.message!=='string'||!raw.message.trim()||raw.message.length>1000||!Array.isArray(raw.hours)||raw.hours.length!==7)fail('Confira o horário e a mensagem da loja.');
  const validTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if(raw.hours.some(pair=>!Array.isArray(pair)||pair.length!==2||!pair.every(v=>v===''||typeof v==='string'&&validTime.test(v))||Boolean(pair[0])!==Boolean(pair[1])||(pair[0]&&pair[0]===pair[1]))||(raw.mode==='auto'&&!raw.hours.some(pair=>pair[0])))fail('Confira os horários de funcionamento.');
  return {open:raw.mode!=='closed',mode:raw.mode,message:raw.message.trim(),radius:8,scheduled:raw.mode==='auto',hours:raw.hours.map(pair=>pair.slice())};
}
export function isStoreOpen(settings,now=Date.now()){
  if(!settings||settings.mode==='open')return true;
  if(settings.mode==='closed')return false;
  const clock=Object.fromEntries(saoPauloClock.formatToParts(now).map(({type,value})=>[type,value]));
  const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(clock.weekday),time=clock.hour+':'+clock.minute;
  const [start,end]=settings.hours[day], [prevStart,prevEnd]=settings.hours[(day+6)%7];
  return Boolean(start&&end&&time>=start&&(start>end||time<end)||prevStart&&prevEnd&&prevStart>prevEnd&&time<prevEnd);
}
export const emptySalon=()=>({version:0,orderConfigVersion:0,initialized:false,menu:[],tableCount:6,accounts:[],orders:[],payments:[],nextNumber:1,autoAccept:true,preparationMinutes:20,acceptingOrders:true});
const activeAccount=(s,id)=>s.accounts.find(a=>a.id===id&&!a.closedAt)||fail('Esta conta já foi encerrada ou não existe.',409);
const accountAt=(s,table)=>s.accounts.find(a=>!a.closedAt&&a.tables.includes(table));
const validTable=(s,table)=>{if(!integer(table,1,s.tableCount))fail('Selecione uma mesa ativa.');return table;};
const accountOrders=(s,id)=>s.orders.filter(o=>o.accountId===id);
function salonCustomerPhone(value){
  if(value===undefined||value==='')return '';
  if(typeof value!=='string'||! /^[0-9 .-]+$/.test(value)||!/^\d{8,9}$/.test(value.replace(/\D/g,'')))fail('Informe o telefone sem DDD.');
  return value.replace(/\D/g,'');
}
function newAccount(s,table,now){
  const account={id:crypto.randomUUID(),tables:[validTable(s,table)],people:1,customer:'',comanda:'',createdAt:now,paying:false};
  s.accounts.push(account);return account;
}
export function bill(s,accountId){
  const account=s.accounts.find(a=>a.id===accountId)||fail('Conta não encontrada.',404);
  const lines=accountOrders(s,accountId).flatMap(order=>order.items.map(item=>({...item,orderId:order.id,orderNumber:order.number,stage:order.stage})));
  const payments=s.payments.filter(p=>p.accountId===accountId);
  const paid=new Map();
  for(const payment of payments)for(const allocation of payment.allocations)paid.set(allocation.itemId,(paid.get(allocation.itemId)||0)+allocation.cents);
  const items=lines.map(line=>({...line,paidCents:paid.get(line.id)||0,remainingCents:line.cents-(paid.get(line.id)||0)}));
  return {account,items,payments,totalCents:items.reduce((sum,item)=>sum+item.cents,0),paidCents:payments.reduce((sum,p)=>sum+p.amountCents,0),remainingCents:items.reduce((sum,item)=>sum+item.remainingCents,0)};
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
  try{return Array.isArray(raw)&&raw.length===0?[]:validateCatalog(raw);}catch{fail('Confira o cardápio. Produtos e opções precisam estar cadastrados.');}
}
function configured(s){if(!s.initialized)fail('Conecte o salão pelo painel principal para publicar o cardápio e as mesas.',409);}
function addOrder(s,account,items,now,stage){
  const order={id:crypto.randomUUID(),number:s.nextNumber++,accountId:account.id,table:account.tables[0],channel:'Mesa',customer:account.customer,items,stage:stage??(s.autoAccept?2:1),createdAt:now,deadline:now+s.preparationMinutes*60000,total:items.reduce((sum,item)=>sum+item.cents,0)/100};
  if(order.stage===2)order.preparationStartedAt=now;
  s.orders.push(order);return order;
}
export function executeSalon(s,command,now=Date.now()){
  const {type}=command;
  if(type==='bootstrap'){
    if(s.initialized)return {alreadyInitialized:true};
    s.menu=catalog(command.menu);
    if(!integer(command.tableCount,1,999))fail('Informe de 1 a 999 mesas.');
    s.tableCount=command.tableCount;s.autoAccept=command.autoAccept!==false;s.initialized=true;
    if(command.storeSettings)s.storeSettings=validateStoreSettings(command.storeSettings);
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
  if(type==='storeSettings'){s.storeSettings=validateStoreSettings(command.settings);return {};}
  if(type==='configure'){
    if(!integer(command.tableCount,1,999)||!integer(command.preparationMinutes,1,240))fail('Confira mesas e prazo de preparo.');
    // Layout-only groups created during migration have no sales or receipts.
    const affected=s.accounts.filter(a=>!a.closedAt&&a.tables.some(t=>t>command.tableCount));
    const occupied=affected.filter(a=>accountOrders(s,a.id).length||s.payments.some(p=>p.accountId===a.id));
    if(occupied.length){
      const tables=[...new Set(occupied.flatMap(a=>a.tables.filter(t=>t>command.tableCount)))].sort((a,b)=>a-b);
      fail('Comandas ainda abertas nas mesas: '+tables.join(', ')+'. Feche a conta ou transfira para uma mesa que ficará ativa.');
    }
    // Only adjust groups without orders or payments; preserve all sales history.
    for(const account of affected){
      const remaining=account.tables.filter(t=>t<=command.tableCount);
      if(remaining.length)account.tables=remaining;
      else account.closedAt=now;
    }
    s.tableCount=command.tableCount;s.preparationMinutes=command.preparationMinutes;s.autoAccept=command.autoAccept===true;s.acceptingOrders=command.acceptingOrders!==false;return {};
  }
  if(type==='createOrder'){
    if(!s.acceptingOrders||!isStoreOpen(s.storeSettings,now))fail('A loja ou o salão está fechado para novos pedidos. Contas abertas continuam disponíveis.',409);
    const table=validTable(s,command.table);
    const items=salonCart(command.items,s.menu);
    if(command.items.some((line,index)=>typeof line.name==='string'&&line.name!==items[index].name))fail('Um produto mudou de nome. Confira os itens e confirme novamente.',409);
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
    order.stage=next;if(next===2){order.preparationStartedAt=now;order.deadline=now+s.preparationMinutes*60000;}if(next===5)order.completedAt=now;return {orderId:order.id};
  }
  const account=activeAccount(s,command.accountId);
  if(type==='labels'){
    if(!integer(command.people,1,99))fail('Informe de 1 a 99 pessoas.');
    account.people=command.people;account.customer=clean(command.customer,80);account.comanda=clean(command.comanda,40);return {};
  }
  if(type==='requestBill'){account.paying=true;return {};}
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
    payment.changeCents=payment.tenderedCents-amount;s.payments.push(payment);account.paying=true;return {paymentId:payment.id,amountCents:amount,changeCents:payment.changeCents};
  }
  if(type==='close'){
    const current=bill(s,account.id);
    if(current.remainingCents!==0)fail('Quite o saldo restante antes de liberar a mesa.',409);
    if(accountOrders(s,account.id).some(order=>order.stage!==5))fail('Sirva todos os pedidos antes de liberar a mesa.',409);
    account.closedAt=now;for(const order of accountOrders(s,account.id))order.tableClosedAt=now;return {closed:true};
  }
  fail('Operação não reconhecida.');
}
function publicState(state,waiterOnly=false){
  const closed=waiterOnly?[]:state.accounts.filter(a=>a.closedAt).sort((a,b)=>b.closedAt-a.closedAt).slice(0,100);
  const ids=new Set([...state.accounts.filter(a=>!a.closedAt),...closed].map(a=>a.id));
  return {...state,...(state.storeSettings?{storeOpen:isStoreOpen(state.storeSettings)}:{}),accounts:state.accounts.filter(a=>ids.has(a.id)),orders:state.orders.filter(o=>ids.has(o.accountId)),payments:state.payments.filter(p=>ids.has(p.accountId))};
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
  await storage.put('state-meta',{version:state.version,parts,bytes:bytes.length,storeSettings:state.storeSettings??null});
}
export class SalonRoom{
  constructor(ctx,env){this.ctx=ctx;this.env=env;}
  async fetch(request){
    const waiterOnly=new URL(request.url).searchParams.get('scope')==='waiter';
    if(request.method==='GET'){
      const version=new URL(request.url).searchParams.get('version');
      return this.ctx.storage.transaction(async storage=>{
        const meta=await storage.get('state-meta');
        if(meta&&version!==null&&Number(version)===meta.version)return json({unchanged:true,version:meta.version,...(meta.storeSettings?{storeOpen:isStoreOpen(meta.storeSettings)}:{})});
        return json({state:publicState(await readState(storage),waiterOnly)});
      });
    }
    let command;
    try{command=await request.json();}catch{return json({error:'Pedido inválido.'},400);}
    if(!command||!(/^[a-zA-Z0-9-]{16,80}$/).test(command.requestId||'')||!integer(command.version,0,Number.MAX_SAFE_INTEGER))return json({error:'Identificador ou versão inválida.'},400);
    const {requestId}=command;
    try{return await this.ctx.storage.transaction(async storage=>{
      const key='command:'+requestId,saved=await storage.get(key),state=await readState(storage);
      const signature=JSON.stringify(command);
      // Record definitive rejection as well as success. A delayed retry must never
      // turn a rejected action into a committed order or payment later.
      if(saved){
        if(saved.signature!==signature)return json({requestId,outcome:'conflict',error:'Identificador já utilizado com outros dados. Confira a operação no painel antes de continuar.'},409);
        if(saved.status)return json({requestId,outcome:'rejected',error:saved.error,state:publicState(state,waiterOnly),replayed:true},saved.status);
        return json({requestId,outcome:'committed',state:publicState(state,waiterOnly),result:saved.result,replayed:true});
      }
      const reject=async(error,status)=>{
        await storage.put(key,{signature,status,error});
        return json({requestId,outcome:'rejected',error,state:publicState(state,waiterOnly)},status);
      };
      // Parallel orders for different tables need not compete for the whole-room
      // revision. Only rebase when the client explicitly identified the account
      // and the ordering configuration is unchanged. All price/table checks are
      // still executed against the current state; financial operations stay strict.
      const sameConfig=integer(command.orderConfigVersion,0,state.version)&&command.orderConfigVersion===(state.orderConfigVersion??0);
      const currentAccount=accountAt(state,command.table);
      const safeParallelOrder=command.type==='createOrder'&&command.version<state.version&&sameConfig&&Object.hasOwn(command,'accountId')&&
        (command.accountId===null?!currentAccount:Boolean(currentAccount&&currentAccount.id===command.accountId&&!currentAccount.paying));
      if(command.version!==state.version&&!safeParallelOrder)return reject('Outra pessoa atualizou o salão. Confira os dados e tente novamente.',409);
      const next=structuredClone(state);
      let result;
      try{result=executeSalon(next,command);}catch(error){
        if(integer(error.status,400,499))return reject(error.message,error.status);
        throw error;
      }
      next.version++;if(['bootstrap','catalog','storeSettings','configure'].includes(command.type))next.orderConfigVersion=next.version;next.updatedAt=Date.now();
      await writeState(storage,next);await storage.put(key,{signature,result});
      return json({requestId,outcome:'committed',state:publicState(next,waiterOnly),result});
    });}catch{return json({requestId,outcome:'unknown',error:'Não foi possível confirmar a operação. Verifique o resultado antes de tentar novamente.'},500);}
  }
}
