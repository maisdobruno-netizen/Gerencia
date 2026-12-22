export const AUDIO_MODEL='@cf/openai/whisper-large-v3-turbo';
export const AUDIO_MAX_BYTES=8*1024*1024;
export const AUDIO_MAX_SECONDS=120;
const audioTypes=new Set(['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/x-m4a']);
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});

async function readAudio(request){
  if(!request.body)throw Error('invalid_audio');
  const reader=request.body.getReader();
  let size=0;const parts=[];
  try{
    while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>AUDIO_MAX_BYTES)throw Error('audio_too_large');parts.push(value);}
  }finally{await reader.cancel().catch(()=>{});}
  if(!size)throw Error('invalid_audio');
  const bytes=new Uint8Array(size);let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  let binary='';
  for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return btoa(binary);
}

export async function transcribeAudio(request,env,quota){
  const type=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!audioTypes.has(type))return reply({error:'unsupported_audio'},415);
  let audio;
  try{audio=await readAudio(request);}catch(error){return reply({error:error.message},error.message==='audio_too_large'?413:400);}
  let reservation;
  try{reservation=await quota.fetch('https://quota.internal/audio-reserve',{method:'POST'});}catch{return reply({error:'quota_unavailable'},503);}
  if(!reservation.ok)return reply({error:reservation.status===503?'quota_unavailable':'audio_daily_limit'},reservation.status===503?503:429);
  try{
    const result=await env.AI.run(AUDIO_MODEL,{audio,language:'pt',task:'transcribe',vad_filter:true,condition_on_previous_text:false});
    const text=typeof result?.text==='string'?result.text.trim():'';
    if(result?.transcription_info?.duration>AUDIO_MAX_SECONDS)return reply({error:'audio_too_long'},422);
    if(!text||text.length>800)return reply({error:'unclear_audio'},422);
    const segments=Array.isArray(result.segments)?result.segments:[];
    if(segments.some(segment=>segment.no_speech_prob>0.6||segment.avg_logprob < -1))return reply({error:'unclear_audio'},422);
    return reply({text,model:AUDIO_MODEL});
  }catch{return reply({error:'audio_unavailable'},502);}
}

// Account-wide analytics may be delayed. Missing data is never reported as zero.
export async function accountUsage(env,now=Date.now()){
  if(!env.CF_ACCOUNT_ID||!env.CF_ANALYTICS_TOKEN)return null;
  const response=await fetch('https://api.cloudflare.com/client/v4/graphql',{
    method:'POST',headers:{authorization:'Bearer '+env.CF_ANALYTICS_TOKEN,'content-type':'application/json'},
    signal:AbortSignal.timeout(8000),body:JSON.stringify({
      query:'query($account: String!, $day: Date!) { viewer { accounts(filter: {accountTag: $account}) { aiInferenceAdaptiveGroups(limit: 1, filter: {date: $day}) { sum { totalNeurons } } } } }',
      variables:{account:env.CF_ACCOUNT_ID,day:new Date(now).toISOString().slice(0,10)}
    })
  });
  const data=await response.json();
  const groups=data?.data?.viewer?.accounts?.[0]?.aiInferenceAdaptiveGroups;
  if(!response.ok||data.errors?.length||!Array.isArray(groups))throw Error('usage_unavailable');
  if(groups.some(group=>typeof group.sum?.totalNeurons!=='number'))throw Error('usage_unavailable');
  const total=groups.reduce((sum,group)=>sum+group.sum.totalNeurons,0);
  if(!Number.isFinite(total)||total<0)throw Error('usage_unavailable');
  return total;
}

export async function audioQuotaFetch(actor,request){
  const path=new URL(request.url).pathname;
  const now=Date.now(),day=new Date(now).toISOString().slice(0,10);
  const chatLimit=Number(actor.env.GERENCIA_CHAT_DAILY_LIMIT||500);
  const limit=Number.isSafeInteger(chatLimit)&&chatLimit>=1&&chatLimit<=10000?chatLimit:500;
  // Record aggregate outcomes only; never retain prompt, customer, or transcript.
  if(path==='/chat-result'){
    let data;try{data=await request.json();}catch{return reply({error:'invalid_result'},400);}
    if(!['success','clarify','human','failure'].includes(data.outcome)||!Number.isFinite(data.elapsedMs)||data.elapsedMs<0)return reply({error:'invalid_result'},400);
    return actor.ctx.storage.transaction(async storage=>{
      const meter=await storage.get('chat-meter');
      if(meter?.day===day){
        meter[data.outcome]=(meter[data.outcome]||0)+1;
        meter.latencyMs=(meter.latencyMs||0)+Math.min(120000,Math.round(data.elapsedMs));
        await storage.put('chat-meter',meter);
      }
      return reply({ok:true});
    });
  }
  let usage;
  try{
    // Reserve calls share a short-lived analytics snapshot; explicit status reads refresh it.
    if(path.endsWith('-reserve')&&actor.usageSnapshot?.day===day&&now-actor.usageSnapshot.at<60000)usage=actor.usageSnapshot.value;
    else {usage=await accountUsage(actor.env,now);actor.usageSnapshot={day,at:now,value:usage};}
  }catch{usage=null;actor.usageSnapshot={day,at:now,value:null};}
  return actor.ctx.storage.transaction(async storage=>{
    let meter=await storage.get('audio-meter');
    if(meter?.day!==day)meter={day,requests:0,alertAt:null};
    if(usage!==null){meter.accountNeurons=usage;meter.checkedAt=now;if(usage>=8000&&!meter.alertAt)meter.alertAt=now;}
    let chat=await storage.get('chat-meter');
    if(chat?.day!==day)chat={day,requests:0,success:0,clarify:0,human:0,failure:0,latencyMs:0};
    const accountKnown=usage!==null;
    const accountConfigured=Boolean(actor.env.CF_ACCOUNT_ID&&actor.env.CF_ANALYTICS_TOKEN);
    if(path==='/audio-reserve'){
      if(accountConfigured&&!accountKnown)return reply({error:'quota_unavailable'},503);
      if(meter.requests>=100||usage>=9800)return reply({error:'audio_daily_limit'},429);
      meter.requests++;
    }
    if(path==='/chat-reserve'){
      if(accountConfigured&&!accountKnown)return reply({error:'quota_unavailable'},503);
      if(chat.requests>=limit||usage>=9800)return reply({error:'daily_limit'},429);
      chat.requests++;
      await storage.put('chat-meter',chat);
    }
    await storage.put('audio-meter',meter);
    return reply({day,scope:'account',accountConfigured,accountNeurons:accountKnown?usage:null,lastKnownNeurons:meter.accountNeurons??null,
      checkedAt:accountKnown?now:meter.checkedAt??null,freeAllowance:10000,warning:accountKnown&&usage>=8000,alertAt:meter.alertAt,
      audioRequests:meter.requests,audioRequestLimit:100,
      chatRequests:chat.requests,chatRequestLimit:limit,chatSuccess:chat.success,chatClarify:chat.clarify,chatHuman:chat.human,chatFailures:chat.failure,
      chatAverageLatencyMs:(chat.success+chat.clarify+chat.human+chat.failure)?Math.round(chat.latencyMs/(chat.success+chat.clarify+chat.human+chat.failure)):null});
  });
}
