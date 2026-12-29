// Local customer registry. DDD and subscriber number identify the customer; old name-only orders
// are never automatically attributed to an identified customer.
const crmStorageKey='gerencia-customers-v1';
function readCustomers(){
  try{const value=JSON.parse(localStorage.getItem(crmStorageKey)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}
}
function customerProfile(phone){
  const key=normalizeCustomerPhone(phone);
  if(!key)return null;
  const entries=orders.filter(o=>!o.demoBatch&&normalizeCustomerPhone(o.customerPhone)===key);
  const saved=readCustomers()[key]||{};
  const last=entries.slice().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0))[0];
  const addresses=[...new Set([...(saved.addresses||[]),...entries.filter(o=>o.address).map(o=>[o.address,o.cep].filter(Boolean).join(' · '))])];
  const purchases=entries.filter(o=>o.stage===5&&!o.cancelledAt);
  const total=purchases.reduce((s,o)=>s+(Number.isFinite(o.total)?Math.round(o.total*100):0),0);
  const favorites=new Map();
  for(const order of purchases)for(const item of order.items||[])favorites.set(item.name,(favorites.get(item.name)||0)+(item.quantity||1));
  return {phone:key,name:saved.name||last?.customer||'',email:saved.email||'',birth:saved.birth||'',notes:saved.notes||'',addresses,entries,purchases,total,ticket:purchases.length?total/purchases.length:0,lastPurchase:Math.max(0,...purchases.map(o=>o.completedAt||o.createdAt||0)),favorites:[...favorites].sort((a,b)=>b[1]-a[1]).slice(0,5)};
}
function saveCustomerProfile(phone,fields){
  const key=normalizeCustomerPhone(phone);
  if(!key)throw Error('Confira o DDD e o telefone.');
  const all=readCustomers();
  all[key]={...all[key],...fields,phone:key};
  localStorage.setItem(crmStorageKey,JSON.stringify(all));
  return key;
}
function customerPhoneLabel(phone){const {ddd,number}=customerPhoneParts(phone);return number?'('+ddd+') '+number.slice(0,-4)+'-'+number.slice(-4):'';}
function customerProfiles(){
  const keys=new Set([...Object.keys(readCustomers()),...orders.filter(o=>!o.demoBatch).map(o=>normalizeCustomerPhone(o.customerPhone))].filter(Boolean));
  return [...keys].map(customerProfile).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.phone.localeCompare(b.phone));
}
let crmQuery='',posDDD='19',posCustomerPhone='',posCustomerName='';
function crmRows(){
  const q=crmQuery.trim().toLowerCase(),digits=q.replace(/\D/g,'');
  const profiles=customerProfiles().filter(p=>!q||p.name.toLowerCase().includes(q)||(digits&&customerPhoneLabel(p.phone).replace(/\D/g,'').includes(digits)));
  return profiles.map(p=>'<tr><td><button onclick="openCustomerProfile(\''+p.phone+'\')">'+esc(p.name||'Sem nome')+'</button></td><td>'+customerPhoneLabel(p.phone)+'</td><td>'+p.purchases.length+'</td><td>'+money(p.total/100)+'</td><td>'+crmDate(p.lastPurchase)+'</td></tr>').join('')||'<tr><td colspan="5">Nenhum cliente identificado.</td></tr>';
}
function crmDate(at){return at?new Date(at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):'—';}
function crmView(){
  screen.innerHTML='<article>'+(typeof loyaltySummary==='function'?loyaltySummary():'')+'<div class="crm-toolbar"><input type="search" placeholder="Nome ou telefone com ou sem DDD" aria-label="Buscar clientes" value="'+esc(crmQuery)+'" oninput="crmQuery=this.value;document.querySelector(\'#crmRows\').innerHTML=crmRows()"><button class="primary" onclick="openCustomerProfile()">Novo cliente</button></div><small>Cadastro local neste aparelho · '+customerProfiles().length+' clientes. Pedidos sem telefone precisam ser identificados manualmente.</small><div class="crm-scroll"><table class="crm-table"><thead><tr><th>Cliente</th><th>Telefone</th><th>Compras</th><th>Total gasto</th><th>Última compra</th></tr></thead><tbody id="crmRows">'+crmRows()+'</tbody></table></div></article>';
}
function crmDialog(content){
  const d=document.querySelector('#customerProfileDialog');d.innerHTML=content;if(!d.open)d.showModal();
}
function openCustomerProfile(phone='',orderId=null,fromChat=false){
  const p=customerProfile(phone),order=orders.find(o=>o.id===orderId);
  const key=p?.phone||'',parts=customerPhoneParts(key);
  const name=p?.name||order?.customer||'';
  crmDialog('<header class="crm-dialog-head"><h2>'+esc(p?.name||'Identificar cliente')+'</h2><button onclick="document.querySelector(\'#customerProfileDialog\').close()">Fechar</button></header>'+
    '<form data-original="'+key+'" onsubmit="event.preventDefault();submitCustomerProfile(this,'+(orderId===null?'null':Number(orderId))+','+fromChat+')"><div class="crm-fields"><label>DDD<input name="ddd" inputmode="numeric" maxlength="2" pattern="[1-9][0-9]" required value="'+parts.ddd+'" onchange="lookupCustomerForm(this.form)"></label><label>Telefone<input name="phone" type="tel" inputmode="numeric" maxlength="10" required value="'+esc(parts.number)+'" '+(key?'readonly':'')+' onchange="lookupCustomerForm(this.form)"></label><label>Nome<input name="name" maxlength="100" required value="'+esc(name)+'"></label><label>E-mail (opcional)<input name="email" type="email" maxlength="150" value="'+esc(p?.email||'')+'"></label><label>Nascimento (opcional)<input name="birth" type="date" value="'+esc(p?.birth||'')+'"></label></div><label>Endereços (um por linha)<textarea name="addresses" maxlength="2000">'+esc((p?.addresses||[]).join('\n'))+'</textarea></label><label>Observações / ocorrências<textarea name="notes" maxlength="2000">'+esc(p?.notes||'')+'</textarea></label><button class="primary">Salvar cadastro'+(!key&&order?' e vincular pedido':'')+'</button>'+(p?'<button type="button" class="danger" onclick="askDeleteCustomer(\''+key+'\')">Excluir cliente</button>':'')+'</form>'+
    (p&&typeof loyaltyProfileNote==='function'?loyaltyProfileNote(key):'')+(p?crmHistory(p):''));
}
function askDeleteCustomer(phone){
  const p=customerProfile(phone);if(!p)return;
  crmDialog('<header class="crm-dialog-head"><h2>Excluir cliente?</h2><button onclick="openCustomerProfile(\''+p.phone+'\')">Voltar</button></header><p>O cadastro e os dados pessoais vinculados serão removidos. Os pedidos e valores serão mantidos sem identificação do cliente.</p><div class="crm-confirm-actions"><button onclick="openCustomerProfile(\''+p.phone+'\')">Cancelar</button><button class="danger" onclick="deleteCustomerProfile(\''+p.phone+'\')">Excluir cadastro</button></div>');
}
function deleteCustomerProfile(phone){
  const key=normalizeCustomerPhone(phone);if(!key)return;
  const all=readCustomers();delete all[key];
  const updatedOrders=orders.map(order=>{
    if(order.demoBatch||normalizeCustomerPhone(order.customerPhone)!==key)return order;
    const clean={...order,customer:'Cliente removido'};
    delete clean.customerPhone;delete clean.address;delete clean.cep;delete clean.deliveryPoint;
    return clean;
  });
  try{
    localStorage.setItem(crmStorageKey,JSON.stringify(all));
    localStorage.setItem('gerencia-demo-v1',JSON.stringify(updatedOrders));
  }catch(error){alert('Não foi possível excluir o cadastro. Tente novamente.');return;}
  orders=updatedOrders;crmQuery='';
  document.querySelector('#customerProfileDialog').close();render();
}
function lookupCustomerForm(form){
  if(form.dataset.original)return;
  const p=customerProfile(phoneWithDDD(form.elements.ddd.value,form.elements.phone.value));
  if(form.dataset.loaded&&form.dataset.loaded!==p?.phone){
    for(const field of ['name','email','birth','notes','addresses'])form.elements[field].value='';
    delete form.dataset.loaded;
  }
  if(!p||(!p.name&&!p.entries.length))return;
  form.dataset.loaded=p.phone;
  for(const field of ['name','email','birth','notes'])form.elements[field].value=p[field];
  form.elements.addresses.value=p.addresses.join('\n');
}
function submitCustomerProfile(form,orderId,fromChat){
  const f=form.elements,key=phoneWithDDD(f.ddd.value,f.phone.value);
  if(!key){alert('Informe dois dígitos no DDD e 8 ou 9 no telefone.');return;}
  if(!f.name.value.trim()){alert('Informe o nome do cliente.');return;}
  if(fromChat&&(aiBusy||pending||basket.length||confirmedChatOrderId!==null)){alert('Encerre ou reinicie a conversa antes de mudar o cliente.');return;}
  const order=orders.find(o=>o.id===orderId);
  if(order?.demoBatch||order?.salonOrderId&&!order.customerPhone){alert('Este pedido não pode ser vinculado localmente.');return;}
  try{
    const original=form.dataset.original;
    if(original&&original!==key)changeCustomerDDD(original,key);
    saveCustomerProfile(key,{name:f.name.value.trim(),email:f.email.value.trim(),birth:f.birth.value,notes:f.notes.value.trim(),addresses:[...new Set(f.addresses.value.split('\n').map(v=>v.trim()).filter(Boolean))]});
    if(order&&!order.customerPhone){order.customerPhone=key;order.customer=f.name.value.trim();localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));}
    if(fromChat){setChatCustomerPhone(key);}
  }catch(error){alert(error.message||'Não foi possível salvar o cadastro.');return;}
  if(typeof processLoyalty==='function')processReturnCoupons();render();openCustomerProfile(key,orderId,fromChat);
}
function crmHistory(p){
  const frequency=customerFrequency('tel:'+p.phone);
  return '<div class="crm-stats"><article><small>Compras</small><strong>'+p.purchases.length+'</strong></article><article><small>Total gasto</small><strong>'+money(p.total/100)+'</strong></article><article><small>Ticket médio</small><strong>'+money(p.ticket/100)+'</strong></article><article><small>Última compra</small><strong>'+crmDate(p.lastPurchase)+'</strong></article></div><p>Frequência: '+frequency.recent+' pedidos nos últimos 28 dias · '+frequency.previous+' no período anterior'+(frequency.slowing?' · queda de frequência':'')+'</p><h3>Favoritos</h3><p>'+esc(p.favorites.map(([name,qty])=>name+' ('+qty+'×)').join(' · ')||'Sem compras concluídas')+'</p><h3>Histórico de pedidos</h3><div class="crm-scroll"><table class="crm-table"><thead><tr><th>Pedido</th><th>Data</th><th>Canal</th><th>Status</th><th>Valor</th></tr></thead><tbody>'+p.entries.slice().reverse().map(o=>'<tr><td>#'+esc(o.salonNumber||o.id)+'</td><td>'+crmDate(o.createdAt)+'</td><td>'+esc(o.channel)+'</td><td>'+esc(stages[o.stage]||'')+(o.complaintPending?' · Reclamação pendente':'')+'</td><td>'+money(Number(o.total)||0)+'</td></tr>').join('')+'</tbody></table></div><h3>Cupons e reclamações</h3>'+returnCouponPanel('tel:'+p.phone)+coupons.filter(c=>c.customerKey==='tel:'+p.phone).map(c=>'<p>'+money(c.cents/100)+' · '+esc(c.status)+' · '+esc(c.expiry||'Sem validade')+'</p>').join('');
}
function posCustomerLookup(value){
  posCustomerPhone=value;
  const phone=String(value||'').trim();
  const p=phone?customerProfile(phoneWithDDD(posDDD,phone)):null;
  if(p?.name){
    posCustomerName=p.name;
    const field=document.querySelector('#posCustomerName');if(field)field.value=posCustomerName;
  }
}
function posCustomerData(){
  const phone=String(posCustomerPhone||'').trim();
  const name=String(posCustomerName||'').trim();
  if(!phone)return name?{customer:name}:{};
  const key=phoneWithDDD(posDDD,phone);
  if(!key)throw Error('Informe o DDD e o telefone (8 ou 9 dígitos), ou deixe o telefone em branco.');
  const knownName=customerProfile(key)?.name;
  const customer=name||knownName;
  return {customerPhone:key,...(customer?{customer}: {})};
}

