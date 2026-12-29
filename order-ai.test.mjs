import {SalonRoom} from './salon.mjs';
import { checkDeliveryArea, deliveryDistanceKm } from './delivery-area.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {test} from 'node:test';
import {createContext,runInContext} from 'node:vm';
import worker,{AIQuota,PagBankCheckout} from './worker.mjs';
import {validateCatalog,validateCart,interpret,applyDecision,createReply,knownTurn,declineOffer} from './order-ai.mjs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const workflow=readFileSync(new URL('./order-workflow.js',import.meta.url),'utf8');
const returnCoupons=readFileSync(new URL('./return-coupons.js',import.meta.url),'utf8');
const seed=[
  {"id":1,"name":"Classic Burger","category":"Lanches","price":26.9,"ingredients":"Pão brioche, carne bovina, queijo, molho","portion":"320 g","minutes":12,"allergens":"Trigo, leite, ovos","additions":"Queijo|4;Bacon|6","removals":"Queijo;Molho","description":"Classic Burger preparado com pão brioche, carne bovina, queijo, molho.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":2,"name":"Bacon Burger","category":"Lanches","price":34.9,"ingredients":"Pão brioche, carne bovina, bacon, cheddar, molho","portion":"380 g","minutes":15,"allergens":"Trigo, leite, ovos","additions":"Bacon|6;Carne|12","removals":"Bacon;Cheddar;Molho","description":"Bacon Burger preparado com pão brioche, carne bovina, bacon, cheddar, molho.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1553979459-d2229ba7433a?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":3,"name":"Salada Burger","category":"Lanches","price":29.9,"ingredients":"Pão, carne bovina, alface, tomate, queijo, maionese","portion":"350 g","minutes":12,"allergens":"Trigo, leite, ovos","additions":"Queijo|4;Carne|12","removals":"Alface;Tomate;Queijo;Maionese","description":"Salada Burger preparado com pão, carne bovina, alface, tomate, queijo, maionese.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1561758033-d89a9ad46330?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":4,"name":"Double Burger","category":"Lanches","price":42.9,"ingredients":"Pão, duas carnes bovinas, cheddar, cebola","portion":"480 g","minutes":18,"allergens":"Trigo, leite","additions":"Carne|12;Cheddar|5","removals":"Cebola;Cheddar","description":"Double Burger preparado com pão, duas carnes bovinas, cheddar, cebola.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":5,"name":"Chicken Crispy","category":"Lanches","price":32.9,"ingredients":"Pão, frango empanado, alface, maionese","portion":"350 g","minutes":15,"allergens":"Trigo, ovos, leite","additions":"Queijo|4;Bacon|6","removals":"Alface;Maionese","description":"Chicken Crispy preparado com pão, frango empanado, alface, maionese.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1606755962773-d324e0a13086?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":6,"name":"Veggie Burger","category":"Lanches","price":31.9,"ingredients":"Pão, hambúrguer de grão-de-bico, tomate, alface, molho","portion":"330 g","minutes":15,"allergens":"Trigo, ovos","additions":"Queijo|4","removals":"Tomate;Alface;Molho","description":"Veggie Burger preparado com pão, hambúrguer de grão-de-bico, tomate, alface, molho.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1520072959219-c595dc870360?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":7,"name":"Batata frita","category":"Acompanhamentos","price":19.9,"ingredients":"Batata, óleo vegetal, sal","portion":"250 g","minutes":8,"allergens":"Possível contato cruzado com trigo","additions":"Cheddar|5;Bacon|6","removals":"Sal","description":"Batata frita preparado com batata, óleo vegetal, sal.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":8,"name":"Anéis de cebola","category":"Acompanhamentos","price":22.9,"ingredients":"Cebola, farinha de trigo, óleo vegetal","portion":"200 g","minutes":8,"allergens":"Trigo","additions":"Molho|3","removals":"Sal","description":"Anéis de cebola preparado com cebola, farinha de trigo, óleo vegetal.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1639024471283-03518883512d?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":9,"name":"Refrigerante cola","category":"Bebidas","price":7.9,"ingredients":"Água gaseificada, açúcar, extrato de cola","portion":"350 ml","minutes":1,"allergens":"Nenhum declarado na ficha fictícia","additions":"","removals":"","description":"Refrigerante cola preparado com água gaseificada, açúcar, extrato de cola.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1554866585-cd94860890b7?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":10,"name":"Brownie","category":"Sobremesas","price":15.9,"ingredients":"Chocolate, farinha, manteiga, ovos, açúcar","portion":"120 g","minutes":3,"allergens":"Trigo, leite, ovos","additions":"Calda|3","removals":"","description":"Brownie preparado com chocolate, farinha, manteiga, ovos, açúcar.","active":true,"ai":"Informar somente ingredientes e opções cadastradas. Confirmar alergias com a equipe. Não garantir ausência de contato cruzado.","photo":"https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=480&h=320&q=80"},
  {"id":11,"name":"Fanta Uva","category":"Bebidas","price":7.9,"ingredients":"Consulte a composição no rótulo da embalagem.","portion":"350 ml","minutes":1,"allergens":"Consulte o rótulo e confirme com a equipe.","additions":"","removals":"","description":"Refrigerante sabor uva, servido gelado.","active":true,"ai":"Confirme o sabor quando houver mais de uma opção. Consulte a equipe sobre alergênicos.","photo":""},
  {"id":12,"name":"Fanta Laranja","category":"Bebidas","price":7.9,"ingredients":"Consulte a composição no rótulo da embalagem.","portion":"350 ml","minutes":1,"allergens":"Consulte o rótulo e confirme com a equipe.","additions":"","removals":"","description":"Refrigerante sabor laranja, servido gelado.","active":true,"ai":"Confirme o sabor quando houver mais de uma opção. Consulte a equipe sobre alergênicos.","photo":""},
  {"id":13,"name":"Sprite","category":"Bebidas","price":7.9,"ingredients":"Consulte a composição no rótulo da embalagem.","portion":"350 ml","minutes":1,"allergens":"Consulte o rótulo e confirme com a equipe.","additions":"","removals":"","description":"Refrigerante sabor limão, servido gelado.","active":true,"ai":"Confirme o sabor quando houver mais de uma opção. Consulte a equipe sobre alergênicos.","photo":""},
  {"id":14,"name":"Guaraná","category":"Bebidas","price":7.9,"ingredients":"Consulte a composição no rótulo da embalagem.","portion":"350 ml","minutes":1,"allergens":"Consulte o rótulo e confirme com a equipe.","additions":"","removals":"","description":"Refrigerante sabor guaraná, servido gelado.","active":true,"ai":"Confirme o sabor quando houver mais de uma opção. Consulte a equipe sobre alergênicos.","photo":""}
];
const menu=validateCatalog(seed.map(p=>({id:p.id,name:p.name,category:p.category,priceCents:Math.round(p.price*100),ingredients:p.ingredients,description:p.description,portion:p.portion,allergens:p.allergens,additions:p.additions.split(';').filter(Boolean).map(s=>{const [name,v]=s.split('|');return {name,cents:Math.round(Number(v)*100)}}),removals:p.removals.split(';').filter(Boolean),aliases:({1:['classic'],2:['bacon'],7:['batata'],9:['coca','coca-cola']})[p.id] || []})));
const message='Dois Bacon Burger, um sem cheddar, uma batata e uma coca';
const context=(data={})=>interpret({message,cart:[],...data},menu,validateCart(data.cart||[],menu));
const dec=(options={})=>({intent:'change',ops:[],focusIds:[],question:'',channel:'',address:'',payment:'',resolved:false,...options});
const add=(id,quantity=1,adds=[],removes=[])=>({type:'add',productId:id,quantity,adds,removes});
test('new catalog products with generated IDs remain available to customer chat',()=>{
  const productId='catalog-550e8400-e29b-41d4-a716-446655440000';
  const catalog=validateCatalog([...menu,{
    ...menu.find(product=>product.id===9),
    id:productId,name:'Coca-Cola Zero'
  }]);
  const cart=validateCart([{productId,quantity:1,adds:[],removes:[]}],catalog);
  assert.equal(cart[0].name,'Coca-Cola Zero');
  const c=interpret({message:'boa noite',menu:catalog,cart:[],history:[]},catalog,[]);
  assert.equal(c.message,'boa noite');
  assert.throws(()=>validateCatalog([...menu,{...menu[0],id:'not-a-generated-id'}]));
});

test('timestamp-based catalog IDs accept greetings and cart items',()=>{
  const productId=1760000000000;
  const catalog=validateCatalog([...menu,{
    ...menu.find(product=>product.id===9),
    id:productId,name:'Coca-Cola Zero'
  }]);
  const cart=validateCart([{productId,quantity:1,adds:[],removes:[]}],catalog);
  assert.equal(cart[0].name,'Coca-Cola Zero');
  const response=interpret({message:'boa noite',menu:catalog,cart:[],history:[]},catalog,[]);
  assert.equal(response.message,'boa noite');
});

test('the Prensa catalog replaces the old menu and keeps edits made to the new catalog',()=>{
  const app=simulatedApp();
  app.stored.set('gerencia-menu-v1',JSON.stringify(seed));
  app.stored.delete('gerencia-menu-prensa-v1');
  const start=html.indexOf('const menuSeed=');
  const end=html.indexOf('const fields=',start);
  const initialCode=html.slice(start,end).replace('const menuSeed=','const currentSeed=')
    .replace('let menu=menuSeed.map','menu=currentSeed.map');
  app.run('{'+initialCode+'}');
  const catalog=validateCatalog(app.get('activeCatalog()'));
  assert.deepEqual(catalog.map(p=>[p.name,p.priceCents]),[
    ['X-Burger',1990],['X-Salada',3290],['X-Samburá',3590],['X-Bacon',3890],['X-Carrinho',4590],
    ['X-Vegetariano',3190],['X-Franbacon',4290],['X-Frango Empanado',3890],['X-Hot Dog Prensado',2990],
    ['Fritas Tradicionais',1690],['Fritas com Cheddar e Bacon',2490],['Refrigerante Lata 350 ml',790],
    ['Água 500 ml',490],['Suco de Laranja',990],['Bolo Gelado Individual',1290]
  ]);
  const chicken=catalog.find(p=>p.name==='X-Frango Empanado');
  assert.match(chicken.ingredients,/frango empanado de 180 g/);
  assert.equal(chicken.portion,'180 g de frango empanado');
  assert.deepEqual(chicken.additions.map(a=>[a.name,a.cents]),[
    ['Catupiry original',990],['Carne',1090],['Queijo',490],['Presunto',390],
    ['Batata palha',390],['Bacon',990],['Ovo',390],['Milho',390]
  ]);
  const parsed=interpret({message:'quero um frango empanado'},catalog,[]);
  assert.equal(parsed.menu.find(p=>p.id===chicken.id).priceCents,3890);
  assert.match(app.run('posProductRows()'),/X-Frango Empanado/);
  app.run('toggleCatalogProduct(0)');
  app.run('{'+initialCode+'}');
  assert.equal(app.run('activeCatalog().some(p=>p.id===101)'),false);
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
  let data={message:'quero o especial de bacon da casa',menu,cart:[]};
  r=await worker.fetch(mockReq('/api/ai/chat',false,data),env);assert.equal(r.status,401);
  r=await worker.fetch(mockReq('/api/ai/chat',true,data),{...env,GERENCIA_AI_TOKEN:undefined});assert.equal(r.status,503);
  r=await worker.fetch(mockReq('/api/ai/chat',true,data),env);assert.equal(r.status,200);assert.equal((await r.json()).cart[0].name,'Bacon Burger');
  const exhaustedLegacyQuota={idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:429})})};
  for(let i=0;i<51;i++){
    r=await worker.fetch(mockReq('/api/ai/chat',true,data),{...env,AI_QUOTA:exhaustedLegacyQuota});
    assert.equal(r.status,200);
  }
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
  assert.match(r.reply,/sobremesa/);assert.equal(r.changed,false);
  const finish=knownTurn(context({message:'Não',history:[...history,{role:'assistant',text:r.reply}],cart,declinedOffers:r.declinedOffers}));
  assert.equal(finish.next,'channel');
  assert.deepEqual(r.cart,validateCart(cart,menu));
  assert.equal(knownTurn(context({message:'Não',history:[{role:'assistant',text:'Deseja cancelar o pedido?'}],cart})),null);
  assert.equal(knownTurn(context({message:'Não',history,cart,question:'option'})),null);
  assert.throws(()=>applyDecision(dec({ops:[add(9)]}),context({message:'Não, obrigado!',cart})));
});

test('delivery or pickup can skip an optional offer and never rewrites the basket',()=>{
  const initial=knownTurn(context({message:'2 Classic 1 bacon.'}));
  assert.match(initial.reply,/Quer batata frita como acompanhamento\?/);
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
    assert.equal(reply.next,'review',message);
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
    fetch:(path,opts)=>String(path).startsWith('https://')&&externalFetch?externalFetch(path,opts):worker.fetch(new Request('https://gerencia.example'+path,opts),clientEnv),
    crypto:webcrypto,AbortController,setTimeout,clearTimeout,FormData:class {constructor(fields){return new Map(Object.entries(fields));}},alert:msg=>{throw Error(msg);}
  });
  runInContext(html.match(/function esc\(v\)\{.*?\}(?=function menuSave)/s)[0],sandbox);
  runInContext(workflow,sandbox);
  runInContext(returnCoupons,sandbox);
  runInContext(script,sandbox);
  runInContext(readFileSync(new URL('./customer-ui.js',import.meta.url),'utf8'),sandbox);
  runInContext("deliveryAreaResult=()=>({status:'inside',distanceKm:4});freightRates.fill(0)",sandbox);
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
  if(/sobremesa/.test(state.last.t)) state=await say('Não');
  assert.match(state.last.t,/entrega ou retirada/);
  state=await say('Entrega');
  assert.match(state.last.t,/rua, o número, o bairro e o CEP/);
  assert.match(runInContext('deliveryCard()',sandbox),/Informar endereço/);
  assert.match(runInContext('deliveryCard()',sandbox),/name="street"[^>]*readonly/);
  await assert.rejects(()=>runInContext("sendDeliveryCard({cep:'1234',street:'Rua de Teste',number:'42',district:'Centro'})",sandbox),/8 dígitos/);
  assert.equal(runInContext('cep',sandbox),'');
  await runInContext("sendDeliveryCard({cep:'13465000',street:'Rua de Teste',number:'42',district:'Centro',city:'Americana - SP',extra:'Apto 3'})",sandbox);
  assert.equal(runInContext('cep',sandbox),'13465000');
  assert.equal(runInContext('address',sandbox),'Rua de Teste, 42, Centro, Americana - SP, Apto 3');
  assert.match(runInContext('chat.at(-1).t',sandbox),/forma de pagamento|pagamento:/i);
  state=await say('Pix');
  assert.equal(state.pending,true);
  assert.match(state.last.t,/SEM Queijo/);
  assert.match(state.last.t,/R\$ 61,70/);
  assert.match(state.last.t,/CEP: 13465-000/);
  assert.equal(stored.has('gerencia-demo-v1'),false);
  state=await say('Pode mandar');
  assert.match(state.last.t,/Pedido #1 confirmado/);
  const [order]=JSON.parse(stored.get('gerencia-demo-v1'));
  assert.equal(order.cep,'13465-000');assert.equal(order.total,61.7);assert.equal(order.items.length,3);assert.equal(printed.length,1);
});

