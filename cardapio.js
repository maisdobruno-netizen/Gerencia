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
function checkout(){
  page('<button id="menu">‹ Cardápio</button><section id="cart"><h2>Sua sacola</h2>'+lines(items,true)+'<div class="row total">Produtos <span>'+money(subtotal())+'</span></div></section>'+
    '<form id="form"><section><h2>Como vai receber?</h2><select name="channel" aria-label="Modalidade"><option value="Balcão">Retirar no Prensa</option><option value="Delivery">Entrega</option></select><p id="pickup">'+esc(catalog.storeAddress)+'</p><div id="delivery"><label>CEP<input name="cep" inputmode="numeric" pattern="[0-9]{5}-?[0-9]{3}" maxlength="9" placeholder="00000-000"></label><label>Rua, número, bairro e cidade<input name="address" maxlength="240" placeholder="Rua Exemplo, 123, Centro, Americana"></label></div><label>Pagamento ao receber<select name="payment"><option>Pix</option><option>Dinheiro</option><option>Crédito</option><option>Débito</option></select></label><small id="fee"></small></section><button class="wide primary">Revisar pedido</button></form><button class="wide" id="back">Continuar no WhatsApp</button>');
  $('menu').onclick=browse;
  $('cart').onclick=e=>{const d=e.target.dataset;if(d.edit!=null)customize(product(items[d.edit].productId),Number(d.edit));if(d.delete!=null){items.splice(Number(d.delete),1);items.length?checkout():browse()}};
  const form=$('form'),f=form.elements;
  for(const name of ['channel','address','cep','payment'])if(details[name])f[name].value=details[name];
  form.oninput=()=>{
    details=Object.fromEntries(new FormData(form));
    const delivery=details.channel==='Delivery';
    $('delivery').hidden=!delivery;$('pickup').hidden=delivery;f.address.required=f.cep.required=delivery;
    f.address.disabled=f.cep.disabled=!delivery;
    $('fee').textContent=delivery&&['Crédito','Débito'].includes(details.payment)?'Maquininha na entrega + R$ 2,00':'';
  };
  form.oninput();
  form.onsubmit=e=>{e.preventDefault();submit('quote')};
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
