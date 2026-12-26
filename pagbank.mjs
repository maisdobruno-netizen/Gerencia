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

function base64Bytes(value) {
  if(typeof value!=='string')return null;
  const normalized=value.trim().replace(/-/g,'+').replace(/_/g,'/');
  if(!normalized||!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized))return null;
  try{
    const binary=atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,'='));
    return Uint8Array.from(binary,char=>char.charCodeAt(0));
  }catch{return null;}
}

function derLength(bytes,offset) {
  if(offset>=bytes.length)return null;
  const first=bytes[offset++];
  if(first<128)return {length:first,offset};
  const count=first&127;
  if(count<1||count>2||offset+count>bytes.length)return null;
  let length=0;
  for(let i=0;i<count;i++)length=length*256+bytes[offset+i];
  return {length,offset:offset+count};
}

function derInteger(bytes,offset) {
  if(bytes[offset++]!==2)return null;
  const decoded=derLength(bytes,offset);
  if(!decoded)return null;
  let value=bytes.slice(decoded.offset,decoded.offset+decoded.length);
  if(!value.length||decoded.offset+decoded.length>bytes.length)return null;
  while(value.length>1&&value[0]===0)value=value.slice(1);
  if(value.length>32)return null;
  const padded=new Uint8Array(32);
  padded.set(value,32-value.length);
  return {value:padded,offset:decoded.offset+decoded.length};
}

function ecdsaSignatureBytes(bytes) {
  if(bytes.length===64)return bytes;
  if(bytes[0]!==48)return null;
  const sequence=derLength(bytes,1);
  if(!sequence||sequence.offset+sequence.length!==bytes.length)return null;
  const r=derInteger(bytes,sequence.offset);
  const s=r&&derInteger(bytes,r.offset);
  if(!s||s.offset!==bytes.length)return null;
  const raw=new Uint8Array(64);
  raw.set(r.value,0);raw.set(s.value,32);
  return raw;
}

export async function verifiedPagBankSignature(body,signatureHeader,publicKeyBase64) {
  const publicKeyBytes=base64Bytes(publicKeyBase64);
  const signatures=String(signatureHeader||'').split(',').map(value=>value.trim()).filter(Boolean);
  if(!publicKeyBytes||!signatures.length)return false;
  try{
    const publicKey=await crypto.subtle.importKey('spki',publicKeyBytes,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    const payload=new TextEncoder().encode(body);
    for(const value of signatures){
      const signature=ecdsaSignatureBytes(base64Bytes(value)||new Uint8Array());
      if(!signature)continue;
      try{
        if(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,signature,payload))return true;
      }catch{}
    }
  }catch{return false;}
  return false;
}

function safeNetworkErrorCode(error) {
  const details=[error?.name,error?.cause?.name,error?.code,error?.cause?.code,error?.message]
    .filter(value=>typeof value==='string').join(' ').toLowerCase();
  if(/timeout|timed out|time out|aborterror/.test(details))return 'pagbank_timeout';
  if(/redirect/.test(details))return 'pagbank_redirect_blocked';
  if(/enotfound|eai_again|dns|nxdomain/.test(details))return 'pagbank_dns_error';
  if(/tls|ssl|certificate|cert_/.test(details))return 'pagbank_tls_error';
  if(/econnreset|econnrefused|ehostunreach|enetunreach|socket|connect/.test(details))return 'pagbank_connect_error';
  return 'pagbank_network_error';
}

function safeDiagnosticValue(value) {
  return typeof value==='string' && /^[A-Za-z][A-Za-z0-9_.-]{0,47}$/.test(value.trim()) ? value.trim() : '';
}

function safeNetworkDiagnostic(error) {
  const name=safeDiagnosticValue(error?.name);
  const cause=safeDiagnosticValue(error?.cause?.name);
  const rawCode=typeof error?.cause?.code==='string'?error.cause.code:error?.code;
  const code=typeof rawCode==='string' && /^[A-Za-z0-9_]{2,48}$/.test(rawCode.trim()) ? rawCode.trim() : '';
  const diagnostic={};
  if(name)diagnostic.name=name;
  if(cause)diagnostic.cause=cause;
  if(code)diagnostic.code=code;
  return Object.keys(diagnostic).length?diagnostic:null;
}

export class PagBankCheckout {
  constructor(ctx,env,fetchCheckout=fetch){this.storage=ctx.storage;this.env=env;this.fetchCheckout=fetchCheckout;}

  async fetch(request) {
    const path=new URL(request.url).pathname;
    if(path==='/create')return this.create(await request.json());
    if(path==='/notice')return this.confirm(await request.json());
    if(path==='/public-key')return this.publicKey();
    if(path==='/public-status')return this.publicStatus();
    return this.status();
  }

