import test from 'node:test';
import assert from 'node:assert/strict';
import {PagBankCheckout} from './pagbank.mjs';

function makeStorage() {
  const values=new Map();
  const storage={
    get:async key=>values.get(key),
    put:async(key,value)=>values.set(key,structuredClone(value)),
    transaction:callback=>callback(storage)
  };
  return storage;
}

test('PagBank network failures expose safe actionable categories only',async()=>{
  const cases=[
    [Object.assign(new Error('private token detail'),{name:'TimeoutError'}),'pagbank_timeout'],
    [new TypeError('redirect mode is set to error'), 'pagbank_redirect_blocked'],
    [Object.assign(new Error('private token detail'),{cause:{code:'EAI_AGAIN'}}),'pagbank_dns_error'],
    [Object.assign(new Error('private token detail'),{cause:{name:'SocketError',code:'ECONNRESET'}}),'pagbank_connect_error'],
    [new Error('private token detail'),'pagbank_network_error']
  ];
  for(const [failure,expected] of cases){
    const actor=new PagBankCheckout({storage:makeStorage()},{PAGBANK_SANDBOX_TOKEN:'secret-token'},async()=>{throw failure;});
    const response=await actor.fetch(new Request('https://pagbank.internal/create',{
      method:'POST',
      body:JSON.stringify({id:'c06b27b5-8406-4f8f-9d06-0fef4ac22211',amountCents:8870,origin:'https://gerencia.example'})
    }));
    const result=await response.json();
    assert.equal(result.status,'needs_review');
    assert.equal(result.errorCode,expected);
    if(expected==='pagbank_connect_error')assert.deepEqual(result.errorDiagnostic,{name:'Error',cause:'SocketError',code:'ECONNRESET'});
    assert.equal(JSON.stringify(result).includes('private token detail'),false);
    assert.equal(JSON.stringify(result).includes('secret-token'),false);
  }
});