// Minimal dialog DOM: keep the real delivery form and its event handlers under test.
function deliveryTestDocument(elements) {
  const document={activeElement:null,querySelector:id=>{
    if(!elements.has(id))elements.set(id,{innerHTML:'',value:''});
    return elements.get(id);
  },querySelectorAll:()=>[],body:{append:node=>{node.connected=true;}}};
  function node(initial={}){
    const listeners=new Map();
    return {value:'',...initial,addEventListener(type,handler){listeners.set(type,handler);},
      async dispatch(type){return listeners.get(type)?.({preventDefault(){}});},
      focus(){document.activeElement=this;}};
  }
  document.createElement=tag=>{
    if(tag!=='dialog')throw Error('Unexpected element '+tag);
    const fields=Object.fromEntries(['postalCode','street','number','extra','district','city','state'].map(name=>[name,node()]));
    const children={'fieldset':node({hidden:true,disabled:true}),'[role=status]':node(),
      'button[type=submit]':node({disabled:true}),'button[type=button]':node()};
    const form=node({elements:fields,querySelector:selector=>children[selector]});
    const dialog=node({open:false,setAttribute(){},querySelector:selector=>selector==='form'?form:null,
      showModal(){this.open=true;fields.postalCode.focus();},
      close(){this.open=false;this.dispatch('close');},remove(){this.connected=false;}});
    return dialog;
  };
  return document;
}

function simulatedApp(paymentEnv={},fixtureDelivery=true,externalFetch,browser={stored:new Map(),cookie:''}) {
  const {stored}=browser;
  const intervals=new Map();
  const elements=new Map();
  const alerts=[];
  let acceptDialog=true;
  let time=Date.now();
  class SimulatedDate extends Date {
    constructor(...args){super(...(args.length?args:[time]));}
    static now(){return time;}
  }
  const clientEnv={...env,AI:{run:async()=>{throw Error('Unexpected model call in operational stress test');}},...paymentEnv};
  const box=createContext({
    window:{open:()=>null,addEventListener(){}},
    document:deliveryTestDocument(elements),
    localStorage:{getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)},
    crypto:webcrypto,AbortController,AbortSignal,URL,URLSearchParams,Date:SimulatedDate,setTimeout:(...args)=>setTimeout(...args).unref(),clearTimeout,
    setInterval:(fn,delay)=>{const id=Symbol();intervals.set(id,{fn,delay});return id;},clearInterval:id=>intervals.delete(id),
    fetch:async(path,opts)=>{
      if(String(path).startsWith('https://')&&externalFetch)return externalFetch(path,opts);
      const origin='https://gerencia.example',headers=new Headers(opts?.headers);
      if(String(path).startsWith('/api/salon/')){
        if(opts?.method&&opts.method!=='GET')headers.set('origin',origin);
        if(browser.cookie)headers.set('cookie',browser.cookie);
      }
      const response=await worker.fetch(new Request(origin+path,{...opts,headers}),clientEnv);
      const cookie=response.headers.get('set-cookie');
      if(cookie)browser.cookie=cookie.split(';')[0];
      return response;
    },
    alert:message=>alerts.push(message),confirm:()=>acceptDialog
  });
  const run=code=>runInContext(code,box);
  const [base,pos]=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),match=>match[1]);
  stored.set('gerencia-menu-prensa-v1',JSON.stringify(seed));
  run(base);
  run(workflow);
  run(returnCoupons);
  run(readFileSync(new URL('./menu-text.js',import.meta.url),'utf8'));
  run(readFileSync(new URL('./chat-ui.js',import.meta.url),'utf8'));
  run(readFileSync(new URL('./online-payments.js',import.meta.url),'utf8'));
  run(readFileSync(new URL('./customer-ui.js',import.meta.url),'utf8'));
  run('aiStatus={available:true,authenticated:true,model:"test",limit:50}; aiToken='+JSON.stringify(token));
  run(pos);
  if(!run('readCash()'))run("openCash({elements:{opening:{value:'0'},operator:{value:'Teste'}}},true)");
  if(fixtureDelivery)run("deliveryAreaResult=()=>({status:'inside',distanceKm:4});freightRates.fill(0)");

  return {run,alerts,stored,poll:delay=>Promise.all([...intervals.values()].filter(timer=>timer.delay===delay).map(timer=>timer.fn())),clock:value=>{time=value;},dialog:value=>{acceptDialog=value;},say:message=>run('chatSend('+JSON.stringify(message)+')'),get:expression=>JSON.parse(run('JSON.stringify('+expression+')'))};
}

test('manual takeover keeps the existing cart and supports quick adds, single-unit edits and customer approval',async()=>{
  const app=simulatedApp();
  app.run(`aiToken=''; aiStatus={available:false}; tab='Atendimento';
    basket=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);chatView()`);
  assert.match(app.run('screen.innerHTML'),/Assumir para editar/);
  app.run('addManualItem(9);toggleHuman()');
  assert.equal(app.run('basket.length'),1);
  assert.match(app.run('screen.innerHTML'),/Buscar no cardápio/);
  app.run("filterManualCatalog('coca','Bebidas')");
  assert.deepEqual(app.get('manualCatalogMatches().map(product=>product.id)'),[9]);
  app.run("filterManualCatalog('guarana','');addManualItem(1);addManualItem(9);addManualItem(12);addManualItem(7);removeManualItem(3)");
  assert.deepEqual(app.get('manualCatalogMatches().map(product=>product.id)'),[14]);
  app.run("stepManualItem(1,1);saveManualCustomization(1,basket[0],1,[{name:'Bacon'}],['Queijo'])");
  assert.deepEqual(app.get('basket.map(row=>[row.productId,row.quantity,row.cents])'),[[1,1,2690],[9,2,1580],[12,1,790],[1,1,3290]]);
  assert.match(app.run('manualCartRows()'),/\+ Bacon/);
  assert.match(app.run('manualCartRows()'),/SEM Queijo/);
  assert.doesNotMatch(app.run("chat.map(message=>message.t).join(' ')"),/R\$/);
  app.run("channel='Balcão';payment='Pix';chatReview()");
  assert.match(app.run('chat.at(-1).t'),/TOTAL: R\$ 83,50/);
  assert.equal(app.run('orders.length'),0);
  const staleReview=app.run("pendingReviewId+':confirm'");
  app.run('stepManualItem(1,-1)');
  app.run('simulateReviewButton('+JSON.stringify(staleReview)+')');
  assert.equal(app.run('orders.length'),0);
  app.run('chatReview()');
  assert.match(app.run('chat.at(-1).t'),/TOTAL: R\$ 75,60/);
  app.run("simulateReviewButton(pendingReviewId+':confirm');addManualItem(7)");
  assert.deepEqual(app.get('[orders.length,orders[0].items.length,orders[0].total,basket.length]'),[1,4,75.6,0]);
  assert.match(app.run('screen.innerHTML'),/Itens da cozinha travados/);
  assert.deepEqual(app.alerts,[]);
});

test('manual customization rejects conflicting options without losing the items already entered',()=>{
  const app=simulatedApp();
  app.run('toggleHuman();addManualItem(1);addManualItem(1);addManualItem(9)');
  assert.throws(()=>app.run("saveManualCustomization(1,basket[0],1,[{name:'Queijo'}],['Queijo'])"),/Opções conflitantes/);
  assert.throws(()=>app.run("saveManualCustomization(1,basket[0],1,[],['Cebola'])"),/Retirada não cadastrada/);
  assert.deepEqual(app.get('basket.map(row=>[row.productId,row.quantity])'),[[1,2],[9,1]]);
  app.run('menu.find(product=>product.id===9).active=false;addManualItem(9);removeManualItem(1)');
  assert.match(app.alerts.at(-1),/não está mais disponível/);
  assert.deepEqual(app.get('basket.map(row=>[row.productId,row.quantity])'),[[1,2]]);
});

function paymentTestEnvironment({debit=false}={}) {
  const calls=[];
  const actors=new Map();
  const providerCheckouts=new Map();
  const paymentEnv={...env,PAGBANK_SANDBOX_TOKEN:'token-of-fake-sandbox',PAGBANK_DEBIT_ENABLED:String(debit)};
  paymentEnv.PAGBANK_PAYMENTS={idFromName:id=>id,get:id=>{
    if(!actors.has(id)){
      const values=new Map();
      const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,structuredClone(v))};
      const actor=new PagBankCheckout({storage:{...storage,transaction:fn=>fn(storage)}},paymentEnv,async(url,init)=>{
        const method=init.method||'GET';
        calls.push({url,method,body:init.body?JSON.parse(init.body):null});
        if(method==='GET')return Response.json(providerCheckouts.get(id)||{id:'CHEC_12345',reference_id:id,charges:[]});
        return Response.json({id:'CHEC_12345',links:[{rel:'PAY',href:'https://pagamento.pagbank.com.br/pagamento?code=test'}]});
      });
      actors.set(id,{fetch:(url,init)=>actor.fetch(new Request(url,init))});
    }
    return actors.get(id);
  }};
  const payNotice=(id,amountCents,method='PIX',{sign=true,status='PAID',refunded=0}={})=>{
    const body=JSON.stringify({reference_id:id,id:'ORDE_123',charges:[{id:'CHAR_123',status,payment_method:{type:method},
      amount:{currency:'BRL',value:amountCents,summary:{paid:amountCents,refunded}}}]});
    const signature=sign?createHash('sha256').update(paymentEnv.PAGBANK_SANDBOX_TOKEN+'-'+body).digest('hex'):'';
    return worker.fetch(new Request('https://gerencia.example/api/pagbank/webhook',{method:'POST',body,headers:{'x-authenticity-token':signature}}),paymentEnv);
  };
  return {paymentEnv,calls,payNotice,setProviderCheckout:(id,checkout)=>providerCheckouts.set(id,checkout)};
}

test('PagBank checkout surfaces a sanitized Sandbox authentication failure',async()=>{
  const values=new Map();
  const storage={get:async key=>values.get(key),put:async(key,value)=>values.set(key,structuredClone(value))};
  const actor=new PagBankCheckout({storage:{...storage,transaction:fn=>fn(storage)}},{PAGBANK_SANDBOX_TOKEN:'secret-token'},
    async()=>new Response(JSON.stringify({error_messages:[{code:'unauthorized'}]}),{status:401}));
  const result=await (await actor.fetch(new Request('https://pagbank.internal/create',{method:'POST',body:JSON.stringify({
    id:'c06b27b5-8406-4f8f-9d06-0fef4ac22211',amountCents:8870,origin:'https://gerencia.example'
  })}))).json();
  assert.equal(result.status,'needs_review');
  assert.equal(result.errorCode,'pagbank_http_401');
  assert.equal(JSON.stringify(result).includes('secret-token'),false);
});

test('PagBank retry after an ambiguous network failure reuses its idempotency key',async()=>{
  const values=new Map(),calls=[];
  const storage={get:async key=>values.get(key),put:async(key,value)=>values.set(key,structuredClone(value))};
  let first=true;
  const actor=new PagBankCheckout({storage:{...storage,transaction:fn=>fn(storage)}},{PAGBANK_SANDBOX_TOKEN:'fake'},
    async(url,init)=>{
      calls.push(init.headers['x-idempotency-key']);
      if(first){first=false;throw Error('connection lost after sending');}
      return Response.json({id:'CHEC_REUSED',links:[{rel:'PAY',href:'https://pagamento.pagbank.com.br/pagamento?code=reused'}]});
    });
  const request=()=>actor.fetch(new Request('https://pagbank.internal/create',{method:'POST',body:JSON.stringify({
    id:'c06b27b5-8406-4f8f-9d06-0fef4ac22211',amountCents:3480,origin:'https://gerencia.example'
  })}));
  const failed=await (await request()).json();
  const retried=await (await request()).json();
  assert.equal(failed.status,'needs_review');
  assert.equal(retried.status,'pending');
  assert.equal(calls.length,2);
  assert.equal(calls[0],calls[1]);
});

test('PagBank sandbox deduplicates checkout and validates the signed paid amount',async()=>{
  const {paymentEnv,calls,payNotice}=paymentTestEnvironment({debit:true});
  const id='c06b27b5-8406-4f8f-9d06-0fef4ac22211';
  const create=(amountCents,auth=true)=>worker.fetch(mockReq('/api/pagbank/checkout',auth,{id,amountCents}),paymentEnv);
  const status=async()=>(await (await worker.fetch(mockReq('/api/pagbank/'+id),paymentEnv)).json()).status;
  assert.equal((await create(4280,false)).status,401);
  assert.equal((await (await create(4280)).json()).status,'pending');
  await create(4280);
  assert.equal((await create(4480)).status,409);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://sandbox.api.pagseguro.com/checkouts');
  assert.equal(calls[0].body.reference_id,id);
  assert.deepEqual(calls[0].body.payment_methods.map(method=>method.type),['PIX','CREDIT_CARD','DEBIT_CARD']);
  assert.equal(calls[0].body.redirect_url,'https://gerencia.example/pagamento-retorno.html?ref='+id);
  assert.deepEqual(calls[0].body.payment_notification_urls,['https://gerencia.example/api/pagbank/webhook']);
  assert.equal(calls[0].body.items[0].unit_amount,4280);
  assert.equal((await payNotice(id,4280,'PIX',{sign:false})).status,401);
  await payNotice(id,4200);
  await payNotice(id,4280,'DEBIT_CARD',{status:'AUTHORIZED'});
  await payNotice(id,4280,'DEBIT_CARD',{refunded:1});
  assert.equal(await status(),'pending');
  await payNotice(id,4280,'DEBIT_CARD');
  await payNotice(id,4280,'DEBIT_CARD');
  assert.equal(await status(),'paid');
});

