import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {SalonRoom,bill} from './salon.mjs';
import worker from './worker.mjs';
globalThis.crypto??=webcrypto;
const menu=[{id:1,name:'X-Salada',category:'Lanches',priceCents:3290,additions:[{name:'Presunto',cents:290}],removals:['Queijo','Alface']},{id:2,name:'Suco',category:'Bebidas',priceCents:790,additions:[],removals:[]}];
const item=(id=1,quantity=1,adds=[],removes=[])=>({productId:id,quantity,adds,removes,notes:'Cortar ao meio'});
function room(){
  let data=new Map(),chain=Promise.resolve();
  const storage={get:async key=>structuredClone(data.get(key)),transaction:fn=>{
    const operation=chain.then(async()=>{const draft=new Map(structuredClone([...data]));const transaction={get:async key=>structuredClone(draft.get(key)),put:async(key,value)=>draft.set(key,structuredClone(value))};const result=await fn(transaction);data=draft;return result;});
    chain=operation.catch(()=>{});return operation;
  }};
  const actor=new SalonRoom({storage},{});
  const read=async()=>(await(await actor.fetch(new Request('https://room/state'))).json()).state;
  const send=async(command)=>{const response=await actor.fetch(new Request('https://room/command',{method:'POST',body:JSON.stringify(command)}));return {status:response.status,...await response.json()};};
  const cmd=async command=>send({requestId:crypto.randomUUID(),version:(await read()).version,...command});
  const bootstrap=()=>cmd({type:'bootstrap',menu,tableCount:6,autoAccept:true});
  return {actor,read,send,cmd,bootstrap};
}
async function created(r,items=[item()],quotedCents=3290,table=1){return r.cmd({type:'createOrder',table,items,quotedCents});}

