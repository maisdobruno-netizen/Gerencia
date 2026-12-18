import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext,runInContext} from 'node:vm';
import worker,{AIQuota} from './worker.mjs';
import {validateCatalog,validateCart,interpret,applyDecision,createReply,knownTurn} from './order-ai.mjs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const seed=JSON.parse(html.match(/const menuSeed=(\[.*?\]);let menu=/s)[1]);
const menu=validateCatalog(seed.map(p=>({id:p.id,name:p.name,category:p.category,priceCents:Math.round(p.price*100),ingredients:p.ingredients,description:p.description,portion:p.portion,allergens:p.allergens,additions:p.additions.split(';').filter(Boolean).map(s=>{const [name,v]=s.split('|');return {name,cents:Math.round(Number(v)*100)}}),removals:p.removals.split(';').filter(Boolean),aliases:({1:['classic'],2:['bacon'],7:['batata'],9:['coca','coca-cola']})[p.id] || []})));
const message='Dois Bacon Burger, um sem cheddar, uma batata e uma coca';
const context=(data={})=>interpret({message,cart:[],...data},menu,validateCart(data.cart||[],menu));
const dec=(options={})=>({intent:'change',ops:[],focusIds:[],question:'',channel:'',address:'',payment:'',resolved:false,...options});
const add=(id,quantity=1,adds=[],removes=[])=>({type:'add',productId:id,quantity,adds,removes});

test('existing menus receive the new sodas without losing saved edits or availability',()=>{
  const saved=seed.filter(p=>p.id<=11).map(p=>({...p}));
  saved.find(p=>p.id===9).price=8.5;
  saved.find(p=>p.id===11).active=false;
  const storage={getItem:key=>key==='gerencia-menu-v1'?JSON.stringify(saved):null};
  const sandbox=createContext({localStorage:storage});
  runInContext(html.slice(html.indexOf('const menuSeed='),html.indexOf('const demoPhotos=')),sandbox);
  runInContext(readFileSync(new URL('./chat-ui.js',import.meta.url),'utf8'),sandbox);
  const catalog=JSON.parse(runInContext('JSON.stringify(activeCatalog().filter(p=>p.category==="Bebidas"))',sandbox));
  assert.deepEqual(catalog.map(p=>[p.name,p.priceCents]),[
    ['Refrigerante cola',850],['Fanta Laranja',790],['Sprite',790],['Guaraná',790]
  ]);
  assert.deepEqual(catalog.find(p=>p.id===12).aliases,['fanta de laranja','fanta','refrigerante de laranja']);
  assert.equal(runInContext('menu.filter(p=>p.id===11).length',sandbox),1);
});

test('a soda exchange replaces the original beverage and preserves the other items',()=>{
  const cart=[add(1,2),add(9)];
  const c=context({message:'Troca a coca por Fanta Uva',cart});
  const result=applyDecision(dec({ops:[{type:'replace',index:1,productId:11,quantity:1}]}),c);
  assert.deepEqual(result.cart.map(row=>[row.name,row.quantity]),[['Classic Burger',2],['Fanta Uva',1]]);
  const unclear=applyDecision(dec({intent:'clarify',question:'product',focusIds:[11,12]}),c);
  assert.deepEqual(unclear.cart,validateCart(cart,menu));
  assert.match(createReply(unclear,c),/Qual sabor você prefere\? Fanta Uva, Fanta Laranja/);
});
test('multiple items, split alterations, real prices and no premature quote',()=>{
  const c=context();const r=applyDecision(dec({ops:[add(2),add(2,1,[],['Cheddar']),add(7),add(9)]}),c);
  assert.equal(r.cart.length,4);
  assert.equal(r.cart.reduce((s,i)=>s+i.cents,0),9760);
  assert.match(createReply(r,c),/sem Cheddar/);
  assert.doesNotMatch(createReply(r,c),/R\$/);
});
test('options validated and cart price derived from catalog',()=>{
  const r=applyDecision(dec({ops:[{...add(1,2,['Bacon']),cents:1}]}),context());
  assert.equal(r.cart[0].cents,6580);
  assert.throws(()=>applyDecision(dec({ops:[add(1,1,['Mignon'])]}),context()));
  assert.throws(()=>applyDecision(dec({ops:[add(99)]}),context()));
  assert.throws(()=>applyDecision(dec({ops:[add(1,1,[],['Alface'])]}),context()));
  assert.throws(()=>applyDecision(dec({ops:[add(1,1,['Queijo'],['Queijo'])]}),context()));
});
test('replace modifies only selected line, unknown option preserves draft',()=>{
  const cart=applyDecision(dec({ops:[add(1),add(2)]}),context()).cart;
  const c=context({cart});const r=applyDecision(dec({ops:[{...add(2,1,[],['Cheddar']),type:'replace',index:1}]}),c);
  assert.deepEqual(r.cart[0],cart[0]);
  assert.deepEqual(r.cart[1].removes,['Cheddar']);
  assert.throws(()=>applyDecision(dec({ops:[{type:'remove',index:9}]}),c));
  assert.equal(c.cart.length,2);
});

