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
async function fixture(groups=[]){
  let values=new Map();
  const storage={get:async key=>structuredClone(values.get(key)),transaction:async fn=>{const draft=new Map(structuredClone([...values]));const result=await fn({get:async key=>structuredClone(draft.get(key)),put:async(key,value)=>draft.set(key,structuredClone(value))});values=draft;return result;}};
  const room=new SalonRoom({storage},{});
  await room.fetch(new Request('https://room/command',{method:'POST',body:JSON.stringify({requestId:crypto.randomUUID(),version:0,type:'bootstrap',menu,tableCount:6,groups})}));
  const send=async payload=>{const state=(await(await room.fetch(new Request('https://room/state'))).json()).state;return room.fetch(new Request('https://room/command',{method:'POST',body:JSON.stringify({...payload,version:state.version,requestId:crypto.randomUUID()})}));};
  const root={innerHTML:''},printout={innerHTML:''},session=new Map();
  const box=createContext({crypto:webcrypto,AbortSignal,URL,console,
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
  assert.match(app.root.innerHTML,/aria-label="Mesa 2 \+ 4 — Livre"/);
  app.run("w.go('settings')");
  assert.match(app.root.innerHTML,/Mesas livres são ajustadas automaticamente/);
  await app.run("w.configure({elements:{count:{value:'3'},minutes:{value:'20'},auto:{checked:true},open:{checked:true}}})");
  assert.match(app.root.innerHTML,/Organização do salão salva/);
  assert.equal(app.run('state().tableCount'),3);
  assert.match(app.root.innerHTML,/aria-label="Mesa 2 — Livre"/);
  assert.doesNotMatch(app.root.innerHTML,/aria-label="Mesa [456] —/);
});

test('settled table shows release action without zero-value charges; declining service confirmation keeps order active',async()=>{
  const app=await fixture();
  app.run('w.openTable(1);w.choose(1);w.saveItem()');await app.run('w.sendOrder()');await app.run('w.checkout()');
  await app.run("w.pay('Pix')");
  assert.match(app.root.innerHTML,/Conta quitada/);
  assert.match(app.root.innerHTML,/Encerrar conta e liberar mesa/);
  assert.doesNotMatch(app.root.innerHTML,/Valor a receber \(R\$\)|w\.pay\(/);
  app.run('w.map()');assert.match(app.root.innerHTML,/Quitada · liberar/);
  app.run('w.openTable(1)');await app.run('w.checkout()');
  app.run('confirm=()=>false');await app.run('w.closeAccount()');
  assert.equal(app.run('currentBill().balance'),0);assert.equal(app.run('state().orders[0].stage'),2);
  app.run('confirm=()=>true');await app.run('w.closeAccount()');
  assert.match(app.root.innerHTML,/Mesa liberada/);
  assert.match(app.root.innerHTML,/aria-label="Mesa 1 — Livre"/);
});
test('waiter can reduce the layout with a paid legacy table after explicit service confirmation',async()=>{
  const app=await fixture();
  app.run('w.openTable(6);w.choose(1);w.saveItem()');await app.run('w.sendOrder()');await app.run('w.checkout()');await app.run("w.pay('Pix')");
  app.run("w.map();w.go('settings');confirm=()=>false");
  const form="w.configure({elements:{count:{value:'3'},minutes:{value:'20'},auto:{checked:true},open:{checked:true}}})";
  await app.run(form);assert.equal(app.run('state().tableCount'),6);
  app.run('confirm=()=>true');await app.run(form);
  assert.equal(app.run('state().tableCount'),3);assert.match(app.root.innerHTML,/Organização do salão salva/);
  assert.doesNotMatch(app.root.innerHTML,/aria-label="Mesa 6 —/);
});
test('waiter final payment of served orders immediately returns to a free table',async()=>{
  const app=await fixture();app.run('w.openTable(1);w.choose(1);w.saveItem()');await app.run('w.sendOrder()');
  const id=app.run('state().orders[0].id');
  await app.send({type:'stage',orderId:id,stage:3});await app.run('client.read()');await app.run('w.serve('+JSON.stringify(id)+')');
  await app.run('w.checkout()');await app.run("w.pay('Pix')");
  assert.match(app.root.innerHTML,/Mesa liberada/);
  assert.match(app.root.innerHTML,/aria-label="Mesa 1 — Livre"/);
});

test('map visual distinguishes the four real statuses, counts grouped physical tables and filters by table',async()=>{
  const app=await fixture([[2,4]]);
  app.run('w.openTable(1);w.choose(1);w.saveItem()');await app.run('w.sendOrder()');await app.run('w.checkout()');await app.run("w.pay('Pix')");
  app.run('w.map();w.openTable(2);w.newOrder();w.choose(1);w.saveItem()');await app.run('w.sendOrder()');
  app.run('w.map();w.openTable(3);w.choose(1);w.saveItem()');await app.run('w.sendOrder()');await app.run('w.checkout()');app.run("w.set('amount','10,00')");await app.run("w.pay('Pix')");
  app.run('w.map()');
  const map=app.root.innerHTML;
  assert.match(map,/aria-label="Mesa 1 — Quitada · liberar"/);
  assert.match(map,/aria-label="Mesa 2 \+ 4 — Ocupada — R\$ 32,90"/);
  assert.match(map,/aria-label="Mesa 3 — Em pagamento — R\$ 22,90"/);
  assert.match(map,/aria-label="Mesa 5 — Livre"/);
  for(const [status,count] of [['free',2],['occupied',2],['paying',1],['settled',1]])assert.match(map,new RegExp('map-stat '+status+'[^>]*><div><i aria-hidden="true"></i><b>'+count+'</b>'));
  assert.doesNotMatch(map,/Novos pedidos entram no Kanban/);
  assert.match(map,/aria-pressed="true" onclick="w.mapTab\(&quot;tables&quot;\)"/);
  app.run("w.search('mesa 5')");
  assert.match(app.root.innerHTML,/aria-label="Mesa 5 — Livre"/);
  assert.doesNotMatch(app.root.innerHTML,/aria-label="Mesa 1 —/);
  app.run("w.search('mesa 4')");
  assert.match(app.root.innerHTML,/aria-label="Mesa 2 \+ 4 — Ocupada/);
  app.run("w.search('inexistente')");
  assert.match(app.root.innerHTML,/Nenhuma mesa encontrada/);
  app.run("w.mapTab('accounts')");
  assert.match(app.root.innerHTML,/Comandas abertas/);
  assert.match(app.root.innerHTML,/Quitada/);
  assert.match(app.root.innerHTML,/Liberar/);
  assert.match(app.root.innerHTML,/R\$ 22,90/);
});