test('complete table lifecycle preserves repeated extras, removals, notes, partial payments and cash change',async()=>{
  const r=room();assert.equal((await r.bootstrap()).status,200);
  let response=await created(r,[item(1,1,[{name:'Presunto',quantity:2}],['Alface']),item(2)],4660);
  assert.equal(response.status,200);
  const {accountId,orderId}=response.result;
  let state=await r.read(),order=state.orders[0];
  assert.equal(order.stage,2);assert.equal(order.items[0].cents,3870);assert.equal(order.items[0].adds[0].quantity,2);assert.equal(order.items[0].notes,'Cortar ao meio');
  assert.equal((await r.cmd({type:'close',accountId})).status,409);
  assert.equal((await r.cmd({type:'pay',accountId,method:'Crédito',amountCents:1000})).status,200);
  response=await r.cmd({type:'pay',accountId,method:'Dinheiro',amountCents:3660,tenderedCents:5000});
  assert.equal(response.result.changeCents,1340);
  assert.equal(bill(await r.read(),accountId).remainingCents,0);
  assert.equal((await r.cmd({type:'close',accountId})).status,409);
  assert.equal((await r.cmd({type:'stage',orderId,stage:3})).status,200);
  assert.equal((await r.cmd({type:'stage',orderId,stage:5})).status,200);
  assert.equal((await r.cmd({type:'close',accountId})).status,200);
  state=await r.read();assert.ok(state.accounts[0].closedAt);assert.ok(state.orders[0].tableClosedAt);
  const next=await created(r);assert.equal(next.status,200);assert.notEqual(next.result.accountId,accountId);
});
test('payment by thirds rounds cents and cannot charge an already settled item again',async()=>{
  const r=room();await r.bootstrap();await r.cmd({type:'catalog',menu:[{...menu[0],priceCents:1000}]});
  const createdOrder=await created(r,[item()],1000);const accountId=createdOrder.result.accountId;
  const itemId=(await r.read()).orders[0].items[0].id;
  const amounts=[];
  for(let n=0;n<3;n++){const result=await r.cmd({type:'pay',accountId,method:n===0?'Pix':'Débito',selection:[{itemId,parts:3}]});assert.equal(result.status,200);amounts.push(result.result.amountCents);}
  assert.deepEqual(amounts,[334,334,332]);assert.equal(bill(await r.read(),accountId).remainingCents,0);
  assert.equal((await r.cmd({type:'pay',accountId,method:'Pix',selection:[{itemId,parts:3}]})).status,409);
});
test('a timed-out command can be retried without another order or receipt',async()=>{
  const r=room();await r.bootstrap();
  const command={requestId:crypto.randomUUID(),version:1,type:'createOrder',table:1,items:[item()],quotedCents:3290};
  const first=await r.send(command),again=await r.send(command);
  assert.equal(again.replayed,true);assert.equal(again.result.orderId,first.result.orderId);assert.equal((await r.read()).orders.length,1);
  const payment={requestId:crypto.randomUUID(),version:2,type:'pay',accountId:first.result.accountId,method:'Pix',amountCents:1000};
  await r.send(payment);await r.send(payment);assert.equal((await r.read()).payments.length,1);
  assert.equal((await r.send({...payment,amountCents:2000})).status,409);
});
test('simultaneous devices cannot overwrite the same revision or double collect the balance',async()=>{
  const r=room();await r.bootstrap();const order=await created(r);const accountId=order.result.accountId;
  const version=(await r.read()).version;
  const results=await Promise.all([1,2].map(()=>r.send({requestId:crypto.randomUUID(),version,type:'pay',accountId,method:'Pix',amountCents:3290})));
  assert.deepEqual(results.map(result=>result.status).sort(),[200,409]);assert.equal((await r.read()).payments.length,1);
});
test('whole-table transfers preserve payment allocations and occupied tables merge only unpaid accounts',async()=>{
  const r=room();await r.bootstrap();let a=await created(r);const id=a.result.accountId;
  await r.cmd({type:'pay',accountId:id,method:'Pix',amountCents:500});
  assert.equal((await r.cmd({type:'transfer',accountId:id,table:2})).status,200);
  assert.equal(bill(await r.read(),id).remainingCents,2790);
  assert.deepEqual((await r.read()).accounts[0].tables,[2]);
  const b=await created(r,[item()],3290,3);
  assert.equal((await r.cmd({type:'transfer',accountId:id,table:3})).status,400);
  const c=await created(r,[item(2)],790,4);
  assert.equal((await r.cmd({type:'transfer',accountId:c.result.accountId,table:3})).status,200);
  assert.equal(bill(await r.read(),b.result.accountId).totalCents,4080);
});
test('joining tables and new rounds keep one bill without modifying items already sent',async()=>{
  const r=room();await r.bootstrap();const a=await created(r);const id=a.result.accountId;
  await r.cmd({type:'join',accountId:id,table:2});
  const round=await created(r,[item(2)],790,2);assert.equal(round.result.accountId,id);
  assert.equal(bill(await r.read(),id).totalCents,4080);
  assert.equal((await r.cmd({type:'configure',tableCount:1,preparationMinutes:20,autoAccept:true})).status,400);
  assert.equal((await r.cmd({type:'labels',accountId:id,people:4,customer:'Bruno',comanda:'12'})).status,200);
  assert.equal((await r.read()).accounts[0].people,4);
  assert.equal((await r.cmd({type:'updateItem',accountId:id})).status,400);
});
test('unavailable products, changed quotes, overpayments and invalid options cannot change stored data',async()=>{
  const r=room();await r.bootstrap();
  for(const [items,quote] of [[[item(999)],3290],[[item(1,1,[{name:'Inventado'}])],3290],[[item(1,1,[],['Carne inventada'])],3290],[[item()],1],[[item(1,0)],3290]]){
    assert.notEqual((await created(r,items,quote)).status,200);assert.equal((await r.read()).orders.length,0);
  }
  const a=await created(r);const accountId=a.result.accountId;
  assert.equal((await r.cmd({type:'pay',accountId,method:'Pix',amountCents:4000})).status,400);
  assert.equal((await r.cmd({type:'pay',accountId,method:'Dinheiro',amountCents:1000,tenderedCents:999})).status,400);
  assert.equal((await r.read()).payments.length,0);
  await r.cmd({type:'configure',tableCount:6,preparationMinutes:20,autoAccept:false,acceptingOrders:false});
  assert.equal((await created(r)).status,409);
});
test('bootstrap imports only open table orders and preserves original confirmed prices',async()=>{
  const r=room();
  const result=await r.cmd({type:'bootstrap',menu,tableCount:6,orders:[{id:41,channel:'Mesa',table:'1',stage:5,items:[{...item(),cents:1990}],total:19.9},{id:42,channel:'Delivery'}],groups:[['1','2']]});
  assert.equal(result.status,200);const state=await r.read();assert.equal(state.orders.length,1);assert.equal(state.orders[0].legacyLocalId,41);assert.equal(state.orders[0].total,19.9);assert.deepEqual(state.accounts[0].tables,[1,2]);
  assert.equal((await r.bootstrap()).result.alreadyInitialized,true);assert.equal((await r.read()).orders.length,1);
});
test('shared room routes require the same access key and reject cross-origin writes',async()=>{
  const r=room(),token='salon-test-access-0000000000000';
  const env={GERENCIA_AI_TOKEN:token,AI:{},AI_QUOTA:{},SALON_ROOM:{idFromName:id=>id,get:()=>({fetch:(url,options)=>r.actor.fetch(new Request(url,options))})}};
  const req=headers=>new Request('https://gerencia.test/api/salon/state',{headers});
  assert.equal((await worker.fetch(req({}),env)).status,401);
  assert.equal((await worker.fetch(req({authorization:'Bearer '+token,origin:'https://bad.example'}),env)).status,403);
  const response=await worker.fetch(req({authorization:'Bearer '+token}),env);assert.equal(response.status,200);assert.equal((await response.json()).state.initialized,false);
});

