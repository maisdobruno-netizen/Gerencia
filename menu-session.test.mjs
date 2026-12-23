import {test} from 'node:test';
import assert from 'node:assert/strict';
import {menuRoute,MenuSession} from './menu-session.mjs';
test('menu session restricts operator calls, serializes requests and expires',async()=>{
  const db=new Map();
  const room=new MenuSession({storage:{get:k=>structuredClone(db.get(k)),put:(k,v)=>db.set(k,v),setAlarm:t=>db.set('alarm',t),deleteAll:()=>db.clear()},blockConcurrencyWhile:fn=>fn()});
  const env={MENU_SESSION:{idFromName:id=>id,get:()=>({fetch:(url,init)=>room.fetch(new Request(url,init))})}};
  const key=crypto.randomUUID(),id=crypto.randomUUID();
  const call=(op,fields={},host=false)=>menuRoute(new Request('https://example.test/api/menu-session',{method:'POST',body:JSON.stringify({key,op,...fields})}),env,()=>host);
  assert.equal((await call('create')).status,401);
  await call('create',{catalog:{items:[1]}},true);
  assert.ok(db.get('alarm')>Date.now());
  assert.deepEqual(await (await call('read')).json(),{items:[1]});
  await call('send',{action:'back',id,data:{items:[]}});
  assert.equal((await call('send',{action:'back',id:crypto.randomUUID()})).status,409);
  assert.equal((await call('poll')).status,401);
  assert.equal((await (await call('poll',{},true)).json()).job.id,id);
  assert.equal((await call('answer',{id,value:{done:'ok'}})).status,401);
  await call('answer',{id,value:{done:'ok'}},true);
  assert.equal((await (await call('result',{id})).json()).done,'ok');
  await room.alarm();
  assert.equal((await call('read')).status,410);
});

test('new links remain readable after 30 minutes and expire at 24 hours even if the alarm is delayed',async t=>{
  const start=Date.now();let now=start;
  t.mock.method(Date,'now',()=>now);
  const db=new Map();
  const room=new MenuSession({storage:{get:k=>db.get(k),put:(k,v)=>db.set(k,v),setAlarm:t=>db.set('alarm',t),deleteAll:()=>db.clear()},blockConcurrencyWhile:fn=>fn()});
  const call=op=>room.fetch(new Request('https://menu.internal/',{method:'POST',body:JSON.stringify({op,catalog:{items:[1]}})}));
  const {expires}=await (await call('create')).json();
  assert.equal(expires,start+86400000);
  assert.equal(db.get('alarm'),expires);
  for(now of [start+31*60000,expires-1])assert.equal((await call('read')).status,200);
  now=expires;
  assert.equal((await call('read')).status,410);
  assert.equal((await call('send')).status,410);
});