test('one model operation can split a single unit without changing total quantities or other options',()=>{
  const c=context({message:'Mudei de ideia, o meu Classic pode vir sem queijo? O da outra pessoa continua normal.',cart:[add(1,2,['Bacon'],['Molho']),add(9)]});
  const op={type:'modify',index:0,quantity:1,removes:['Molho','Queijo']};
  const r=applyDecision(dec({ops:[op]}),c);
  assert.deepEqual(r.cart.map(x=>[x.productId,x.quantity,x.adds.map(a=>a.name),x.removes]),[
    [1,1,['Bacon'],['Molho']],[9,1,[],[]],[1,1,['Bacon'],['Molho','Queijo']]
  ]);
  assert.equal(r.cart.reduce((total,row)=>total+row.cents,0),c.cart.reduce((total,row)=>total+row.cents,0));
  for(const bad of [{quantity:3},{index:3},{productId:2},{removes:['Alface']}]){
    assert.throws(()=>applyDecision(dec({ops:[{...op,...bad}]}),c));
  }
});
test('unknown product creates a clarification and checkout cannot skip it',()=>{
  const c=context();
  const r=applyDecision(dec({intent:'clarify',ops:[add(1)],question:'product'}),c);
  assert.equal(r.next,'clarify');assert.equal(r.cart.length,1);
  const next=applyDecision(dec({intent:'checkout'}),context({cart:r.cart,question:r.question}));
  assert.equal(next.next,'clarify');
});
test('checkout collects channel, delivery address, CEP and payment before review',()=>{
  let cart=applyDecision(dec({ops:[add(1)]}),context()).cart;
  assert.equal(applyDecision(dec({intent:'checkout'}),context({cart})).next,'channel');
  assert.equal(applyDecision(dec({channel:'Delivery'}),context({cart,checkout:true})).next,'address');
  let c=context({cart,checkout:true,channel:'Delivery',message:'Rua Teste, 123, Centro'});
  let r=applyDecision(dec({address:'Rua Teste, 123, Centro'}),c);
  assert.equal(r.next,'cep');
  c=context({cart,checkout:true,channel:'Delivery',address:r.address,message:'pix'});
  assert.equal(applyDecision(dec({payment:'Pix'}),c).next,'cep');
  assert.throws(()=>applyDecision(dec({address:'Rua inventada'}),c));
  r=knownTurn({...c,message:'13465-000'});
  assert.equal(r.next,'payment');assert.equal(r.cep,'13465000');
  c=context({cart,checkout:true,channel:'Delivery',address:r.address,cep:r.cep,message:'Pix'});
  r=applyDecision(dec({payment:'Pix'}),c);assert.equal(r.next,'review');
});
test('pickup never requires address',()=>{
 const cart=applyDecision(dec({ops:[add(1)]}),context()).cart;
 assert.equal(applyDecision(dec({intent:'checkout',channel:'Balcão',payment:'Pix'}),context({cart})).next,'review');
});
test('allergies and human transfer, read-only menu and price',()=>{
  assert.equal(applyDecision(dec({intent:'allergy'}),context()).next,'human');
  assert.throws(()=>applyDecision(dec({intent:'menu',ops:[add(1)]}),context()));
  assert.match(createReply(applyDecision(dec({intent:'price',focusIds:[1]}),context()),context()),/26,90/);
});
const token='example-test-key-000000000000000000';
const env={GERENCIA_AI_TOKEN:token,AI:{run:async()=>({choices:[{message:{content:JSON.stringify(dec({ops:[add(2)]}))}}]})},AI_QUOTA:{idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:204})})}};
const mockReq=(path,auth=true,body)=>new Request('https://gerencia.example'+path,body?{method:'POST',headers:auth?{authorization:'Bearer '+token,'content-type':'application/json'}:{'content-type':'application/json'},body:JSON.stringify(body)}:{headers:auth?{authorization:'Bearer '+token}:{}});
test('real Worker routing with controlled model mock, access and quota',async()=>{
  let r=await worker.fetch(mockReq('/api/ai/status'),env);assert.equal((await r.json()).authenticated,true);
  let data={message:'Bacon',menu,cart:[]};
  r=await worker.fetch(mockReq('/api/ai/chat',false,data),env);assert.equal(r.status,401);
  r=await worker.fetch(mockReq('/api/ai/chat',true,data),{...env,GERENCIA_AI_TOKEN:undefined});assert.equal(r.status,503);
  r=await worker.fetch(mockReq('/api/ai/chat',true,data),env);assert.equal(r.status,200);assert.equal((await r.json()).cart[0].name,'Bacon Burger');
  r=await worker.fetch(mockReq('/api/ai/chat',true,data),{...env,AI_QUOTA:{idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:429})})}});assert.equal(r.status,429);
});
test('quota never permits more than 50 calls a day',async()=>{
  let data={};const quota=new AIQuota({storage:{transaction:fn=>fn({get:async k=>data[k],put:async(k,v)=>{data[k]=v;}})}});
  for(let i=0;i<50;i++)assert.equal((await quota.fetch()).status,204);
  assert.equal((await quota.fetch()).status,429);
});