test('unchanged polling returns only the revision instead of retransmitting the bill',async()=>{
  const r=room();await r.bootstrap();
  const response=await r.actor.fetch(new Request('https://room/state?version=1'));
  assert.deepEqual(await response.json(),{unchanged:true,version:1});
});

test('the waiter route preserves the extensionless asset URL and cannot redirect back to itself',async()=>{
  const env={ASSETS:{fetch:async request=>{assert.equal(new URL(request.url).pathname,'/garcom');return new Response('<title>Garçom</title>',{headers:{'content-type':'text/html'}});}}};
  const response=await worker.fetch(new Request('https://gerencia.test/garcom'),env);
  assert.equal(response.status,200);assert.equal(response.headers.get('location'),null);
});

test('waiter orders preserve each identified customer and reject DDD without mutating the room',async()=>{
  const r=room();await r.bootstrap();
  const command={type:'createOrder',table:1,items:[item()],quotedCents:3290,customer:'Ana'};
  const before=await r.read();
  assert.equal((await r.cmd({...command,customerPhone:'19987654321'})).status,400);
  assert.deepEqual(await r.read(),before);
  assert.equal((await r.cmd({...command,customerPhone:'98765-4321'})).status,200);
  assert.equal((await r.cmd({...command,customerPhone:'987654322'})).status,200);
  const current=await r.read();
  assert.deepEqual(current.orders.map(o=>o.customerPhone),['987654321','987654322']);
});

