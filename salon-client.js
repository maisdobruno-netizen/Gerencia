export class SalonClient{
  constructor(onchange=()=>{},namespace='waiter'){this.pendingKey='salon-pending-'+namespace;this.token='';this.session=false;this.state=null;this.pending=null;this.busy=false;this.online=false;this.onchange=onchange;this.loading=false;try{this.pending=JSON.parse(sessionStorage.getItem(this.pendingKey)||'null');}catch{}}
  get connected(){return Boolean(this.token||this.session);}
  async connect(token){
    const key=token.trim();
    if(globalThis.orderPractice)return this.resumeSession();
    if(key.length<20)throw Error('Informe a chave de acesso do Gerência.');
    this.token=key;
    try{await this.read();}catch(error){this.token='';throw error;}
  }
  async saveSession(){
    await this.fetch('session',{method:'POST'});
    this.session=true;
    this.token='';
  }
  async resumeSession(){
    this.session=true;
    await this.read();
  }
  async closeSession(){
    if(this.loading)await this.loading.catch(()=>{});
    await this.fetch('session',{method:'DELETE'});
    this.stop();
  }
  remember(){try{if(this.pending)sessionStorage.setItem(this.pendingKey,JSON.stringify(this.pending));else sessionStorage.removeItem(this.pendingKey);}catch{}}
  apply(state){if(state&&(!this.state||state.version>=this.state.version))this.state=state;}
  async fetch(path,options={}){
    const headers={'content-type':'application/json'};
    if(this.token)headers.Authorization='Bearer '+this.token;
    const response=globalThis.orderPractice?await globalThis.orderPractice.salon(path,options):await fetch('/api/salon/'+path,{...options,cache:'no-store',headers,signal:AbortSignal.timeout(20000)});
    const body=await response.json();
    if(response.status===401){this.token='';this.session=false;this.online=false;}
    if(!response.ok){this.apply(body.state);const error=new Error(body.error||'Serviço indisponível.');error.confirmedFailure=true;throw error;}
    return body;
  }
  async read(){
    if(this.loading)return this.loading;
    if(!this.connected)return;
    const version=this.state?.version,wasOnline=this.online;
    this.loading=this.fetch('state'+(this.state?'?version='+version:'')).then(data=>{
      this.apply(data.state);
      this.online=true;
      if(this.state?.version!==version||!wasOnline)this.onchange();
      return this.state;
    }).catch(error=>{
      this.online=false;
      this.onchange();
      throw error;
    }).finally(()=>{this.loading=false;});
    return this.loading;
  }
  async command(payload,retry=false){
    if(this.busy)throw Error('Aguarde a operação em andamento.');
    if(this.pending&&!retry)throw Error('Confirme o resultado da operação anterior antes de continuar.');
    if(!this.connected||!this.state)throw Error('Conecte o salão primeiro.');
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
  refresh(){if(!this.busy&&this.connected)return this.read().catch(()=>{});}
  start(interval=3000){if(this.timer==null)this.timer=setInterval(()=>this.refresh(),interval);}
  stop(){clearInterval(this.timer);this.timer=null;this.token='';this.session=false;this.online=false;}
}