test('PagBank return status checks the provider and exposes only the payment state',async()=>{
  const {paymentEnv,calls,setProviderCheckout}=paymentTestEnvironment();
  const id='c06b27b5-8406-4f8f-9d06-0fef4ac22211';
  await worker.fetch(mockReq('/api/pagbank/checkout',true,{id,amountCents:3480}),paymentEnv);
  setProviderCheckout(id,{id:'CHEC_12345',reference_id:id,charges:[{
    id:'CHAR_123',status:'PAID',payment_method:{type:'PIX'},
    amount:{currency:'BRL',value:3480,summary:{paid:3480,refunded:0}}
  }]});
  const response=await worker.fetch(new Request('https://gerencia.example/api/pagbank/return-status/'+id),paymentEnv);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{status:'paid'});
  assert.equal(calls.filter(call=>call.method==='GET').length,1);
  const admin=await worker.fetch(mockReq('/api/pagbank/'+id),paymentEnv);
  assert.equal((await admin.json()).status,'paid');
});

test('online orders hold production until the verified PagBank payment and skip the card reader fee',async()=>{
  const trial=paymentTestEnvironment();
  const app=simulatedApp(trial.paymentEnv);
  app.run("aiStatus.pagBank={available:true,environment:'sandbox'};auto=true");
  for(const phrase of ['1 Classic 1 coca','Entrega','Rua Teste, 42, Centro, CEP 13465-000'])await app.say(phrase);
  assert.match(app.run('chat.at(-1).t'),/Recomendamos o pagamento online via PagBank/i);
  app.run("tab='Atendimento';chatView()");
  assert.match(app.run('screen.innerHTML'),/Pagamento online · recomendado/);
  await app.say('por link');
  assert.match(app.run('chat.at(-1).t'),/Online via PagBank/);
  assert.match(app.run('chat.at(-1).t'),/TOTAL: R\$ 34,80/);
  await app.say('Confirmo');
  app.run('advance(1)');
  assert.deepEqual(app.get('[orders.length,orders[0].stage,orders[0].onlineStatus,orders[0].paymentFeeCents,printJobs.length]'),[1,1,'pending',0,0]);
  const id=app.run('orders[0].onlinePaymentId');
  await trial.payNotice(id,3480,'DEBIT_CARD');
  assert.equal((await (await worker.fetch(mockReq('/api/pagbank/'+id),trial.paymentEnv)).json()).status,'pending');
  await trial.payNotice(id,3480,'PIX');
  await app.run('updateOnlinePayment(1)');
  await app.run('updateOnlinePayment(1)');
  assert.deepEqual(app.get('[orders[0].stage,orders[0].onlineStatus,printJobs.filter(job=>job.station==="Chapa").length]'),[2,'paid',1]);
  assert.equal(trial.calls.filter(call=>call.method==='POST').length,1);
  assert.equal(trial.calls.filter(call=>call.method==='GET').length,1);
});