test('reducing the layout releases empty migrated groups without losing remaining tables',async()=>{
  const r=room();
  await r.cmd({type:'bootstrap',menu,tableCount:8,groups:[[2,5],[6,7],[1,3]]});
  const response=await r.cmd({type:'configure',tableCount:3,preparationMinutes:20,autoAccept:true});
  assert.equal(response.status,200);
  const state=await r.read();
  assert.equal(state.tableCount,3);
  assert.deepEqual(state.accounts.filter(a=>!a.closedAt).map(a=>a.tables),[[2],[1,3]]);
  assert.deepEqual(state.accounts.filter(a=>a.closedAt).map(a=>a.tables),[[6,7]]);
  assert.equal(state.orders.length,0);assert.equal(state.payments.length,0);
  assert.equal((await created(r,[item()],3290,2)).status,200);
  assert.equal((await created(r,[item()],3290,5)).status,400);
});

test('closed tables never block count changes and their order and payment records remain untouched',async()=>{
  const r=room();await r.bootstrap();
  const {accountId,orderId}=(await created(r,[item()],3290,6)).result;
  await r.cmd({type:'stage',orderId,stage:3});await r.cmd({type:'stage',orderId,stage:5});
  await r.cmd({type:'pay',accountId,method:'Pix',amountCents:3290});
  await r.cmd({type:'close',accountId});
  const before=await r.read();
  assert.equal((await r.cmd({type:'configure',tableCount:2,preparationMinutes:20,autoAccept:true})).status,200);
  const after=await r.read();
  assert.deepEqual(after.orders,before.orders);assert.deepEqual(after.payments,before.payments);
  assert.deepEqual(after.accounts,before.accounts);
  assert.equal(after.tableCount,2);
});

test('a real open account outside the new range blocks reduction atomically and identifies the tables',async()=>{
  const r=room();await r.cmd({type:'bootstrap',menu,tableCount:8,groups:[[5,6]]});
  const {accountId,orderId}=(await created(r,[item()],3290,8)).result;
  await r.cmd({type:'pay',accountId,method:'Pix',amountCents:3290});
  await r.cmd({type:'stage',orderId,stage:3});await r.cmd({type:'stage',orderId,stage:5});
  const before=await r.read();
  const denied=await r.cmd({type:'configure',tableCount:4,preparationMinutes:20,autoAccept:true});
  assert.equal(denied.status,400);assert.match(denied.error,/mesas: 8\./);
  assert.deepEqual(await r.read(),before);
  await r.cmd({type:'close',accountId});
  assert.equal((await created(r,[item()],3290,2)).status,200);
  assert.equal((await r.cmd({type:'configure',tableCount:4,preparationMinutes:20,autoAccept:true})).status,200);
  const after=await r.read();
  assert.equal(after.tableCount,4);
  assert.equal(after.accounts.filter(a=>!a.closedAt).length,1);
  assert.deepEqual(after.accounts.find(a=>!a.closedAt).tables,[2]);
});

