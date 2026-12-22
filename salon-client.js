export class SalonClient{
  constructor(onchange=()=>{},namespace='waiter'){this.pendingKey='salon-pending-'+namespace;this.token='';this.state=null;this.pending=null;this.busy=false;this.online=false;this.onchange=onchange;this.loading=false;try{this.pending=JSON.parse(sessionStorage.getItem(this.pendingKey)||'null');}catch{}}
  async connect(token){const next=token.trim();if(next!==this.token)this.state=null;this.token=next;if(this.token.length<20)throw Error('Informe a chave de acesso do Gerência.');await this.read();}
  remember(){try{if(this.pending)sessionStorage.setItem(this.pendingKey,JSON.stringify(this.pending));else sessionStorage.removeItem(this.pendingKey);}catch{}}
  apply(state){if(state&&(!this.state||state.version>=this.state.version))this.state=state;}
  async fetch(path,options={}){
    const response=await fetch('/api/salon/'+path,{...options,cache:'no-store',headers:{Authorization:'Bearer '+this.token,'content-type':'application/json'},signal:AbortSignal.timeout(20000)});
    const body=await response.json();
    if(response.status===401)this.token='';
    if(!response.ok){this.apply(body.state);const error=new Error(body.error||'Serviço indisponível.');error.confirmedFailure=true;throw error;}
    return body;
  }
  async read(){
    if(this.loading||!this.token)return;this.loading=true;
    try{const version=this.state?.version,wasOnline=this.online,previousOpen=this.state?.storeOpen;const data=await this.fetch('state'+(this.state?'?version='+this.state.version:''));this.apply(data.state);if(this.state&&typeof data.storeOpen==='boolean')this.state.storeOpen=data.storeOpen;this.online=true;if(this.state?.version!==version||!wasOnline||this.state?.storeOpen!==previousOpen)this.onchange();return this.state;}
    catch(error){this.online=false;this.onchange();throw error;}finally{this.loading=false;}
  }
  async command(payload,retry=false){
    if(this.busy)throw Error('Aguarde a operação em andamento.');
    if(this.pending&&!retry)throw Error('Confirme o resultado da operação anterior antes de continuar.');
    if(!this.state)throw Error('Conecte o salão primeiro.');
    this.pending=retry?this.pending:{...payload,requestId:crypto.randomUUID(),version:this.state.version};
    if(!this.pending)throw Error('Não há operação pendente.');
    this.remember();this.busy=true;this.onchange();
    try{
      const result=await this.fetch('command',{method:'POST',body:JSON.stringify(this.pending)});
      this.apply(result.state);this.pending=null;this.remember();this.online=true;return result.result;
    }catch(error){
      if(error.confirmedFailure){this.pending=null;this.remember();}else this.online=false;
      throw error;
    }finally{this.busy=false;this.onchange();}
  }
  start(){if(this.timer)return;this.timer=setInterval(()=>{if(!this.busy&&this.token)this.read().catch(()=>{});},3000);}
  stop(){clearInterval(this.timer);this.timer=null;this.token='';this.online=false;}
}
