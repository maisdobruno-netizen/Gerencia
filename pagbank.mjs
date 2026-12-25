const sandboxUrl='https://sandbox.api.pagseguro.com';
const checkoutHosts=new Set(['pagamento.pagbank.com.br','sandbox.pagamento.pagbank.com.br','pagamento.sandbox.pagbank.com.br','sandbox.pagseguro.uol.com.br','pagamento.sandbox.pagseguro.uol.com.br','pagamento.pagseguro.uol.com.br']);
const methods=['PIX','CREDIT_CARD','DEBIT_CARD'];
export const paymentIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const headers={'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});

export function pagBankStatus(env) {
  return {available:Boolean(env.PAGBANK_PAYMENTS && env.PAGBANK_SANDBOX_TOKEN?.trim()),environment:'sandbox',debitEnabled:env.PAGBANK_DEBIT_ENABLED==='true'};
}

function checkoutLink(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && checkoutHosts.has(url.hostname) && !url.username && !url.password && !url.port ? url.href : '';
  } catch {return '';}
}

export async function verifiedPagBankNotification(body,signature,token) {
  if(!token || !/^[\da-f]{64}$/i.test(signature||''))return false;
  const bytes=new TextEncoder().encode(token+'-'+body);
  const expected=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
  const received=signature.toLowerCase();
  let difference=0;
  for(let i=0;i<64;i++)difference|=received.charCodeAt(i)^expected.charCodeAt(i);
  return difference===0;
}

export class PagBankCheckout {
  constructor(ctx,env,fetchCheckout=fetch){this.storage=ctx.storage;this.env=env;this.fetchCheckout=fetchCheckout;}

  async fetch(request) {
    const path=new URL(request.url).pathname;
    if(path==='/create')return this.create(await request.json());
    if(path==='/notice')return this.confirm(await request.json());
    const record=await this.storage.get('checkout');
    return record ? this.response(record) : json({error:'payment_not_found'},404);
  }

  response(record) {
    const {id,amountCents,status,url,paymentMethod,errorCode}=record;
    return json({id,amountCents,status,url,paymentMethod,errorCode,environment:'sandbox'});
  }

  async create({id,amountCents,origin}) {
    const availableMethods=this.env.PAGBANK_DEBIT_ENABLED==='true'?methods:methods.slice(0,2);
    const claim=await this.storage.transaction(async txn=>{
      const saved=await txn.get('checkout');
      if(saved){
        if(saved.amountCents!==amountCents)return {kind:'conflict',record:saved};
        if(saved.status==='pending'||saved.status==='paid')return {kind:'done',record:saved};
        if(saved.status==='creating'&&Date.now()-(saved.updatedAt||0)<45000)return {kind:'busy',record:saved};
        const currentAttempt=Number(saved.attempt||1);
        if(!saved.idempotencyKey){
          saved.attempt=currentAttempt;
          saved.idempotencyKey=id.replaceAll('-','')+String(currentAttempt).padStart(2,'0');
        }
        if(!saved.expirationDate)saved.expirationDate=new Date(Date.now()+30*60000).toISOString();
        if(!Array.isArray(saved.methods))saved.methods=availableMethods;
        if(/^pagbank_http_4\d{2}$/.test(saved.errorCode||'')){
          const retryNumber=currentAttempt+1;
          saved.attempt=retryNumber;
          saved.idempotencyKey=id.replaceAll('-','')+String(retryNumber).padStart(2,'0');
        }
        saved.status='creating';saved.errorCode='';saved.updatedAt=Date.now();
        await txn.put('checkout',saved);
        return {kind:'create',record:saved};
      }
      const record={id,amountCents,status:'creating',methods:availableMethods,attempt:1,idempotencyKey:id.replaceAll('-','')+'01',expirationDate:new Date(Date.now()+30*60000).toISOString(),updatedAt:Date.now()};
      await txn.put('checkout',record);
      return {kind:'create',record};
    });
    if(claim.kind==='conflict')return json({error:'payment_amount_changed'},409);
    if(claim.kind==='done'||claim.kind==='busy')return this.response(claim.record);
    const record=claim.record;
    try{
      const response=await this.fetchCheckout(sandboxUrl+'/checkouts',{
        method:'POST',headers:{authorization:'Bearer '+this.env.PAGBANK_SANDBOX_TOKEN,'content-type':'application/json','x-idempotency-key':record.idempotencyKey},
        signal:AbortSignal.timeout(15000),redirect:'error',body:JSON.stringify({
          reference_id:id,
          expiration_date:record.expirationDate,
          items:[{reference_id:id,name:'Pedido Prensa Americana',quantity:1,unit_amount:amountCents}],
          payment_methods:record.methods.map(type=>({type})),
          payment_methods_configs:[{type:'CREDIT_CARD',config_options:[{option:'INSTALLMENTS_LIMIT',value:'1'}]}],
          return_url:origin+'/',payment_notification_urls:[origin+'/api/pagbank/webhook']
        })
      });
      if(!response.ok){
        record.errorCode='pagbank_http_'+response.status;
      }else{
        let checkout;
        try{checkout=await response.json();}catch{record.errorCode='pagbank_invalid_response';}
        if(checkout){
          const url=checkoutLink(checkout.links?.find(link=>link.rel==='PAY')?.href);
          if(/^CHEC_[A-Z0-9-]+$/i.test(checkout.id||'') && url){record.status='pending';record.checkoutId=checkout.id;record.url=url;delete record.errorCode;}
          else record.errorCode='pagbank_invalid_response';
        }
      }
    }catch{
      // The upstream request may have succeeded before the connection failed.
      record.errorCode='pagbank_network_error';
    }
    if(record.status==='creating') record.status='needs_review';
    record.updatedAt=Date.now();
    await this.storage.transaction(async txn=>{
      const current=await txn.get('checkout');
      if(current.status==='paid'){Object.assign(record,current);return;}
      await txn.put('checkout',record);
    });
    return this.response(record);
  }

  async confirm(notice) {
    await this.storage.transaction(async txn=>{
      const record=await txn.get('checkout');
      if(!record || record.status==='paid' || notice.reference_id!==record.id || !/^ORDE_[A-Z0-9-]+$/i.test(notice.id||''))return;
      const charge=(Array.isArray(notice.charges)?notice.charges:[]).find(entry=>entry?.status==='PAID' && /^CHAR_[A-Z0-9-]+$/i.test(entry.id||'') &&
        record.methods.includes(entry.payment_method?.type) && entry.amount?.currency==='BRL' &&
        entry.amount?.value===record.amountCents && entry.amount.summary?.paid===record.amountCents &&
        entry.amount.summary?.refunded===0);
      if(!charge)return;
      await txn.put('checkout',{...record,status:'paid',paymentMethod:charge.payment_method.type});
    });
    return new Response(null,{status:204});
  }
}