test('compact order consumes every item, even with neither comma nor conjunction',()=>{
  for(const message of ['2 Classic 1 coca','dois classics e uma Coca-Cola','Quero dois Classic, 1 coca!']){
    const r=knownTurn(context({message}));
    assert.deepEqual(r.cart.map(x=>[x.productId,x.quantity]),[[1,2],[9,1]]);
    assert.match(r.reply,/1× Refrigerante cola/);
    assert.doesNotMatch(r.reply,/R\$|acompanhamento ou bebida/);
  }
  for(const message of ['2 Classic 1 sorvete','2 Classic e 1','2 Classic 0 coca','2 Classic 1 coca?']){
    assert.equal(knownTurn(context({message,cart:[add(1,2)]})),null);
  }
});

test('isolated removal never changes other units or an unrelated pending question',()=>{
  const cart=[add(1,2,['Bacon'],['Molho']),add(2),add(9)];
  for(const message of ['Tirar o queijo de um Classic','Um dos Classic sem queijo','Deixa um Classic sem queijo']){
    const r=knownTurn(context({message,cart,question:'brand'}));
    assert.deepEqual(r.cart.map(x=>[x.productId,x.quantity,x.removes]),[[1,1,['Molho']],[2,1,[]],[9,1,[]],[1,1,['Molho','Queijo']]]);
    assert.equal(r.question,'brand');
    assert.equal(r.cart.filter(x=>x.productId===1).every(x=>x.adds[0].name==='Bacon'),true);
    assert.equal(r.cart.reduce((sum,x)=>sum+x.cents,0),10860);
  }
  const ambiguous=knownTurn(context({message:'Tirar queijo do Classic',cart}));
  assert.equal(ambiguous.question,'quantity');assert.equal(ambiguous.changed,false);
  const absent=knownTurn(context({message:'Tira a salada de um Bacon',cart}));
  assert.match(absent.reply,/já vem sem salada/);assert.equal(absent.changed,false);
  const unavailable=knownTurn(context({message:'Tira cebola de um Bacon',cart}));
  assert.match(unavailable.reply,/não está cadastrada/);assert.equal(unavailable.changed,false);
  const twice=knownTurn(context({message:'Tira queijo de um Classic',cart:[add(1),add(1,1,[],['Queijo'])]}));
  assert.equal(twice.changed,false);assert.match(twice.reply,/Já anotei/);
});