test('digital menu online checkout returns a live PagBank link and holds kitchen release',async()=>{
  const trial=paymentTestEnvironment();
  const app=simulatedApp(trial.paymentEnv);
  app.run("aiStatus.pagBank={available:true,environment:'sandbox'};auto=true");
  app.run(readFileSync(new URL('./menu-bridge.js',import.meta.url),'utf8'));
  app.run("const web={session:chat,index:0,identity:chatCustomerIdentity(),name:customer,phone:chatCustomerPhone(),draft:siteDraft(),key:crypto.randomUUID(),expires:Date.now()+60000};siteLinks.set(chat,web)");
  app.run("fetchDeliveryArea=async()=>({status:'inside',distanceKm:4})");
  const data={items:[{productId:1,quantity:1,adds:[],removes:[]}],channel:'Delivery',payment:'Online',whatsapp:'(19) 98602-1221',cep:'13465-000',address:'Rua Teste, 42, Centro'};
  const quote=await app.run("handleSiteJob(web,{action:'quote',at:Date.now(),data:"+JSON.stringify(data)+"})");
  assert.equal(quote.summary.total,2690);
  data.review=quote.review;
  const result=await app.run("handleSiteJob(web,{action:'confirm',at:Date.now(),data:"+JSON.stringify(data)+"})");
  assert.equal(result.paymentStatus,'pending');
  assert.match(result.paymentUrl,/^https:\/\/pagamento\.pagbank\.com\.br\//);
  assert.deepEqual(app.get('[orders.length,orders[0].stage,orders[0].onlineStatus,printJobs.length]'),[1,1,'pending',0]);
  assert.equal(trial.calls.filter(call=>call.method==='POST').length,1);
  assert.match(app.run('chat.at(-1).t'),/pague pelo link seguro do PagBank/);
});

test('frequency tags distinguish new, occasional, regular and slowing customers',()=>{
  const app=simulatedApp();
  const now=app.run('Date.now()');
  const days=86400000;
  const profiles=[['Estreante',[1]],['Ocasional',[7,35]],['Estável',[2,9,16,23,30,37,44,51]],['Voltar',[2,9,30,37,44,51]],['Queda leve',[1,7,14,21,30,34,38,42,46]]];
  const orders=profiles.flatMap(([customer,dates])=>dates.map(age=>({customer,stage:5,completedAt:now-age*days})));
  app.run('orders='+JSON.stringify(orders));
  assert.match(app.run("customerBadge('Estreante')"),/⭐/);
  assert.equal(app.run("customerBadge('Ocasional')"),'');
  assert.match(app.run("customerBadge('Estável')"),/❤️/);
  assert.deepEqual(app.get("customerFrequency('Voltar')"),{recent:2,previous:4,segment:'frequent',slowing:true});
  assert.equal(app.run("customerFrequency('Estável').slowing"),false);
  assert.equal(app.run("customerFrequency('Queda leve').slowing"),false);
  for(const name of ['Estreante','Ocasional','Estável','Queda leve']){
    app.run(`orders.push({id:70,customer:${JSON.stringify(name)},channel:'Delivery',stage:5});completeOrder(orders.at(-1))`);
    assert.equal(app.run('Boolean(orders.pop().returnCoupon)'),false,name);
  }
  app.run('orders.push({id:80,customer:"Voltar",channel:"Delivery",stage:5})');
  app.run('completeOrder(orders.at(-1))');
  assert.equal(app.run('orders.at(-1).returnCoupon.scheduledAt'),now+18*3600000);
  app.run('orders.push({id:81,customer:"Voltar",channel:"Delivery",stage:5});completeOrder(orders.at(-1))');
  assert.equal(app.run('Boolean(orders.at(-1).returnCoupon)'),false);
});

test('inactive regulars get one recovery coupon after missing their usual interval',()=>{
  const app=simulatedApp();
  const now=app.run('Date.now()');
  const days=86400000;
  const profiles=[['Semanal',[14,21,28,35]],['Quinzenal',[21,35,49]],['Novo',[40]],['Ocasional',[14,35]],['Em atendimento',[20,27,34]]];
  const history=profiles.flatMap(([customer,ages])=>ages.map(age=>({customer,stage:5,completedAt:now-age*days})));
  history.push({customer:'Em atendimento',stage:2});
  app.run('orders='+JSON.stringify(history));
  app.run('processReturnCoupons();processReturnCoupons()');
  const recovery=app.get('orders.filter(order=>order.reactivationCoupon)');
  assert.deepEqual(recovery.map(order=>order.customer),['Semanal']);
  assert.equal(recovery[0].reactivationCoupon.expiresAt,now+7*days);
  assert.match(recovery[0].reactivationCoupon.message,/Que tal pedir no Prensa de novo/);
  assert.match(app.run("customerBadge('Semanal')"),/frequente inativo/);
  const code=recovery[0].reactivationCoupon.code;
  assert.equal(app.run(`returnCouponDiscount('${code}','Semanal','Delivery',6000,1200)`),800);
  app.clock(now+7*days);
  app.run('processReturnCoupons()');
  assert.deepEqual(app.get('orders.filter(order=>order.reactivationCoupon).map(order=>order.customer)'),['Semanal','Quinzenal']);
  assert.equal(app.run("orders.find(order=>order.customer==='Semanal'&&order.reactivationCoupon).reactivationCoupon.code"),code);
});

test('validated item changes clear an old availability doubt and reply from the updated cart',()=>{
  const unavailableContext=context({message:'Quero uma pizza de calabresa grande'});
  const unavailable=applyDecision(dec({intent:'clarify',question:'availability'}),unavailableContext);
  assert.match(createReply(unavailable,unavailableContext),/Não encontrei essa opção/);
  const validContext=context({message:'manda um classic pra mim ae, pfv',question:'availability'});
  const valid=applyDecision(dec({intent:'change',ops:[add(1)],focusIds:[1]}),validContext);
  assert.equal(valid.question,'');
  assert.equal(valid.cart[0].name,'Classic Burger');
  assert.match(createReply(valid,validContext),/Pedido atualizado:[\s\S]*Classic Burger/);assert.doesNotMatch(createReply(valid,validContext),/R\$/);
  assert.doesNotMatch(createReply(valid,validContext),/Não encontrei/);
  const replacement=applyDecision(dec({intent:'change',ops:[{type:'replace',index:0,productId:2,quantity:1,adds:[],removes:[]}],channel:'Balcão'}),context({message:'Troca por Bacon Burger e é pra retirada',question:'availability',cart:[add(1)]}));
  const reply=createReply(replacement,context({message:'Troca por Bacon Burger e é pra retirada',question:'availability',cart:[add(1)]}));
  assert.equal(replacement.question,'');
  assert.equal(replacement.cart[0].name,'Bacon Burger');
  assert.match(reply,/Bacon Burger/);assert.match(reply,/retirada|total/i);assert.doesNotMatch(reply,/Não encontrei/);
});

test('compound ingredient removal and extra are recorded together on one item',()=>{
  const menuWithOptions=validateCatalog(menu.map(product=>product.id===1?{...product,removals:['Cebola'],additions:[{name:'Bacon extra',cents:600}]}:product));
  const cart=validateCart([add(1)],menuWithOptions);
  const c=interpret({message:'Tira a cebola e coloca bacon extra',menu:menuWithOptions,cart,channel:'Balcão'},menuWithOptions,cart);
  const result=knownTurn(c);
  assert.deepEqual(result.cart[0].removes,['Cebola']);
  assert.deepEqual(result.cart[0].adds.map(option=>option.name),['Bacon extra']);
  assert.match(result.reply,/Classic Burger \+ Bacon extra sem Cebola/);
  assert.doesNotMatch(result.reply,/R\$/);assert.equal(result.cart[0].cents,3290);
});

test('total and catalog price are both answered when asked together',()=>{
  const cart=validateCart([add(1)],menu);
  const c=context({message:'Quanto ficou tudo até agora? E quanto custa o Classic Burger?',cart,channel:'Balcão'});
  const result=knownTurn(c);
  assert.equal(result.intent,'price');
  assert.match(result.reply,/Total atual: R\$ 26,90/);
  assert.match(result.reply,/Classic Burger — R\$ 26,90/);
});

test('declined side and drink offers stay remembered after a quantity correction',()=>{
  const cart=validateCart([add(1,2)],menu);
  const declined=declineOffer(context({message:'Não, obrigado',cart,history:[{role:'atendente',text:'Quer batata frita como acompanhamento?'}]}));
  assert.ok(declined.declinedOffers.includes('side'));
  const correctionContext=context({message:'Na verdade deixa só 1 Classic Burger mesmo, e sem bebida',cart:declined.cart,declinedOffers:declined.declinedOffers});
  const corrected=applyDecision(dec({intent:'change',ops:[{type:'replace',index:0,quantity:1}],focusIds:[1]}),correctionContext);
  corrected.reply=createReply(corrected,correctionContext);
  assert.equal(corrected.cart[0].quantity,1);
  assert.ok(corrected.declinedOffers.includes('side'));
  assert.ok(corrected.declinedOffers.includes('drink'));
  assert.doesNotMatch(corrected.reply,/batata frita|alguma bebida/i);
});

test('delivery payment prompt is held until the frontend verifies address and freight',()=>{
  const source=readFileSync(new URL('./chat-ui.js',import.meta.url),'utf8');
  assert.match(source,/result\.next==='payment'&&channel==='Delivery'[\s\S]*fetchDeliveryArea\(address,cep\)/);
  assert.match(source,/area\?\.status==='inside'&&freight!==null[\s\S]*total atual com entrega[\s\S]*Qual será a forma de pagamento/);
  assert.match(source,/Ainda preciso validar o endereço e calcular o frete antes de pedir a forma de pagamento/);
});

test('a valid post-delivery coupon defers recovery until it expires',()=>{
  const app=simulatedApp();
  const now=app.run('Date.now()');
  app.run("orders=[14,21,28].map(age=>({customer,stage:5,completedAt:Date.now()-age*dayMs}));orders[0].returnCoupon={code:'FRETE-00000001',sentAt:Date.now()-1000,expiresAt:Date.now()+1000}");
  app.run('processReturnCoupons()');
  assert.equal(app.run('Boolean(orders[0].reactivationCoupon)'),false);
  app.clock(now+1000);
  app.run('processReturnCoupons()');
  assert.equal(app.run('orders[0].reactivationCoupon.sentAt'),now+1000);
});

test('post-delivery coupon waits 18 hours, discounts freight once and preserves card reader fees',async()=>{
  const app=simulatedApp();
  app.run('orders=[30,37,44,51,7].map((age,i)=>({id:i+1,stage:5,customer,completedAt:Date.now()-age*dayMs}))');
  for(const message of ['2 bacon 1 coca','Entrega','Rua Teste, 42, Centro, CEP 13465-000','Pix','Confirmo'])await app.say(message);
  assert.equal(app.run('orders.at(-1).id'),6);
  app.run('advance(6);advance(6);advance(6);advance(6)');
  assert.equal(app.run('orders.at(-1).stage'),4);
  assert.equal(app.run('Boolean(orders.at(-1).returnCoupon)'),false);
  app.run('advance(6)');
  const scheduled=app.run('orders.at(-1).returnCoupon.scheduledAt');
  assert.equal(scheduled,app.run('Date.now()+18*3600000'));
  app.clock(scheduled-1);
  app.run('processReturnCoupons()');
  assert.equal(app.run('Boolean(orders.at(-1).returnCoupon.sentAt)'),false);
  app.clock(scheduled);
  app.run('processReturnCoupons();processReturnCoupons()');
  const offer=app.get('orders.at(-1).returnCoupon');
  assert.equal(offer.sentAt,scheduled);
  assert.equal(offer.expiresAt,scheduled+7*86400000);
  assert.match(offer.message,/R\$ 8,00.*R\$ 60,00/);
  assert.throws(()=>app.run(`returnCouponDiscount('${offer.code}','Outro','Delivery',6000,900)`),/esta conversa/);
  assert.throws(()=>app.run(`returnCouponDiscount('${offer.code}',customer,'Delivery',5999,900)`),/R\$ 60,00/);
  assert.throws(()=>app.run(`returnCouponDiscount('${offer.code}',customer,'Balcão',6000,900)`),/entrega/);
  assert.equal(app.run(`returnCouponDiscount('${offer.code}',customer,'Delivery',6000,550)`),550);
  assert.throws(()=>app.run(`findReturnCoupon('${offer.code}',customer,${offer.expiresAt})`),/expirou/);
  app.run('resetChat()');
  for(const message of ['2 bacon 1 coca','Entrega','Rua Teste, 42, Centro, CEP 13465-000'])await app.say(message);
  app.run("freightRates[3]=950");
  await app.say(offer.code);
  await app.say('Débito na entrega');
  assert.match(app.run('chat.at(-1).t'),/Frete: R\$ 9,50\n🎟️ Cupom FRETE-\w+: −R\$ 8,00/);
  assert.match(app.run('chat.at(-1).t'),/Taxa da maquininha: R\$ 2,00[\s\S]*TOTAL: R\$ 81,20/);
  const revision=app.run('pendingReviewId');
  app.run(`simulateReviewButton('${revision}:confirm');simulateReviewButton('${revision}:confirm')`);
  assert.deepEqual(app.get('[orders.at(-1).id,orders.at(-1).freightDiscountCents,orders.at(-1).total,orders.at(-2).returnCoupon.redeemedOrderId]'),[7,800,81.2,7]);
  assert.equal(JSON.parse(app.stored.get('gerencia-demo-v1')).at(-2).returnCoupon.redeemedOrderId,7);
  app.run('advance(7)');
  assert.match(app.run("ticketCharges(printJobs.find(job=>job.orderId===7&&job.station==='Caixa'))"),/Cupom FRETE-\w+ no frete: −R\$ 8,00/);
  app.run('resetChat()');
  await app.say(offer.code);
  assert.match(app.run('chat.at(-1).t'),/já foi usado/);
});

test('an expired coupon invalidates even a summary issued while it was valid',async()=>{
  const app=simulatedApp();
  app.run("orders=[{id:1,customer,stage:5,returnCoupon:{code:'FRETE-00000001',sentAt:Date.now()-1000,expiresAt:Date.now()+1000,minimumCents:6000,freightCapCents:800}}]");
  for(const message of ['2 bacon 1 coca','Entrega','Rua Teste, 42, Centro, CEP 13465-000'])await app.say(message);
  app.run("freightRates[3]=750");
  await app.say('FRETE-00000001');
  await app.say('Pix');
  const revision=app.run('pendingReviewId');
  app.clock(app.run('Date.now()+1000'));
  app.run(`simulateReviewButton('${revision}:confirm')`);
  assert.equal(app.run('orders.length'),1);
  assert.match(app.run('chat.at(-1).t'),/expirou/);
});

test('long WhatsApp summaries retain every character before the final reply buttons',()=>{
  const app=simulatedApp();
  const summary='2× Classic sem queijo. 🍔\n'.repeat(280);
  const messages=app.get(`reviewMessages(${JSON.stringify(summary)},'revision-1')`);
  const button=messages.at(-1);
  assert.equal(button.type,'interactive');
  assert.equal(button.interactive.type,'button');
  assert.deepEqual(button.interactive.action.buttons.map(b=>b.reply.title),['Confirmar pedido','Corrigir pedido']);
  assert.ok(button.interactive.body.text.length<=1024);
  assert.ok(messages.slice(0,-1).every(message=>message.text.body.length<=4096));
  assert.equal(messages.slice(0,-1).map(message=>message.text.body).join(''),summary);
});

test('stress: 48 WhatsApp simulator orders survive recalculation, duplicate taps, beverage edits and handoff',async()=>{
  for(let i=0;i<48;i++){
    const app=simulatedApp();
    const delivery=i%2===0;
    const auto=i%4>=2;
    app.run('auto='+auto);
    await app.say(['2 Classic, 1 sem queijo e 1 coca','dois classics e uma coca','2 classic 1 coca'][i%3]);
    await app.say(delivery?'Entrega':'Vou buscar');
    if(delivery){
      await app.say('Rua Teste, 42, Centro');
      assert.equal(app.run('pending'),false);
      await app.say('13465-000');
    }
    await app.say(i%3===0?'Pix':delivery?'Débito na entrega':'Cartão');
    assert.equal(app.run('pending'),true,i);
    const old=app.run('pendingReviewId');
    app.run(`simulateReviewButton('${old}:edit')`);
    assert.equal(app.run('orders.length'),0);
    app.run('chatReview()');
    const current=app.run('pendingReviewId');
    app.run(`simulateReviewButton('${old}:confirm')`);
    assert.equal(app.run('orders.length'),0);
    app.run(`for(let n=0;n<8;n++)simulateReviewButton('${current}:confirm')`);
    assert.equal(app.run('orders.length'),1);
    assert.equal(app.run('orders[0].stage'),auto?2:1);
    const kitchen=app.get('orders[0].items.filter(item=>!isDrink(item))');
    const beforeTotal=app.run('orders[0].total');
    if(i%3===0 && !auto) app.run('advance(1)');
    if(i%3===0 && app.run('orders[0].stage')===2) app.run('advance(1)');
    const kitchenTickets=app.get("printJobs.filter(job=>['Chapa','Produção'].includes(job.station))");
    if(i%3===0)app.run("printJobs.filter(job=>job.station==='Bar').forEach(job=>job.status='Impressão confirmada')");
    await app.say('Tira o queijo de todos e troca a coca por uma Fanta');
    assert.equal(app.run('basket.length'),0);
    assert.deepEqual(app.get('orders[0].items.filter(item=>!isDrink(item))'),kitchen);
    app.run('openDrinkEditor(1);drinkDraft.rows[0].productId=2;saveDrinkEditor()');
    assert.match(app.alerts.at(-1),/bebida disponível/);
    app.run('drinkDraft.rows[0].productId=11;menu.find(item=>item.id===11).price=8.9');
    app.dialog(false);
    app.run('saveDrinkEditor()');
    assert.equal(app.run('orders[0].items.filter(isDrink)[0].productId'),9);
    app.dialog(true);
    app.run('saveDrinkEditor()');
    assert.deepEqual(app.get('orders[0].items.filter(item=>!isDrink(item))'),kitchen);
    assert.equal(app.run('orders[0].items.filter(isDrink)[0].name'),'Fanta Uva');
    assert.equal(app.run('orders[0].total'),beforeTotal+1);
    assert.deepEqual(app.get("printJobs.filter(job=>['Chapa','Produção'].includes(job.station))"),kitchenTickets);
    if(app.run('orders[0].stage')===1)app.run('advance(1)');
    const bar=app.get("printJobs.filter(job=>job.station==='Bar').at(-1)");
    assert.equal(bar.items[0].name,'Fanta Uva');
    if(i%3===0)assert.equal(bar.drinkUpdate,true);
    if(app.run('orders[0].stage')===2)app.run('advance(1)');
    app.run('openDrinkEditor(1);drinkDraft.rows[0].productId=12');
    if(delivery)app.run('advance(1)');else assert.equal(app.run("recordPickupPayment(1,'Pix',0)"),true);
    if(delivery){
      assert.deepEqual(app.get('[orders[0].stage,orders[0].requested,orders[0].eta]'),[3,true,null]);
      assert.equal(app.run('canEditDrinks(orders[0])'),true);
      app.run('advance(1)');
      assert.deepEqual(app.get('[orders[0].stage,orders[0].eta]'),[4,15]);
      app.run('advance(1)');
    }
    app.run('saveDrinkEditor()');
    assert.match(app.alerts.at(-1),/pedido foi atualizado/);
    const saved=JSON.parse(app.stored.get('gerencia-demo-v1'));
    assert.equal(saved[0].stage,5);
    assert.equal(saved[0].items.filter(item=>item.category==='Bebidas')[0].name,'Fanta Uva');
    assert.deepEqual(saved[0].items.filter(item=>item.category!=='Bebidas'),kitchen);
  }
});

test('delivery card needs a credit or debit choice and a revised quote when payment changes',async()=>{
  const app=simulatedApp();
  for(const message of ['1 Classic 1 coca','Entrega','Rua Teste, 42, Centro, CEP 13465-000','Cartão']) await app.say(message);
  assert.equal(app.run('pending'),false);
  assert.match(app.run('chat.at(-1).t'),/R\$ 2,00.*crédito ou débito/);
  await app.say('No crédito na entrega');
  const old=app.run('pendingReviewId');
  assert.match(app.run('chat.at(-1).t'),/Crédito na entrega[\s\S]*Taxa da maquininha: R\$ 2,00[\s\S]*TOTAL: R\$ 36,80/);
  await app.say('Pode ser Pix');
  assert.match(app.run('chat.at(-1).t'),/Pix[\s\S]*TOTAL: R\$ 34,80/);
  app.run(`simulateReviewButton('${old}:confirm')`);
  assert.equal(app.run('orders.length'),0);
  await app.say('Vou pagar no débito');
  const current=app.run('pendingReviewId');
  assert.match(app.run('chat.at(-1).t'),/Débito na entrega[\s\S]*Taxa da maquininha: R\$ 2,00[\s\S]*TOTAL: R\$ 36,80/);
  app.run(`simulateReviewButton('${current}:confirm');advance(1);advance(1)`);
  assert.deepEqual(app.get('[orders[0].paymentFeeCents,orders[0].total,orders[0].stage]'),[200,36.8,3]);
  assert.match(app.run('card(orders[0])'),/Solicitar moto com maquininha/);
  app.run('advance(1)');
  assert.deepEqual(app.get('[orders[0].stage,orders[0].requested,orders[0].dispatchNotice.info_antes_aceite]'),[3,true,'Levar maquininha para pagamento na entrega.']);
  assert.match(app.run('orders[0].dispatchNotice.observacao_parada'),/débito/);
  app.run('openDrinkEditor(1);drinkDraft.rows[0].quantity=2;saveDrinkEditor()');
  assert.deepEqual(app.get('[orders[0].paymentFeeCents,orders[0].total]'),[200,44.7]);
  assert.deepEqual(app.get("printJobs.filter(job=>['Caixa','Delivery'].includes(job.station)).map(job=>[job.paymentFeeCents,job.total])"),[[200,44.7],[200,44.7]]);
  app.run('advance(1)');
  assert.equal(app.run('orders[0].stage'),4);
});

test('PDV applies the card reader fee only to card paid at delivery and keeps older totals',()=>{
  const app=simulatedApp();
  for(const channel of ['Balcão','Mesa','Delivery'])for(const payment of ['Crédito','Débito','Pix','Dinheiro']){
    app.run(`posChannel='${channel}';posPayment='${payment}';posTable='1';posAddress='Rua Teste, 42, Centro';setPosCep('13465-000');posItems=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);posFinish()`);
    const charged=channel==='Delivery' && ['Crédito','Débito'].includes(payment);
    assert.deepEqual(app.get('[orders.at(-1).paymentFeeCents,orders.at(-1).total,Boolean(cardReaderDispatch(orders.at(-1)))]'),charged?[200,28.9,true]:[0,26.9,false]);
  }
  app.run("orders.push({id:99,channel:'Delivery',payment:'Cartão',stage:3,total:26.9});advance(99)");
  assert.deepEqual(app.get('[orders.at(-1).total,orders.at(-1).dispatchNotice.info_antes_aceite]'),[26.9,'Levar maquininha para pagamento na entrega.']);
});

test('changing delivery card to cash removes the fee and courier card reader request',async()=>{
  const app=simulatedApp();
  for(const message of ['1 Classic 1 coca','Entrega','Rua Teste, 42, Centro, CEP 13465-000','Crédito na entrega']) await app.say(message);
  const cardSummary=app.run('pendingReviewId');
  await app.say('Vou pagar em dinheiro');
  assert.match(app.run('chat.at(-1).t'),/R\$ 34,80.*Precisa de troco/);assert.equal(app.run('pending'),false);
  await app.say('Sem troco');
  assert.match(app.run('chat.at(-1).t'),/Dinheiro na entrega[\s\S]*Sem troco[\s\S]*TOTAL: R\$ 34,80/);
  app.run(`simulateReviewButton('${cardSummary}:confirm')`);
  assert.equal(app.run('orders.length'),0);
  const cashSummary=app.run('pendingReviewId');
  app.run(`simulateReviewButton('${cashSummary}:confirm');advance(1);advance(1);advance(1)`);
  assert.deepEqual(app.get('[orders[0].stage,orders[0].requested,orders[0].payment,orders[0].paymentFeeCents,orders[0].total,orders[0].dispatchNotice]'),[3,true,'Dinheiro',0,34.8,null]);
  assert.equal(app.run('printJobs.find(job=>job.station==="Delivery").total'),34.8);
});

test('stress: 24 counter, table and delivery orders preserve confirmed items and stage rules',()=>{
  for(let i=0;i<24;i++){
    const app=simulatedApp();
    const channel=['Balcão','Mesa','Delivery'][i%3];
    app.run(`posOpen();posChannel='${channel}';posItems=validateLocalCart([{productId:1,quantity:${i%4+1},adds:[],removes:['Queijo']},{productId:9,quantity:1,adds:[],removes:[]}])`);
    if(channel!=='Balcão'){
      app.run('posFinish()');
      assert.equal(app.run('orders.length'),0);
      app.run("posTable='2';posAddress='Rua Teste, 10, Centro';setPosCep('13465-000')");
    }
    app.run('posFinish()');
    assert.equal(app.run('orders[0].channel'),channel);
    assert.equal(app.run('orders[0].cep'),channel==='Delivery'?'13465-000':'');
    app.run("menu.find(item=>item.id===1).category='Bebidas';openDrinkEditor(1);drinkDraft.rows[0].productId=1;saveDrinkEditor()");
    assert.match(app.alerts.at(-1),/bebida disponível/);
    app.run('drinkDraft.rows=[];saveDrinkEditor();advance(1);advance(1)');
    if(channel==='Balcão')assert.equal(app.run("recordPickupPayment(1,'Pix',0)"),true);else app.run('advance(1)');
    assert.equal(app.run('orders[0].items[0].category'),'Lanches');
    assert.equal(app.run('orders[0].items.length'),1);
    assert.deepEqual(app.get('orders[0].items[0].removes'),['Queijo']);
    assert.equal(app.run('orders[0].stage'),channel==='Delivery'?3:5);
    if(channel==='Delivery')app.run('advance(1);advance(1)');
    assert.equal(app.run('orders[0].stage'),5);
    assert.equal(app.run('printJobs.filter(job=>job.station==="Chapa").length'),1);
  }
});

test('stress: 120 orders share a queue with unique orders and station tickets',()=>{
  const app=simulatedApp();
  app.run('salonTableCount=120');
  for(let i=1;i<=120;i++){
    const channel=['Balcão','Mesa','Delivery'][i%3];
    app.run(`posChannel='${channel}';posTable='${i}';posAddress='Rua Teste, ${i}, Centro';setPosCep('13465-000');posItems=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]},{productId:9,quantity:1,adds:[],removes:[]}]);posFinish();advance(${i})`);
    if(i%4===0)app.run(`orders.find(order=>order.id===${i}).deadline=Date.now()-10`);
    if(i%5===0){app.run(`advance(${i})`);if(channel==='Balcão')assert.equal(app.run(`recordPickupPayment(${i},'Pix',0)`),true);else app.run(`advance(${i})`);}
  }
  assert.equal(app.run('new Set(orders.map(order=>order.id)).size'),120);
  assert.equal(app.run('orders.filter(order=>order.stage===2).length'),96);
  assert.equal(app.run('orders.filter(order=>order.stage===3&&order.requested).length'),8);
  assert.equal(app.run('orders.filter(order=>order.stage===4).length'),0);
  app.run("tab='KDS';render()");
  const shown=app.get("Array.from(screen.innerHTML.matchAll(/class=\"number\">#(\\d+)/g),match=>Number(match[1]))");
  const queue=app.get('orders.filter(order=>order.stage===2)');
  const expectedPriority=queue.filter(order=>order.deadline<Date.now()).length;
  assert.equal(shown.length,96);
  assert.ok(shown.slice(0,expectedPriority).every(id=>queue.find(order=>order.id===id).deadline<Date.now()));
  const originalJobs=app.get('printJobs');
  assert.equal(new Set(originalJobs.map(job=>job.id)).size,originalJobs.length);
  assert.equal(new Set(originalJobs.map(job=>job.orderId+":"+job.station)).size,originalJobs.length);
});

test('pending drink tickets are refreshed and printed tickets get a drinks-only correction',()=>{
  const app=simulatedApp();
  app.run("posChannel='Balcão';posItems=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);posFinish();advance(1);openDrinkEditor(1);drinkDraft.rows.push({index:null,productId:11,quantity:2});saveDrinkEditor()");
  assert.deepEqual(app.get("printJobs.filter(job=>job.station==='Bar').at(-1).items.map(item=>[item.name,item.quantity])"),[['Fanta Uva',2]]);
  app.run("printJobs.filter(job=>job.station==='Bar').at(-1).status='Impressão confirmada';openDrinkEditor(1);drinkDraft.rows=[];saveDrinkEditor()");
  const bar=app.get("printJobs.filter(job=>job.station==='Bar')");
  assert.equal(bar.length,2);
  assert.equal(bar[0].items[0].quantity,2);
  assert.equal(bar[1].drinkUpdate,true);
  assert.equal(bar[1].beforeDrinks[0].name,'Fanta Uva');
  assert.deepEqual(bar[1].items,[]);
  assert.deepEqual(app.get("printJobs.filter(job=>job.station==='Caixa').at(-1).items.map(item=>item.name)"),['Classic Burger']);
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
  assert.equal(pickup.address,'');assert.equal(pickup.cep,'');assert.equal(pickup.next,'review');
});

test('automatic courier request waits for kitchen completion and collection remains separate',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:1,channel:'Delivery',stage:2,route:'A',items:[]},{id:2,channel:'Mesa',stage:2,items:[]},{id:3,channel:'Delivery',stage:2,route:'B',items:[]}];setAutoCourier(true);advance(1);advance(2)");
  assert.deepEqual(app.get("orders.map(o=>[o.stage,Boolean(o.requested)])"),[[3,true],[3,false],[2,false]]);
  assert.deepEqual(app.get("orders[0].customerUpdates.map(update=>update.event)"),['courier_requested']);
  app.run('setAutoCourier(false);advance(3)');
  assert.deepEqual(app.get('[orders[2].stage,Boolean(orders[2].requested)]'),[3,false]);
  app.run('advance(1)');
  assert.deepEqual(app.get("[orders[0].stage,orders[0].customerUpdates.at(-1).event]"),[4,'out_for_delivery']);
});

