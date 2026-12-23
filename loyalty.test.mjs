import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {LoyaltyQueue,scheduledOffers} from './loyalty-worker.mjs';
const now=Date.parse('2026-12-22T13:00:00Z');
const order=id=>({id,channel:'Balcão',customer:'Ana',simContact:'sim:teste',stage:5,completedAt:now-5000+id});
function app(){
  const db=new Map();
  const env=vm.createContext({crypto,aiToken:'',document:{addEventListener(){}},setInterval(){},clearTimeout(){},setTimeout(){},refreshChat(){},localStorage:{getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)},orders:[],chatCustomerIdentity:()=> 'sim:teste'});
  const run=s=>vm.runInContext(s,env);
  for(const file of ['return-coupons.js','customer-ui.js','loyalty-rules.js','loyalty.js'])run(readFileSync(new URL(file,import.meta.url),'utf8'));
  return {env,run};
}
test('third completed purchase only, no duplicate after reload or fourth purchase',()=>{
  const {env,run}=app();
  env.orders=[order(1),order(2),{...order(3),stage:3},{...order(4),cancelledAt:now},{...order(5),demoBatch:'load'},{...order(6),channel:'Mesa'},{...order(7),simContact:'sim:other'}];
  env.processReturnCoupons(now);
  assert.equal(env.orders.flatMap(o=>o.customerUpdates||[]).length,0);
  env.orders[2].stage=5;env.processReturnCoupons(now);env.processReturnCoupons(now+1);
  assert.equal(env.orders[2].customerUpdates[0].event,'profile_request');
  env.orders.push(order(8));env.processLoyalty(env.orders,now+2);
  assert.equal(env.orders.flatMap(o=>o.customerUpdates||[]).length,1);
  assert.equal(run("loyaltyData()['sim:teste'].optIn"),undefined);
});
test('one closed table account counts once, no legacy name matching or wrong phone',()=>{
  const {env}=app();
  const orders=[1,2,3].map(id=>({...order(id),simContact:null,customerPhone:'999999999',channel:'Mesa',tableClosedAt:now,salonAccountId:'one'}));
  orders.push({...order(4),simContact:null},{...order(5),customerPhone:'999999999'});
  env.processLoyalty(orders,now);assert.equal(orders.some(o=>o.customerUpdates),false);
  orders.push({...order(6),customerPhone:'999999999'});env.processLoyalty(orders,now);
  assert.equal(orders.flatMap(o=>o.customerUpdates||[]).length,1);
});
test('consent, local birthday time, annual limit, single use, seven days and product discount',()=>{
  const {env,run}=app();
  env.orders=[1,2,3].map(order);env.processReturnCoupons(now-1);
  run("const d=loyaltyData(); d['sim:teste'].day='12-22';loyaltySave(d)");
  env.processReturnCoupons(now);assert.equal(env.orders[2].birthdayCoupons,undefined);
  run("d['sim:teste'].optIn=true;loyaltySave(d)");
  env.processReturnCoupons(now-1);assert.equal(env.orders[2].birthdayCoupons,undefined);
  env.processReturnCoupons(now);env.processReturnCoupons(now+1000);
  const coupons=env.orders[2].birthdayCoupons;assert.equal(coupons.length,1);
  const code=coupons[0].code;
  for(const channel of ['Delivery','Balcão'])assert.equal(env.returnCouponDiscount(code,'sim:teste',channel,5000,900,now),750);
  assert.throws(()=>env.findReturnCoupon(code,'sim:other',now));
  assert.throws(()=>env.findReturnCoupon(code,'sim:teste',now+7*86400000),/expirou/);
  coupons[0].redeemedOrderId=42;assert.throws(()=>env.findReturnCoupon(code,'sim:teste',now),/usado/);
  env.processLoyalty(env.orders,Date.parse('2027-12-22T13:00:00Z'));assert.equal(coupons.length,2);
});
test('daily queue checks hold, leap years, missing data and exact count',()=>{
  const row={id:crypto.randomUUID(),count:3,day:'02-29',missing:true};
  const at=Date.parse('2027-02-28T13:00Z');
  assert.equal(scheduledOffers([row],at)[0].birthday,true);
  assert.equal(scheduledOffers([{...row,hold:true}],at).length,0);
  assert.equal(scheduledOffers([{...row,count:4}],now).length,0);
  assert.equal(scheduledOffers([{...row,missing:false}],Date.parse('2028-02-28T13:00Z')).length,0);
  assert.equal(prensaLoyalty.validDay('02-31'),false);
});
test('daily Worker queues a coupon once while the browser is closed',async t=>{
  t.mock.method(Date,'now',()=>now);
  const db=new Map();db.list=()=>new Map([...db].filter(([k])=>k.startsWith('device:')));db.put=db.set.bind(db);
  const q=new LoyaltyQueue({storage:db});
  const row={id:crypto.randomUUID(),count:3,day:'12-22'},device=crypto.randomUUID();
  const sync=async()=> (await q.fetch(new Request('https://internal/sync',{method:'POST',body:JSON.stringify({device,rows:[row]})}))).json();
  await sync();await q.fetch(new Request('https://internal/tick'));
  const result=await sync();assert.match(result.events[0].code,/^NIVER-/);
  await q.fetch(new Request('https://internal/tick'));assert.deepEqual(await sync(),result);
  row.issued='2026';assert.deepEqual((await sync()).events,[]);
});
test('WhatsApp simulator renders pickup address and route, then accepts a birthday through the third-order form',()=>{
  const {env,run}=app();
  Object.assign(env,{tab:'Pedidos',esc:String,menu:[],document:{querySelector:()=>null},crmDialog:()=>{}});
  for(const file of ['order-workflow.js','chat-ui.js'])run(readFileSync(new URL(file,import.meta.url),'utf8'));
  env.orders=[1,2,3].map(order);
  env.recordOrderUpdate(env.orders[2],'ready_for_pickup');
  env.processReturnCoupons(now);
  const script=readFileSync(new URL('chat-ui.js',import.meta.url),'utf8');
  const output=run("(()=>{"+script.slice(script.indexOf('const updates=simulatedCustomerUpdates'),script.indexOf('  if(compact)target.innerHTML'))+"return messages})()");
  assert.match(output,/Rua das Paineiras, 225/);
  assert.match(output,/Como chegar lá/);assert.match(output,/Completar cadastro/);
  env.saveBirthday({elements:{contact:{value:'sim:teste'},day:{value:'22/12'},accept:{checked:true}},closest:()=>({close(){}})});
  assert.equal(run("loyaltyData()['sim:teste'].optIn"),true);
  assert.equal(run("loyaltyData()['sim:teste'].day"),'12-22');
});
