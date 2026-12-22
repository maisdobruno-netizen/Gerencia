let voicePhase='idle',voiceRecorder=null,voiceStream=null,voiceTimer=null,voiceController=null,voiceGeneration=0,voiceNote='';
let voiceUsage=null,voiceUsageAt=0;
function voiceBusy(){return voicePhase!=='idle';}
function audioCompose(){
  const connected=Boolean(aiToken&&aiStatus?.authenticated&&aiStatus?.audio?.available);
  const recording=voicePhase==='recording';
  const busy=voiceBusy();
  const disabled=aiBusy||!connected||busy;
  return '<div class="voice-controls" role="group" aria-label="Áudio do cliente">'+
    (recording?'<button type="button" onclick="stopVoice()">Parar e enviar áudio</button>':'<button type="button" onclick="startVoice()" '+(disabled?'disabled':'')+'>Gravar áudio</button>')+
    '<label>Enviar áudio<input type="file" accept="audio/*" '+(disabled?'disabled':'')+' onchange="uploadVoice(this.files[0]);this.value=\'\'"></label>'+
    (busy?'<button type="button" onclick="cancelVoice();refreshChat()">Cancelar áudio</button>':'')+
    '<small role="status">'+esc(voicePhase==='transcribing'?'Transcrevendo áudio…':voicePhase==='permission'?'Aguardando microfone…':recording?'Gravando · limite de 2 minutos':voiceNote||'Áudio do cliente · até 2 minutos e 8 MB')+'</small>'+voiceUsageLabel()+'</div>';
}
function releaseVoice(){
  clearTimeout(voiceTimer);voiceTimer=null;
  voiceStream?.getTracks().forEach(track=>track.stop());voiceStream=null;voiceRecorder=null;
}
function cancelVoice(){
  voiceGeneration++;
  voiceController?.abort();voiceController=null;
  const recorder=voiceRecorder;
  if(recorder&&recorder.state!=='inactive'){recorder.onstop=null;recorder.stop();}
  releaseVoice();voicePhase='idle';voiceNote='Áudio cancelado.';
}
function voiceFailure(message){
  cancelVoice();voiceNote=message;
  if(typeof markHumanHandoff==='function')markHumanHandoff('Áudio não compreendido');else if(!human)toggleHuman();
  say('Sistema',message+' Atendimento encaminhado à equipe. O pedido foi preservado.');
  refreshChat();
}
async function startVoice(){
  if(voiceBusy()||aiBusy||!aiToken||!aiStatus?.audio?.available)return;
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
    voiceNote='Gravação indisponível neste navegador. Use Enviar áudio.';refreshChat();return;
  }
  const generation=++voiceGeneration;
  voicePhase='permission';voiceNote='';refreshChat();
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(generation!==voiceGeneration){stream.getTracks().forEach(track=>track.stop());return;}
    voiceStream=stream;
    const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(type=>MediaRecorder.isTypeSupported(type));
    const recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
    voiceRecorder=recorder;const chunks=[];let bytes=0;
    recorder.ondataavailable=event=>{
      if(generation!==voiceGeneration)return;
      if(event.data.size){chunks.push(event.data);bytes+=event.data.size;}
      if(bytes>8388608)voiceFailure('O áudio ultrapassou 8 MB.');
    };
    recorder.onerror=()=>{if(generation===voiceGeneration)voiceFailure('Não consegui gravar o áudio.');};
    recorder.onstop=()=>{
      if(generation!==voiceGeneration)return;
      const audio=new Blob(chunks,{type:recorder.mimeType||mime||'audio/webm'});
      releaseVoice();voicePhase='idle';uploadVoice(audio);
    };
    recorder.start(1000);voicePhase='recording';
    voiceTimer=setTimeout(stopVoice,120000);refreshChat();
  }catch{
    if(generation!==voiceGeneration)return;
    releaseVoice();voicePhase='idle';voiceNote='Microfone não liberado. Use Enviar áudio ou permita o acesso ao microfone.';refreshChat();
  }
}
function stopVoice(){
  if(voiceRecorder?.state==='recording'){voicePhase='transcribing';voiceRecorder.stop();refreshChat();}
}
async function uploadVoice(file){
  if(!file||voiceBusy()||aiBusy||!aiToken||!aiStatus?.audio?.available)return;
  if(!file.size||file.size>8388608){voiceNote='Envie um áudio de até 8 MB.';refreshChat();return;}
  const generation=++voiceGeneration,epoch=aiEpoch,recipient=customer;
  voicePhase='transcribing';voiceNote='';refreshChat();
  const controller=new AbortController();voiceController=controller;
  const timer=setTimeout(()=>controller.abort(),60000);
  try{
    const response=await fetch('/api/ai/audio',{method:'POST',headers:{'content-type':file.type||'application/octet-stream',Authorization:'Bearer '+aiToken},body:file,signal:controller.signal});
    const result=await response.json();
    if(generation!==voiceGeneration||epoch!==aiEpoch||recipient!==customer)return;
    if(!response.ok){
      if(response.status===401){aiToken='';if(aiStatus)aiStatus.authenticated=false;}
      throw Error(({audio_daily_limit:'O limite de áudio foi atingido ou a cota está indisponível.',unclear_audio:'Não entendi o áudio com segurança. Peça ao cliente para repetir ou escrever.',audio_too_long:'O áudio ultrapassa 2 minutos.',unsupported_audio:'Formato de áudio não aceito. Use OGG, WebM, MP4, MP3 ou WAV.'})[result.error]||'Não consegui transcrever o áudio agora.');
    }
    if(typeof result.text!=='string'||!result.text.trim())throw Error('O áudio não tem fala reconhecível.');
    voicePhase='idle';voiceNote='Áudio transcrito.';
    // Reuse the validated text flow. Audio alone never confirms an order.
    await chatSend(result.text,'audio');
    if(generation===voiceGeneration)refreshVoiceUsage();
  }catch(error){
    if(generation===voiceGeneration&&epoch===aiEpoch&&recipient===customer)voiceFailure(error.name==='AbortError'?'A transcrição demorou demais.':error.message);
  }finally{
    clearTimeout(timer);
    if(generation===voiceGeneration){voiceController=null;voicePhase='idle';refreshChat();}
  }
}
async function refreshVoiceUsage(){
  if(!aiToken||Date.now()-voiceUsageAt<60000)return;
  voiceUsageAt=Date.now();const token=aiToken;
  try{
    const response=await fetch('/api/ai/usage',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
    if(token!==aiToken)return;
    voiceUsage=response.ok?await response.json():null;
  }catch{voiceUsage=null;}
  refreshChat();
}
function voiceUsageLabel(){
  const usage=!voiceUsage||voiceUsage.accountNeurons===null
    ? 'Cota compartilhada: leitura indisponível. Consumo da conta não confirmado.'
    : (voiceUsage.warning?'Atenção: ':'')+Math.round(voiceUsage.accountNeurons/100)+'% da franquia diária compartilhada de IA. A leitura pode ter atraso.';
  const metrics=Number.isInteger(voiceUsage?.chatRequests)?'<small>Modelo hoje: '+voiceUsage.chatRequests+'/'+voiceUsage.chatRequestLimit+' chamadas · '+voiceUsage.chatFailures+' falhas'+(voiceUsage.chatAverageLatencyMs!==null?' · '+(voiceUsage.chatAverageLatencyMs/1000).toFixed(1)+' s de resposta média':'')+'</small>':'';
  return '<small role="status" '+(voiceUsage?.warning?'class="handoff-alert"':'')+'>'+esc(usage)+'</small>'+metrics;
}
setInterval(()=>{if(aiToken)refreshVoiceUsage();},60000);
