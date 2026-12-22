import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import worker,{AIQuota} from './worker.mjs';
import {AUDIO_MODEL,AUDIO_MAX_BYTES,accountUsage} from './audio.mjs';
globalThis.crypto??=webcrypto;
const token='audio-test-000000000000000000';
const request=(body=new Uint8Array([1,2,3]),headers={})=>new Request('https://gerencia.test/api/ai/audio',{
  method:'POST',headers:{authorization:'Bearer '+token,'content-type':'audio/ogg',...headers},body
});
function environment(result={text:'Dois Classic e uma coca',transcription_info:{duration:5}}){
  const calls=[];
  const env={GERENCIA_AI_TOKEN:token,AI:{run:async(...args)=>{calls.push(args);return result;}},
    AI_QUOTA:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})}};
  return {env,calls};
}
test('audio requires authentication and same origin before model inference',async()=>{
  const {env,calls}=environment();
  assert.equal((await worker.fetch(request(undefined,{authorization:''}),env)).status,401);
  assert.equal((await worker.fetch(request(undefined,{origin:'https://other.test'}),env)).status,403);
  assert.equal(calls.length,0);
});
test('audio validates stream size and type before spending inference',async()=>{
  const {env,calls}=environment();
  assert.equal((await worker.fetch(request('text',{'content-type':'text/plain'}),env)).status,415);
  assert.equal((await worker.fetch(request(new Uint8Array()),env)).status,400);
  assert.equal((await worker.fetch(request(new Uint8Array(AUDIO_MAX_BYTES+1)),env)).status,413);
  assert.equal(calls.length,0);
});
test('Whisper receives base64 and Portuguese settings, with no order side effects',async()=>{
  const {env,calls}=environment();
  const response=await worker.fetch(request(),env);
  assert.equal(response.status,200);
  assert.equal((await response.json()).text,'Dois Classic e uma coca');
  assert.equal(calls[0][0],AUDIO_MODEL);
  assert.deepEqual(calls[0][1],{audio:'AQID',language:'pt',task:'transcribe',vad_filter:true,condition_on_previous_text:false});
});
test('empty, uncertain and oversized-duration transcriptions require human handling',async()=>{
  for(const result of [{text:''},{text:'x'.repeat(801)},{text:'dois',segments:[{no_speech_prob:0.9}]},{text:'dois',segments:[{avg_logprob:-2}]},{text:'dois',transcription_info:{duration:121}}]){
    assert.equal((await worker.fetch(request(),environment(result).env)).status,422);
  }
  const {env}=environment();env.AI.run=async()=>{throw Error('offline');};
  assert.equal((await worker.fetch(request(),env)).status,502);
});
test('quota denial prevents inference and local audio throttling persists daily',async()=>{
  const {env,calls}=environment();env.AI_QUOTA.get=()=>({fetch:async()=>new Response(null,{status:429})});
  assert.equal((await worker.fetch(request(),env)).status,429);assert.equal(calls.length,0);
  const values=new Map(),storage={get:async key=>values.get(key),put:async(key,value)=>values.set(key,value)};
  const quota=new AIQuota({storage:{...storage,transaction:fn=>fn(storage)}},{});
  for(let i=0;i<100;i++)assert.equal((await quota.fetch(new Request('https://quota/audio-reserve'))).status,200);
  assert.equal((await quota.fetch(new Request('https://quota/audio-reserve'))).status,429);
  const meter=await(await quota.fetch(new Request('https://quota/usage'))).json();
  assert.equal(meter.accountNeurons,null);assert.equal(meter.audioRequests,100);
});
test('account analytics errors are unknown and 80 percent warning includes all models',async()=>{
  assert.equal(await accountUsage({}),null);
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async()=>Response.json({data:{viewer:{accounts:[{aiInferenceAdaptiveGroups:[{sum:{totalNeurons:8100}}]}]}}});
    const values=new Map(),storage={get:async key=>values.get(key),put:async(key,value)=>values.set(key,value)};
    const actor=new AIQuota({storage:{...storage,transaction:fn=>fn(storage)}},{CF_ACCOUNT_ID:'test-account',CF_ANALYTICS_TOKEN:'test-token'});
    const result=await(await actor.fetch(new Request('https://quota/usage'))).json();
    assert.equal(result.accountNeurons,8100);assert.equal(result.warning,true);assert.ok(result.alertAt);
    globalThis.fetch=async()=>Response.json({errors:[{message:'no permission'}]});
    const missing=await(await actor.fetch(new Request('https://quota/usage'))).json();
    assert.equal(missing.accountNeurons,null);assert.equal(missing.lastKnownNeurons,8100);
    assert.equal((await actor.fetch(new Request('https://quota/audio-reserve'))).status,503);
  }finally{globalThis.fetch=original;}
});
const ui=readFileSync(new URL('./audio-ui.js',import.meta.url),'utf8');
function voiceClient(fetch){
  const messages=[];let refreshes=0;
  const box=createContext({AbortController,AbortSignal,Blob,fetch,setInterval:()=>0,setTimeout,clearTimeout,
    aiToken:token,aiStatus:{authenticated:true,audio:{available:true}},aiBusy:false,aiEpoch:0,customer:'Cliente A',human:false,
    refreshChat:()=>refreshes++,esc:String,say:(...args)=>messages.push(args),chatSend:async()=>{},toggleHuman:()=>{},
  });
  runInContext(ui,box);
  return {box,messages,run:code=>runInContext(code,box)};
}
test('cancelled audio never modifies a different conversation',async()=>{
  let finish;
  const app=voiceClient(()=>new Promise(resolve=>{finish=resolve;}));
  app.run('chatSend=async text=>say("Cliente",text)');
  const pending=app.run('uploadVoice(new Blob(["voice"],{type:"audio/ogg"}))');
  app.run('cancelVoice();customer="Cliente B";aiEpoch++');
  finish(Response.json({text:'quero dois lanches'}));await pending;
  assert.equal(app.messages.length,0);assert.equal(app.run('voiceBusy()'),false);
});
test('transcription failure pauses AI and preserves the existing cart',async()=>{
  const app=voiceClient(async()=>Response.json({error:'unclear_audio'},{status:422}));
  app.run('basket=[{name:"Classic",quantity:2}];toggleHuman=()=>{human=true}');
  await app.run('uploadVoice(new Blob(["voice"],{type:"audio/ogg"}))');
  assert.equal(app.run('human'),true);assert.equal(app.run('basket[0].quantity'),2);
  assert.match(app.messages[0][1],/Peça ao cliente para repetir/);
});