test('Google Maps radius includes 8 km and rejects greater distances and ambiguous addresses',async()=>{
  const origin={lat:0,lng:0};
  const point=km=>({lat:0,lng:km/6371.0088*180/Math.PI});
  assert.ok(Math.abs(deliveryDistanceKm(origin,point(8))-8)<1e-10);
  const lookup=(km,partial=false)=>async url=>{
    const source=url.searchParams.get('address').includes('Paineiras');
    return Response.json({status:'OK',results:[{
      partial_match:!source&&partial,geometry:{location_type:'ROOFTOP',location:source?origin:point(km)},
      address_components:[
        {types:['postal_code'],long_name:source?'13468-060':'13465-000'},
        {types:['street_number'],long_name:source?'225':'42'}
      ]
    }]});
  };
  for(const [km,status] of [[7.999,'inside'],[8,'inside'],[8.001,'outside']]){
    assert.equal((await checkDeliveryArea('Rua Teste, 42','13465000','sandbox',lookup(km))).status,status);
  }
  assert.equal((await checkDeliveryArea('Rua Teste, 42','13465000','sandbox',lookup(4,true))).status,'address_not_found');
});

test('an out-of-area delivery cannot produce a customer confirmation in chat or POS',async()=>{
  const app=simulatedApp({},false);
  app.run("deliveryAreaResult=()=>({status:'outside',distanceKm:8.1});fetchDeliveryArea=async()=>({status:'outside',distanceKm:8.1});channel='Delivery';address='Rua Teste, 42';cep='13465000';payment='Pix';basket=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);");
  await app.run('chatReview()');
  assert.equal(app.run('pending'),false);
  assert.match(app.run('chat.at(-1).t'),/fora da nossa área de atendimento/);
  await app.run("tab='PDV';posChannel='Delivery';posAddress=address;posCep=cep;posItems=basket;posFinish()");
  assert.equal(app.run('orders.length'),0);
  assert.match(app.run("document.querySelector('#posFreight').textContent"),/fora do raio de entrega de 8 km/);
  assert.equal(app.run('pending'),false);
});

test('freight prices follow the exact distance band and persist after saving',()=>{
  const app=simulatedApp({},false);
  app.run("tab='Frete';render();saveFreightRates({elements:Object.fromEntries(['0','4,50','6','7','8','9','10','12,50'].map((value,i)=>['rate'+i,{value}]))});");
  assert.match(app.run('screen.innerHTML'),/Mais de 7 até 8 km/);
  assert.deepEqual(JSON.parse(app.stored.get('gerencia-freight-rates')),[0,450,600,700,800,900,1000,1250]);
  for(const [distance,cents] of [[0,0],[1,0],[1.001,450],[2,450],[2.001,600],[8,1250],[8.001,null]]){
    app.run(`deliveryAreaResult=()=>({status:'inside',distanceKm:${distance}})`);
    assert.equal(app.run("deliveryFreight('Rua Teste, 42','13465000')"),cents);
  }
  app.run("deliveryAreaResult=()=>({status:'inside',distanceKm:8});posChannel='Delivery';posAddress='Rua Teste, 42';posCep='13465000';posPayment='Pix';posItems=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);posFinish()");
  assert.deepEqual(app.get('[orders[0].freightCents,orders[0].total]'),[1250,39.4]);
});

test('Kanban finds accented customer names and shows order charges and removals',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:17,channel:'Delivery',stage:2,customer:'João',address:'Rua Teste, 42',cep:'13465-000',payment:'Pix',freightCents:1090,items:validateLocalCart([{productId:1,quantity:1,adds:[],removes:['Queijo']}])},{id:170,channel:'Mesa',stage:2,customer:'Joana'}];");
  app.run("kanbanQuery='joao'");
  assert.deepEqual(app.get('orders.filter(kanbanMatches).map(o=>o.id)'),[17]);
  app.run("kanbanQuery='#17';kanbanChannel='Mesa'");
  assert.deepEqual(app.get('orders.filter(kanbanMatches).map(o=>o.id)'),[]);
  app.run("kanbanChannel='Delivery';document.querySelector('#orderDetail').showModal=()=>{};openOrderDetail(17)");
  assert.deepEqual(app.get('orders.filter(kanbanMatches).map(o=>o.id)'),[17]);
  const detail=app.run("document.querySelector('#orderDetail').innerHTML");
  assert.match(detail,/SEM Queijo/);
  assert.match(detail,/Frete.*10,90/);
  assert.match(detail,/Total.*37,80/);
});

test('delivery has no manually selected route and only Machine route IDs appear on cards',()=>{
  const app=simulatedApp();
  app.run("posChannel='Delivery';posView()");
  assert.doesNotMatch(app.run('screen.innerHTML'),/Rota simulada|posRoute/);
  assert.doesNotMatch(app.run("card({id:1,channel:'Delivery',route:'A',stage:2})"),/Rota A/);
  assert.match(app.run("card({id:1,channel:'Delivery',machineRouteId:'12345',stage:2})"),/Rota 12345/);
});

test('Kanban card exposes payment, destination and countdown while the KDS stays compact',()=>{
  const app=simulatedApp();
  const card=app.run("card({id:17,channel:'Delivery',stage:2,createdAt:Date.now(),deadline:Date.now()+125000,customer:'João',address:'Rua Teste, 42',customerPhone:'19999990000',payment:'Online',onlineStatus:'paid',total:42.8})");
  for(const value of ['Pedido #17','João','Rua Teste, 42','19999990000','Pago','R$ 42,80','Preparar em até 02:05'])assert.ok(card.includes(value),value);
  assert.match(app.run('kanbanCountdown(1000,4100)'),/Em atraso/);
  assert.doesNotMatch(app.run("card({id:17,channel:'Delivery',stage:2,customer:'João',address:'Rua Teste, 42',total:42.8},true)"),/João|Rua Teste|42,80/);
});

test('salon joins existing tables and closes only after serving',()=>{
  const app=simulatedApp();
  app.run("tab='Salão';orders=[{id:1,channel:'Mesa',table:'1',stage:3,total:20},{id:2,channel:'Mesa',table:'2',stage:5,total:30}];joinSalonTables({querySelectorAll:()=>[{value:'1'},{value:'2'}]});closeSalonTable('1')");
  assert.deepEqual(app.get('salonGroups()[0]'),['1','2']);
  assert.equal(app.run("openTableOrders(['1','2']).length"),2);
  assert.match(app.alerts.at(-1),/Sirva todos os pedidos/);
  app.run("orders[0].stage=5;orders.forEach(o=>o.completedAt=Date.now());closeSalonTable('1')");
  assert.equal(app.run("openTableOrders(['1','2']).length"),0);
  assert.equal(app.run('orderPerformance().total'),5000);
});

test('confirmed POS orders honor the saved auto-accept switch and print once',()=>{
  const app=simulatedApp();
  const draft="posChannel='Balcão';posItems=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);";
  app.run('setAutoAccept(true);'+draft+'posFinish();posFinish()');
  assert.deepEqual(app.get("[orders.length,orders[0].stage,orders[0].customerUpdates[0].event,printJobs.filter(j=>j.station==='Chapa').length]"),[1,2,'preparing',1]);
  app.run('setAutoAccept(false);'+draft+'posFinish()');
  assert.deepEqual(app.get('orders.map(order=>order.stage)'),[2,1]);
});

test('Kanban folds new orders with automatic acceptance and keeps the test chat beside the board',()=>{
  const app=simulatedApp();
  app.run("setAutoAccept(true)");
  assert.match(app.run('screen.innerHTML'),/Novos · Aceite automático ativo/);
  assert.match(app.run('screen.innerHTML'),/Abrir Finalizados/);
  assert.match(app.run("document.querySelector('#boardChat').innerHTML"),/Assumir atendimento/);
  app.run('toggleBoardLane(0)');
  assert.doesNotMatch(app.run('screen.innerHTML'),/Abrir Novos/);
  app.run("setAutoAccept(false);toggleBoardLane(4)");
  assert.equal(app.stored.get('gerencia-board-final'),'true');
  app.run('toggleBoardChat()');
  assert.match(app.run('screen.innerHTML'),/‹ WhatsApp/);
});

test('compact WhatsApp keeps a separate draft and history per contact',()=>{
  const app=simulatedApp();
  app.run("selectBoardContact(1);fillBoardReply('Qual é o seu CEP?')");
  assert.equal(app.run("document.querySelector('#chatText').value"),'Qual é o seu CEP?');
  assert.equal(app.run("chat.some(message=>message.t==='Qual é o seu CEP?')"),false);
  app.run('humanReply();selectBoardContact(2)');
  assert.equal(app.run("chat.some(message=>message.t==='Qual é o seu CEP?')"),false);
  app.run('selectBoardContact(1)');
  assert.equal(app.run("chat.at(-1).t"),'Qual é o seu CEP?');
  app.run('draftBoardMenu()');
  assert.match(app.run("document.querySelector('#chatText').value"),/Classic Burger/);
});

test('POS keeps category filtering, cart controls and uncropped photo URLs',()=>{
  const app=simulatedApp();
  app.run('posOpen("5")');
  assert.match(app.run('screen.innerHTML'),/pos-cart-items/);
  assert.match(app.run('screen.innerHTML'),/value="5"/);
  assert.match(app.run('posProductRows()'),/Classic Burger/);
  assert.doesNotMatch(app.run('posProductRows()'),/fit=crop/);
  app.run("posCategory='Bebidas';posSearch='cola'");
  assert.match(app.run('posProductRows()'),/Refrigerante cola/);
  assert.doesNotMatch(app.run('posProductRows()'),/Classic Burger/);
});

test('the POS groups products by category and rejects an inactive table after resizing the salon',()=>{
  const app=simulatedApp();
  const catalog=app.run('posProductRows()');
  const headings=[...catalog.matchAll(/<h3>([^<]+)<\/h3>/g)].map(match=>match[1]);
  assert.deepEqual(headings,['Lanches','Bebidas','Sobremesas','Acompanhamentos']);
  app.run("tab='Salão';setSalonTableCount({elements:{tableCount:{value:'15'}}});posOpen('15');posItems=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);posFinish()");
  assert.equal(app.run('orders[0].table'),'15');
  app.run("setSalonTableCount({elements:{tableCount:{value:'6'}}});posOpen('15');posItems=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);posFinish()");
  assert.equal(app.run('orders.length'),1);
  assert.match(app.alerts.at(-1),/mesa ativa/);
  assert.equal(app.run("salonGroups().some(group=>group.includes('15'))"),true);
  assert.equal(app.run("activeSalonGroups().some(group=>group.includes('15'))"),false);
});