  async publicKey() {
    const cached=await this.storage.get('webhook-public-key');
    if(cached?.key&&Date.now()-(cached.fetchedAt||0)<6*60*60*1000)return json({publicKey:cached.key});
    try{
      const response=await this.fetchCheckout(sandboxUrl+'/public-keys?type=webhook',{
        method:'GET',headers:{authorization:'Bearer '+this.env.PAGBANK_SANDBOX_TOKEN,accept:'application/json'},
        signal:AbortSignal.timeout(10000),redirect:'error'
      });
      if(!response.ok)throw Error('key_request_failed');
      const result=await response.json();
      if(!base64Bytes(result?.public_key))throw Error('key_response_invalid');
      const entry={key:result.public_key.trim(),fetchedAt:Date.now()};
      await this.storage.put('webhook-public-key',entry);
      return json({publicKey:entry.key});
    }catch{
      if(cached?.key)return json({publicKey:cached.key});
      return json({error:'pagbank_key_unavailable'},503);
    }
  }

  response(record) {
    const {id,amountCents,status,url,paymentMethod,errorCode}=record;
    return json({id,amountCents,status,url,paymentMethod,errorCode,errorDiagnostic:record.errorDiagnostic||null,environment:'sandbox'});
  }

  paidCharge(record,checkout) {
    if(checkout?.reference_id!==record.id)return null;
    return (Array.isArray(checkout.charges)?checkout.charges:[]).find(entry=>
      entry?.status==='PAID' && /^CHAR_[A-Z0-9-]+$/i.test(entry.id||'') &&
      (record.methods||[]).includes(entry.payment_method?.type) &&
      entry.amount?.currency==='BRL' &&
      entry.amount?.value===record.amountCents &&
      entry.amount.summary?.paid===record.amountCents &&
      entry.amount.summary?.refunded===0
    )||null;
  }

  async statusRecord() {
    let record=await this.storage.get('checkout');
    if(!record)return null;
    if(record.status==='pending'&&record.checkoutId&&Date.now()-(record.lastProviderCheckAt||0)>=30000){
      const check=await this.storage.transaction(async txn=>{
        const current=await txn.get('checkout');
        if(!current||current.status!=='pending'||current.checkoutId!==record.checkoutId||
          Date.now()-(current.lastProviderCheckAt||0)<30000)return null;
        current.lastProviderCheckAt=Date.now();
        await txn.put('checkout',current);
        return {id:current.id,amountCents:current.amountCents,checkoutId:current.checkoutId,methods:current.methods};
      });
      if(check){
        try{
          const response=await this.fetchCheckout(sandboxUrl+'/checkouts/'+encodeURIComponent(check.checkoutId)+'?limit=100',{
            method:'GET',headers:{authorization:'Bearer '+this.env.PAGBANK_SANDBOX_TOKEN,accept:'application/json'},
            signal:AbortSignal.timeout(10000),redirect:'error'
          });
          if(response.ok){
            const checkout=await response.json();
            const charge=checkout?.id===check.checkoutId?this.paidCharge(check,checkout):null;
            if(charge){
              await this.storage.transaction(async txn=>{
                const current=await txn.get('checkout');
                if(current?.status==='pending'&&current.id===check.id&&current.checkoutId===check.checkoutId&&current.amountCents===check.amountCents)
                  await txn.put('checkout',{...current,status:'paid',paymentMethod:charge.payment_method.type});
              });
            }
          }
        }catch{}
      }
    }
    return this.storage.get('checkout');
  }

  async status() {
    const record=await this.statusRecord();
    return record?this.response(record):json({error:'payment_not_found'},404);
  }

  async publicStatus() {
    const record=await this.statusRecord();
    return record?json({status:record.status}):json({error:'payment_not_found'},404);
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
        saved.status='creating';saved.errorCode='';delete saved.errorDiagnostic;saved.updatedAt=Date.now();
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
          redirect_url:origin+'/pagamento-retorno.html?ref='+encodeURIComponent(id),
          return_url:origin+'/pagamento-retorno.html?ref='+encodeURIComponent(id),redirect_waiting_time:5,
          payment_notification_urls:[origin+'/api/pagbank/webhook']
        })
      });
      if(!response.ok){
        record.errorCode='pagbank_http_'+response.status;
      }else{
        let checkout;
        try{checkout=await response.json();}catch{record.errorCode='pagbank_invalid_response';}
        if(checkout){
          const url=checkoutLink(checkout.links?.find(link=>link.rel==='PAY')?.href);
          if(/^CHEC_[A-Z0-9-]+$/i.test(checkout.id||'') && url){record.status='pending';record.checkoutId=checkout.id;record.url=url;delete record.errorCode;delete record.errorDiagnostic;}
          else record.errorCode='pagbank_invalid_response';
        }
      }
    }catch(error){
      // Keep the message safe and preserve the same idempotency key for an ambiguous upstream result.
      record.errorCode=safeNetworkErrorCode(error);
      record.errorDiagnostic=safeNetworkDiagnostic(error);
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
      const charge=this.paidCharge(record,notice);
      if(!charge)return;
      await txn.put('checkout',{...record,status:'paid',paymentMethod:charge.payment_method.type});
    });
    return new Response(null,{status:204});
  }
}