test('global closing blocks new rounds but never blocks service or payment of existing tables',async()=>{
  const r=room();await r.bootstrap();
  const {result:{accountId,orderId}}=await created(r);
  const settings={mode:'closed',message:'Fechado',hours:Array.from({length:7},()=>['',''])};
  assert.equal((await r.cmd({type:'storeSettings',settings})).status,200);
  assert.equal((await r.read()).storeOpen,false);
  assert.equal((await created(r)).status,409);
  assert.equal((await r.cmd({type:'stage',orderId,stage:3})).status,200);
  assert.equal((await r.cmd({type:'stage',orderId,stage:5})).status,200);
  assert.equal((await r.cmd({type:'pay',accountId,method:'Pix',amountCents:3290})).status,200);
  assert.equal((await r.cmd({type:'close',accountId})).status,200);
  assert.equal((await r.cmd({type:'storeSettings',settings:{...settings,mode:'open'}})).status,200);
  assert.equal((await created(r)).status,200);
});
test('overnight schedules respect Sao Paulo time and invalid hours cannot be published',async()=>{
  const {isStoreOpen,validateStoreSettings}=await import('./salon.mjs');
  const hours=Array.from({length:7},()=>['','']);hours[1]=['18:00','01:00'];
  const config=validateStoreSettings({mode:'auto',message:'Fechado',hours});
  assert.equal(isStoreOpen(config,Date.parse('2026-12-22T03:30:00Z')),true);
  assert.equal(isStoreOpen(config,Date.parse('2026-12-22T04:00:00Z')),false);
  assert.throws(()=>validateStoreSettings({...config,hours:[...hours.slice(0,6),['25:00','01:00']]}));
});
test('pausing the last shared product preserves existing open orders but blocks new purchases',async()=>{
  const r=room();await r.bootstrap();await created(r);
  assert.equal((await r.cmd({type:'catalog',menu:[]})).status,200);
  assert.equal((await created(r)).status,400);
  assert.equal((await r.read()).orders.length,1);
  assert.equal((await r.read()).orders[0].total,32.9);
});
test('dedicated waiter access works without AI, cannot edit catalog, and cannot retrieve closed history',async()=>{
  const r=room();await r.bootstrap();
  const {result:{accountId,orderId}}=await created(r);
  await r.cmd({type:'stage',orderId,stage:3});await r.cmd({type:'stage',orderId,stage:5});
  await r.cmd({type:'pay',accountId,method:'Pix',amountCents:3290});await r.cmd({type:'close',accountId});
  const waiter='waiter-key-test-000000000000', admin='admin-key-test-0000000000000';
  const env={GERENCIA_WAITER_TOKEN:waiter,GERENCIA_AI_TOKEN:admin,SALON_ROOM:{idFromName:x=>x,get:()=>({fetch:(url,options)=>r.actor.fetch(new Request(url,options))})}};
  const request=(path,key,body)=>new Request('https://gerencia.test'+path,{headers:{authorization:'Bearer '+key},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  const get=async key=>(await(await worker.fetch(request('/api/salon/state',key),env)).json()).state;
  assert.equal((await get(waiter)).orders.length,0);
  assert.equal((await get(admin)).orders.length,1);
  assert.equal((await worker.fetch(request('/api/salon/command',waiter,{type:'catalog',menu:[]}),env)).status,403);
  assert.equal((await worker.fetch(request('/api/salon/command',waiter,{type:'storeSettings',settings:{}}),env)).status,403);
});
test('late acceptance starts the shared kitchen countdown when production begins',async()=>{
  const {executeSalon,emptySalon}=await import('./salon.mjs');
  const state=emptySalon();executeSalon(state,{type:'bootstrap',menu,tableCount:6,autoAccept:false},1000);
  const {orderId}=executeSalon(state,{type:'createOrder',table:1,items:[item()],quotedCents:3290},2000);
  executeSalon(state,{type:'stage',orderId,stage:2},3602000);
  assert.equal(state.orders[0].preparationStartedAt,3602000);
  assert.equal(state.orders[0].deadline,3602000+20*60000);
});

test('definitive rejection survives a later store opening and never becomes an order on retry',async()=>{
  const r=room();await r.bootstrap();
  await r.cmd({type:'storeSettings',settings:{mode:'closed',message:'Fechado',hours:Array.from({length:7},()=>['',''])}});
  const state=await r.read(),command={requestId:crypto.randomUUID(),version:state.version,type:'createOrder',table:1,accountId:null,items:[item()],quotedCents:3290,orderConfigVersion:state.orderConfigVersion};
  const rejected=await r.send(command);
  assert.equal(rejected.outcome,'rejected');assert.equal(rejected.requestId,command.requestId);
  await r.cmd({type:'storeSettings',settings:{mode:'open',message:'Fechado',hours:Array.from({length:7},()=>['',''])}});
  const replay=await r.send(command);assert.equal(replay.status,409);assert.equal(replay.replayed,true);assert.equal(replay.outcome,'rejected');
  assert.equal((await r.read()).orders.length,0);
  assert.equal((await created(r)).outcome,'committed');
});

test('a rejected mutation is atomic even when validation fails after some draft changes',async()=>{
  const r=room();const before=await r.read();
  const invalid={requestId:crypto.randomUUID(),version:0,type:'bootstrap',menu,tableCount:6,groups:[[1,2],[2,3]]};
  const bad=await r.send(invalid);assert.equal(bad.outcome,'rejected');assert.deepEqual(await r.read(),before);
  assert.equal((await r.bootstrap()).outcome,'committed');
  const replay=await r.send(invalid);assert.equal(replay.replayed,true);assert.equal(replay.outcome,'rejected');
});

test('stress: 40 different tables submit from the same revision, and retries create no duplicate orders',async()=>{
  const r=room();await r.cmd({type:'bootstrap',menu,tableCount:40,autoAccept:true});
  const initial=await r.read();
  const commands=Array.from({length:40},(_,i)=>({requestId:crypto.randomUUID(),version:initial.version,orderConfigVersion:initial.orderConfigVersion,type:'createOrder',table:i+1,accountId:null,items:[item()],quotedCents:3290}));
  const first=await Promise.all(commands.map(c=>r.send(c)));
  assert.equal(first.filter(x=>x.outcome==='committed').length,40);
  const retried=await Promise.all(commands.map(c=>r.send(c)));
  assert.equal(retried.filter(x=>x.replayed&&x.outcome==='committed').length,40);
  const state=await r.read();
  assert.equal(state.orders.length,40);assert.equal(new Set(state.orders.map(o=>o.number)).size,40);
  assert.equal(state.orders.reduce((sum,o)=>sum+o.items.reduce((v,i)=>v+i.cents,0),0),131600);
  for(let i=0;i<40;i++)assert.equal(retried[i].result.orderId,first[i].result.orderId);
});

test('parallel order never reuses a newly occupied table or an account that has started checkout',async()=>{
  const r=room();await r.bootstrap();
  const initial=await r.read(),base={version:initial.version,orderConfigVersion:initial.orderConfigVersion,type:'createOrder',table:1,accountId:null,items:[item()],quotedCents:3290};
  const results=await Promise.all([1,2].map(()=>r.send({...base,requestId:crypto.randomUUID()})));
  assert.equal(results.filter(x=>x.outcome==='committed').length,1);assert.equal(results.filter(x=>x.outcome==='rejected').length,1);
  const {accountId}=results.find(x=>x.outcome==='committed').result;
  const before=await r.read();await r.cmd({type:'requestBill',accountId});
  const stale=await r.send({...base,requestId:crypto.randomUUID(),version:before.version,accountId});
  assert.equal(stale.outcome,'rejected');assert.equal((await r.read()).orders.length,1);
});

test('a stale order cannot bypass a new catalog, store mode, or configuration even when its price is unchanged',async()=>{
  const r=room();await r.bootstrap();const initial=await r.read();
  const old={version:initial.version,orderConfigVersion:initial.orderConfigVersion,type:'createOrder',table:1,accountId:null,items:[item()],quotedCents:3290};
  await r.cmd({type:'catalog',menu:[{...menu[0],name:'Novo nome'},menu[1]]});
  assert.equal((await r.send({...old,requestId:crypto.randomUUID()})).outcome,'rejected');
  assert.equal((await r.cmd({...old,version:(await r.read()).version,items:[{...item(),name:'X-Salada'}]})).outcome,'rejected');
  assert.equal((await r.read()).orders.length,0);
});

test('an altered operation with a previously committed ID is not reported as safely rejected',async()=>{
  const r=room();await r.bootstrap();const state=await r.read();
  const original={requestId:crypto.randomUUID(),version:state.version,type:'createOrder',table:1,items:[item()],quotedCents:3290};
  assert.equal((await r.send(original)).outcome,'committed');
  const conflict=await r.send({...original,table:2});assert.equal(conflict.outcome,'conflict');assert.equal(conflict.status,409);
  assert.equal((await r.read()).orders.length,1);
});