test('a complaint holds a scheduled return coupon until explicit resolution, then displays it once',()=>{
  const app=simulatedApp();
  const now=app.run('Date.now()');
  app.run("orders=[{id:1,customer,stage:5,completedAt:Date.now()-3600000,complaintPending:true,returnCoupon:couponScheduledFor(Date.now())}];localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders))");
  app.run('processReturnCoupons()');
  assert.equal(app.run('Boolean(orders[0].returnCoupon.sentAt)'),false);
  assert.match(app.run('returnCouponPanel(customer)'),/suspenso|suspensas|suspenso|suspenso/i);
  app.run('setCouponComplaint(1,false);processReturnCoupons()');
  assert.equal(app.run('orders[0].returnCoupon.expiresAt'),now+7*86400000);
  assert.equal(app.run('orders[0].customerUpdates.length'),1);
  assert.equal(app.run('simulatedCustomerUpdates(customer)[0].event'),'return_coupon');
  assert.match(app.run('orders[0].customerUpdates[0].text'),/cupom.*R\$ 8,00.*R\$ 60,00/);
});
test('spoken confirmation keeps the summary pending until explicit customer confirmation',async()=>{
  const app=simulatedApp();
  for(const message of ['2 bacon','Retirada','Pix'])await app.say(message);
  assert.equal(app.run('pending'),true);
  await app.run("chatSend('Confirmo','audio')");
  assert.equal(app.run('orders.length'),0);assert.equal(app.run('pending'),true);
  assert.match(app.run('chat.at(-1).t'),/botão Confirmar pedido/);
  await app.say('Confirmo');assert.equal(app.run('orders.length'),1);
});
test('express coupons belong to the selected customer and remain hidden from other contacts',()=>{
  const app=simulatedApp();
  app.run("customer='Mariana Lopes';document.querySelector('#couponValue').value='10';document.querySelector('#couponDate').value='';document.querySelector('#couponReason').value='Atendimento';couponCreate()");
  assert.equal(app.run('coupons[0].customer'),'Mariana Lopes');
  app.run("customer='Rafael Dias'");assert.doesNotMatch(app.run('couponPanel()'),/R\$ 10,00/);
  app.run('couponCancel(coupons[0].id)');assert.equal(app.run('coupons[0].status'),'Disponível');
});

function salonActorForBridge(){
  let values=new Map();
  const storage={get:async key=>structuredClone(values.get(key)),transaction:async fn=>{const next=new Map(structuredClone([...values]));const result=await fn({get:async key=>structuredClone(next.get(key)),put:async(key,value)=>next.set(key,structuredClone(value))});values=next;return result;}};
  const room=new SalonRoom({storage},{});
  return {idFromName:id=>id,get:()=>({fetch:(url,options)=>room.fetch(new Request(url,options))})};
}
function loadSalonBridge(app){
  app.run('window=globalThis;window.addEventListener=()=>{};location={origin:"https://gerencia.example"}');
  app.run(readFileSync(new URL('./salon-client.js',import.meta.url),'utf8').replace('export class SalonClient','class SalonClient'));
  app.run(readFileSync(new URL('./salon-bridge.js',import.meta.url),'utf8').replace(/^import .*;\n/,''));
}
test('shared waiter orders reach the existing Kanban, KDS and print queue once and accept server-side stage changes',async()=>{
  const app=simulatedApp({SALON_ROOM:salonActorForBridge()});
  app.run('orders=[];printJobs=[];setAutoAccept(true)');loadSalonBridge(app);
  await app.run('connectSharedSalon(aiToken)');
  assert.equal(app.run('shared.state.initialized'),true);
  await app.run("shared.command({type:'createOrder',table:1,items:[{productId:1,quantity:1,adds:[],removes:[],notes:'Cortar ao meio'}],quotedCents:2690})");
  assert.equal(app.run('orders.length'),1);assert.equal(app.run('orders[0].salonNumber'),'1');assert.equal(app.run('orders[0].stage'),2);
  assert.match(app.run('kanbanOrderInfo(orders[0])'),/Pedido #1/);
  const printed=app.run('printJobs.length');assert.ok(printed>0);
  await app.run('shared.read()');assert.equal(app.run('printJobs.length'),printed);
  await app.run('advance(orders[0].id)');assert.equal(app.run('orders[0].stage'),3);
  await app.run('advance(orders[0].id)');assert.equal(app.run('orders[0].stage'),5);
  assert.equal(app.run('Boolean(orders[0].tableClosedAt)'),false);
  app.run("tab='Salão';salonView()");assert.match(app.run('screen.innerHTML'),/sharedSalonFrame/);
});
test('a reopened desktop receives an order placed from a separate waiter client on its scheduled poll',async()=>{
  const services={SALON_ROOM:salonActorForBridge()};
  const browser={stored:new Map(),cookie:''};
  const registered=simulatedApp(services,true,undefined,browser);
  registered.run('setAutoAccept(true)');
  loadSalonBridge(registered);
  await registered.run('connectSharedSalon(aiToken)');
  assert.match(browser.cookie,/^__Secure-robozeenho-salon=/);
  assert.equal(registered.run('shared.token'),'');

  const desktop=simulatedApp(services,true,undefined,browser);
  const waiter=simulatedApp(services);
  loadSalonBridge(desktop);loadSalonBridge(waiter);
  await desktop.poll(2000);
  assert.equal(desktop.run('shared.online'),true);
  assert.equal(desktop.run('orders.length'),0);
  desktop.run("document.querySelector('#chatText').value='Mensagem em digitação';");
  const boardBefore=desktop.run('screen.innerHTML');
  await waiter.run("shared.connect(aiToken)");
  await waiter.run("shared.command({type:'createOrder',table:1,items:[{productId:1,quantity:1,adds:[],removes:[]}],quotedCents:2690})");
  assert.equal(desktop.run('orders.length'),0);
  await desktop.poll(2000);
  assert.equal(desktop.run('orders.length'),1);
  assert.match(desktop.run("document.querySelector('#kanbanColumns').innerHTML"),/Pedido #1/);
  assert.equal(desktop.run('screen.innerHTML'),boardBefore);
  assert.equal(desktop.run("document.querySelector('#chatText').value"),'Mensagem em digitação');
  const printCount=desktop.run('printJobs.length');
  assert.ok(printCount>0);
  await desktop.poll(2000);
  assert.equal(desktop.run('orders.length'),1);
  assert.equal(desktop.run('printJobs.length'),printCount);
});
test('importing local open tables attaches shared IDs without duplicating confirmed orders or printing again',async()=>{
  const app=simulatedApp({SALON_ROOM:salonActorForBridge()});
  app.run("orders=[{id:41,channel:'Mesa',table:'1',stage:2,items:confirmedItems(validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}])) ,total:26.9}];printJobs=[]");
  loadSalonBridge(app);await app.run('connectSharedSalon(aiToken)');
  assert.equal(app.run('orders.length'),1);assert.equal(app.run('orders[0].id'),41);assert.ok(app.run('orders[0].salonOrderId'));
  assert.equal(app.run('printJobs.length'),0);assert.equal(app.run('orders[0].total'),26.9);
});


test('POS delivery dialog looks up CEP, requires address details and calculates before ordering',async()=>{
  const requests=[];
  const app=simulatedApp({},true,async url=>{
    requests.push(url);
    return Response.json({logradouro:'Rua Teste',bairro:'Centro',localidade:'Americana',uf:'SP'});
  });
  app.run("tab='PDV';posOpen();selectPosChannel('Delivery');testForm=posDeliveryDialog.querySelector('form')");
  assert.equal(app.run('posDeliveryDialog.open'),true);
  await app.run("testForm.elements.postalCode.value='134';testForm.elements.postalCode.dispatch('input')");
  assert.equal(requests.length,0);
  assert.equal(app.run("testForm.querySelector('button[type=submit]').disabled"),true);
  await app.run("testForm.elements.postalCode.value='13465000';testForm.elements.postalCode.dispatch('input')");
  assert.deepEqual(requests,['https://viacep.com.br/ws/13465000/json/']);
  assert.equal(app.run('testForm.elements.street.value'),'Rua Teste');
  assert.equal(app.run('testForm.elements.district.value'),'Centro');
  await app.run("testForm.dispatch('submit')");
  assert.equal(app.run('posDeliveryDialog.open'),true);
  assert.equal(app.run('posAddress'),'');
  app.run("fetchDeliveryArea=async()=>({status:'inside',distanceKm:4});testForm.elements.number.value='42'");
  await app.run("testForm.dispatch('submit')");
  assert.equal(app.run('posDeliveryDialog'),null);
  assert.equal(app.run('posCep'),'13465000');
  assert.equal(app.run('posAddress'),'Rua Teste 42, Centro, Americana - SP');
  assert.equal(app.run('orders.length'),0);
});

test('canceling POS delivery leaves no address or order and removes the dialog',()=>{
  const app=simulatedApp();
  app.run("posOpen();selectPosChannel('Delivery');testDialog=posDeliveryDialog;testDialog.querySelector('form').querySelector('button[type=button]').onclick()");
  assert.equal(app.run('posDeliveryDialog'),null);
  assert.equal(app.run('testDialog.connected'),false);
  assert.equal(app.run('posAddress'),'');
  assert.equal(app.run('orders.length'),0);
});


test('first purchase gets a seven-day coupon and every delivery gets thanks without duplicates',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:1,customer:'Primeira',channel:'Delivery',stage:5}];completeOrder(orders[0]);localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders))");
  const due=app.run('orders[0].completedAt+18*3600000');
  app.clock(due-1);app.run('processReturnCoupons()');
  assert.equal(app.run("orders[0].customerUpdates.filter(u=>u.event==='purchase_thanks').length"),1);
  assert.equal(app.run("orders[0].customerUpdates.filter(u=>u.event==='return_coupon').length"),0);
  app.clock(due);app.run('processReturnCoupons();processReturnCoupons()');
  assert.equal(app.run("orders[0].customerUpdates.filter(u=>u.event==='purchase_thanks').length"),1);
  assert.equal(app.run("orders[0].customerUpdates.filter(u=>u.event==='return_coupon').length"),1);
  assert.equal(app.run('orders[0].returnCoupon.expiresAt'),due+7*86400000);
  app.run("orders.push({id:2,customer:'Primeira',channel:'Delivery',stage:5});completeOrder(orders[1]);localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders))");
  app.clock(due+18*3600000);app.run('processReturnCoupons();processReturnCoupons()');
  assert.equal(app.run('Boolean(orders[1].returnCoupon)'),false);
  assert.equal(app.run("orders[1].customerUpdates.filter(u=>u.event==='purchase_thanks').length"),1);
});


test('reopening repairs a recent first delivery that had no scheduled coupon',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:1,customer:'Primeira',channel:'Delivery',stage:5,completedAt:Date.now()-19*3600000}];localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));processReturnCoupons();processReturnCoupons()");
  assert.equal(app.run('orders[0].customerUpdates.length'),2);
  assert.equal(app.run('orders[0].returnCoupon.expiresAt'),app.run('Date.now()+7*dayMs'));
});


test('Kanban examples add 15 local test orders across all lanes without changing existing orders or printing',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:70,customer:'Existente',channel:'Balcão',stage:2}];loadDemoOrders()");
  const first=app.get('orders');
  assert.equal(first.length,16);
  assert.deepEqual(first[0],{id:70,customer:'Existente',channel:'Balcão',stage:2});
  const demos=first.filter(order=>order.demoBatch);
  for(const stage of [1,2,3,4,5])assert.equal(demos.filter(order=>order.stage===stage).length,3);
  assert.deepEqual([...new Set(demos.map(order=>order.channel))].sort(),['Balcão','Delivery','Mesa']);
  assert.ok(demos.every(order=>order.customer.startsWith('TESTE · ')&&order.items.length&&Number.isFinite(order.total)));
  assert.ok(demos.filter(order=>order.stage===4).every(order=>order.channel==='Delivery'));
  app.run('loadDemoOrders()');
  assert.deepEqual(app.get('orders'),first);
  assert.equal(app.run('printJobs.length'),0);
  assert.equal(app.run('boardFinalOpen&&boardNewOpen()'),true);
});

test('customer registry normalizes local numbers, excludes demos and does not merge equal names',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:1,customer:'Ana',customerPhone:'98765-4321',stage:5,channel:'Delivery',total:60,items:[{name:'X-Salada',quantity:2}]},{id:2,customer:'Ana',customerPhone:'987654322',stage:5,channel:'Delivery',total:80},{id:3,customer:'Ana',stage:5,total:100},{id:4,customer:'Ana',customerPhone:'987654321',stage:5,total:100,demoBatch:'test'}];saveCustomerProfile('98765-4321',{name:'Ana Silva'});saveCustomerProfile('987654321',{notes:'Preferência'});tab='Clientes';render()");
  assert.equal(app.run("normalizeCustomerPhone('19 98765-4321')"),'987654321');
  assert.equal(app.run("customerProfiles().length"),2);
  assert.equal(app.run("customerProfile('987654321').total"),6000);
  assert.equal(app.run("customerProfile('987654321').name"),'Ana Silva');
  assert.equal(app.run("customerFrequency('tel:987654321').segment"),'new');
  assert.match(app.run('screen.innerHTML'),/Ana Silva/);
});
test('return coupons belong to the local telephone, not matching customer names',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:1,customer:'Ana',customerPhone:'987654321',stage:5,channel:'Delivery',completedAt:Date.now()-19*3600000},{id:2,customer:'Ana',customerPhone:'987654322',stage:5,channel:'Delivery',completedAt:Date.now()-19*3600000}];localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));processReturnCoupons()");
  const code=app.run('orders[0].returnCoupon.code');
  assert.throws(()=>app.run("findReturnCoupon("+JSON.stringify(code)+",'tel:987654322')"),/não foi disponibilizado/);
  assert.equal(app.run("findReturnCoupon("+JSON.stringify(code)+",'tel:987654321').code"),code);
});
test('manual open overrides schedule; automatic mode and manual close remain distinct',()=>{
  const app=simulatedApp();
  app.run("storeSettings={...storeSettings,mode:'auto',scheduled:true,hours:storeDays.map(()=>['',''])}");
  assert.equal(app.run('storeIsOpen()'),false);
  app.run("storeSettings.mode='open'");
  assert.equal(app.run('storeIsOpen()'),true);
  app.run("storeSettings.mode='closed'");
  assert.equal(app.run('storeIsOpen()'),false);
  assert.match(app.run('storeSettingsPanel()'),/Manter aberta/);
});

