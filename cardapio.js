'use strict';
const key=location.hash.slice(1),$=id=>document.getElementById(id),view=$('view'),notice=$('notice'),modal=$('options'),footer=document.querySelector('footer');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function normalizeBrazilWhatsApp(value){
  let digits=String(value||'').replace(/\D/g,'');
  if(digits.startsWith('55')&&(digits.length===12||digits.length===13))digits=digits.slice(2);
  if(digits.startsWith('0')&&(digits.length===11||digits.length===12))digits=digits.slice(1);
  return digits;
}
function validBrazilWhatsApp(value){
  const digits=normalizeBrazilWhatsApp(value);
  return /^[1-9]\d(?:9\d{8}|[2-5]\d{7})$/.test(digits);
}
function formatBrazilWhatsApp(value){
  const digits=normalizeBrazilWhatsApp(value),ddd=digits.slice(0,2),number=digits.slice(2);
  if(!validBrazilWhatsApp(digits))return String(value||'');
  return '('+ddd+') '+(number.length===9?number.slice(0,5)+'-'+number.slice(5):number.slice(0,4)+'-'+number.slice(4));
}
let catalog,items=[],search='',details={},busy=false;
async function api(op,fields={}){
  if(globalThis.orderPractice)return globalThis.orderPractice.menu({key,op,...fields});
  const res=await fetch('/api/menu-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,op,...fields}),signal:AbortSignal.timeout(12000)});
  const result=await res.json();
  if(!res.ok||result.error)throw Error(result.error||'Não foi possível acessar o pedido.');
  return result;
}
const product=id=>catalog.products.find(p=>p.id===id);
const preview=key==='previa';
const artwork=['X-Burger','X-Salada','X-Samburá','X-Bacon','X-Carrinho','X-Vegetariano','X-Franbacon','X-Frango Empanado','X-Hot Dog Prensado','Fritas Tradicionais','Fritas com Cheddar e Bacon','Refrigerante Lata 350 ml','Água 500 ml','Suco de Laranja','Bolo Gelado Individual'];
const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
const bagIcon=icon('M4 7h16l1 14H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3');
const scooter=icon('M2 16a3 3 0 1 0 6 0 3 3 0 1 0-6 0m14 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M3 9h7l2 5h3l2-4-2-6h-3M8 16h5l3-4');
function photo(p){
  const n=artwork.indexOf(p.name);
  const art=n<0?'':'<span class="illustration" style="background-position:'+((n%4)*100/3)+'% '+(Math.floor(n/4)*100/3)+'%"></span>';
  const image=/^https:\/\//i.test(p.photo||'')||/^\/catalog-photos\/[a-z0-9-]+\.webp$/i.test(p.photo||'')?'<img loading="lazy" alt="" src="'+esc(p.photo)+'">':'';
  return '<span class="tile" aria-hidden="true">'+art+image+'<i>+</i></span>';
}
const subtotal=()=>items.reduce((sum,i)=>sum+i.cents,0);
function page(html,home=false){
  footer.hidden=true;notice.textContent='';view.innerHTML=html;window.scrollTo(0,0);
  for(const id of ['find','favorite','goBack'])$(id).hidden=!home;
}
function dialog(title,html){
  modal.onchange=null;
  modal.innerHTML='<div class="row"><h2 id="dialogTitle">'+esc(title)+'</h2><button id="close" aria-label="Fechar">×</button></div>'+html;
  $('close').onclick=()=>modal.close();
  modal.showModal();
}
function storeInfo(){
  dialog('Prensa Americana','<p>'+esc(catalog.storeAddress)+'</p><small>Ambiente de simulação. Imagens ilustrativas.</small><a class="wide" href="/api/rota" target="_blank" rel="noopener">Como chegar lá</a>');
}
function addressDialog(){
  if(details.channel==='Balcão')return storeInfo();
  const before={details:{...details},destination:{...destination}};
  dialog('Endereço de entrega','<form id="destination"><input type="hidden" name="channel" value="Delivery"><input type="hidden" name="payment" value="'+esc(details.payment)+'"><p hidden id="pickup"></p>'+deliveryForm+'<small id="fee"></small><button class="wide primary" id="reviewOrder">Salvar endereço</button></form>');
  const form=$('destination');
  let saved=false;
  modal.addEventListener('close',()=>{
    form.remove();
    if(!saved){details=before.details;destination=before.destination}
    updateAddress();
  },{once:true});
  bindDelivery(form,()=>{saved=true;modal.close()});
  form.elements.cep.focus();
}
function updateAddress(){
  const pickup=details.channel==='Balcão';
  $('pickupMode').setAttribute('aria-pressed',String(pickup));
  $('deliveryMode').setAttribute('aria-pressed',String(!pickup));
  $('place').textContent=pickup?catalog.storeAddress:details.address||'Informe seu endereço';
}
let menuScroll=0;
function browse(){
  page('<div class="fulfill"><div class="modes"><button id="deliveryMode">'+scooter+'Entrega</button><button id="pickupMode">'+bagIcon+'Retirada</button></div>'+
    '<button id="address">'+icon('M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM9 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0')+'<span id="place"></span>'+icon('m8 4 8 8-8 8')+'</button></div>'+
    '<input type="search" id="search" placeholder="Buscar no cardápio" aria-label="Buscar no cardápio"><nav id="categories" aria-label="Categorias"></nav><div id="dishes"></div>',true);
  $('info').onclick=storeInfo;
  $('address').onclick=addressDialog;
  $('deliveryMode').onclick=()=>{details.channel='Delivery';updateAddress()};
  $('pickupMode').onclick=()=>{details.channel='Balcão';updateAddress()};
  updateAddress();
  const input=$('search'),fav=$('favorite');
  input.value=search;
  input.hidden=!search;
  $('find').setAttribute('aria-expanded',String(!input.hidden));
  $('find').onclick=()=>{
    input.hidden=!input.hidden;
    $('find').setAttribute('aria-expanded',String(!input.hidden));
    if(input.hidden){input.value=search='';draw()}else input.focus();
  };
  input.oninput=()=>{search=input.value;draw()};
  input.onkeydown=e=>{if(e.key==='Escape')$('find').click()};
  try{fav.setAttribute('aria-pressed',String(localStorage.getItem('prensa-favorito')==='true'))}catch{}
  fav.onclick=()=>{
    const next=String(fav.getAttribute('aria-pressed')!=='true');
    fav.setAttribute('aria-pressed',next);
    try{localStorage.setItem('prensa-favorito',next)}catch{}
  };
  $('goBack').onclick=()=>{
    if(!input.hidden)return $('find').click();
    if(preview||!items.length){
      if(window.self===window.top&&history.length>1)history.back();
      else dialog('Voltar','<p>Você pode fechar esta página e continuar na conversa do WhatsApp.</p>');
      return;
    }
    dialog('Voltar ao WhatsApp','<p>Você pode continuar pela conversa com os itens da sacola.</p><button id="returnChat" class="primary wide">Continuar no WhatsApp</button>');
    $('returnChat').onclick=()=>{modal.close();submit('back')};
  };
  draw();
  if(menuScroll)window.scrollTo(0,menuScroll);
}
const searchable=s=>norm(s).replace(/[- ]+/g,' ').trim();
const groupLabel=g=>g==='Acompanhamentos'?'Porções':g;
function draw(){
  const groups=new Map();
  for(const p of catalog.products){
    const g=p.category||'Outros';
    if(!searchable([p.name,p.ingredients,p.description,g,groupLabel(g)].join(' ')).includes(searchable(search)))continue;
    if(!groups.has(g))groups.set(g,[]);
    groups.get(g).push(p);
  }
  const tabs=$('categories'),dishes=$('dishes');
  tabs.hidden=!groups.size;
  tabs.innerHTML=[...groups.keys()].map((g,i)=>'<button data-group="'+i+'" aria-current="'+(i===0)+'">'+esc(groupLabel(g))+'</button>').join('');
  dishes.innerHTML=[...groups].map(([g,products],i)=>'<h2 id="group'+i+'">'+esc(groupLabel(g))+'</h2><div class="grid">'+products.map(p=>
    '<button class="dish" data-product="'+p.id+'"><span><b>'+esc(p.name)+'</b><small>'+esc(p.ingredients||p.description||p.portion)+'</small><strong>'+money(p.priceCents)+'</strong></span>'+photo(p)+'</button>').join('')+'</div>').join('')||'<p>Nenhum item encontrado.</p>';
  dishes.insertAdjacentHTML('beforeend','<p>Imagens ilustrativas • '+(preview?'Prévia do cardápio. Para pedir, use o link enviado pelo WhatsApp.':'Ambiente de simulação')+'</p>');
  tabs.onclick=e=>{
    if(e.target.dataset.group==null)return;
    $('group'+e.target.dataset.group).scrollIntoView({block:'start'});
    tabs.dataset.selectedAt=String(window.scrollY);
    markTab(e.target);
  };
  dishes.onclick=e=>{const btn=e.target.closest('[data-product]');if(btn)customize(product(Number(btn.dataset.product)))};
  updateBag();
}
function markTab(next){
  const current=$('categories').querySelector('[aria-current=true]');
  if(current===next||!next)return;
  current?.setAttribute('aria-current','false');
  next.setAttribute('aria-current','true');
  const tabs=$('categories');
  tabs.scrollLeft=next.offsetLeft-(tabs.clientWidth-next.offsetWidth)/2;
}
function trackCategory(){
  const tabs=$('categories');
  if(!tabs||tabs.hidden)return;
  if(Number(tabs.dataset.selectedAt)===window.scrollY)return;
  delete tabs.dataset.selectedAt;
  const headings=$('dishes').querySelectorAll('h2');
  let index=0;
  headings.forEach((heading,i)=>{if(heading.getBoundingClientRect().top<=70)index=i});
  if(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-2)index=headings.length-1;
  markTab(tabs.children[index]);
}
function updateBag(){
  footer.hidden=!items.length;
  if(!items.length)return;
  $('bag').innerHTML='<span>'+bagIcon+'<b>'+items.reduce((n,i)=>n+i.quantity,0)+'</b></span> Ver sacola <strong>'+money(subtotal())+'</strong>';
  $('bag').onclick=()=>{menuScroll=window.scrollY;checkout()};
}
function customize(p,index=-1){
  const prev=items[index];let qty=prev?.quantity||1;
  modal.innerHTML='<div class="row productTitle"><h2 id="dialogTitle">'+esc(p.name)+'</h2><button id="close" aria-label="Fechar">×</button></div><div class="choices">'+photo(p)+'<p>'+esc(p.ingredients||p.description)+'</p><small>'+esc(p.allergens)+'</small>'+
    (p.additions.length?'<h3>Adicionais</h3>':'')+p.additions.map((a,i)=>'<label class="row"><span><input type="checkbox" data-add="'+i+'" '+(prev?.adds.some(b=>b.name===a.name)?'checked':'')+'> '+esc(a.name)+'</span> + '+money(a.cents)+'</label>').join('')+
    (p.removals.length?'<h3>Retirar</h3>':'')+p.removals.map((r,i)=>'<label><input type="checkbox" data-remove="'+i+'" '+(prev?.removes.includes(r)?'checked':'')+'> Sem '+esc(r)+'</label>').join('')+
    '</div><div class="addRow"><div class="row"><button id="less" aria-label="Diminuir quantidade">−</button><b id="qty"></b><button id="more" aria-label="Aumentar quantidade">+</button></div><button class="primary" id="save" aria-live="polite"></button></div>';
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
  modal.addEventListener('close',()=>{modal.onchange=null},{once:true});
  modal.onchange=update;$('close').onclick=()=>modal.close();
  $('save').onclick=()=>{if(prev)items[index]=current();else items.push(current());modal.close();prev?checkout():updateBag()};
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
      <label>Observação para o motoboy (opcional)<textarea name="deliveryNotes" maxlength="300" rows="2" placeholder="Referência para encontrar o endereço"></textarea></label>
    </div>
  </div>`;
let destination={};
async function lookupPostal(code){
  const response=globalThis.orderPractice?Response.json(globalThis.orderPractice.postal(code)):await fetch('https://viacep.com.br/ws/'+code+'/json/',{signal:AbortSignal.timeout(7000),referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('unavailable');
  const data=await response.json();
  if(data.erro||code==='00000000')return null;
  if(!data.localidade||data.cep&&data.cep.replace(/\D/g,'')!==code)throw Error('unavailable');
  return {street:(data.logradouro||'').trim(),district:(data.bairro||'').trim(),city:[data.localidade,data.uf].filter(Boolean).join(' - ')};
}
function bindDelivery(form,onSave=()=>submit('quote')){
  const f=form.elements,fields=['street','district','city','houseNumber','extra'];
  const info=$('postalInfo'),reviewButton=$('reviewOrder');
  let seq=0;
  f.cep.value=destination.code||'';
  for(const k of fields)f[k].value=destination[k]||'';
  f.deliveryNotes.value=destination.deliveryNotes||'';
  function snapshot(){
    for(const k of fields)destination[k]=f[k].value.trim();
    destination.deliveryNotes=f.deliveryNotes.value.trim();
    const {street,houseNumber,district,city,extra}=destination;
    details={channel:f.channel.value,payment:f.payment.value,deliveryNotes:destination.deliveryNotes,whatsapp:f.whatsapp?normalizeBrazilWhatsApp(f.whatsapp.value):details.whatsapp||''};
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
  f.whatsapp.oninput=()=>{f.whatsapp.setCustomValidity('');snapshot()};
  f.whatsapp.onblur=()=>{if(validBrazilWhatsApp(f.whatsapp.value))f.whatsapp.value=formatBrazilWhatsApp(f.whatsapp.value);snapshot()};
  f.cep.onchange=refresh;
  form.onsubmit=e=>{
    e.preventDefault();snapshot();
    if(f.whatsapp){
      const digits=normalizeBrazilWhatsApp(f.whatsapp.value);
      if(!validBrazilWhatsApp(digits)){f.whatsapp.setCustomValidity('Informe um celular com DDD. Ex.: (19) 99999-9999.');f.whatsapp.reportValidity();return}
      f.whatsapp.setCustomValidity('');
      details.whatsapp=digits;
    }
    if(details.channel==='Delivery'&&(destination.status!=='ready'||!destination.street||!destination.district||!destination.city||!destination.houseNumber))return;
    onSave();
  };
  if(destination.status==='loading')destination.status='';
  return refresh();
}
function checkout(){
  const paymentChoices=(catalog.onlinePaymentAvailable?'<option value="Online">Pagamento online via PagBank · recomendado</option>':'')+
    '<option value="Pix">Pix</option><option value="Dinheiro">Dinheiro</option><option value="Crédito">Maquininha crédito</option><option value="Débito">Maquininha débito</option>';
  page('<button id="menu">‹ Cardápio</button><section id="cart"><h2>Sua sacola</h2>'+lines(items,true)+'<div class="row total">Produtos <span>'+money(subtotal())+'</span></div></section>'+
    '<form id="form"><section><h2>Como vai receber?</h2><select name="channel" aria-label="Modalidade"><option value="Balcão">Retirar no Prensa</option><option value="Delivery">Entrega</option></select><p id="pickup">'+esc(catalog.storeAddress)+'</p>'+deliveryForm+'<label>Forma de pagamento<select name="payment">'+paymentChoices+'</select></label><small id="fee"></small><label>WhatsApp para receber atualizações<input name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="(19) 99999-9999" required></label><small>'+(globalThis.orderPractice?'Use um celular fictício com DDD. As atualizações aparecem no painel de testes.':'Usaremos esse número para as atualizações do pedido.')+'</small></section><button id="reviewOrder" class="wide primary">Enviar pedido</button></form><button class="wide" id="back">Continuar no WhatsApp</button>');
  $('menu').onclick=browse;
  $('cart').onclick=e=>{const d=e.target.dataset;if(d.edit!=null)customize(product(items[d.edit].productId),Number(d.edit));if(d.delete!=null){items.splice(Number(d.delete),1);items.length?checkout():browse()}};
  const form=$('form');
  for(const name of ['channel','payment'])if(details[name])form.elements[name].value=details[name];
  form.elements.whatsapp.value=details.whatsapp||catalog.whatsapp||'';
  bindDelivery(form);
  if(preview){
    $('back').hidden=true;
    $('reviewOrder').textContent='Prévia • Peça pelo link do WhatsApp';
    $('reviewOrder').type='button';
    $('reviewOrder').onclick=()=>dialog('Prévia do cardápio','<p>Para fazer o pedido, abra o link enviado pelo WhatsApp.</p>');
  }else $('back').onclick=()=>submit('back');
}
function review(result){
  const s=result.summary;
  page('<section><h2>Confira seu pedido</h2>'+lines(s.items,false)+'<p>'+esc(s.channel==='Delivery'?s.address+' · CEP '+s.cep:'Retirada no Prensa')+'</p>'+(s.deliveryNotes||details.deliveryNotes?'<p>Observação para o motoboy: '+esc(s.deliveryNotes||details.deliveryNotes)+'</p>':'')+'<p>'+esc(s.payment==='Online'?'Pagamento online via PagBank':s.payment+' ao receber')+'</p>'+
    [['Produtos',s.subtotal],['Frete',s.freight],['Maquininha',s.fee],['Desconto',-s.discount]].filter(([k,v])=>v||k==='Frete'&&s.channel==='Delivery').map(([k,v])=>'<div class="row">'+k+'<span>'+money(v)+'</span></div>').join('')+
    '<div class="row total">Total <span>'+money(s.total)+'</span></div></section><button class="wide primary" id="confirm">Confirmar pedido</button><button class="wide" id="edit">Alterar pedido</button>');
  if(s.payment==='Dinheiro'){
    $('confirm').insertAdjacentHTML('beforebegin','<label>Precisa de troco?<select id="changeChoice"><option value="">Selecione</option><option value="no">Sem troco</option><option value="yes">Sim, preciso</option></select></label><label id="cashField" hidden>Troco para quanto? (R$)<input id="cashAmount" inputmode="decimal" placeholder="100,00"></label>');
    $('changeChoice').onchange=()=>{$('cashField').hidden=$('changeChoice').value!=='yes'};
  }
  $('confirm').onclick=()=>{
    if(s.payment==='Dinheiro'){
      const choice=$('changeChoice').value,raw=$('cashAmount').value.trim();
      if(!choice){notice.textContent='Selecione se precisa de troco.';$('changeChoice').focus();return}
      if(choice==='yes'&&(!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(raw)||Math.round(Number(raw.replace(',','.'))*100)<s.total)){
        notice.textContent='O valor entregue precisa cobrir o total de '+money(s.total)+'.';$('cashAmount').focus();return;
      }
      details.cashTenderedCents=choice==='yes'?Math.round(Number(raw.replace(',','.'))*100):0;
    }
    submit('confirm',result.review);
  };$('edit').onclick=checkout;
}
function safePagBankUrl(value){
  try{
    const url=new URL(value);
    const hosts=['pagamento.pagbank.com.br','sandbox.pagamento.pagbank.com.br','pagamento.sandbox.pagbank.com.br','sandbox.pagseguro.uol.com.br','pagamento.sandbox.pagseguro.uol.com.br','pagamento.pagseguro.uol.com.br'];
    return url.protocol==='https:'&&hosts.includes(url.hostname)&&!url.username&&!url.password&&!url.port?url.href:'';
  }catch{return ''}
}
function done(text,paymentUrl='',paymentStatus='',practiceId=''){
  const href=safePagBankUrl(paymentUrl);
  const simulated=globalThis.orderPractice&&/^[a-f0-9-]{36}$/.test(practiceId);
  const paymentNote=simulated?'<a class="wide primary" href="'+esc(globalThis.orderPractice.paymentLink(practiceId))+'" target="_blank" rel="noopener">Abrir pagamento simulado</a>':href?'<p>Depois de pagar, aguarde a confirmação do PagBank.</p><a class="wide primary" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">Pagar agora pelo PagBank</a>':
    paymentStatus==='needs_review'?'<p role="status">O pedido está salvo, mas o link não ficou pronto. Não refaça o pedido; a loja vai verificar o pagamento.</p>':'';
  page('<section><h2>'+esc(text)+'</h2>'+paymentNote+'<p>Você pode fechar esta página. '+(globalThis.orderPractice?'Acompanhe as atualizações no painel de testes.':'Acompanhe as atualizações pelo WhatsApp informado.')+'</p></section>')
}
async function sendJob(action,data){
  const id=crypto.randomUUID();
  let result=await api('send',{action,id,data});
  for(let n=0;result.waiting&&n<24;n++){await new Promise(r=>setTimeout(r,globalThis.orderPractice?250:1800));result=await api('result',{id})}
  if(result.waiting)throw Error('A loja ainda não respondeu. Confira a conversa antes de tentar novamente.');
  if(result.error)throw Error(result.error);
  return result;
}
async function submit(action,reviewId){
  if(busy||preview)return;
  busy=true;view.inert=true;notice.textContent='Enviando o pedido ao Prensa…';window.scrollTo(0,0);
  try{
    let result=await sendJob(action,{...details,items,review:reviewId});
    if(action==='quote'&&result.review&&details.payment==='Dinheiro'){
      notice.textContent='Confira o total e informe se precisa de troco.';review(result);return;
    }
    if(action==='quote'&&result.review){
      notice.textContent='Pedido enviado. Aguardando o aceite da equipe…';
      result=await sendJob('confirm',{...details,items,review:result.review});
    }
    if(result.done)done(result.done,result.paymentUrl,result.paymentStatus,result.practiceId);else if(result.error)throw Error(result.error);else throw Error('Não foi possível concluir o pedido. Volte à conversa do WhatsApp.');
  }catch(e){notice.textContent=e.message;if(e.message.includes('Fora da área')){const a=document.createElement('a');a.href='/api/rota';a.target='_blank';a.rel='noopener';a.textContent='Como chegar lá';notice.append(a)}}
  finally{busy=false;view.inert=false}
}
// Preview uses only the public demonstration menu. It never opens an order session.
async function sampleMenu(){
  const html=await (await fetch('/',{cache:'no-store'})).text();
  const match=html.match(/const menuSeed=(\[[\s\S]*?\]);/);
  if(!match)throw Error('Prévia indisponível. Abra o link da conversa.');
  const products=JSON.parse(match[1]).filter(p=>p.active).map(p=>({...p,priceCents:Math.round(p.price*100),
    additions:p.additions.split(';').filter(Boolean).map(a=>{const [name,price]=a.split('|');return {name,cents:Math.round(Number(price)*100)}}),
    removals:p.removals.split(';').filter(Boolean)}));
  return {products,items:[],storeAddress:'Rua das Paineiras, 225, Jardim São Paulo, Americana - SP, 13468-060'};
}
async function start(){
  if(!preview&&!/^[a-f0-9-]{36}$/.test(key)){notice.textContent='Peça o link do cardápio na conversa do WhatsApp.';return}
  try{
    catalog=preview?await sampleMenu():await api('read');
    if(catalog.done)return done(catalog.done.done,catalog.done.paymentUrl,catalog.done.paymentStatus,catalog.done.practiceId);
    items=catalog.items;
    details={channel:catalog.channel||'Delivery',payment:catalog.onlinePaymentAvailable?'Online':['Pix','Dinheiro','Crédito','Débito'].includes(catalog.payment)?catalog.payment:'Pix'};
    if(globalThis.orderPractice)$('status').textContent='Simulação local';
    else if(preview)$('status').textContent='Prévia';
    window.addEventListener('scroll',trackCategory,{passive:true});
    document.addEventListener('error',e=>{if(e.target.matches?.('.tile img'))e.target.remove()},true);
    browse();
  }catch(e){notice.textContent=e.message}
}
start();
