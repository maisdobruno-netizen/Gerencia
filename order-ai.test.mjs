import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import worker,{AIQuota} from './worker.mjs';
import {validateCatalog,validateCart,interpret,applyDecision,createReply} from './order-ai.mjs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const seed=JSON.parse(html.match(/const menuSeed=(\[.*?\]);let menu=/s)[1]);
const menu=validateCatalog(seed.map(p=>({id:p.id,name:p.name,category:p.category,priceCents:Math.round(p.price*100),ingredients:p.ingredients,description:p.description,portion:p.portion,allergens:p.allergens,additions:p.additions.split(';').filter(Boolean).map(s=>{const [name,v]=s.split('|');return {name,cents:Math.round(Number(v)*100)}}),removals:p.removals.split(';').filter(Boolean),aliases:[]})));
const message='Dois Bacon Burger, um sem cheddar, uma batata e uma coca';
const context=(data={})=>interpret({message,cart:[],...data},menu,validateCart(data.cart||[],menu));
const dec=(options={})=>({intent:'change',ops:[],focusIds:[],question:'',channel:'',address:'',payment:'',resolved:false,...options});
const add=(id,quantity=1,adds=[],removes=[])=>({type:'add',productId:id,quantity,adds,removes});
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
test('unknown product creates a clarification and checkout cannot skip it',()=>{
  const c=context();
  const r=applyDecision(dec({intent:'clarify',ops:[add(1)],question:'product'}),c);
  assert.equal(r.next,'clarify');assert.equal(r.cart.length,1);
  const next=applyDecision(dec({intent:'checkout'}),context({cart:r.cart,question:r.question}));
  assert.equal(next.next,'clarify');
});
test('checkout collects channel, delivery address, payment, then review only',()=>{
  let cart=applyDecision(dec({ops:[add(1)]}),context()).cart;
  assert.equal(applyDecision(dec({intent:'checkout'}),context({cart})).next,'channel');
  assert.equal(applyDecision(dec({channel:'Delivery'}),context({cart,checkout:true})).next,'address');
  let c=context({cart,checkout:true,channel:'Delivery',message:'Rua Teste, 123, Centro'});
  let r=applyDecision(dec({address:'Rua Teste, 123, Centro'}),c);
  assert.equal(r.next,'payment');
  c=context({cart,checkout:true,channel:'Delivery',address:r.address,message:'pix'});
  r=applyDecision(dec({payment:'Pix'}),c);assert.equal(r.next,'review');
  assert.throws(()=>applyDecision(dec({address:'Rua inventada'}),c));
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
