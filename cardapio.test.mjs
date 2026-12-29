import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('./cardapio.js',import.meta.url),'utf8');
function setup(fetch){
  const fields=Object.fromEntries(['cep','channel','payment','street','district','city','houseNumber','extra','deliveryNotes','whatsapp'].map(k=>[k,{
    value:'',parentElement:{},setCustomValidity(v){this.error=v},focus(){this.focused=true}
  }]));
  fields.channel.value='Delivery';fields.payment.value='Pix';
  const form={elements:fields,isConnected:true};
  const ui={};
  const env=vm.createContext({fetch,AbortSignal,location:{hash:''},document:{activeElement:fields.cep,querySelector:()=>({}),getElementById:id=>ui[id]??={}}});
  vm.runInContext(source,env);
  env.bindDelivery(form);
  const input=cep=>{fields.cep.value=cep;return form.oninput()};
  return {fields,form,ui,input,details:()=>vm.runInContext('details',env),restore:()=>env.bindDelivery(form)};
}
const data={cep:'13468-060',logradouro:'Rua das Paineiras',bairro:'Jardim São Paulo',localidade:'Americana',uf:'SP'};
test('CEP automatically fills address, number required, apartment optional and preserved on review',async()=>{
  const calls=[];
  const {fields,ui,form,input,details,restore}=setup(async url=>{calls.push(url);return Response.json(data)});
  await input('1346806');assert.equal(calls.length,0);
  await input('13468060');
  assert.equal(calls[0],'https://viacep.com.br/ws/13468060/json/');
  assert.equal(fields.cep.value,'13468-060');
  assert.equal(ui.postalInfo.textContent,'Rua das Paineiras, Jardim São Paulo, Americana - SP');
  assert.equal(ui.missingAddress.hidden,true);
  assert.equal(fields.houseNumber.focused,true);
  assert.equal(fields.houseNumber.required,true);
  assert.equal(fields.extra.required,false);
  fields.houseNumber.value='225';await form.oninput();
  assert.equal(details().address,'Rua das Paineiras, 225, Jardim São Paulo, Americana - SP');
  fields.extra.value='Bloco A, ap. 22';await form.oninput();
  await restore();assert.match(details().address,/Bloco A, ap. 22$/);assert.equal(calls.length,1);
  fields.channel.value='Balcão';await form.oninput();
  assert.equal(details().address,undefined);assert.equal(fields.cep.disabled,true);assert.equal(ui.reviewOrder.disabled,false);
  fields.channel.value='Delivery';await form.oninput();assert.equal(fields.houseNumber.value,'225');
  await input('13468');assert.equal(fields.extra.value,'');assert.equal(fields.houseNumber.value,'');assert.equal(ui.house.hidden,true);
});
test('stale postal response cannot replace newer address and invalid CEP cannot proceed',async()=>{
  let release;
  const {fields,ui,input}=setup(url=>{
    if(url.includes('13468060'))return new Promise(resolve=>{release=resolve});
    if(url.includes('00000000'))return Response.json({erro:true});
    return Response.json({...data,cep:'13455-166',logradouro:'Avenida da Amizade'});
  });
  const old=input('13468-060');await input('13455166');release(Response.json(data));await old;
  assert.equal(fields.street.value,'Avenida da Amizade');
  await input('00000000');assert.equal(ui.reviewOrder.disabled,true);assert.match(fields.cep.error,/CEP não encontrado/);
});
test('missing postal fields only are editable and lookup failures allow manual completion',async()=>{
  const {fields,input,ui}=setup(async url=>{if(url.includes('13468060'))return Response.json({...data,bairro:''});throw Error()});
  await input('13468060');assert.equal(fields.district.required,true);assert.equal(fields.street.disabled,true);
  await input('13455166');assert.equal(fields.street.required,true);assert.match(ui.postalInfo.textContent,/manualmente/);
});

test('published preview uses the same menu layout, including photos, search, pickup and totals, without sending orders',async()=>{
  const ui={},calls=[],env=vm.createContext({
    location:{hash:'#previa'},
    fetch:async url=>{calls.push(url);return {text:async()=>readFileSync(new URL('./index.html',import.meta.url),'utf8')}},
    document:{addEventListener(){},querySelector:()=>({}),getElementById:id=>ui[id]??={setAttribute(){},insertAdjacentHTML(){}}},
    window:{scrollTo(){},addEventListener(){}}
  });
  await vm.runInContext(source,env);
  assert.equal(ui.dishes.innerHTML.match(/class="illustration"/g).length,15);
  assert.equal(vm.runInContext('catalog.products.filter(p=>p.photo && p.photo.startsWith("/catalog-photos/")).length',env),15);
  assert.match(ui.categories.innerHTML,/Porções/);
  ui.search.value='x burger';ui.search.oninput();
  assert.match(ui.dishes.innerHTML,/X-Burger/);
  assert.doesNotMatch(ui.dishes.innerHTML,/X-Bacon/);
  ui.pickupMode.onclick();assert.match(ui.place.textContent,/Paineiras/);
  ui.deliveryMode.onclick();assert.equal(ui.place.textContent,'Informe seu endereço');
  assert.equal(vm.runInContext('catalog.products[0].removals.join(",")',env),'Pão,Carne,Queijo');
  vm.runInContext('items=[{quantity:2,cents:3980}];updateBag()',env);
  assert.match(ui.bag.innerHTML,/Ver sacola.*39,80/);
  await env.submit('confirm');
  assert.deepEqual(calls,['/']);
});

