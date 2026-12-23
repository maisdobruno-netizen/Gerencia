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

test('desktop salon sessions are scoped cookies and require the valid key to start',async()=>{
  const r=room(),token='salon-test-access-0000000000000',origin='https://gerencia.test';
  const env={GERENCIA_AI_TOKEN:token,AI:{},AI_QUOTA:{},SALON_ROOM:{idFromName:id=>id,get:()=>({fetch:(url,options)=>r.actor.fetch(new Request(url,options))})}};
  const req=(path,method,headers)=>worker.fetch(new Request(origin+'/api/salon/'+path,{method,headers}),env);
  assert.equal((await req('session','POST',{origin})).status,401);
  const login=await req('session','POST',{origin,authorization:'Bearer '+token});
  assert.equal(login.status,200);
  const header=login.headers.get('set-cookie');
  assert.match(header,/Path=\/api\/salon; Secure; HttpOnly; SameSite=Strict; Max-Age=604800/);
  assert.ok(!header.includes(token));
  const cookie=header.split(';')[0];
  const tampered=cookie.slice(0,-1)+(cookie.endsWith('a')?'b':'a');
  assert.equal((await req('state','GET',{cookie:tampered})).status,401);
  assert.equal((await req('state','GET',{cookie})).status,200);
  assert.equal((await req('command','POST',{cookie,origin:'https://bad.example'})).status,403);
  assert.equal((await req('command','POST',{cookie})).status,403);
  assert.match((await req('session','DELETE',{cookie,origin})).headers.get('set-cookie'),/Max-Age=0$/);
});

test('the waiter route preserves the extensionless asset URL and cannot redirect back to itself',async()=>{
  const env={ASSETS:{fetch:async request=>{assert.equal(new URL(request.url).pathname,'/garcom');return new Response('<title>Garçom</title>',{headers:{'content-type':'text/html'}});}}};
  const response=await worker.fetch(new Request('https://gerencia.test/garcom'),env);
  assert.equal(response.status,200);assert.equal(response.headers.get('location'),null);
});

test('waiter orders preserve each identified customer and reject malformed phones without mutating the room',async()=>{
  const r=room();await r.bootstrap();
  const command={type:'createOrder',table:1,items:[item()],quotedCents:3290,customer:'Ana'};
  const before=await r.read();
  assert.equal((await r.cmd({...command,customerPhone:'00987654321'})).status,400);
  assert.deepEqual(await r.read(),before);
  assert.equal((await r.cmd({...command,customerPhone:'(19) 98765-4321'})).status,200);
  assert.equal((await r.cmd({...command,customerPhone:'11987654321'})).status,200);
  const current=await r.read();
  assert.deepEqual(current.orders.map(o=>o.customerPhone),['987654321','11987654321']);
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
  await r.cmd({type:'pay',accountId,method:'Pix',amountCents:1000});
  await r.cmd({type:'stage',orderId,stage:3});await r.cmd({type:'stage',orderId,stage:5});
  const before=await r.read();
  const denied=await r.cmd({type:'configure',tableCount:4,preparationMinutes:20,autoAccept:true});
  assert.equal(denied.status,400);assert.match(denied.error,/mesas: 8\./);
  assert.deepEqual(await r.read(),before);
  await r.cmd({type:'pay',accountId,method:'Pix',amountCents:2290});
  await r.cmd({type:'close',accountId});
  assert.equal((await created(r,[item()],3290,2)).status,200);
  assert.equal((await r.cmd({type:'configure',tableCount:4,preparationMinutes:20,autoAccept:true})).status,200);
  const after=await r.read();
  assert.equal(after.tableCount,4);
  assert.equal(after.accounts.filter(a=>!a.closedAt).length,1);
  assert.deepEqual(after.accounts.find(a=>!a.closedAt).tables,[2]);
});

