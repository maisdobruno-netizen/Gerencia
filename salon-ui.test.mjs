import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {SalonRoom} from './salon.mjs';
globalThis.crypto??=webcrypto;
const clientCode=readFileSync(new URL('./salon-client.js',import.meta.url),'utf8').replace('export class SalonClient','class SalonClient');
const waiterCode=readFileSync(new URL('./garcom.js',import.meta.url),'utf8').replace(/^import .*;\n/,'');
const menu=[{id:1,name:'X-Salada',category:'Lanches',priceCents:3290,additions:[{name:'Presunto',cents:290}],removals:['Alface']},{id:2,name:'Suco',category:'Bebidas',priceCents:790,additions:[],removals:[]}];
async function fixture(groups=[],previous=null){
  let values=new Map();
  const storage={get:async key=>structuredClone(values.get(key)),transaction:async fn=>{const draft=new Map(structuredClone([...values]));const result=await fn({get:async key=>structuredClone(draft.get(key)),put:async(key,value)=>draft.set(key,structuredClone(value))});values=draft;return result;}};
  const room=previous?.room||new SalonRoom({storage},{});
  if(!previous)await room.fetch(new Request('https://room/command',{method:'POST',body:JSON.stringify({requestId:crypto.randomUUID(),version:0,type:'bootstrap',menu,tableCount:6,groups})}));
  const send=async payload=>{const state=(await(await room.fetch(new Request('https://room/state'))).json()).state;return room.fetch(new Request('https://room/command',{method:'POST',body:JSON.stringify({...payload,version:state.version,requestId:crypto.randomUUID()})}));};
  const root={innerHTML:''},printout={innerHTML:''},session=previous?.session||new Map();
  const box=createContext({crypto:webcrypto,AbortSignal,URL,Response,console,
    document:{activeElement:null,querySelector:selector=>selector==='#app'?root:selector==='#printout'?printout:null},
    sessionStorage:{getItem:key=>session.get(key),setItem:(key,value)=>session.set(key,value),removeItem:key=>session.delete(key)},
    location:{origin:'https://gerencia.test'},addEventListener:()=>{},setInterval:()=>0,clearInterval:()=>{},confirm:()=>true,print:()=>{},
    fetch:(path,options={})=>{const url=new URL(path,'https://gerencia.test');return room.fetch(new Request('https://room/'+(url.pathname.endsWith('/state')?'state'+url.search:'command'),options));}
  });
  runInContext('window=globalThis;parent=window',box);runInContext(clientCode,box);runInContext(waiterCode,box);
  const run=code=>runInContext(code,box);
  await run("w.login({elements:{token:{value:'test-key-00000000000000000'}}})");
  return {run,root,send,room,session,printout};
}
test('all waiter screens complete a round, add another item, print, split payment and release the table',async()=>{
  const app=await fixture();
  assert.match(app.root.innerHTML,/Mesas e comandas/);
  app.run('w.openTable(1)');assert.match(app.root.innerHTML,/Buscar produto/);
  app.run("w.category('Lanches');w.choose(1);w.addition(0,1);w.removal(0,true);w.note('Cortar ao meio');w.saveItem()");
  assert.match(app.root.innerHTML,/Revisar|Confira o pedido/);assert.match(app.root.innerHTML,/SEM Alface/);
  await app.run('w.sendOrder()');assert.match(app.root.innerHTML,/Pedido #M1 gerado com sucesso/);assert.match(app.root.innerHTML,/Transferir entre mesas/);
  app.run('w.newOrder();w.category("Bebidas");w.choose(2);w.saveItem()');await app.run('w.sendOrder()');
  assert.equal(app.run('currentBill().total'),4370);
  app.run('w.labels()');await app.run("w.saveLabels({elements:{people:{value:'2'},customer:{value:'Bruno'},comanda:{value:'12'}}})");
  app.run('w.print()');assert.match(app.printout.innerHTML,/SEM Alface/);assert.match(app.printout.innerHTML,/R\$ 43,70/);
  await app.run('w.checkout()');assert.match(app.root.innerHTML,/Dividir saldo por pessoas/);
  assert.equal(app.run('parseMoney(ui.amount)'),2185);
  await app.run("w.pay('Pix')");assert.equal(app.run('currentBill().balance'),2185);
  app.run("w.go('items');w.selectAll(true)");assert.match(app.root.innerHTML,/Selecionado a pagar: R\$ 21,85/);
  await app.run("w.pay('Débito')");assert.equal(app.run('currentBill().balance'),0);
  const ids=JSON.parse(app.run('JSON.stringify(state().orders.map(o=>o.id))'));
  for(const orderId of ids)await app.send({type:'stage',orderId,stage:3});
  await app.run('client.read()');app.run("w.go('orders')");
  for(const id of ids)await app.run('w.serve('+JSON.stringify(id)+')');
  await app.run('w.closeAccount()');assert.match(app.root.innerHTML,/Mesa liberada/);
  assert.equal(app.run('state().accounts.filter(a=>!a.closedAt).length'),0);
});
test('a draft cannot be moved to another table without explicit discard',async()=>{
  const app=await fixture();app.run('w.openTable(1);w.choose(1);w.saveItem();confirm=()=>false;w.openTable(2)');
  assert.equal(app.run('ui.table'),1);assert.equal(app.run('ui.cart.length'),1);
  app.run('ui.table=2;ui.cartTable=1');await app.run('w.sendOrder()');
  assert.equal(app.run('state().orders.length'),0);assert.match(app.root.innerHTML,/Confira a mesa/);
});
test('an uncertain network response keeps the operation ID for safe retry and does not persist the access key',async()=>{
  const app=await fixture();
  app.run("originalFetch=fetch;fetch=async(...args)=>{const response=await originalFetch(...args);if(args[0].includes('command'))throw Error('Connection lost after commit');return response;};w.openTable(1);w.choose(1);w.saveItem()");
  await app.run('w.sendOrder()');
  const requestId=app.run('client.pending.requestId');assert.ok(requestId);
  assert.match(app.root.innerHTML,/Verificar operação anterior/);
  assert.equal([...app.session.values()].join('').includes('test-key'),false);
  app.run('fetch=originalFetch');await app.run('w.retry()');
  assert.equal(app.run('state().orders.length'),1);assert.equal(app.run('ui.cart.length'),0);assert.equal(app.run('client.pending'),null);
});

test('polling an unchanged shared state never rebuilds a form or resets the selected table',async()=>{
  const app=await fixture();app.run("rendered=0;client.onchange=()=>rendered++");
  await app.run('client.read();');await app.run('client.read();');
  assert.equal(app.run('rendered'),0);
  app.run('client.online=false');await app.run('client.read();');assert.equal(app.run('rendered'),1);
});

test('the card button uses the currently selected method and select-all keeps its checked indication',async()=>{
  const app=await fixture();app.run('w.openTable(1);w.choose(1);w.saveItem()');await app.run('w.sendOrder()');await app.run('w.checkout()');
  app.run("w.go('items');w.selectAll(true)");
  assert.match(app.root.innerHTML,/<input type="checkbox" checked onchange="w.selectAll/);
  app.run("w.set('method','Débito')");await app.run('w.payCard()');
  assert.equal(app.run('currentBill().payments[0].method'),'Débito');assert.equal(app.run('currentBill().balance'),0);
});


test('waiter settings can reduce empty grouped tables and show the exact new layout',async()=>{
  const app=await fixture([[2,4],[5,6]]);
  assert.match(app.root.innerHTML,/Mesa 2 \+ 4<\/b><small>Livre/);
  app.run("w.go('settings')");
  assert.match(app.root.innerHTML,/Mesas livres são ajustadas automaticamente/);
  await app.run("w.configure({elements:{count:{value:'3'},minutes:{value:'20'},auto:{checked:true},open:{checked:true}}})");
  assert.match(app.root.innerHTML,/Organização do salão salva/);
  assert.equal(app.run('state().tableCount'),3);
  assert.match(app.root.innerHTML,/Mesa 2<\/b><small>Livre/);
  assert.doesNotMatch(app.root.innerHTML,/Mesa [456]<\/b>/);
});

test('a 503 received after committing preserves the exact immutable cart and blocks another send',async()=>{
  const app=await fixture();
  app.run("originalFetch=fetch;fetch=async(...args)=>{const response=await originalFetch(...args);return args[0].includes('command')?new Response(JSON.stringify({error:'Gateway unavailable'}),{status:503}):response;};w.openTable(1);w.choose(1);w.saveItem()");
  await app.run('w.sendOrder()');
  const pending=app.run('JSON.stringify(client.pending)');assert.ok(pending.includes('requestId'));
  assert.match(app.root.innerHTML,/Confirme a operação anterior/);assert.doesNotMatch(app.root.innerHTML,/Gerar pedido/);
  app.run('ui.cart[0].quantity=9;ui.cart.push(ui.cart[0])');
  assert.equal(app.run('JSON.stringify(client.pending)'),pending);
  app.run('fetch=originalFetch');await app.run('w.retry()');
  assert.equal(app.run('state().orders.length'),1);assert.equal(app.run('state().orders[0].items[0].quantity'),1);assert.equal(app.run('ui.cart.length'),0);
});

test('a lost authorization response cannot erase a pending payment; reconnect and reload recover its actual receipt',async()=>{
  const app=await fixture();app.run('w.openTable(1);w.choose(1);w.saveItem()');await app.run('w.sendOrder()');await app.run('w.checkout()');
  app.run("originalFetch=fetch;fetch=async(...args)=>{const response=await originalFetch(...args);return args[0].includes('command')?new Response(JSON.stringify({error:'Conecte novamente'}),{status:401}):response;}");
  await app.run("w.pay('Pix')");assert.equal(app.run('client.token'),'');assert.equal(app.run('client.pending.type'),'pay');
  assert.match(app.root.innerHTML,/Conectar salão/);
  const reloaded=await fixture([],app);assert.equal(reloaded.run('client.pending.type'),'pay');
  await reloaded.run('w.retry()');assert.equal(reloaded.run('state().payments.length'),1);assert.equal(reloaded.run('currentBill().balance'),0);assert.match(reloaded.root.innerHTML,/Recebimento de R\$ 32,90 confirmado/);
  assert.equal(reloaded.run('client.pending'),null);
});

test('a malformed or mismatched 2xx response is not interpreted as order confirmation',async()=>{
  const app=await fixture();
  app.run("originalFetch=fetch;fetch=async(...args)=>{const response=await originalFetch(...args);return args[0].includes('command')?new Response(JSON.stringify({requestId:'another-id',outcome:'committed',result:{number:999}})):response;};w.openTable(1);w.choose(1);w.saveItem()");
  await app.run('w.sendOrder()');assert.ok(app.run('client.pending'));assert.doesNotMatch(app.root.innerHTML,/Pedido #M999/);
  app.run('fetch=originalFetch');await app.run('w.retry()');assert.equal(app.run('state().orders.length'),1);assert.match(app.root.innerHTML,/Pedido #M1 confirmado/);
});

test('after a lost rejection and page reload, the original table draft is restored for review instead of discarded',async()=>{
  const app=await fixture();app.run('w.openTable(1);w.choose(1);w.note("Sem pressa");w.saveItem()');
  await app.send({type:'configure',tableCount:6,preparationMinutes:20,autoAccept:false});
  app.run("originalFetch=fetch;fetch=async(...args)=>{const response=await originalFetch(...args);if(args[0].includes('command'))throw Error('Resposta recusada perdida');return response;}");
  await app.run('w.sendOrder()');assert.equal(app.run('client.pending.type'),'createOrder');
  const reloaded=await fixture([],app);await reloaded.run('w.retry()');assert.equal(reloaded.run('state().orders.length'),0);
  assert.equal(reloaded.run('client.pending'),null);assert.equal(reloaded.run('ui.cart.length'),1);assert.equal(reloaded.run('ui.cart[0].notes'),'Sem pressa');assert.equal(reloaded.run('ui.cartTable'),1);assert.match(reloaded.root.innerHTML,/Confira o pedido/);
  await reloaded.run('w.sendOrder()');assert.equal(reloaded.run('state().orders.length'),1);
});

test('a delayed poll from a previous connection cannot overwrite the newly authenticated room state',async()=>{
  const app=await fixture();
  app.run("originalFetch=fetch;fetch=async(path,options)=>{if(options.headers.Authorization.includes('test-key')){return new Promise(resolve=>globalThis.releaseOld=()=>resolve(new Response(JSON.stringify({state:{...state(),version:9999,menu:[]}}))));}return originalFetch(path,options);};oldRead=client.read();");
  await app.run("client.connect('new-key-00000000000000000')");
  app.run('releaseOld()');await app.run('oldRead');
  assert.equal(app.run('state().version'),1);assert.equal(app.run('state().menu.length'),2);
});

test('a screen rendering failure cannot convert a committed server request into an apparent failed order',async()=>{
  const app=await fixture();
  const result=await app.run("client.onchange=()=>{throw Error('UI error')};client.command({type:'createOrder',table:1,accountId:null,items:[{productId:1,quantity:1,adds:[],removes:[]}],quotedCents:3290})");
  assert.equal(result.number,1);assert.equal(app.run('client.pending'),null);assert.ok(app.run('client.syncError'));
  app.run("rendered=0;client.onchange=()=>rendered++");await app.run('client.read()');assert.equal(app.run('rendered'),1);assert.equal(app.run('client.syncError'),'');assert.equal(app.run('state().orders.length'),1);
});