test('customization updates count and prices, prevents conflicting options and retains bag totals',async()=>{
  const ui={},footer={},checked={adds:[],removes:[]};
  const env=vm.createContext({location:{hash:''},document:{getElementById:id=>ui[id]??={},querySelector:()=>footer}});
  vm.runInContext(source,env);
  const dialog=ui.options;
  Object.assign(dialog,{showModal(){},close(){},addEventListener(){},querySelectorAll:s=>s.includes('data-add')?checked.adds:checked.removes});
  env.customize({id:101,name:'X-Burger',priceCents:1990,removals:['Queijo'],additions:[{name:'Queijo',cents:490}]});
  assert.match(ui.save.textContent,/19,90/);
  checked.adds.push({dataset:{add:0}});
  dialog.onchange();assert.match(ui.save.textContent,/24,80/);
  checked.removes.push({dataset:{remove:0}});
  dialog.onchange();assert.equal(ui.save.disabled,true);
  checked.removes.pop();
  ui.more.onclick();assert.match(ui.save.textContent,/49,60/);
  assert.equal(ui.save.disabled,false);
  ui.save.onclick();assert.equal(footer.hidden,false);assert.match(ui.bag.innerHTML,/49,60/);
});

test('mobile preview always opens the read-only demo, independent of private order links',()=>{
  const html=readFileSync(new URL('./cardapio-celular.html',import.meta.url),'utf8');
  const link=new URL(html.match(/<iframe [^>]*src="([^"]+)"/)[1],'https://example.test');
  assert.equal(link.pathname,'/cardapio');
  assert.equal(link.hash,'#previa');
  assert.match(readFileSync(new URL('./.assetsignore',import.meta.url),'utf8'),/^!cardapio-celular\.html$/m);
});

test('checkout recommends online payment only when PagBank is ready and shows a safe active link',()=>{
  const ui=new Map();
  const node=id=>{if(!ui.has(id))ui.set(id,{hidden:false,textContent:'',innerHTML:'',setAttribute(){},focus(){}});return ui.get(id)};
  const field=value=>({value,required:false,disabled:false,parentElement:{hidden:false},setCustomValidity(){},reportValidity(){},focus(){}});
  const form={isConnected:true,elements:{
    channel:field('Balcão'),payment:field('Online'),cep:field(''),street:field(''),district:field(''),
    city:field(''),houseNumber:field(''),extra:field(''),deliveryNotes:field(''),whatsapp:field('')
  }};
  ui.set('form',form);
  const env=vm.createContext({
    location:{hash:''},
    document:{activeElement:null,querySelector:()=>node('footer'),getElementById:node,addEventListener(){}},
    window:{scrollTo(){},addEventListener(){}},
    AbortSignal,URL
  });
  vm.runInContext(source,env);
  vm.runInContext("catalog={onlinePaymentAvailable:true,storeAddress:'Rua das Paineiras, 225'};items=[];details={channel:'Balcão',payment:'Online'};checkout()",env);
  assert.match(ui.get('view').innerHTML,/Pagamento online via PagBank · recomendado/);
  assert.match(ui.get('view').innerHTML,/value="Online"/);
  vm.runInContext("catalog.onlinePaymentAvailable=false;details.payment='Pix';checkout()",env);
  assert.doesNotMatch(ui.get('view').innerHTML,/Pagamento online via PagBank/);
  vm.runInContext("done('Pedido recebido','https://pagamento.pagbank.com.br/pagamento?code=test','pending')",env);
  assert.match(ui.get('view').innerHTML,/<a class="wide primary" href="https:\/\/pagamento\.pagbank\.com\.br\/pagamento\?code=test"/);
  assert.match(ui.get('view').innerHTML,/Pagar agora pelo PagBank/);
  vm.runInContext("done('Pedido recebido','https://pagamento.example.invalid/checkout','pending')",env);
  assert.doesNotMatch(ui.get('view').innerHTML,/<a class="wide primary"/);
});


test('PagBank return status page is included in the published Worker assets',()=>{
  const assets=readFileSync(new URL('./.assetsignore',import.meta.url),'utf8');
  const page=readFileSync(new URL('./pagamento-retorno.html',import.meta.url),'utf8');
  assert.match(assets,/^!pagamento-retorno\.html$/m);
  assert.match(page,/api\/pagbank\/return-status\//);
});
