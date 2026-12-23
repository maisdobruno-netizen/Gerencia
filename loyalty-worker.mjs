import './loyalty-rules.js';
const rules=globalThis.prensaLoyalty;
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
export function scheduledOffers(rows,now){
  const events=[];
  for(const row of rows){
    const {invite,birthday}=rules.due(row,now);
    if(invite||birthday)events.push({id:row.id,invite,birthday,at:now,...(birthday?{day:row.day,code:'NIVER-'+crypto.randomUUID().slice(0,8).toUpperCase()}:{})});
  }
  return events;
}
// Store only random IDs, eligibility flags and opted-in month/day. No contact details.
export class LoyaltyQueue{
  constructor(ctx){this.ctx=ctx}
  async fetch(request){
    const db=this.ctx.storage,now=Date.now();
    if(new URL(request.url).pathname==='/tick'){
      const today=rules.dateAt(now);
      if(await db.get('last')===today)return Response.json({ok:true});
      const batches=await db.list({prefix:'device:'});
      for(const [key,value] of batches){
        if(now-value.at>90*86400000){await db.delete(key);continue;}
        const events=(value.events||[]).filter(e=>e.birthday&&now-e.at<7*86400000);
        for(const e of scheduledOffers(value.rows,now)){
          if(!events.some(old=>old.id===e.id))events.push(e);
        }
        await db.put(key,{...value,events});
      }
      await db.put('last',today);
      return Response.json({ok:true});
    }
    const {device,rows}=await request.json();
    if(!uuid(device)||!Array.isArray(rows)||rows.length>5000)return new Response(null,{status:400});
    const clean=[];
    for(const r of rows){
      if(!uuid(r?.id)||!Number.isInteger(r.count)||r.count<0||r.count>4)return new Response(null,{status:400});
      clean.push({id:r.id,count:r.count,missing:r.missing===true,hold:r.hold===true,
        day:rules.validDay(r.day)?r.day:'',issued:/^\d{4}$/.test(r.issued)?String(r.issued):''});
    }
    const key='device:'+device,old=await db.get(key);
    const current=new Map(clean.map(r=>[r.id,r]));
    const events=(old?.events||[]).filter(e=>{
      const row=current.get(e.id);
      return row&&!row.hold&&(e.birthday?row.day===e.day&&row.issued!==rules.dateAt(e.at).slice(0,4)&&now-e.at<7*86400000:row.missing&&row.count===3);
    });
    await db.put(key,{rows:clean,at:now,events});
    return Response.json({events},{headers:{'cache-control':'no-store'}});
  }
}
