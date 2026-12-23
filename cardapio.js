'use strict';
const key=location.hash.slice(1),$=id=>document.getElementById(id),view=$('view'),notice=$('notice'),modal=$('options'),footer=document.querySelector('footer');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
let catalog,items=[],category='',search='',details={},busy=false;
async function api(op,fields={}){
  const res=await fetch('/api/menu-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,op,...fields}),signal:AbortSignal.timeout(12000)});
  const result=await res.json();
  if(!res.ok||result.error)throw Error(result.error||'Não foi possível acessar o pedido.');
  return result;
}
const product=id=>catalog.products.find(p=>p.id===id);
const photo=p=>/^https:\/\//i.test(p.photo)?'<img loading="lazy" alt="" src="'+esc(p.photo)+'">':'';
const subtotal=()=>items.reduce((sum,i)=>sum+i.cents,0);
function page(html){
  footer.hidden=true;notice.textContent='';view.innerHTML=html;window.scrollTo(0,0);
}
function browse(){
  page('<input type="search" id="search" placeholder="Buscar no cardápio" aria-label="Buscar no cardápio"><nav id="categories"></nav><div id="dishes"></div>');
  $('search').value=search;
  $('search').oninput=e=>{search=e.target.value;draw()};
  draw();
}
function draw(){
  const groups=[...new Set(catalog.products.map(p=>p.category||'Outros'))];
  $('categories').innerHTML=['',...groups].map((g,i)=>'<button data-group="'+i+'" aria-pressed="'+(g===category)+'">'+esc(g||'Todos')+'</button>').join('');
  $('categories').onclick=e=>{if(e.target.dataset.group!=null){category=['',...groups][Number(e.target.dataset.group)];draw();window.scrollTo(0,0)}};
  $('dishes').innerHTML=groups.filter(g=>!category||category===g).map(g=>{
    const products=catalog.products.filter(p=>(p.category||'Outros')===g&&norm([p.name,p.ingredients,p.description].join(' ')).includes(norm(search.trim())));
    return products.length?'<h2>'+esc(g)+'</h2><div class="grid">'+products.map(p=>'<button class="dish" data-product="'+p.id+'">'+photo(p)+'<span><b>'+esc(p.name)+'</b><small>'+esc(p.ingredients||p.description||p.portion)+'</small><strong>'+money(p.priceCents)+'</strong></span><i>+</i></button>').join('')+'</div>':'';
  }).join('')||'<p>Nenhum item encontrado.</p>';
  $('dishes').onclick=e=>{const btn=e.target.closest('[data-product]');if(btn)customize(product(Number(btn.dataset.product)))};
  footer.hidden=false;
  $('bag').innerHTML=items.length?'<span>Ver sacola · '+items.reduce((n,i)=>n+i.quantity,0)+'</span><span>'+money(subtotal())+'</span>':'<span>Escolha seu primeiro item</span><span>↑</span>';
  $('bag').onclick=()=>items.length?checkout():window.scrollTo(0,0);
}
function customize(p,index=-1){
  const prev=items[index];let qty=prev?.quantity||1;
  modal.innerHTML='<div class="row"><h2>'+esc(p.name)+'</h2><button id="close" aria-label="Fechar">×</button></div>'+photo(p)+'<p>'+esc(p.ingredients||p.description)+'</p><small>'+esc(p.allergens)+'</small>'+
    (p.removals.length?'<h3>Retirar</h3>':'')+p.removals.map((r,i)=>'<label><input type="checkbox" data-remove="'+i+'" '+(prev?.removes.includes(r)?'checked':'')+'> Sem '+esc(r)+'</label>').join('')+
    (p.additions.length?'<h3>Adicionais</h3>':'')+p.additions.map((a,i)=>'<label class="row"><span><input type="checkbox" data-add="'+i+'" '+(prev?.adds.some(b=>b.name===a.name)?'checked':'')+'> '+esc(a.name)+'</span> + '+money(a.cents)+'</label>').join('')+
    '<div class="row"><button id="less">−</button><b id="qty"></b><button id="more">+</button></div><button class="wide primary" id="save"></button>';
  function current(){
    const adds=[...modal.querySelectorAll('[data-add]:checked')].map(n=>p.additions[n.dataset.add]);
    const removes=[...modal.querySelectorAll('[data-remove]:checked')].map(n=>p.removals[n.dataset.remove]);
    return {productId:p.id,name:p.name,quantity:qty,adds,removes,cents:qty*(p.priceCents+adds.reduce((s,a)=>s+a.cents,0))};
  }
  function update(){
    const i=current();$('qty').textContent=qty;
    $('save').disabled=i.adds.some(a=>i.removes.includes(a.name));
    $('save').textContent=$('save').disabled?'Revise as opções em conflito':(prev?'Salvar':'Adicionar')+' · '+money(i.cents);
  }
  $('less').onclick=()=>{qty=Math.max(1,qty-1);update()};$('more').onclick=()=>{qty=Math.min(99,qty+1);update()};
  modal.onchange=update;$('close').onclick=()=>modal.close();
  $('save').onclick=()=>{if(prev)items[index]=current();else items.push(current());modal.close();prev?checkout():draw()};
  update();modal.showModal();
}
function lines(rows,edit){
  return rows.map((i,n)=>'<div class="line"><div class="row"><b>'+i.quantity+' × '+esc(i.name)+'</b><strong>'+money(i.cents)+'</strong></div><small>'+esc([...i.adds.map(a=>'+ '+a.name),...i.removes.map(r=>'Sem '+r)].join(' · '))+'</small>'+(edit?'<button data-edit="'+n+'">Editar</button> <button data-delete="'+n+'">Excluir</button>':'')+'</div>').join('');
}
const deliveryForm = `
  <div id="delivery" hidden>
    <label>CEP<input name="cep" autocomplete="postal-code" inputmode="numeric" maxlength="9" pattern="[0-9]{5}-?[0-9]{3}" placeholder="00000-000" aria-describedby="postalInfo"></label>
    <div id="postalInfo" role="status" aria-live="polite"></div>
    <div id="missingAddress" hidden>
      <label>Rua ou avenida<input name="street" maxlength="80"></label>
      <label>Bairro<input name="district" maxlength="45"></label>
      <label>Cidade e UF<input name="city" maxlength="45"></label>
    </div>
    <div id="house" hidden>
      <label>Número<input name="houseNumber" inputmode="numeric" maxlength="8" pattern="[0-9]{1,7}[A-Za-z]?" placeholder="Ex. 225"></label>
      <label>Complemento (opcional)<input name="extra" autocomplete="address-line2" maxlength="50" placeholder="Bloco, apartamento, casa ou referência"></label>
    </div>
  </div>`;
let destination={};
async function lookupPostal(code){
  const response=await fetch('https://viacep.com.br/ws/'+code+'/json/',{signal:AbortSignal.timeout(7000),referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('unavailable');
  const data=await response.json();
  if(data.erro||code==='00000000')return null;
  if(!data.localidade||data.cep&&data.cep.replace(/\D/g,'')!==code)throw Error('unavailable');
  return {street:(data.logradouro||'').trim(),district:(data.bairro||'').trim(),city:[data.localidade,data.uf].filter(Boolean).join(' - ')};
}
function bindDelivery(form){
  const f=form.elements,fields=['street','district','city','houseNumber','extra'];
  const info=$('postalInfo'),reviewButton=$('reviewOrder');
  let seq=0;
  f.cep.value=destination.code||'';
  for(const k of fields)f[k].value=destination[k]||'';
  function snapshot(){
    for(const k of fields)destination[k]=f[k].value.trim();
    const {street,houseNumber,district,city,extra}=destination;
    details={channel:f.channel.value,payment:f.payment.value};
    if(details.channel==='Delivery'){
      details.cep=destination.code;
      details.address=[street,houseNumber,district,city,extra].filter(Boolean).join(', ');
    }
  }
  function renderAddress(){
    const delivery=f.channel.value==='Delivery';
    const ready=delivery&&destination.status==='ready';
    $('delivery').hidden=!delivery;$('pickup').hidden=delivery;
    f.cep.required=delivery;f.cep.disabled=!delivery;
    $('house').hidden=!ready;
    let missing=false;
    for(const k of fields){
      const locationField=k!=='houseNumber'&&k!=='extra';
      const editable=ready&&(!locationField||!destination.postal[k]);
      f[k].disabled=!editable;
      f[k].required=editable&&k!=='extra';
      if(locationField){
        f[k].parentElement.hidden=!editable;
        missing=missing||editable;
      }
    }
    $('missingAddress').hidden=!missing;
    const summary=ready?Object.values(destination.postal).filter(Boolean).join(', '):'';
    info.textContent=ready?(summary?[summary,missing?'Complete os dados que faltam.':''].filter(Boolean).join(' · '):'Consulta indisponível. Preencha o endereço manualmente.'):destination.message||'';
    f.cep.setCustomValidity(delivery&&destination.status==='invalid'?destination.message:'');
    reviewButton.disabled=delivery&&!ready;
    $('fee').textContent=delivery&&['Crédito','Débito'].includes(f.payment.value)?'Maquininha na entrega + R$ 2,00':'';
    snapshot();
  }
  async function refresh(){
    const digits=f.cep.value.replace(/\D/g,'').slice(0,8);
    const code=digits.length===8?digits.slice(0,5)+'-'+digits.slice(5):digits;
    if(f.cep.value!==code)f.cep.value=code;
    if(code!==destination.code){
      seq++;destination={code};
      for(const k of fields)f[k].value='';
    }
    if(f.channel.value!=='Delivery'||digits.length!==8||destination.status==='ready'||destination.status==='invalid'||destination.status==='loading'){
      renderAddress();return;
    }
    const ticket=++seq;
    destination.status='loading';destination.message='Buscando endereço…';renderAddress();
    try{
      const postal=await lookupPostal(digits);
      if(ticket!==seq||!form.isConnected)return;
      if(!postal){
        destination.status='invalid';destination.message='CEP não encontrado. Confira os oito dígitos.';renderAddress();return;
      }
      destination.postal=postal;
    }catch{
      if(ticket!==seq||!form.isConnected)return;
      destination.postal={street:'',district:'',city:''};
    }
    for(const [k,v] of Object.entries(destination.postal))f[k].value=v;
    destination.status='ready';renderAddress();
    if(document.activeElement===f.cep&&f.channel.value==='Delivery')fields.map(k=>f[k]).find(field=>!field.disabled)?.focus();
  }
  form.oninput=refresh;
  f.cep.onchange=refresh;
  form.onsubmit=e=>{
    e.preventDefault();snapshot();
    if(details.channel==='Delivery'&&(destination.status!=='ready'||!destination.street||!destination.district||!destination.city||!destination.houseNumber))return;
    submit('quote');
  };
  if(destination.status==='loading')destination.status='';
  return refresh();
}
function checkout(){
  page('<button id="menu">‹ Cardápio</button><section id="cart"><h2>Sua sacola</h2>'+lines(items,true)+'<div class="row total">Produtos <span>'+money(subtotal())+'</span></div></section>'+
    '<form id="form"><section><h2>Como vai receber?</h2><select name="channel" aria-label="Modalidade"><option value="Balcão">Retirar no Prensa</option><option value="Delivery">Entrega</option></select><p id="pickup">'+esc(catalog.storeAddress)+'</p>'+deliveryForm+'<label>Pagamento ao receber<select name="payment"><option>Pix</option><option>Dinheiro</option><option>Crédito</option><option>Débito</option></select></label><small id="fee"></small></section><button id="reviewOrder" class="wide primary">Revisar pedido</button></form><button class="wide" id="back">Continuar no WhatsApp</button>');
  $('menu').onclick=browse;
  $('cart').onclick=e=>{const d=e.target.dataset;if(d.edit!=null)customize(product(items[d.edit].productId),Number(d.edit));if(d.delete!=null){items.splice(Number(d.delete),1);items.length?checkout():browse()}};
  const form=$('form');
  for(const name of ['channel','payment'])if(details[name])form.elements[name].value=details[name];
  bindDelivery(form);
  $('back').onclick=()=>submit('back');
}
function review(result){
  const s=result.summary;
  page('<section><h2>Confira seu pedido</h2>'+lines(s.items,false)+'<p>'+esc(s.channel==='Delivery'?s.address+' · CEP '+s.cep:'Retirada no Prensa')+'</p><p>'+esc(s.payment)+' ao receber</p>'+
    [['Produtos',s.subtotal],['Frete',s.freight],['Maquininha',s.fee],['Desconto',-s.discount]].filter(([k,v])=>v||k==='Frete'&&s.channel==='Delivery').map(([k,v])=>'<div class="row">'+k+'<span>'+money(v)+'</span></div>').join('')+
    '<div class="row total">Total <span>'+money(s.total)+'</span></div></section><button class="wide primary" id="confirm">Confirmar pedido</button><button class="wide" id="edit">Alterar pedido</button>');
  $('confirm').onclick=()=>submit('confirm',result.review);$('edit').onclick=checkout;
}
function done(text){page('<section><h2>'+esc(text)+'</h2><p>Você pode fechar esta página.</p></section>')}
async function submit(action,reviewId){
  if(busy)return;
  busy=true;view.inert=true;notice.textContent='Consultando o Prensa…';window.scrollTo(0,0);
  try{
    const id=crypto.randomUUID();
    let result=await api('send',{action,id,data:{...details,items,review:reviewId}});
    for(let n=0;result.waiting&&n<24;n++){await new Promise(r=>setTimeout(r,1800));result=await api('result',{id})}
    if(result.waiting)throw Error('A loja ainda não respondeu. Confira a conversa antes de tentar novamente.');
    if(result.done)done(result.done);else review(result);
  }catch(e){notice.textContent=e.message;if(e.message.includes('Fora da área')){const a=document.createElement('a');a.href='/api/rota';a.target='_blank';a.rel='noopener';a.textContent='Como chegar lá';notice.append(a)}}
  finally{busy=false;view.inert=false}
}
async function start(){
  if(!/^[a-f0-9-]{36}$/.test(key)){notice.textContent='Peça o link do cardápio na conversa do WhatsApp.';return}
  try{
    catalog=await api('read');
    if(catalog.done)return done(catalog.done.done);
    items=catalog.items;
    details={channel:catalog.channel||'Balcão',payment:['Pix','Dinheiro','Crédito','Débito'].includes(catalog.payment)?catalog.payment:'Pix'};
    browse();
  }catch(e){notice.textContent=e.message}
}
start();
