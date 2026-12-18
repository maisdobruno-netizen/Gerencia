import { interpret, validateCatalog, validateCart, applyDecision, createReply, knownTurn } from './order-ai.mjs';

const MODEL = '@cf/zai-org/glm-4.7-flash';
const DAILY_LIMIT = 50;
const json = (data, status=200) => new Response(JSON.stringify(data), {
  status, headers: {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}
});
const configured = env => Boolean(env.AI && env.AI_QUOTA && typeof env.GERENCIA_AI_TOKEN === 'string' && env.GERENCIA_AI_TOKEN.length >= 20);
async function authorized(request, env) {
  const token = request.headers.get('authorization') || '';
  if (!configured(env) || token.length > 300 || !token.startsWith('Bearer ')) return false;
  const hash = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const a = new Uint8Array(await hash(token.slice(7)));
  const b = new Uint8Array(await hash(env.GERENCIA_AI_TOKEN));
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a[i]^b[i];
  return diff === 0;
}
export class AIQuota {
  constructor(ctx) {this.ctx=ctx;}
  async fetch() {
    const day = new Date().toISOString().slice(0,10);
    const allowed = await this.ctx.storage.transaction(async txn => {
      const value = await txn.get('quota');
      const count = value?.day === day ? value.count : 0;
      if (count >= DAILY_LIMIT) return false;
      await txn.put('quota',{day,count:count+1});
      return true;
    });
    return new Response(null,{status:allowed?204:429});
  }
}
// Readiness check uses fixed data, with no model calls, order writes, or user input.
function checkCartFlow(delivery=false) {
  const menu = validateCatalog([
    {id:1,name:'Classic Burger',category:'Lanches',priceCents:2690,removals:['Queijo'],additions:[],aliases:['classic']},
    {id:9,name:'Refrigerante cola',category:'Bebidas',priceCents:790,removals:[],additions:[],aliases:['coca']}
  ]);
  const split = knownTurn(interpret({message:'Quero 2 classic, 1 sem queijo e 1 coca'},menu,[]));
  if (delivery) {
    const base={cart:split.cart,channel:'Delivery',checkout:true,payment:'Pix'};
    const partial=knownTurn(interpret({...base,message:'Rua Teste, 42, Centro'},menu,split.cart));
    const complete=knownTurn(interpret({...base,address:partial.address,message:'13465-000'},menu,split.cart));
    return partial.next==='cep' && !partial.cep && complete.next==='review' && complete.cep==='13465000';
  }
  const incorrect = validateCart([
    {productId:1,quantity:2,adds:[],removes:['Queijo']},
    {productId:9,quantity:1,adds:[],removes:[]}
  ],menu);
  const corrected = knownTurn(interpret({message:'Apenas 1 sem queijo'},menu,incorrect));
  const expected = [[1,1,[]],[1,1,['Queijo']],[9,1,[]]].map(row=>JSON.stringify(row)).sort();
  const matches = turn => JSON.stringify(turn?.cart.map(row=>JSON.stringify([row.productId,row.quantity,row.removes])).sort())===JSON.stringify(expected);
  return matches(split) && matches(corrected);
}

async function boundedBody(request) {
  if (!request.body) throw Error('invalid_body');
  const reader = request.body.getReader(); let bytes=0; const parts=[];
  try {
    while (true) {
      const {value,done}=await reader.read(); if(done) break;
      bytes+=value.byteLength; if(bytes>22000) throw Error('body_too_large');
      parts.push(value);
    }
  } finally { await reader.cancel().catch(()=>{}); }
  const all=new Uint8Array(bytes); let offset=0;
  for(const part of parts){all.set(part,offset);offset+=part.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if(url.pathname==='/api/ai/status' && request.method==='GET') return json({available:configured(env),binding:!!env.AI,authenticated:await authorized(request,env),protected:typeof env.GERENCIA_AI_TOKEN==='string' && env.GERENCIA_AI_TOKEN.length>=20,model:MODEL,limit:DAILY_LIMIT,version:'workers-ai-v1',revision:'delivery-cep-1',...(url.searchParams.get('check')==='cart'?{cartCheck:checkCartFlow()}:{}),...(url.searchParams.get('check')==='delivery'?{deliveryCheck:checkCartFlow(true)}:{})});
    if(url.pathname!=='/api/ai/chat' || request.method!=='POST') return json({error:'not_found'},404);
    if(request.headers.get('origin') && request.headers.get('origin')!==url.origin) return json({error:'origin_not_allowed'},403);
    if(!configured(env)) return json({error:'not_configured'},503);
    if(!await authorized(request,env)) return json({error:'unauthorized'},401);
    let data, menu, cart, context;
    try {
      data=await boundedBody(request);
      menu=validateCatalog(data.menu);
      cart=validateCart(data.cart,menu);
      context=interpret(data,menu,cart);
    } catch {return json({error:'invalid_request'},400);}
    try {
      const known=knownTurn(context);
      if(known)return json({...known,model:MODEL});
      const quota=env.AI_QUOTA.get(env.AI_QUOTA.idFromName('prensa-demo-global'));
      const permit=await quota.fetch('https://quota.internal/reserve',{method:'POST'});
      if(permit.status===429) return json({error:'daily_limit'},429);
      if(!permit.ok) throw Error('quota_unavailable');
      const inference=await env.AI.run(MODEL,{messages:context.messages,temperature:0.1, max_completion_tokens:1600,response_format:{type:'json_object'},chat_template_kwargs:{enable_thinking:false},store:false});
      const raw=inference?.choices?.[0]?.message?.content ?? inference?.response;
      if(!raw) throw Error('empty_model_response');
      let result;
      try {
        const decision=typeof raw==='string'?JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'')):raw;
        result=applyDecision(decision,context);
      } catch {
        // Never trust malformed JSON or unsupported menu options.
        return json({cart:context.cart,channel:context.channel,address:context.address,cep:context.cep,payment:context.payment,question:context.question||'general',checkout:context.checkout,intent:'clarify',focus:[],next:'clarify',changed:false,reply:'Não consegui identificar com segurança todos os detalhes. Pode confirmar o nome do item e as alterações que você quer?',model:MODEL});
      }
      return json({...result,reply:createReply(result,context),model:MODEL});
    } catch (error) {
      // Never log the conversation or credentials.
      console.warn('Gerencia AI request failed',error?.name || 'Error');
      return json({error:'ai_unavailable'},502);
    }
  }
};