// Move linked local records together. Never merge two existing identities.
function changeCustomerDDD(original,key){
  const all=readCustomers(),oldId='tel:'+original,newId='tel:'+key;
  const loyalty=typeof loyaltyData==='function'?loyaltyData():{};
  const contacts=typeof chatCustomerPhones==='undefined'?{}:{...chatCustomerPhones};
  const offers=typeof coupons==='undefined'?[]:coupons;
  if(all[key]||loyalty[newId]||orders.some(o=>!o.demoBatch&&normalizeCustomerPhone(o.customerPhone)===key)||
    Object.values(contacts).includes(key)||offers.some(c=>c.customerKey===newId)){
    throw Error('Já existe um cliente com esse DDD e telefone. Os cadastros foram mantidos separados.');
  }
  const changed=orders.map(o=>o.demoBatch||normalizeCustomerPhone(o.customerPhone)!==original?o:
    {...o,customerPhone:key,...(o.salonOrderId?{crmPhoneOverride:key}:{})});
  for(const i in contacts)if(contacts[i]===original)contacts[i]=key;
  const moved=offers.map(c=>c.customerKey===oldId?{...c,customerKey:newId}:c);
  if(loyalty[oldId]){loyalty[newId]=loyalty[oldId];delete loyalty[oldId]}
  all[key]={...all[original],phone:key};delete all[original];
  const writes=[[crmStorageKey,all],['gerencia-demo-v1',changed],['gerencia-chat-customer-phones',contacts],['gerencia-coupons-v1',moved]];
  if(typeof loyaltyData==='function')writes.push([loyaltyKey,loyalty]);
  const rollback=[];
  try{
    for(const [name,value] of writes){
      const prior=localStorage.getItem(name);
      localStorage.setItem(name,JSON.stringify(value));rollback.push([name,prior]);
    }
  }catch(error){
    for(const [name,prior] of rollback.reverse())if(prior==null)localStorage.removeItem(name);else localStorage.setItem(name,prior);
    throw error;
  }
  orders=changed;
  if(typeof chatCustomerPhones!=='undefined')chatCustomerPhones=contacts;
  if(typeof coupons!=='undefined')coupons=moved;
}