test('daily paid-model allowance is separate from audio and meters only anonymous aggregates',async()=>{
  const values=new Map(),storage={get:async key=>values.get(key),put:async(key,value)=>values.set(key,structuredClone(value))};
  const actor=new AIQuota({storage:{...storage,transaction:fn=>fn(storage)}},{GERENCIA_CHAT_DAILY_LIMIT:'2'});
  const reserve=()=>actor.fetch(new Request('https://quota/chat-reserve',{method:'POST'}));
  assert.equal((await reserve()).status,200);
  assert.equal((await reserve()).status,200);
  assert.equal((await reserve()).status,429);
  assert.equal((await actor.fetch(new Request('https://quota/audio-reserve'))).status,200);
  for(const result of [{outcome:'success',elapsedMs:1200},{outcome:'failure',elapsedMs:1800}]){
    assert.equal((await actor.fetch(new Request('https://quota/chat-result',{method:'POST',body:JSON.stringify({...result,customer:'never stored'})}))).status,200);
  }
  const meter=await(await actor.fetch(new Request('https://quota/usage'))).json();
  assert.equal(meter.chatRequests,2);
  assert.equal(meter.audioRequests,1);
  assert.equal(meter.chatFailures,1);
  assert.equal(meter.chatAverageLatencyMs,1500);
  assert.equal(JSON.stringify([...values]).includes('never stored'),false);
});
test('shared account cap and unavailable analytics also protect text inference',async()=>{
  const original=globalThis.fetch;
  try{
    const values=new Map(),storage={get:async key=>values.get(key),put:async(key,value)=>values.set(key,value)};
    const actor=new AIQuota({storage:{...storage,transaction:fn=>fn(storage)}},{CF_ACCOUNT_ID:'test',CF_ANALYTICS_TOKEN:'test'});
    globalThis.fetch=async()=>Response.json({data:{viewer:{accounts:[{aiInferenceAdaptiveGroups:[{sum:{totalNeurons:9800}}]}]}}});
    assert.equal((await actor.fetch(new Request('https://quota/chat-reserve'))).status,429);
    globalThis.fetch=async()=>Response.json({errors:[{message:'offline'}]});
    await actor.fetch(new Request('https://quota/usage'));
    assert.equal((await actor.fetch(new Request('https://quota/chat-reserve'))).status,503);
  }finally{globalThis.fetch=original;}
});