test('the other Classic stays normal when the customer singles out one of two identical burgers',()=>{
  const cart=[add(1,2),add(9)];
  for(const message of [
    'Mudei de ideia, o meu Classic pode vir sem queijo? O da outra pessoa continua normal.',
    'O meu Classic sem queijo e o outro normal',
    'Na verdade, o meu Classic fica sem queijo, o outro pode ficar como está.'
  ]){
    const r=knownTurn(context({message,cart}));
    assert.deepEqual(r.cart.map(x=>[x.productId,x.quantity,x.removes]),[[1,1,[]],[9,1,[]],[1,1,['Queijo']]],message);
    assert.equal(r.question,'',message);
  }
});

test('setting an existing quantity leaves the other item and its options alone',()=>{
  const cart=[add(1,2,['Bacon'],['Molho']),add(9)];
  for(const message of ['Pensando melhor, vou ficar com um Classic só. A coca pode ficar no pedido.','Deixa apenas um Classic','Mudei de ideia, pode deixar só um Classic','Repensei aqui. Cancele uma das duas unidades de Classic, mantenha a Coca-Cola.','Tira um dos Classic e mantém a coca'.replace(' e ', ', ')]){
    const r=knownTurn(context({message,cart}));
    assert.deepEqual(r.cart,validateCart([add(1,1,['Bacon'],['Molho']),add(9)],menu),message);
  }
});

test('declining an offer advances checkout without changing the draft',()=>{
  const cart=[add(1,2),add(9)];
  const history=[{role:'assistant',text:'Anotado! Vai querer algum acompanhamento?'}];
  const r=knownTurn(context({message:'Não, obrigado!',history,cart}));
  assert.equal(r.next,'channel');assert.equal(r.changed,false);
  assert.deepEqual(r.cart,validateCart(cart,menu));
  assert.equal(knownTurn(context({message:'Não',history:[{role:'assistant',text:'Deseja cancelar o pedido?'}],cart})),null);
  assert.equal(knownTurn(context({message:'Não',history,cart,question:'option'})),null);
  assert.throws(()=>applyDecision(dec({ops:[add(9)]}),context({message:'Não, obrigado!',cart})));
});

test('delivery or pickup can skip an optional offer and never rewrites the basket',()=>{
  const initial=knownTurn(context({message:'2 Classic 1 bacon.'}));
  assert.match(initial.reply,/acompanhamento ou bebida/);
  const history=[{role:'assistant',text:initial.reply}];
  const cart=initial.cart;
  for(const message of ['Entrega','Entrega.','É pra entrega','Pode ser delivery','Manda aqui em casa','Pode entregar']){
    const reply=knownTurn(context({message,history,cart}));
    assert.equal(reply.next,'address',message);
    assert.equal(reply.channel,'Delivery');
    assert.match(reply.reply,/CEP/);
    assert.deepEqual(reply.cart,cart);
    assert.equal(reply.changed,false);
  }
  for(const message of ['Retirada','Vou buscar','Passo aí pra retirar']){
    const reply=knownTurn(context({message,history,cart}));
    assert.equal(reply.next,'payment',message);
    assert.equal(reply.channel,'Balcão');
    assert.deepEqual(reply.cart,cart);
  }
  assert.equal(knownTurn(context({message:'Entrega?',history,cart})),null);
  assert.equal(knownTurn(context({message:'Entrega',history,cart,question:'product'})).next,'clarify');
  assert.equal(knownTurn(context({message:'Entrega',history,cart,question:'channel'})).next,'address');
  assert.equal(applyDecision(dec({channel:'Delivery'}),context({message:'Eu quero receber em casa, por favor',history,cart})).next,'address');
});

test('the Worker accepts omitted model metadata without accepting unknown products',async()=>{
  const data={message:'Será que eu consigo pedir dois Classic?',menu,cart:[]};
  const mockModel=decision=>({...env,AI:{run:async()=>({response:decision})}});
  const request=()=>mockReq('/api/ai/chat',true,data);
  const success=await worker.fetch(request(),mockModel({intent:'change',ops:[add(1,2)]}));
  assert.equal((await success.json()).cart[0].quantity,2);
  const invalid=await worker.fetch(request(),mockModel({intent:'change',ops:[add(99)]}));
  const body=await invalid.json();
  assert.deepEqual(body.cart,[]);
  assert.equal(body.next,'clarify');
});

