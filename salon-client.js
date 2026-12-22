export class SalonClient{
  constructor(onchange=()=>{},namespace='waiter'){
    this.pendingKey='salon-pending-'+namespace;this.token='';this.state=null;this.pending=null;this.busy=false;this.online=false;this.onchange=onchange;
    this.connection=0;this.operation=0;this.readFlight=null;this.syncError='';
    try{this.pending=JSON.parse(sessionStorage.getItem(this.pendingKey)||'null');}catch{}
  }
  async connect(token){
    const next=token.trim();
    if(next.length<20)throw Error('Informe a chave de acesso do Gerência.');
    if(this.busy)throw Error('Aguarde a operação em andamento.');
    if(next!==this.token){this.connection++;this.state=null;this.online=false;this.token=next;}
    await this.read();
  }
  notify(){this.syncError='';try{this.onchange();}catch{this.syncError='O servidor respondeu, mas a tela não foi atualizada. Aguarde a sincronização.';console.warn('Falha ao atualizar a tela do salão.');}}
  remember(){try{if(this.pending)sessionStorage.setItem(this.pendingKey,JSON.stringify(this.pending));else sessionStorage.removeItem(this.pendingKey);}catch{}}
  apply(state){if(state&&(!this.state||state.version>=this.state.version))this.state=state;}
  disconnect(){this.connection++;this.token='';this.state=null;this.online=false;}
  async fetch(path,options={},token=this.token){
    const response=await fetch('/api/salon/'+path,{...options,cache:'no-store',headers:{Authorization:'Bearer '+token,'content-type':'application/json'},signal:AbortSignal.timeout(20000)});
    let body;try{body=await response.json();}catch{throw Error('Resposta não confirmada pelo servidor.');}
    return {response,body};
  }
  async read(){
    if(!this.token||this.busy)return;
    const connection=this.connection,operation=this.operation,token=this.token;
    if(this.readFlight?.connection===connection&&this.readFlight.operation===operation)return this.readFlight.promise;
    const flight={connection,operation};this.readFlight=flight;
    const current=()=>connection===this.connection&&operation===this.operation;
    flight.promise=(async()=>{
      try{
        const version=this.state?.version,wasOnline=this.online,previousOpen=this.state?.storeOpen;
        const {response,body}=await this.fetch('state'+(this.state?'?version='+this.state.version:''),{},token);
        if(!current())return;
        if(response.status===401)this.disconnect();
        if(!response.ok)throw Error(body?.error||'Serviço indisponível.');
        if(!body?.state&&!(body?.unchanged===true&&body.version===this.state?.version))throw Error('Estado do salão não confirmado.');
        if(body.state&&(!Number.isSafeInteger(body.state.version)||body.state.version<0))throw Error('Versão do salão inválida.');
        this.apply(body.state);
        if(this.state&&typeof body.storeOpen==='boolean'&&body.version===this.state.version)this.state.storeOpen=body.storeOpen;
        this.online=true;
        if(this.state?.version!==version||!wasOnline||this.state?.storeOpen!==previousOpen||this.syncError)this.notify();
        return this.state;
      }catch(error){
        if(current()||!this.token){this.online=false;this.notify();throw error;}
      }finally{if(this.readFlight===flight)this.readFlight=null;}
    })();
    return flight.promise;
  }
  async command(payload,retry=false){
    if(this.busy)throw Error('Aguarde a operação em andamento.');
    if(this.pending&&!retry)throw Error('Confirme o resultado da operação anterior antes de continuar.');
    if(!this.state||!this.token)throw Error('Conecte o salão primeiro.');
    if(!retry&&!this.online)throw Error('Sem conexão. Reconecte o salão antes de enviar.');
    if(!retry)this.pending=JSON.parse(JSON.stringify({...payload,...(payload.type==='createOrder'?{orderConfigVersion:this.state.orderConfigVersion??0}:{}),requestId:crypto.randomUUID(),version:this.state.version}));
    if(!this.pending)throw Error('Não há operação pendente.');
    // The exact serialized request is preserved independently from any editable cart.
    const request=JSON.stringify(this.pending),requestId=this.pending.requestId;
    this.remember();this.operation++;this.busy=true;this.notify();
    try{
      const {response,body}=await this.fetch('command',{method:'POST',body:request});
      if(response.status===401)this.disconnect();
      const matched=body?.requestId===requestId;
      const validState=Number.isSafeInteger(body?.state?.version)&&body.state.version>=0;
      if(response.ok&&matched&&body.outcome==='committed'&&validState&&body.result&&typeof body.result==='object'){
        this.apply(body.state);this.pending=null;this.remember();this.online=true;return body.result;
      }
      if(!response.ok&&response.status>=400&&response.status<500&&matched&&body.outcome==='rejected'&&validState){
        this.apply(body.state);this.pending=null;this.remember();this.online=true;
        const error=new Error(body.error||'Operação recusada. Confira os dados.');error.confirmedFailure=true;throw error;
      }
      throw Error(body?.error||'Resultado não confirmado. Verifique a operação anterior.');
    }catch(error){
      if(!error.confirmedFailure)this.online=false;
      throw error;
    }finally{this.busy=false;this.notify();}
  }
  start(){if(this.timer)return;this.timer=setInterval(()=>{if(!this.busy&&this.token)this.read().catch(()=>{});},3000);}
  stop(){clearInterval(this.timer);this.timer=null;this.disconnect();this.notify();}
}