test('catalog terminal groups products, searches accents and preserves the complete product record',()=>{
  const app=simulatedApp();
  app.run("tab='Cardápio';render()");
  assert.match(app.run('screen.innerHTML'),/catalog-table/);
  assert.match(app.run('catalogProducts()'),/Lanches/);
  app.run("catalogCategory='Bebidas';catalogQuery='refrigerante'");
  assert.match(app.run('catalogProducts()'),/Refrigerante cola/);
  assert.doesNotMatch(app.run('catalogProducts()'),/Classic Burger/);
  app.run("catalogCategory='Todos';catalogQuery='aneis'");
  assert.match(app.run('catalogProducts()'),/Anéis de cebola/);
  app.run("catalogQuery='';toggleCatalogProduct(0);catalogAvailability='paused'");
  assert.match(app.run('catalogProducts()'),/Classic Burger/);
  assert.doesNotMatch(app.run('catalogProducts()'),/Bacon Burger/);
  assert.equal(app.run('menu[0].active'),false);
  app.run("var catalogDialog=document.querySelector('#catalogEditor');catalogDialog.showModal=function(){this.open=true};catalogDialog.close=function(){this.open=false};catalogDialog.querySelector=()=>({addEventListener(){}});openCatalogEditor(0)");
  assert.equal(app.run('catalogDialog.open'),true);
  assert.match(app.run('catalogDialog.innerHTML'),/Ingredientes/);
  assert.match(app.run('catalogDialog.innerHTML'),/Orientações para IA/);
  app.run("var catalogForm={elements:Object.fromEntries(Object.keys(fields).map(k=>[k,{value:String(menu[0][k]??'')}]))};catalogForm.querySelector=()=>({textContent:'',classList:{add(){}}});catalogForm.elements.active={checked:true};catalogForm.elements.price.value='28.90';catalogForm.elements.description.value='Descrição revisada';saveCatalogEditor(0,catalogForm)");
  assert.equal(app.run('menu[0].price'),28.9);
  assert.equal(app.run('menu[0].description'),'Descrição revisada');
  assert.equal(app.run('menu[0].active'),true);
  assert.match(app.run('menu[0].ingredients'),/carne bovina/);
  assert.equal(app.run("JSON.parse(localStorage.getItem('gerencia-menu-prensa-v1'))[0].price"),28.9);
  assert.match(app.run('catalogPhoto(menu[0])'),/onerror=/);
});

test('Robozeenho has conventional iOS icons, browser favicon and distinct web-app start routes',()=>{
  const file=path=>readFileSync(new URL('./'+path,import.meta.url));
  const allow=file('.assetsignore').toString();
  for(const [path,size] of [['apple-touch-icon.png',180],['apple-touch-icon-precomposed.png',180],['robozeenho-icon.png',192],['robozeenho-icon-512.png',512],['garcom-icon-48.png',48],['garcom-icon-180.png',180],['garcom-icon-192.png',192],['garcom-icon-512.png',512]]){
    const bytes=file(path);
    assert.equal(bytes.subarray(1,4).toString(),'PNG');
    assert.equal(bytes.readUInt32BE(16),size);
    assert.equal(bytes.readUInt32BE(20),size);
    assert.ok(allow.includes('!'+path));
  }
  assert.equal(file('favicon.ico').readUInt16LE(2),1);
  assert.equal(file('garcom-favicon.ico').readUInt16LE(2),1);
  assert.ok(allow.includes('!garcom-favicon.ico'));
  assert.notDeepEqual(file('garcom-icon-180.png'),file('apple-touch-icon.png'));
  for(const [page,manifest,start] of [['index.html','manifest.webmanifest','/'],['garcom.html','garcom.webmanifest','/garcom']]){
    const source=file(page).toString(),config=JSON.parse(file(manifest));
    const head=source.slice(0,source.indexOf('</head>'));
    const waiter=start==='/garcom';
    const iosPath=waiter?'garcom-icon-180.png':'apple-touch-icon.png';
    assert.ok(head.includes('rel="apple-touch-icon" sizes="180x180" href="/'+iosPath));
    assert.ok(head.includes('href="/'+(waiter?'garcom-favicon.ico':'favicon.ico')));
    assert.ok(head.includes('href="/'+(waiter?'garcom-icon-48.png':'robozeenho-favicon.png')));
    assert.ok(head.includes('href="/'+manifest+'?'));
    assert.equal(config.start_url,start);
    assert.equal(config.id,start);
    assert.equal(config.display,'standalone');
    assert.equal(config.icons.length,2);
    const expected=waiter?['garcom-icon-192.png','garcom-icon-512.png']:['robozeenho-icon.png','robozeenho-icon-512.png'];
    assert.deepEqual(config.icons.map(icon=>icon.src.split('?')[0].slice(1)),expected);
    for(const icon of config.icons)assert.ok(allow.includes('!'+icon.src.split('?')[0].slice(1)));
  }
});
test('DDD defaults to 19, searches across areas and safely rekeys customer history',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:1,customer:'Ana',customerPhone:'987654321',stage:5,channel:'Delivery',total:60}];saveCustomerProfile('987654321',{name:'Ana'});saveCustomerProfile('11987654321',{name:'Bia'})");
  assert.equal(app.run("phoneWithDDD('19','98765-4321')"),'987654321');
  assert.equal(app.run("phoneWithDDD('11','98765-4321')"),'11987654321');
  assert.equal(app.run("phoneWithDDD('1','98765-4321')"),'');
  assert.equal(app.run("customerPhoneLabel('33334444')"),'(19) 3333-4444');
  assert.equal(app.run("customerPhoneLabel('1133334444')"),'(11) 3333-4444');
  const both=app.run("crmQuery='98765-4321';crmRows()");
  assert.match(both,/Ana/);assert.match(both,/Bia/);
  assert.doesNotMatch(app.run("crmQuery='(19) 98765-4321';crmRows()"),/Bia/);
  assert.throws(()=>app.run("changeCustomerDDD('987654321','11987654321')"),/Já existe/);
  app.run("changeCustomerDDD('987654321','21987654321')");
  assert.equal(app.run("customerProfile('21987654321').total"),6000);
  assert.equal(app.run("customerProfile('987654321').total"),0);
  assert.equal(app.run("customerProfiles().length"),2);
});

test('Santa Bárbara inquiry asks for an exact location and uses configured freight without changing the cart',async()=>{
  const app=simulatedApp({},false);
  app.run("basket=validateLocalCart([{productId:1,quantity:1,adds:[],removes:[]}]);freightRates[0]=1250;aiToken='';loadCoverageMath=async()=>({deliveryDistanceKm:"+deliveryDistanceKm.toString()+",DELIVERY_LIMIT_KM:8})");
  await app.say('voces entregam em santa barbara?');
  assert.match(app.run('chat.at(-1).t'),/localização.*endereço completo/);
  assert.match(app.run('inquiryCard(chat.at(-1),true)'),/Enviar localização/);
  await app.say('https://maps.google.com/?q=-22.754000,-47.339191');
  assert.match(app.run('chat.at(-1).t'),/Sim, entregamos.*R\$ 12,50/);
  assert.deepEqual(app.get('[basket.length,channel,question,checkout,orders.length]'),[1,'','',false,0]);
  await app.say('vcs entregam aqui?');
  await app.say('-22.90000,-47.339191');
  assert.match(app.run('chat.at(-1).t'),/fora.*vir nos visitar.*\n📍 Rua das Paineiras, 225/);
  assert.match(app.run('inquiryCard(chat.at(-1),true)'),/api\/rota.*Como chegar lá/);
  assert.equal(app.run("deliveryInquiry('quanto tempo demora a entrega?')"),false);
  assert.equal(app.run("deliveryInquiry('meu pedido já saiu para entrega?')"),false);
});
test('coverage accepts CEP then house number, full address or ambiguous results without guessing',async()=>{
  let ambiguous=false;
  const app=simulatedApp({},false,async path=>String(path).includes('viacep')?
    Response.json({logradouro:'Rua Teste',localidade:'Americana',uf:'SP'}):
    Response.json({features:ambiguous?[]:[{properties:{countrycode:'BR',city:'Americana',street:'Rua Teste',type:'house',housenumber:'45'},geometry:{coordinates:[-47.339191,-22.754]}}]}));
  app.run("loadCoverageMath=async()=>({deliveryDistanceKm:"+deliveryDistanceKm.toString()+",DELIVERY_LIMIT_KM:8});freightRates[0]=1090");
  await app.say('Qual a taxa de entrega?');await app.say('13468-060');
  assert.match(app.run('chat.at(-1).t'),/número do imóvel/);
  await app.say('45');
  assert.match(app.run('chat.at(-1).t'),/10,90/);
  await app.say('Entregam na Rua Teste, 45, Jardim, Americana?');
  assert.match(app.run('chat.at(-1).t'),/10,90/);
  ambiguous=true;
  await app.say('Entregam na Rua Teste, 45, Jardim, Americana CEP 13468-060?');
  assert.match(app.run('chat.at(-1).t'),/precisão/);
  assert.doesNotMatch(app.run('chat.at(-1).t'),/R\$|fora do raio/);
  assert.equal(app.run('checkedDeliveryArea'),null);
});

test('reset hides only existing alerts for this conversation, including after reload',()=>{
  const browser={stored:new Map(),cookie:''};
  const app=simulatedApp({},false,undefined,browser);
  app.run("orders=[{id:12,customer:'Cliente teste',channel:'Balcão',stage:3,customerUpdates:[{event:'preparing',at:1,text:'Preparo'},{event:'ready_for_pickup',at:2,text:'Pronto'}]},{id:13,customer:'Ana',stage:2,customerUpdates:[{event:'preparing',at:1,text:'Preparo'}]}];localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));say('Cliente','oi')");
  const visible='simulatedCustomerUpdates(chatCustomerIdentity()).length';
  app.dialog(false);app.run('resetChat()');assert.equal(app.run(visible),2);
  app.dialog(true);app.run('resetChat()');
  assert.equal(app.run(visible),0);
  assert.equal(app.run('chat.length'),0);
  assert.equal(app.run("simulatedCustomerUpdates('Ana').length"),1);
  assert.equal(app.run('orders[0].customerUpdates.length'),2);
  const again=simulatedApp({},false,undefined,browser);
  assert.equal(again.run(visible),0);
  again.run("orders[0].customerUpdates.push({event:'birthday',at:3,text:'Parabéns'})");
  assert.equal(again.run(visible),1);
});

test('Amizade checkout distinguishes Rua and Avenida, confirms the odd segment and quotes freight',async()=>{
  const base={uf:'SP',localidade:"Santa Bárbara d'Oeste"};
  const rua={...base,logradouro:'Rua da Amizade',bairro:'Jardim Vista Alegre',cep:'13458-588'};
  const av={...base,logradouro:'Avenida da Amizade',bairro:'Jardim Cândido Bertini',complemento:'de 801 a 1151 - lado ímpar',cep:'13455-166'};
  let mapped=false;
  const app=simulatedApp({},false,async url=>{
    if(url.includes('13458588'))return Response.json(rua);
    if(url.includes('13455166'))return Response.json(av);
    if(url.includes('viacep'))return Response.json([av,{...av,cep:'13455-123',complemento:'lado par'},{...av,cep:'13455-124',complemento:'de 1153 ao fim'}]);
    return Response.json({features:mapped?[{properties:{countrycode:'BR',city:'Santa Bárbara DOeste',street:'Av. da Amizade',housenumber:'1097',postcode:av.cep},geometry:{coordinates:[-47.339191,-22.754]}}]:[]});
  });
  app.run("loadCoverageMath=async()=>({deliveryDistanceKm:"+deliveryDistanceKm.toString()+",DELIVERY_LIMIT_KM:8});channel='Delivery';address="+JSON.stringify("Avenida da Amizade, 1097, Santa Bárbara d'Oeste, São Paulo")+";cep='13458588';payment='Dinheiro';basket=validateLocalCart([{productId:1,quantity:2,adds:[],removes:[]}]);freightRates[0]=1230");
  await app.run('chatReview()');
  assert.match(app.run('chat.at(-1).t'),/Rua da Amizade.*Avenida da Amizade.*13455-166/);
  assert.equal(app.run('cep'),'13458588');
  assert.equal(app.run('pending'),false);
  await app.say('sim');
  assert.equal(app.run('cep'),'13455166');
  assert.equal(app.run('chat.at(-1).card'),'checkoutPin');
  await app.say('-22.754000,-47.339191');
  await app.say('Sem troco');
  assert.match(app.run('chat.at(-1).t'),/Frete: R\$ 12,30/);
  assert.equal(app.run('pending'),true);
  mapped=true;
  app.run("clearReview();checkedDeliveryArea=null;cep='13458588'");
  await app.run('chatReview()');await app.say('Confirmar CEP');
  assert.match(app.run('chat.at(-1).t'),/Frete: R\$ 12,30/);
  assert.equal(app.run('orders.length'),0);
});

test('private menu continues the cart, rechecks prices and creates one order only after confirmation',async()=>{
  const app=simulatedApp();
  app.run(readFileSync(new URL('./menu-bridge.js',import.meta.url),'utf8'));
  app.run("basket=validateLocalCart([{productId:1,quantity:2,adds:[],removes:[]}]);const web={draft:siteDraft(),key:crypto.randomUUID(),expires:Date.now()+60000};siteLinks.set(chat,web);const payload={items:[{...basket[0],cents:1}],channel:'Balcão',payment:'Pix',whatsapp:'19986021221'}");
  const quote=await app.run("handleSiteJob(web,{action:'quote',at:Date.now(),data:payload})");
  assert.equal(quote.summary.total,app.run('basket[0].cents'));
  assert.equal(app.run('orders.length'),0);
  app.run('payload.review=web.review');
  const confirm="handleSiteJob(web,{action:'confirm',at:Date.now(),data:payload})";
  assert.match((await app.run(confirm)).done,/confirmado/);
  assert.ok((await app.run(confirm)).error);
  assert.equal(app.run('orders.length'),1);
  assert.equal(app.run('orders[0].items[0].quantity'),2);
});
test('private menu can return to chat and cannot overwrite subsequent changes',async()=>{
  const app=simulatedApp();
  app.run(readFileSync(new URL('./menu-bridge.js',import.meta.url),'utf8'));
  app.run("const web={draft:siteDraft()};siteLinks.set(chat,web);const data={items:[{productId:1,quantity:2,adds:[],removes:[]}]}");
  const back="handleSiteJob(web,{action:'back',at:Date.now(),data})";
  assert.match((await app.run(back)).done,/Carrinho atualizado/);
  assert.equal(app.run('basket[0].quantity'),2);
  assert.ok((await app.run(back)).error);
  assert.equal(app.run('orders.length'),0);
});
test('site delivery stays attached to the original contact while another conversation is open',async()=>{
  const app=simulatedApp();
  app.run(readFileSync(new URL('./menu-bridge.js',import.meta.url),'utf8'));
  app.run("chatCustomerPhones[0]='987654321';const web={session:chat,index:0,identity:chatCustomerIdentity(),name:customer,phone:chatCustomerPhone(),draft:siteDraft()};siteLinks.set(chat,web);selectBoardContact(1);freightRates.fill(1150);fetchDeliveryArea=async()=>({status:'inside',distanceKm:3});const webData={items:[{productId:1,quantity:1,adds:[],removes:[]}],channel:'Delivery',payment:'Crédito',whatsapp:'19987654321',address:'Rua de Teste, 123',cep:'13465-000'}");
  const quote=await app.run("handleSiteJob(web,{action:'quote',at:Date.now(),data:webData})");
  assert.equal(quote.summary.freight,1150);assert.equal(quote.summary.fee,200);
  app.run('webData.review=web.review');
  const result=await app.run("handleSiteJob(web,{action:'confirm',at:Date.now(),data:webData})");
  assert.match(result.done,/confirmado/);
  assert.deepEqual(app.get('[contactIndex,confirmedChatOrderId,orders[0].customerPhone,contactSessions.get(0).confirmedChatOrderId]'),[1,null,'987654321',1]);
});

