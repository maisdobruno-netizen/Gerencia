const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function menuRoute(request,env,authorized){
  if(request.method!=='POST'||!env.MENU_SESSION)return reply({error:'Serviço de cardápio indisponível.'},503);
  if(request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin)return reply({},403);
  const raw=await request.text();
  if(raw.length>150000)return reply({},413);
  let data;
  try{data=JSON.parse(raw)}catch{return reply({},400)}
  if(!/^[a-f0-9-]{36}$/.test(data?.key||''))return reply({},400);
  if(!['read','send','result'].includes(data.op)&&!await authorized(request,env))return reply({},401);
  return env.MENU_SESSION.get(env.MENU_SESSION.idFromName(data.key)).fetch('https://menu.internal/',{method:'POST',body:raw});
}
export class MenuSession{
  constructor(ctx){this.ctx=ctx}
  async alarm(){await this.ctx.storage.deleteAll()}
  async fetch(request){
    const m=await request.json(),db=this.ctx.storage;
    return this.ctx.blockConcurrencyWhile(async()=>{
      const now=Date.now(),s=await db.get('session');
      if(m.op==='create'&&!s){
        const expires=now+24*60*60*1000;
        await db.setAlarm(expires);
        await db.put('session',{catalog:m.catalog,expires});
        return reply({expires});
      }
      if(!s||s.expires<=now)return reply({error:'Link encerrado. Peça um novo no WhatsApp.'},410);
      if(m.op==='close'){await db.deleteAll();return reply({ok:true})}
      if(m.op==='read')return reply(s.done?{done:s.done}:s.catalog);
      if(m.op==='poll')return reply({job:s.job||null});
      if(m.op==='result')return reply(s.done|| (s.last?.id===m.id?s.last.value:{waiting:true}));
      if(m.op==='send'){
        if(s.done)return reply(s.done);
        if(!/^[a-f0-9-]{36}$/.test(m.id)||!['quote','confirm','back'].includes(m.action)||JSON.stringify(m).length>24000)return reply({error:'Revise o pedido.'},400);
        if(s.last?.id===m.id)return reply(s.last.value);
        if(s.job&&now-s.job.at>60000)delete s.job;
        if(s.job)return reply({error:'Aguarde a consulta anterior.'},409);
        s.job={id:m.id,action:m.action,data:m.data,at:now};
      }else if(m.op==='answer'&&s.job?.id===m.id&&s.job){
        s.last={id:m.id,value:m.value};delete s.job;
        if(m.value.done){s.done=m.value;delete s.catalog}
      }else return reply({},409);
      await db.put('session',s);return reply({waiting:true});
    });
  }
}
