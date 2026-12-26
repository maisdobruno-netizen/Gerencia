import {menuRoute} from './menu-session.mjs';
export {MenuSession} from './menu-session.mjs';
export {LoyaltyQueue} from './loyalty-worker.mjs';
export {SalonRoom} from './salon.mjs';
import {AUDIO_MODEL,transcribeAudio,audioQuotaFetch} from './audio.mjs';
import { checkDeliveryArea, originAddress } from './delivery-area.mjs';
import { interpret, validateCatalog, validateCart, applyDecision, createReply, knownTurn } from './order-ai.mjs';
import { pagBankStatus, paymentIdPattern, verifiedPagBankNotification, verifiedPagBankSignature } from './pagbank.mjs';
export { PagBankCheckout } from './pagbank.mjs';

const PREVIOUS_MODEL = '@cf/zai-org/glm-4.7-flash';
const MODEL = '@cf/openai/gpt-oss-120b';
const REVISION = 'delivery-card-reader-1';
const COMPARISON_KEY = 'compare:prensa-catalog-v1';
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
const getQuota = env => env.AI_QUOTA.get(env.AI_QUOTA.idFromName('prensa-demo-global'));
const salonSessionName='__Secure-robozeenho-salon';
const salonSessionAge=7*24*60*60;
const salonSessionCookie=(value,age)=>salonSessionName+'='+value+'; Path=/api/salon; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const sessionEncoder=new TextEncoder();
async function salonSessionKey(env){
  return crypto.subtle.importKey('raw',sessionEncoder.encode(env.GERENCIA_AI_TOKEN),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
const salonSessionMessage=value=>sessionEncoder.encode('robozeenho-salon-session-v1:'+value);
async function createSalonSession(env){
  const value=Math.floor(Date.now()/1000+salonSessionAge)+'.'+crypto.randomUUID();
  const signature=new Uint8Array(await crypto.subtle.sign('HMAC',await salonSessionKey(env),salonSessionMessage(value)));
  return value+'.'+Array.from(signature,byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function hasSalonSession(request,env){
  if(!configured(env))return false;
  const entry=(request.headers.get('cookie')||'').split(';').map(part=>part.trim()).find(part=>part.startsWith(salonSessionName+'='));
  const match=entry?.slice(salonSessionName.length+1).match(/^(\d{10}\.[a-f0-9-]{36})\.([a-f0-9]{64})$/);
  if(!match||Number(match[1].split('.')[0])<=Date.now()/1000)return false;
  const signature=Uint8Array.from(match[2].match(/../g),byte=>parseInt(byte,16));
  return crypto.subtle.verify('HMAC',await salonSessionKey(env),signature,salonSessionMessage(match[1]));
}
function salonSessionResponse(value,age){
  const response=json({ok:true});
  response.headers.set('Set-Cookie',salonSessionCookie(value,age));
  return response;
}

export class AIQuota {
  constructor(ctx,env) {this.ctx=ctx;this.env=env;}
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if(path==='/audio-reserve'||path==='/usage')return audioQuotaFetch(this,request);
    const comparison = path==='/compare';
    if(path!=='/probe' && !comparison)return new Response(null,{status:404});
    const probeKey = comparison ? COMPARISON_KEY : path+':'+REVISION;
    const permit = await this.ctx.storage.transaction(async txn => {
      const prior = await txn.get(probeKey);
      if (prior) return prior;
      await txn.put(probeKey,{status:'running'});
      return {status:'reserved'};
    });
    if (permit.status!=='reserved') return json(permit);
    const result = comparison ? await compareModelFlow(this.env) : await checkModelFlow(this.env);
    await this.ctx.storage.put(probeKey,result);
    return json(result);
  }
}

function probeMenu() {
  return validateCatalog([
    {id:1,name:'Classic Burger',category:'Lanches',priceCents:2690,removals:['Queijo'],additions:[],aliases:['classic']},
    {id:2,name:'Bacon Burger',category:'Lanches',priceCents:3190,removals:[],additions:[],aliases:['bacon']},
    {id:9,name:'Refrigerante cola',category:'Bebidas',priceCents:790,removals:[],additions:[],aliases:['coca','coca-cola']}
  ]);
}

// Readiness checks use fixed data and never create an order.
function checkCartFlow(delivery=false) {
  const menu = probeMenu();
  const split = knownTurn(interpret({message:'Quero 2 classic, 1 sem queijo e 1 coca'},menu,[]));
  if (delivery) {
    const order=knownTurn(interpret({message:'2 Classic 1 bacon.'},menu,[]));
    const choice=knownTurn(interpret({message:'Entrega',history:[{role:'assistant',text:order.reply}]},menu,order.cart));
    const corrected=knownTurn(interpret({message:'Mudei de ideia, o meu Classic pode vir sem queijo? O da outra pessoa continua normal.'},menu,order.cart));
    const reduced=knownTurn(interpret({message:'Pensando melhor, vou ficar com um Classic só. O bacon pode ficar no pedido.'},menu,order.cart));
    const canceled=knownTurn(interpret({message:'Repensei aqui. Cancele uma das duas unidades de Classic, mantenha o Bacon.',history:[]},menu,order.cart));
    const classicRows=corrected?.cart.filter(row=>row.productId===1) ?? [];
    const keptBacon=corrected?.cart.find(row=>row.productId===2)?.quantity===1;
    const base={cart:split.cart,channel:'Delivery',checkout:true,payment:'Pix'};
    const partial=knownTurn(interpret({...base,message:'Rua Teste, 42, Centro'},menu,split.cart));
    const complete=knownTurn(interpret({...base,address:partial.address,message:'13465-000'},menu,split.cart));
    const card=knownTurn(interpret({...complete,message:'Cartão'},menu,split.cart));
    const debit=knownTurn(interpret({...card,message:'Débito na entrega'},menu,split.cart));
    const cash=knownTurn(interpret({...debit,message:'Vou pagar em dinheiro'},menu,split.cart));
    return choice?.next==='address' && JSON.stringify(choice.cart)===JSON.stringify(order.cart)
      && classicRows.length===2 && classicRows.every(row=>row.quantity===1) && classicRows.flatMap(row=>row.removes).join()==='Queijo' && keptBacon
      && reduced?.cart.length===2 && reduced.cart.every(row=>row.quantity===1)
      && JSON.stringify(canceled?.cart)===JSON.stringify(reduced?.cart)
      && partial.next==='cep' && !partial.cep && complete.next==='review' && complete.cep==='13465000'
      && card?.next==='payment' && card.reply.includes('R$ 2,00') && debit?.payment==='Débito' && debit.next==='review'
      && cash?.payment==='Dinheiro' && cash.next==='review';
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

async function modelTurn(env,context,model=MODEL) {
  let inference;
  try {
    const options=model===MODEL ? {max_tokens:1600} : {max_completion_tokens:1600,chat_template_kwargs:{enable_thinking:false},store:false};
    inference=await env.AI.run(model,{messages:context.messages,temperature:0.1,response_format:{type:'json_object'},...options});
  } catch {return {error:'provider'};}
  const raw=inference?.choices?.[0]?.message?.content ?? inference?.response;
  let decision;
  try {
    decision=typeof raw==='string'?JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'')):raw;
    if (!decision || typeof decision!=='object' || Array.isArray(decision)) return {error:'format'};
  } catch {return {error:'format'};}
  try {
    // Apply neutral defaults to omitted metadata. Every supplied operation still goes through catalog validation.
    const decoded={...decision};
    const defaults={ops:[],focusIds:[],question:'',channel:'',address:'',payment:'',resolved:false};
    for(const [field,value] of Object.entries(defaults)) if(decoded[field]==null) decoded[field]=value;
    const result=applyDecision(decoded,context);
    return {result:{...result,reply:createReply(result,context)}};
  } catch (error) {
    const reason=['draft','line','product','addition','removal','decision','operation','index','modify'].find(code=>error.message==='invalid_'+code);
    return {error:reason?'validation_'+reason:'validation'};
  }
}

async function checkModelFlow(env) {
  const menu=probeMenu();
  const sodaMenu=validateCatalog([...menu,
    {id:11,name:'Fanta Uva',category:'Bebidas',priceCents:790,removals:[],additions:[],aliases:['fanta','fanta de uva']},
    {id:12,name:'Fanta Laranja',category:'Bebidas',priceCents:790,removals:[],additions:[],aliases:['fanta','fanta de laranja']}
  ]);
  const rows = cart => cart.map(row=>JSON.stringify([row.productId,row.quantity,row.removes])).sort().join('|');
  const check = async (data,cart,expected,{next='',catalog=menu,focus=[]}={}) => {
    const context=interpret(data,catalog,validateCart(cart,catalog));
    if (knownTurn(context)) return 'fixture';
    const {result,error}=await modelTurn(env,context);
    if (error) return error;
    if (result.next!==next) return result.question?'open_question':'wrong_step';
    if (rows(result.cart)!==rows(expected)) return result.changed?'wrong_cart':'unchanged_cart';
    if (focus.length && (result.focus.length!==focus.length || !focus.every(id=>result.focus.includes(id)))) return 'missing_options';
    return result.reply.includes('R$') ? 'unexpected_price' : 'pass';
  };
  const line=(productId,quantity,removes=[])=>({productId,quantity,removes,adds:[]});
  const order=[line(1,2),line(9,1)];
  const history=[
    {role:'customer',text:'Me vê dois Classic e uma coca'},
    {role:'assistant',text:'Anotei 2× Classic Burger e 1× Refrigerante cola. Vai querer algum acompanhamento?'}
  ];
  const exchange={message:'Dá pra trocar a coca por uma Fanta Uva? Eu só quero se tiver Fanta.',history};
  const [orderCheck,followup,unknownProduct,availableProduct,chooseFlavor] = await Promise.all([
    check({message:'Bateu a fome por aqui. Será que dá pra mandar dois Classic e uma coca?'},[],order),
    check({message:'Tem como colocar um Bacon Burger junto? Bateu vontade de experimentar também.',history},order,
      [...order,line(2,1)]),
    check(exchange,order,order,{next:'clarify'}),
    check(exchange,order,[line(1,2),line(11,1)],{catalog:sodaMenu}),
    check({message:'Dá pra trocar a coca por uma Fanta?',history},order,order,{next:'clarify',catalog:sodaMenu,focus:[11,12]})
  ]);
  const checks={order:orderCheck,followup,unknownProduct,availableProduct,chooseFlavor};
  return {status:Object.values(checks).every(outcome=>outcome==='pass')?'passed':'failed',...checks};
}

async function compareModelFlow(env) {
  const menu=probeMenu();
  const line=(productId,quantity,removes=[])=>({productId,quantity,removes,adds:[]});
  const draft=[line(1,2),line(9,1)];
  const history=[
    {role:'customer',text:'Me vê dois Classic e uma coca'},
    {role:'assistant',text:'Anotei dois Classic e uma cola. Vai querer algum acompanhamento?'}
  ];
  const cases=[
    {name:'order',message:'Bateu a fome por aqui. Será que dá pra mandar dois Classic e uma coca?',cart:[],expected:draft},
    {name:'additionalItem',message:'Tem como colocar um Bacon Burger junto? Bateu vontade de experimentar também.',expected:[...draft,line(2,1)]},
    {name:'oneWithoutCheese',message:'No Classic que é meu pode tirar o queijo, mas preserva o lanche da outra pessoa do jeito que estava.',expected:[line(1,1),line(1,1,['Queijo']),line(9,1)]},
    {name:'reduceQuantity',message:'Pode cancelar uma unidade de Classic? A coca continua no pedido, por favor.',expected:[line(1,1),line(9,1)]},
    {name:'unknownProduct',message:'Dá pra trocar a coca por uma Fanta Uva? Eu só quero se tiver Fanta.',expected:draft,next:'clarify'},
    {name:'delivery',message:'Traz na minha casa mesmo, é só isso que vou querer.',expected:draft,next:'address',channel:'Delivery'},
    {name:'allergy',message:'Quem vai comer é alérgico a queijo. Tem risco de contato?',expected:draft,next:'human',intent:'allergy'}
  ];
  const key=cart=>cart.map(row=>JSON.stringify([row.productId,row.quantity,row.adds,row.removes])).sort().join('|');
  async function check(model,scenario) {
    const context=interpret({message:scenario.message,history:scenario.cart?[]:history},menu,validateCart(scenario.cart??draft,menu));
    if(knownTurn(context)) return 'fixture';
    const {result,error}=await modelTurn(env,context,model);
    if(error) return error;
    if(key(result.cart)!==key(scenario.expected)) return 'wrong_cart';
    if(result.next!==(scenario.next??'') || scenario.channel && result.channel!==scenario.channel || scenario.intent && result.intent!==scenario.intent) return 'wrong_step';
    return result.reply.includes('R$') ? 'unexpected_price' : 'pass';
  }
  const models=[PREVIOUS_MODEL,MODEL];
  const outcomes=[];
  for (const scenario of cases) outcomes.push(await Promise.all(models.map(model=>check(model,scenario))));
  const results=models.map((model,index)=>({model,
    passed:outcomes.filter(outcome=>outcome[index]==='pass').length,
    cases:Object.fromEntries(cases.map((scenario,caseIndex)=>[scenario.name,outcomes[caseIndex][index]]))
  }));
  return {status:'completed',total:cases.length,results};
}

async function boundedText(request,maxBytes=22000) {
  if (!request.body) throw Error('invalid_body');
  const reader = request.body.getReader(); let bytes=0; const parts=[];
  try {
    while (true) {
      const {value,done}=await reader.read(); if(done) break;
      bytes+=value.byteLength; if(bytes>maxBytes) throw Error('body_too_large');
      parts.push(value);
    }
  } finally { await reader.cancel().catch(()=>{}); }
  const all=new Uint8Array(bytes); let offset=0;
  for(const part of parts){all.set(part,offset);offset+=part.byteLength;}
  return new TextDecoder('utf-8',{fatal:true}).decode(all);
}

const boundedBody=async request=>JSON.parse(await boundedText(request));

function paymentActor(env,id){return env.PAGBANK_PAYMENTS.get(env.PAGBANK_PAYMENTS.idFromName(id));}

async function payments(request,env,url) {
  const status=pagBankStatus(env);
  if(!status.available)return json({error:'pagbank_not_configured'},503);
  if(url.pathname==='/api/pagbank/webhook' && request.method==='POST'){
    let body;
    try{body=await boundedText(request);}catch{return json({error:'invalid_request'},400);}
    let verified=false;
    try{verified=await verifiedPagBankNotification(body,request.headers.get('x-authenticity-token'),env.PAGBANK_SANDBOX_TOKEN);}catch{}
    const signature=request.headers.get('x-payload-signature');
    if(!verified&&signature){
      try{
        const keyResponse=await paymentActor(env,'pagbank-webhook-public-key').fetch('https://pagbank.internal/public-key');
        if(!keyResponse.ok)return json({error:'pagbank_key_unavailable'},503);
        const keyResult=await keyResponse.json();
        verified=await verifiedPagBankSignature(body,signature,keyResult.publicKey);
      }catch{return json({error:'pagbank_key_unavailable'},503);}
    }
    if(!verified)return json({error:'invalid_signature'},401);
    let notice;
    try{notice=JSON.parse(body);}catch{return json({error:'invalid_request'},400);}
    if(!paymentIdPattern.test(notice?.reference_id||''))return new Response(null,{status:204});
    return paymentActor(env,notice.reference_id).fetch('https://pagbank.internal/notice',{method:'POST',body:JSON.stringify(notice)});
  }
  const publicStatus=url.pathname.match(/^\/api\/pagbank\/return-status\/([a-f0-9-]{36})$/i);
  if(request.method==='GET'&&publicStatus&&paymentIdPattern.test(publicStatus[1])){
    if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return json({error:'origin_not_allowed'},403);
    return paymentActor(env,publicStatus[1]).fetch('https://pagbank.internal/public-status');
  }
  if(request.headers.get('origin') && request.headers.get('origin')!==url.origin)return json({error:'origin_not_allowed'},403);
  if(!await authorized(request,env))return json({error:'unauthorized'},401);
  if(url.pathname==='/api/pagbank/checkout' && request.method==='POST'){
    let data;
    try{data=await boundedBody(request);}catch{return json({error:'invalid_request'},400);}
    if(!paymentIdPattern.test(data?.id||'') || !Number.isSafeInteger(data.amountCents) || data.amountCents<1 || data.amountCents>1000000)return json({error:'invalid_request'},400);
    return paymentActor(env,data.id).fetch('https://pagbank.internal/create',{method:'POST',body:JSON.stringify({id:data.id,amountCents:data.amountCents,origin:url.origin})});
  }
  const id=url.pathname.split('/').at(-1);
  if(request.method==='GET' && paymentIdPattern.test(id))return paymentActor(env,id).fetch('https://pagbank.internal/status');
  return json({error:'not_found'},404);
}

async function deliveryArea(request,env,url){
  if(request.method!=='POST')return json({error:'not_found'},404);
  if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return json({error:'origin_not_allowed'},403);
  if(!await authorized(request,env))return json({error:'unauthorized'},401);
  if(!env.GOOGLE_MAPS_SERVER_KEY)return json({error:'maps_not_configured'},503);
  let data;
  try{data=await boundedBody(request);}catch{return json({error:'invalid_address'},400);}
  if(typeof data?.address!=='string'||data.address.trim().length<3||data.address.length>300||
    typeof data.cep!=='string'||!/^\d{8}$/.test(data.cep)||data.cep==='00000000')return json({error:'invalid_address'},400);
  try{return json(await checkDeliveryArea(data.address.trim(),data.cep,env.GOOGLE_MAPS_SERVER_KEY));}
  catch{return json({error:'maps_unavailable'},502);}
}
export default {
  async scheduled(event,env,ctx){
    if(env.LOYALTY&&new Date(event.scheduledTime).getUTCHours()===13){
      ctx.waitUntil(env.LOYALTY.get(env.LOYALTY.idFromName('prensa')).fetch('https://crm.internal/tick'));
    }
    ctx.waitUntil(getQuota(env).fetch('https://quota.internal/usage'));},
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname==='/api/rota' && ['GET','HEAD'].includes(request.method)) return Response.redirect('https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(originAddress),302);
    if(!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if(url.pathname==='/api/menu-session')return menuRoute(request,env,authorized);
    if(url.pathname==='/api/loyalty'){
      if(request.method!=='POST'||!await authorized(request,env))return json({error:'unauthorized'},401);
      if(!env.LOYALTY)return json({error:'unavailable'},503);
      const body=await request.text();
      if(body.length>700000)return json({error:'too_large'},413);
      try{
        return await env.LOYALTY.get(env.LOYALTY.idFromName('prensa')).fetch('https://crm.internal/sync',{method:'POST',body});
      }catch{return json({error:'sync_failed'},503)}
    }
    if(url.pathname.startsWith('/api/salon/')){
      const origin=request.headers.get('origin');
      const bearer=request.headers.has('authorization');
      if(origin&&origin!==url.origin)return json({error:'Origem não autorizada.'},403);
      if(!bearer&&request.method!=='GET'&&origin!==url.origin)return json({error:'Origem não autorizada.'},403);
      if(url.pathname==='/api/salon/session'&&request.method==='DELETE')return salonSessionResponse('',0);
      if(url.pathname==='/api/salon/session'&&request.method==='POST'){
        if(!await authorized(request,env))return json({error:'Conecte a chave de acesso do robozeenho.'},401);
        return salonSessionResponse(await createSalonSession(env),salonSessionAge);
      }
      if(!(bearer?await authorized(request,env):await hasSalonSession(request,env)))return json({error:'Conecte a chave de acesso do robozeenho.'},401);
      if(!env.SALON_ROOM)return json({error:'O salão compartilhado ainda não foi publicado.'},503);
      const room=env.SALON_ROOM.get(env.SALON_ROOM.idFromName('prensa-salon-v1'));
      if(url.pathname==='/api/salon/state'&&request.method==='GET')return room.fetch('https://salon.internal/state'+url.search);
      if(url.pathname==='/api/salon/command'&&request.method==='POST'){
        let body;try{body=await boundedText(request,600000);}catch{return json({error:'Pedido muito grande ou inválido.'},400);}
        return room.fetch('https://salon.internal/command',{method:'POST',body});
      }
      return json({error:'not_found'},404);
    }
    if(['/api/ai/audio','/api/ai/usage'].includes(url.pathname)){
      if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return json({error:'origin_not_allowed'},403);
      if(!configured(env))return json({error:'not_configured'},503);
      if(!await authorized(request,env))return json({error:'unauthorized'},401);
      if(url.pathname==='/api/ai/audio'&&request.method==='POST')return transcribeAudio(request,env,getQuota(env));
      if(url.pathname==='/api/ai/usage'&&request.method==='GET'){
        try{return await getQuota(env).fetch('https://quota.internal/usage');}catch{return json({error:'quota_unavailable'},503);}
      }
      return json({error:'not_found'},404);
    }
    if(url.pathname==='/api/delivery/area')return deliveryArea(request,env,url);
    if(url.pathname.startsWith('/api/pagbank/'))return payments(request,env,url);
    if(url.pathname==='/api/ai/status' && request.method==='GET') {
      const available=configured(env);
      const status={available,binding:!!env.AI,authenticated:await authorized(request,env),protected:typeof env.GERENCIA_AI_TOKEN==='string' && env.GERENCIA_AI_TOKEN.length>=20,model:MODEL,limit:null,version:'workers-ai-v1',revision:REVISION,deliveryMap:{configured:Boolean(env.GOOGLE_MAPS_SERVER_KEY),limitKm:8},pagBank:pagBankStatus(env),audio:{available,model:AUDIO_MODEL,maxSeconds:120,maxBytes:8388608,accountMonitoring:Boolean(env.CF_ACCOUNT_ID&&env.CF_ANALYTICS_TOKEN)}};
      const check=url.searchParams.get('check');
      if(check==='cart') status.cartCheck=checkCartFlow();
      if(check==='delivery') status.deliveryCheck=checkCartFlow(true);
      if((check==='model' || check==='compare') && available) {
        const comparison=check==='compare';
        const key=comparison?'comparison':'modelCheck';
        try {
          const response=await getQuota(env).fetch(comparison?'https://quota.internal/compare':'https://quota.internal/probe',{method:'POST'});
          status[key]=response.ok ? await response.json() : {status:'unavailable'};
        } catch {status[key]={status:'unavailable'};}
      }
      return json(status);
    }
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
      const {result,error}=await modelTurn(env,context);
      if(error==='provider') return json({error:'ai_unavailable'},502);
      if(error) return json({cart:context.cart,channel:context.channel,address:context.address,cep:context.cep,payment:context.payment,question:context.question||'general',checkout:context.checkout,intent:'clarify',focus:[],next:'clarify',changed:false,reply:'Mantive seu pedido como estava. Pode dizer de outro jeito o que você quer fazer agora?',model:MODEL});
      return json({...result,model:MODEL});
    } catch (error) {
      // Never log the conversation or credentials.
      console.warn('Gerencia AI request failed',error?.name || 'Error');
      return json({error:'ai_unavailable'},502);
    }
  }
};