test('paid legacy table can be released by confirmed service without another receipt, then removed from the layout',async()=>{
  const r=room();await r.bootstrap();
  await r.cmd({type:'catalog',menu:[{...menu[0],priceCents:2690},menu[1]]});
  await r.cmd({type:'configure',tableCount:97,preparationMinutes:20,autoAccept:true});
  const {accountId,orderId}=(await created(r,[item()],2690,97)).result;
  await r.cmd({type:'pay',accountId,method:'Pix',amountCents:2690});
  const before=await r.read();
  assert.equal(bill(before,accountId).remainingCents,0);
  assert.equal((await r.cmd({type:'close',accountId})).status,409);
  assert.equal((await r.cmd({type:'configure',tableCount:6,preparationMinutes:20,autoAccept:true})).status,409);
  assert.equal((await r.read()).orders.find(o=>o.id===orderId).stage,2);
  const result=await r.cmd({type:'close',accountId,confirmServed:true});
  assert.equal(result.status,200);
  assert.ok(result.result.closed);
  assert.equal((await r.cmd({type:'configure',tableCount:6,preparationMinutes:20,autoAccept:true})).status,200);
  const after=await r.read();
  assert.equal(after.tableCount,6);assert.ok(after.accounts.find(a=>a.id===accountId).closedAt);
  const order=after.orders.find(o=>o.id===orderId);
  assert.equal(order.stage,5);assert.ok(order.servedConfirmedAtClosure);assert.ok(order.tableClosedAt);
  assert.deepEqual(order.items,before.orders[0].items);assert.deepEqual(after.payments,before.payments);
  assert.equal((await r.cmd({type:'pay',accountId,method:'Pix',amountCents:1})).status,409);
});
test('resize settles paid legacy accounts atomically, blocks real outstanding balances and requires service confirmation',async()=>{
  const r=room();await r.bootstrap();
  const a=(await created(r,[item()],3290,6)).result;
  const b=(await created(r,[item()],3290,5)).result;
  await r.cmd({type:'pay',accountId:a.accountId,method:'Crédito',amountCents:3290});
  const command={type:'configure',tableCount:4,preparationMinutes:20,autoAccept:true,confirmServedAccounts:[a.accountId,b.accountId]};
  const before=await r.read();
  assert.equal((await r.cmd(command)).status,400);
  assert.deepEqual(await r.read(),before);
  assert.equal((await r.cmd({type:'close',accountId:b.accountId,confirmServed:true})).status,409);
  await r.cmd({type:'pay',accountId:b.accountId,method:'Dinheiro',amountCents:3290});
  await r.cmd({type:'stage',orderId:b.orderId,stage:3});
  await r.cmd({type:'stage',orderId:b.orderId,stage:5});
  const servedAt=(await r.read()).orders.find(o=>o.id===b.orderId).completedAt;
  assert.equal((await r.cmd({...command,confirmServedAccounts:[]})).status,409);
  const receipts=(await r.read()).payments;
  assert.equal((await r.cmd({...command,confirmServedAccounts:[a.accountId]})).status,200);
  const after=await r.read();
  assert.equal(after.tableCount,4);assert.equal(after.accounts.filter(a=>!a.closedAt).length,0);
  assert.deepEqual(after.payments,receipts);
  assert.equal(after.orders.find(o=>o.id===b.orderId).completedAt,servedAt);
  assert.ok(after.orders.find(o=>o.id===a.orderId).servedConfirmedAtClosure);
});
test('final confirmed payment closes served orders atomically; partial or unserved payments never release the table',async()=>{
  const r=room();await r.bootstrap();
  const {accountId,orderId}=(await created(r)).result;
  await r.cmd({type:'stage',orderId,stage:3});await r.cmd({type:'stage',orderId,stage:5});
  const p=await r.cmd({type:'pay',accountId,method:'Pix',amountCents:1000,closeOnFullPayment:true});
  assert.equal(p.status,200);assert.ok(!p.result.closed);
  const itemId=(await r.read()).orders[0].items[0].id;
  const final={requestId:crypto.randomUUID(),version:(await r.read()).version,type:'pay',accountId,method:'Débito',selection:[{itemId,parts:1}],closeOnFullPayment:true};
  const first=await r.send(final),retry=await r.send(final);
  assert.equal(first.status,200);assert.ok(first.result.closed);assert.ok(retry.replayed);
  assert.equal((await r.read()).payments.length,2);
  const next=(await created(r)).result;
  const early=await r.cmd({type:'pay',accountId:next.accountId,method:'Pix',amountCents:3290,closeOnFullPayment:true});
  assert.equal(early.status,200);assert.ok(!early.result.closed);
  assert.equal((await r.read()).accounts.find(a=>a.id===next.accountId).closedAt,undefined);
});