test('reset across two already-open tabs keeps #12 and #13 archived without deleting orders or new notifications',()=>{
  const shared={stored:new Map(),cookie:''};
  const first=simulatedApp({},false,undefined,shared);
  first.run("orders=[{id:12,customerPhone:'986021221',stage:3,channel:'Balcão',customerUpdates:[{event:'preparing',at:1},{event:'ready_for_pickup',at:2}]}];localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders))");
  const second=simulatedApp({},false,undefined,shared);
  for(const app of [first,second])app.run("chatCustomerPhones[0]='986021221'");
  second.run("orders.push({id:13,customerPhone:'986021221',stage:2,channel:'Balcão',customerUpdates:[{event:'preparing',at:3}]});localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders))");
  const count='simulatedCustomerUpdates(chatCustomerIdentity()).length';
  assert.equal(first.run(count),2);
  assert.equal(second.run(count),1); // Only #13 arrived after this tab opened.
  first.run("boardChatDraft='teste';resetChat()");
  assert.equal(first.run('boardChatDraft'),'');
  assert.equal(second.run(count),0);
  assert.equal(first.run('persistedOrderList().length'),2);
  second.run("recordOrderUpdate(orders[1],'ready_for_pickup')");
  assert.equal(second.run(count),1);
});

test('menu request delivers both the text list and a private cart link, including greetings',async()=>{
  for(const phrase of ['boa noite, me manda o cardapio','Me manda o cardápio','cardápio']){
    const app=simulatedApp();
    app.run(readFileSync(new URL('./menu-bridge.js',import.meta.url),'utf8'));
    app.run("let sent=[];siteApi=async(key,op,body)=>{sent.push({key,op,body});return {expires:Date.now()+86400000}};basket=validateLocalCart([{productId:1,quantity:2,adds:[],removes:[]}])");
    await app.say(phrase);
    assert.match(app.run('chat.at(-2).t'),/Estas são as opções disponíveis:[\s\S]*• /);
    assert.match(app.run('chat.at(-2).t'),/• Lanches \(R\$\)\nClassic Burger -+ 26,90/);
    assert.match(app.run('chatBody(chat.at(-2))'),/class="menu-price"/);
    assert.match(app.run('siteCard(chat.at(-1))'),/cardapio[?]v=prensa-3#.*Abrir cardápio digital/);
    assert.doesNotMatch(app.run('chat.at(-1).t'),/minutos|horas|validade|expira/i);
    assert.equal(app.run('sent.length'),1);
    assert.equal(app.run('sent[0].body.catalog.items[0].quantity'),2);
    assert.equal(app.run('orders.length'),0);
  }
});
test('AI menu intent also includes the digital link without repeating the list',async()=>{
  const app=simulatedApp();
  app.run(readFileSync(new URL('./menu-bridge.js',import.meta.url),'utf8'));
  app.run("siteApi=async()=>({expires:Date.now()+86400000});fetch=async()=>({ok:true,json:async()=>({cart:[],channel:'',address:'',cep:'',payment:'',question:'',intent:'menu',next:'ask',reply:'Estas são as opções disponíveis: • Classic'})})");
  await app.say('Vocês poderiam compartilhar as opções de hoje?');
  assert.equal(app.run("chat.filter(m=>m.t.includes('opções disponíveis')).length"),1);
  assert.match(app.run('siteCard(chat.at(-1))'),/Abrir cardápio digital/);
});

test('Prensa sandwiches derive all removals from ingredients and preserve every extra',()=>{
  const app=simulatedApp();
  app.stored.delete('gerencia-menu-prensa-v1');
  app.run('{'+html.slice(html.indexOf('const menuSeed='),html.indexOf('const fields=')).replace('let menu=menuSeed.map','menu=menuSeed.map')+'}');
  const expected=[
    'Pão;Carne;Queijo','Pão;Carne;Queijo;Presunto;Alface;Tomate;Milho',
    'Pão;Carne;Queijo;Presunto;Alface;Tomate;Ovo','Pão;Carne;Queijo;Presunto;Alface;Tomate;Bacon',
    'Pão;Carne;Presunto;Queijo;Alface;Ovo;Tomate;Milho;Batata palha;Ketchup;Mostarda',
    'Pão;Ovo;Queijo;Alface;Tomate;Milho','Pão;Frango grelhado;Queijo;Alface;Tomate;Milho;Bacon',
    'Pão;Frango empanado;Queijo;Alface;Tomate;Milho','Pão;Salsicha;Queijo;Tomate;Batata palha;Ketchup;Mostarda;Maionese'
  ];
  const products=app.get('menu'),catalog=validateCatalog(app.get('activeCatalog()'));
  const source=JSON.parse(html.match(/const menuSeed=(\[[\s\S]*?\]);/)[1]);
  for(const [i,p] of products.entries()){
    assert.equal(p.additions,source[i].additions);
    assert.equal(p.removals,expected[i]??source[i].removals);
    assert.deepEqual(catalog[i].removals,p.removals.split(';').filter(Boolean));
  }
  app.run("menuSave(0,'ingredients','Pão, queijo e cebola')");
  assert.equal(app.run('menu[0].removals'),'Pão;Queijo;Cebola');
});

test('opening Atendimento offline with legacy phone orders starts blank and accepts new alerts',()=>{
  const shared={stored:new Map(),cookie:''};
  const phone='986021221';
  shared.stored.set('gerencia-chat-customer-phones',JSON.stringify({0:phone}));
  shared.stored.set('gerencia-demo-v1',JSON.stringify([12,13].map(id=>({
    id,customerPhone:phone,channel:'Balcão',stage:id===12?3:2,items:[],total:30,
    customerUpdates:[{event:'preparing',at:1,text:'Preparo anterior'},...(id===12?[{event:'ready_for_pickup',at:2,text:'Retirada anterior'}]:[])]
  }))));
  const app=simulatedApp({},false,undefined,shared);
  app.run("aiStatus=null;aiToken='';tab='Atendimento';chatView()");
  assert.doesNotMatch(app.run('screen.innerHTML'),/Preparo anterior|Retirada anterior|Como chegar lá/);
  app.run("aiStatus={authenticated:true,available:true};aiToken='test';chatView()");
  assert.doesNotMatch(app.run('screen.innerHTML'),/Preparo anterior|Retirada anterior/);
  app.run("recordOrderUpdate(orders[1],'ready_for_pickup');chatView()");
  assert.match(app.run('screen.innerHTML'),/Como chegar lá/);
  app.run('resetChat()');
  assert.doesNotMatch(app.run('screen.innerHTML'),/Como chegar lá/);
  assert.equal(app.run('orders.flatMap(o=>o.customerUpdates).length'),4);
});

test('dispatch keeps tracking without promising an arrival time',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:13,channel:'Delivery',stage:3,requested:true,items:[],machineTrackingUrl:'https://example.org/track/13'}];advance(13)");
  const update=app.get('orders[0].customerUpdates.at(-1)');
  assert.equal(update.text,'O motoboy recolheu seu pedido e ele saiu para entrega.');
  assert.equal(update.trackingUrl,'https://example.org/track/13');
  assert.doesNotMatch(app.run('showSimulatedTracking.toString()'),/previsão|minutos/i);
});

test('WhatsApp price leaders adapt to product names and preserve the actual catalog prices',()=>{
  const products=JSON.parse(html.match(/const menuSeed=(\[[\s\S]*?\]);/)[1]).map(p=>({...p,priceCents:Math.round(p.price*100)}));
  const lines=globalThis.prensaMenuText(products).split('\n');
  const snacks=lines.filter(line=>line.startsWith('X-'));
  assert.equal(snacks.length,9);
  assert.equal(new Set(snacks.map(x=>x.length)).size,1);
  assert.match(snacks[6],/^X-Franbacon -+ 42,90$/);
  assert.match(snacks[0],/^X-Burger -+ 19,90$/);
  assert.ok(lines.includes('• Bebidas (R$)'));
  assert.match(globalThis.prensaMenuText([{...products[0],priceCents:989}],true),/X-Burger -+ 9,89/);
});



test('actual Prensa catalog suggests typo, confirms only on yes, and preserves uncertain compound requests',()=>{
  const app=simulatedApp();app.run('menu='+JSON.stringify(JSON.parse(html.match(/const menuSeed=(\[[\s\S]*?\]);/)[1])));
  const actual=validateCatalog(app.get('activeCatalog()'));assert.equal(actual.length,15);
  for(const message of ['dois buger','quero dois buger','2 x buger']){
    const r=knownTurn(interpret({message},actual,[]));assert.match(r.reply,/Você quis dizer 2× X-Burger/);assert.equal(r.cart.length,0);
    const follow=message=>knownTurn(interpret({message,question:r.question,history:[{role:'assistant',text:r.reply}]},actual,r.cart));
    assert.deepEqual(follow('sim').cart.map(x=>[x.name,x.quantity,x.cents]),[['X-Burger',2,3980]]);
    assert.equal(follow('não').cart.length,0);
  }
  for(const message of ['quero bolo sem coco','tem bolo de coco?','não quero bolo','quero bolo e refrigerante']){
    const r=knownTurn(interpret({message},actual,[]));assert.ok(!r||(!r.changed&&!r.reply.includes('Confirma que é esse item?')),message);
  }
});
test('urgent audio during a pending summary preserves basket, invalidates confirmation and alerts staff',async()=>{
  for(const message of ['tenho alergia a leite','quero falar com atendente','meu pedido veio frio']){
    const app=simulatedApp();for(const input of ['2 bacon','Retirada'])await app.say(input);
    assert.equal(app.run('pending'),true);const before=app.get('basket');const revision=app.run('pendingReviewId');
    await app.run('chatSend('+JSON.stringify(message)+',"audio")');
    assert.equal(app.run('human'),true);assert.equal(app.run('needsAttention'),true);assert.equal(app.run('pending'),false);
    app.run('simulateReviewButton('+JSON.stringify(revision+':confirm')+')');
    assert.equal(app.run('orders.length'),0);assert.deepEqual(app.get('basket'),before);
  }
});
test('cash tender requires adequate amount and persists the exact change without a card fee',async()=>{
  const app=simulatedApp();app.run('setAutoAccept(true)');
  for(const input of ['2 Classic','Entrega','Rua Teste, 42, Centro, CEP 13465-000','Dinheiro'])await app.say(input);
  assert.equal(app.run('pending'),false);assert.match(app.run('chat.at(-1).t'),/Precisa de troco/);
  await app.say('20');assert.equal(app.run('pending'),false);
  await app.say('100');assert.equal(app.run('pending'),true);assert.match(app.run('chat.at(-1).t'),/Troco para R\$ 100,00/);
  await app.say('Confirmo');assert.deepEqual(app.get('[orders.length,orders[0].stage,orders[0].cashTenderCents,orders[0].changeCents,orders[0].paymentFeeCents]'),[1,2,10000,4620,0]);
});
test('pickup does not await any payment approval, even when an online choice is passed by the site',async()=>{
  const app=simulatedApp();app.run('setAutoAccept(true)');app.run(readFileSync(new URL('./menu-bridge.js',import.meta.url),'utf8'));
  app.run("const web={session:chat,index:0,identity:chatCustomerIdentity(),name:customer,phone:chatCustomerPhone(),draft:siteDraft()};siteLinks.set(chat,web);const data={items:[{productId:1,quantity:1,adds:[],removes:[]}],channel:'Balcão',payment:'Online',whatsapp:'19986021221'}");
  const quote=await app.run("handleSiteJob(web,{action:'quote',at:Date.now(),data})");assert.equal(quote.summary.payment,'Na loja');assert.equal(app.run('orders.length'),0);
  app.run('data.review=web.review');const result=await app.run("handleSiteJob(web,{action:'confirm',at:Date.now(),data})");assert.match(result.done,/confirmado/);assert.deepEqual(app.get('[orders[0].stage,orders[0].payment,orders[0].paymentFeeCents]'),[2,'Na loja',0]);
});
test('training orders do not enter dashboard or cash totals and last millisecond of period counts',()=>{
  const app=simulatedApp();
  app.run("orders=[{id:1,stage:5,total:39.8,payment:'Dinheiro',channel:'Balcão',completedAt:Date.now()},{id:2,stage:5,total:19.9,payment:'Dinheiro',channel:'Balcão',training:true,completedAt:Date.now()}];reportsView()");
  assert.match(app.run('screen.innerHTML'),/R\$ 39,80/);assert.doesNotMatch(app.run('screen.innerHTML'),/R\$ 59,70/);assert.equal(app.run('cashReceivedCents()'),3980);
});

test('partial mixed receipts from a salon account count only allocations and on the day actually received',()=>{
 const app=simulatedApp();
 app.run("orders=[{id:1,salonOrderId:'one',channel:'Mesa',stage:5,total:19.9,completedAt:Date.now(),receipts:[{id:'a',method:'Pix',cents:1990,at:Date.now()}]},{id:2,salonOrderId:'two',channel:'Mesa',stage:2,total:19.9,receipts:[{id:'b',method:'Dinheiro',cents:995,at:Date.now()},{id:'c',method:'Crédito',cents:995,at:Date.now()}]},{id:3,training:true,stage:5,payment:'Dinheiro',total:10,completedAt:Date.now()}]");
 assert.deepEqual(app.get('cashReceiptTotals()'),{Pix:1990,'Cartão':995,Dinheiro:995,Online:0});assert.equal(app.run('cashExpectedCents()'),995);
 app.run("orders[0].tableClosedAt=Date.now();reportsView()");
 assert.match(app.run('screen.innerHTML'),/R\$ 19,90/);
});

test('pickup payment is recorded only at collection, with exact change and one receipt',()=>{
  const app=simulatedApp();app.run("orders=[{id:1,stage:3,channel:'Balcão',payment:'Na loja',total:19.9,items:[],createdAt:Date.now()}]");
  assert.equal(app.run("recordPickupPayment(1,'Dinheiro',1000)"),false);assert.equal(app.run("orders[0].stage"),3);
  assert.equal(app.run("recordPickupPayment(1,'Dinheiro',5000)"),true);assert.equal(app.run("recordPickupPayment(1,'Pix',0)"),false);
  assert.deepEqual(app.get('[orders[0].stage,orders[0].payment,orders[0].changeCents,cashReceivedCents()]'),[5,'Dinheiro',3010,1990]);
});