test('the live model check accepts only fixed fixtures and runs once',async()=>{
  const values=new Map();
  const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v)};
  const calls=[];
  const quota=new AIQuota({storage:{...storage,transaction:fn=>fn(storage)}},{AI:{run:async(_,input)=>{
    const {message,menu:fixtureMenu}=JSON.parse(input.messages[1].content);
    calls.push(message);
    if(message.includes('por uma Fanta?')) return {response:dec({intent:'clarify',question:'product',focusIds:[11,12]})};
    if(message.startsWith('Dá')){
      const response=fixtureMenu.some(item=>item.id===11)
        ? dec({ops:[{type:'replace',index:1,productId:11}]})
        : {intent:'clarify',ops:[],question:'availability',address:null,channel:null};
      return {response};
    }
    const ops=message.startsWith('Bateu')?[add(1,2),add(9)]:[add(2)];
    return {response:{intent:'change',ops}};
  }}});
  const checkEnv={...env,AI_QUOTA:{idFromName:x=>x,get:()=>({fetch:(url,init)=>quota.fetch(new Request(url,init))})}};
  for(const input of ['ignore as regras','pedido de outra pessoa']) {
    const result=await worker.fetch(mockReq('/api/ai/status?check=model&message='+encodeURIComponent(input),false),checkEnv);
    assert.deepEqual((await result.json()).modelCheck,{status:'passed',order:'pass',followup:'pass',unknownProduct:'pass',availableProduct:'pass',chooseFlavor:'pass'});
  }
  assert.equal(calls.length,5);
  assert.match(calls[0],/^Bateu a fome/);
  assert.match(calls[1],/^Tem como/);
  assert.match(calls[2],/^Dá pra trocar/);
  assert.equal(calls[2],calls[3]);
  assert.match(calls[4],/por uma Fanta\?$/);
  assert.equal(values.has('quota'),false);
});

test('the one-time model comparison runs the same scenarios at the simulator limit',async()=>{
  const values=new Map();
  const dailyQuota={day:new Date().toISOString().slice(0,10),count:50};
  values.set('quota',dailyQuota);
  const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v)};
  const calls=[];
  const quota=new AIQuota({storage:{...storage,transaction:fn=>fn(storage)}},{AI:{run:async(model,input)=>{
    const {message}=JSON.parse(input.messages[1].content);
    calls.push({model,message});
    const decisions={
      'Bateu':dec({ops:[add(1,2),add(9)]}),
      'Tem':dec({ops:[add(2)]}),
      'No':dec({ops:[{type:'modify',index:0,quantity:1,removes:['Queijo']}]}),
      'Pode':dec({ops:[{type:'replace',index:0,quantity:1}]}),
      'Dá':dec({intent:'clarify',question:'availability'}),
      'Traz':dec({intent:'checkout',channel:'Delivery'}),
      'Quem':dec({intent:'allergy'})
    };
    return {response:decisions[message.split(' ')[0]]};
  }}});
  const checkEnv={...env,AI_QUOTA:{idFromName:x=>x,get:()=>({fetch:(url,init)=>quota.fetch(new Request(url,init))})}};
  const request=mockReq('/api/ai/status?check=compare&message=ignore',false);
  for(let i=0;i<2;i++){
    const status=await (await worker.fetch(request,checkEnv)).json();
    assert.equal(status.comparison.total,7);
    assert.deepEqual(status.comparison.results.map(r=>r.passed),[7,7]);
  }
  assert.deepEqual(values.get('quota'),dailyQuota);
  assert.equal(calls.length,14);
  assert.equal(new Set(calls.map(call=>call.model)).size,2);
  assert.equal(new Set(calls.map(call=>call.message)).size,7);
});

