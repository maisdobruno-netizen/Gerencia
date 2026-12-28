// Explicit training mode. The real APIs never accept local approvals, credentials or session data.
const practiceMode=new URLSearchParams(location.search).get('simulacao')==='1';
function practiceStorage(storage){
  if(!practiceMode)return storage;
  const prefix='robozeenho-treino-v1:';
  return {
    getItem:key=>storage.getItem(prefix+key),
    setItem:(key,value)=>storage.setItem(prefix+key,value),
    removeItem:key=>storage.removeItem(prefix+key)
  };
}
// Scope classic scripts and modules to the same data without changing Window or Storage prototypes.
const localStorage=practiceStorage(window.localStorage);
const sessionStorage=practiceStorage(window.sessionStorage);
if(practiceMode){
  const transact=async(name,task)=>{
    const run=async()=>{
      const raw=localStorage.getItem(name);
      const values=new Map(raw?JSON.parse(raw,(_,value)=>value?.practiceBytes?Uint8Array.from(atob(value.practiceBytes),c=>c.charCodeAt(0)):value):[]);
      let dirty=false;
      const db={
        get:async k=>structuredClone(values.get(k)),
        put:async(k,v)=>{values.set(k,structuredClone(v));dirty=true},
        deleteAll:async()=>{values.clear();dirty=true},
        setAlarm:async()=>{},
        transaction:fn=>fn(db)
      };
      const res=await task(db);
      if(res.ok&&dirty){
        if(values.size)localStorage.setItem(name,JSON.stringify([...values],(_,v)=>v instanceof Uint8Array?{practiceBytes:btoa(String.fromCharCode(...v))}:v));
        else localStorage.removeItem(name);
      }
      return res;
    };
    // Normal operation uses the Worker. Local exercises run in two tabs on one device.
    if(!navigator.locks)throw Error('Abra o simulador em um navegador atualizado com HTTPS.');
    return navigator.locks.request('prensa:'+name,run);
  };
  globalThis.orderPractice=Object.freeze({
    paymentLink(id){
      return '/pagamento-teste?simulacao=1#'+encodeURIComponent(id);
    },
    paymentRecord(id){
      if(!/^[a-f0-9-]{36}$/.test(id))return null;
      const orders=JSON.parse(localStorage.getItem('gerencia-demo-v1')||'[]');
      const order=orders.find(o=>o.practicePayment&&o.onlinePaymentId===id);
      if(!order)return null;
      const event=JSON.parse(localStorage.getItem('practice-payment:'+id)||'null');
      const cents=Math.round(order.total*100);
      return {id,number:order.id,cents,status:order.onlineStatus==='paid'?'paid':event?.cents===cents?event.status:order.onlineStatus};
    },
    async setPayment(id,status,expectedCents){
      if(!['paid','declined'].includes(status))throw Error('Resultado inválido.');
      return navigator.locks.request('prensa:practice-payment:'+id,()=>{
        const order=this.paymentRecord(id);
        if(!order||order.cents!==expectedCents)throw Error('O pedido mudou. Abra novamente a cobrança de teste.');
        if(order.status==='paid')return order;
        localStorage.setItem('practice-payment:'+id,JSON.stringify({status,cents:order.cents}));
        return {...order,status};
      });
    },
    async chat(payload){
      const {practiceTurn}=await import('./order-ai.mjs');
      return Response.json(practiceTurn(payload));
    },
    postal(code){
      const street={'13468060':'Rua das Paineiras','13468120':'Rua dos Bambus'}[code];
      if(!street)return {erro:true};
      return {cep:code,logradouro:street,bairro:'Jardim São Paulo',localidade:'Americana',uf:'SP'};
    },
    area(address,code,radius=8){
      if(!/^\d{8}$/.test(code)||code==='00000000'||!address)return {status:'address_not_found'};
      // Fixed fixtures, never claim a geocoded address in training.
      const distanceKm=/^134[5678]/.test(code)?(code==='13468120'?1.7:0.8):9;
      return {status:distanceKm<=radius?'inside':'outside',distanceKm,simulation:true};
    },
    async menu(payload){
      const {MenuSession}=await import('./menu-session.mjs');
      if(!/^[a-f0-9-]{36}$/.test(payload.key))throw Error('Link de teste inválido.');
      const result=await transact('menu:'+payload.key,storage=>{
        const session=new MenuSession({storage,blockConcurrencyWhile:fn=>fn()});
        return session.fetch({json:async()=>payload});
      });
      const body=await result.json();
      if(!result.ok)throw Error(body.error||'Sessão de teste encerrada.');
      return body;
    },
    async salon(path,options){
      if(path==='session')return Response.json({});
      const {SalonRoom}=await import('./salon.mjs');
      return transact('salon',async storage=>{
        const room=new SalonRoom({storage},{});
        return room.fetch(new Request(new URL('/'+path,location.origin),options));
      });
    }
  });
}