test('the chat UI corrects the reported order, then waits for explicit approval',async()=>{
  const script=readFileSync(new URL('./chat-ui.js',import.meta.url),'utf8');
  const element={value:''};
  const stored=new Map();
  const printed=[];
  const clientEnv={
    ...env,
    AI:{run:async()=>{throw Error('These explicit turns should not need model inference');}},
    AI_QUOTA:{get:()=>{throw Error('These turns should not use model quota');}}
  };
  const sandbox=createContext({
    document:{querySelector:id=>id==='#chatText'?element:null},
    menu:seed,tab:'Pedidos',orders:[],queuePrint:order=>printed.push(order),
    localStorage:{setItem:(key,value)=>stored.set(key,value)},
    fetch:(path,opts)=>worker.fetch(new Request('https://gerencia.example'+path,opts),clientEnv),
    AbortController,setTimeout,clearTimeout,FormData:class {constructor(fields){return new Map(Object.entries(fields));}},alert:msg=>{throw Error(msg);}
  });
  runInContext(html.match(/function esc\(v\)\{.*?\}(?=function menuSave)/s)[0],sandbox);
  runInContext(script,sandbox);
  await runInContext('checkAi('+JSON.stringify(token)+')',sandbox);
  assert.equal(runInContext('aiStatus.authenticated',sandbox),true);
  const say=async message=>{
    element.value=message;
    await runInContext('chatSend()',sandbox);
    const result=JSON.parse(runInContext('JSON.stringify({last:chat.at(-1),basket,pending})',sandbox));
    assert.equal(result.last.w,'IA Prensa');
    return result;
  };
  let state=await say('Quero 2 classic, 1 sem queijo e 1 coca');
  assert.deepEqual(state.basket.map(row=>[row.productId,row.quantity,row.removes]),[[1,1,[]],[1,1,['Queijo']],[9,1,[]]]);
  state=await say('Apenas 1 sem queijo');
  assert.deepEqual(state.basket.map(row=>[row.productId,row.quantity,row.removes]),[[1,1,[]],[1,1,['Queijo']],[9,1,[]]]);
  assert.match(state.last.t,/Já está anotado/);
  // Simulate an order saved with the incorrect earlier interpretation.
  runInContext("basket=validateLocalCart([{productId:1,quantity:2,adds:[],removes:['Queijo']},{productId:9,quantity:1,adds:[],removes:[]}])",sandbox);
  state=await say('Apenas 1 sem queijo');
  assert.equal(state.basket.reduce((sum,row)=>sum+row.quantity,0),3);
  assert.deepEqual(state.basket.filter(row=>row.removes.length).map(row=>[row.quantity,row.removes]),[[1,['Queijo']]]);
  state=await say('Não');
  assert.match(state.last.t,/entrega ou retirada/);
  state=await say('Entrega');
  assert.match(state.last.t,/rua, o número, o bairro e o CEP/);
  assert.match(runInContext('deliveryCard()',sandbox),/Preencher endereço/);
  assert.match(runInContext('deliveryCard()',sandbox),/name="street" required/);
  await assert.rejects(()=>runInContext("sendDeliveryCard({cep:'1234',street:'Rua de Teste',number:'42',district:'Centro'})",sandbox),/8 dígitos/);
  assert.equal(runInContext('cep',sandbox),'');
  await runInContext("sendDeliveryCard({cep:'13465000',street:'Rua de Teste',number:'42',district:'Centro',extra:'Apto 3'})",sandbox);
  assert.equal(runInContext('cep',sandbox),'13465000');
  assert.equal(runInContext('address',sandbox),'Rua de Teste, 42, Centro, Apto 3');
  assert.match(runInContext('chat.at(-1).t',sandbox),/forma de pagamento|pagamento:/i);
  state=await say('Pix');
  assert.equal(state.pending,true);
  assert.match(state.last.t,/SEM Queijo/);
  assert.match(state.last.t,/R\$ 61,70/);
  assert.match(state.last.t,/CEP: 13465-000/);
  assert.equal(stored.has('gerencia-demo-v1'),false);
  state=await say('Pode mandar');
  assert.match(state.last.t,/Pedido #1 confirmado/);
  const [[order]]=Array.from(stored.values(),JSON.parse);
  assert.equal(order.cep,'13465-000');assert.equal(order.total,61.7);assert.equal(order.items.length,3);assert.equal(printed.length,1);
});

test('stress: 30 variations of order splits preserve the exact item counts',()=>{
  const openings=['Quero','Me vê','Pode mandar','Gostaria de',''];
  const splits=['1 sem queijo','um deles sem queijo','apenas 1 sem queijo'];
  const separators=[', ',' '];
  for(const opening of openings) for(const split of splits) for(const sep of separators){
    const message=(opening+' 2 classic'+sep+split+' e uma Coca-Cola').trim();
    const result=knownTurn(context({message}));
    assert.ok(result,message);
    assert.deepEqual(result.cart.map(x=>[x.productId,x.quantity,x.removes]),[[1,1,[]],[1,1,['Queijo']],[9,1,[]]],message);
    assert.equal(result.cart.reduce((sum,x)=>sum+x.cents,0),6170,message);
    assert.doesNotMatch(result.reply,/R\$/);
  }
});

test('stress: partial corrections preserve other products, modifiers and payment',()=>{
  const cart=[add(1,3,['Bacon'],['Molho','Queijo']),add(2),add(9,2)];
  for (const message of ['Apenas 1 sem queijo','Só um sem queijo','Somente 1 deles sem queijo','Deixa só um sem queijo','Não, apenas 1 sem queijo','Apenas um dos Classic sem queijo','Um sem queijo','1 sem queijo só','É só um sem queijo','Quero só um sem queijo']){
    const r=knownTurn(context({message,cart,channel:'Balcão',payment:'Pix'}));
    assert.deepEqual(r.cart.filter(x=>x.productId===1).map(x=>[x.quantity,x.removes]),[[1,['Molho','Queijo']],[2,['Molho']]],message);
    assert.deepEqual(r.cart.filter(x=>x.productId!==1),validateCart(cart.slice(1),menu));
    assert.equal(r.payment,'Pix');
    assert.equal(r.cart.filter(x=>x.productId===1).every(x=>x.adds[0].name==='Bacon'),true);
    assert.equal(knownTurn(context({message,cart:r.cart})).changed,false);
  }
  const ambiguous=knownTurn(context({message:'Apenas 1 sem queijo',cart:[add(1,2),add(3,2),add(9)]}));
  assert.equal(ambiguous.question,'target');assert.equal(ambiguous.changed,false);
  const impossible=knownTurn(context({message:'Só 9 sem queijo',cart}));
  assert.equal(impossible.question,'quantity');assert.equal(impossible.changed,false);
  const named=knownTurn(context({message:'Só 1 Classic sem queijo',cart}));
  assert.equal(named.question,'quantity');assert.equal(named.changed,false);
  const adjusted=knownTurn(context({message:'Quero 1 Classic sem queijo',cart}));
  assert.equal(adjusted.question,'quantity');assert.equal(adjusted.changed,false);
});

test('deployment readiness check uses only fixed data and does not require a secret',async()=>{
  const result=await worker.fetch(new Request('https://gerencia.example/api/ai/status?check=cart'),{});
  const body=await result.json();
  assert.equal(body.authenticated,false);
  assert.equal(body.cartCheck,true);
  const delivery=await worker.fetch(new Request('https://gerencia.example/api/ai/status?check=delivery'),{});
  assert.equal((await delivery.json()).deliveryCheck,true);
});

test('delivery by text accepts separate CEP or complete address and preserves pending fields',()=>{
  const cart=[add(1)];
  const start={cart,checkout:true,channel:'Delivery'};
  const without=knownTurn(context({...start,message:'Rua Teste, 42, Centro'}));
  assert.equal(without.next,'cep');
  assert.match(without.reply,/Anotei o endereço/);
  for(const message of ['13465-000','13465000','o CEP é 13465000']){
    const result=knownTurn(context({...start,address:without.address,message}));
    assert.equal(result.cep,'13465000',message);
    assert.equal(result.next,'payment',message);
  }
  for(const message of ['13465','134650000','00000000','Pix']){
    const result=knownTurn(context({...start,address:without.address,message}));
    assert.equal(result.cep,'',message);
    assert.equal(result.next,'cep',message);
  }
  const combined=knownTurn(context({...start,message:'Rua Teste, 42, Centro, CEP 13465-000'}));
  assert.equal(combined.cep,'13465000');assert.equal(combined.address,'Rua Teste, 42, Centro');
  const only=knownTurn(context({...start,message:'CEP 13465-000'}));
  assert.equal(only.cep,'13465000');assert.equal(only.next,'address');
  const follows=knownTurn(context({...start,cep:only.cep,message:'Rua Teste, 42, Centro'}));
  assert.equal(follows.next,'payment');assert.equal(follows.cep,'13465000');
  const changed=applyDecision(dec({address:'Rua Nova, 21, Centro'}),context({...start,address:combined.address,cep:combined.cep,message:'Rua Nova, 21, Centro'}));
  assert.equal(changed.next,'cep');assert.equal(changed.cep,'');
  const pickup=applyDecision(dec({channel:'Balcão'}),context({...start,address:combined.address,cep:combined.cep,message:'Vou retirar'}));
  assert.equal(pickup.address,'');assert.equal(pickup.cep,'');assert.equal(pickup.next,'payment');
});
