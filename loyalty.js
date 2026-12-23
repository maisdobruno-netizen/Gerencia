const loyaltyRules=globalThis.prensaLoyalty;
const loyaltyKey='prensa-loyalty-v1';
let loyaltyState='Neste aparelho',loyaltyLast='',loyaltySyncAt=0,loyaltyBusy=false;
function loyaltyData(){return JSON.parse(localStorage.getItem(loyaltyKey)||'{}')}
function loyaltySave(data){localStorage.setItem(loyaltyKey,JSON.stringify(data))}
function simulationKey(){return 'sim:'+demoContacts[contactIndex].key}
function loyaltyGroups(history){
  const groups=new Map();
  for(const o of history){
    if(o.demoBatch||o.cancelledAt||o.cancelled||o.stage!==5||o.channel==='Mesa'&&!o.tableClosedAt)continue;
    const k=customerIdentity(o);
    if(!/^(tel:\d{8,11}|sim:[a-z0-9-]+)$/.test(k)||(!o.customerPhone&&!o.simContact))continue;
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(o);
  }
  return groups;
}
function loyaltyDetails(k,items,data,registry){
  const saved=registry[k.slice(4)]||{},p=data[k]||{};
  const day=saved.birth?.slice(5)||p.day||'';
  const count=new Set(items.map(o=>o.salonAccountId?'account:'+o.salonAccountId:'order:'+o.id)).size;
  const invited=p.asked||items.some(o=>o.customerUpdates?.some(u=>u.event==='profile_request'));
  return {count,day,invited,name:saved.name||p.name||items.at(-1).customer||'',email:saved.email||p.email||'',p};
}
function processLoyalty(history,now,queued=[]){
  const data=loyaltyData(),registry=readCustomers(),before=JSON.stringify(data),rows=[];
  data.device??=crypto.randomUUID();
  const today=loyaltyRules.dateAt(now),year=today.slice(0,4);
  const holds=new Set(history.filter(o=>o.complaintPending).map(customerIdentity));
  const pending=new Map(queued.map(e=>[e.id,e]));
  for(const [k,items] of loyaltyGroups(history)){
    const {count,day,invited,name,email,p}=loyaltyDetails(k,items,data,registry);
    data[k]=p;p.id??=crypto.randomUUID();
    const row={id:p.id,count:Math.min(4,count),missing:!invited&&!p.responded&&(!day||!email||!name||p.optIn===undefined),
      day:p.optIn?day:'',hold:holds.has(k),issued:p.issued||''};
    const due=loyaltyRules.due(row,now);
    const order=items.reduce((a,b)=>(a.tableClosedAt||a.completedAt||a.createdAt||0)>(b.tableClosedAt||b.completedAt||b.createdAt||0)?a:b);
    const event=pending.get(p.id);
    const at=event?Math.min(now,event.at):now;
    const waiting=event?.birthday&&row.day===event.day&&!row.hold&&now-at<7*86400000&&loyaltyRules.due(row,at).birthday;
    const issueYear=waiting?loyaltyRules.dateAt(at).slice(0,4):year;
    if(due.invite){
      (order.customerUpdates??=[]).push({event:'profile_request',at: event?.invite?at:now,
        text:'Obrigado pela sua terceira compra no Prensa! ❤️ Quer completar seu cadastro para receber um presente de aniversário?'});
      p.asked=now;row.missing=false;
    }
    if((due.birthday||waiting)&&!items.some(o=>o.birthdayCoupons?.some(c=>c.year===issueYear))){
      const sentAt=waiting?at:now;
      const code=waiting?event.code:'NIVER-'+crypto.randomUUID().slice(0,8).toUpperCase();
      const coupon={kind:'birthday',year:issueYear,code,sentAt,expiresAt:sentAt+7*86400000,percent:15};
      coupon.message='Feliz aniversário! 🎉 O Prensa te dá 15% de desconto nos produtos de um pedido de retirada ou delivery. Use '+code+' até '+couponDateTime.format(coupon.expiresAt)+'.';
      (order.birthdayCoupons??=[]).push(coupon);
      (order.customerUpdates??=[]).push({event:'birthday',couponCode:code,text:coupon.message,at:sentAt});
      p.issued=row.issued=issueYear;
    }
    rows.push(row);
  }
  if(JSON.stringify(data)!==before)loyaltySave(data);
  if(!queued.length&&(rows.length||loyaltyLast))void syncLoyalty(data.device,rows,now);
}
async function syncLoyalty(device,rows,now){
  if(!aiToken||loyaltyBusy)return;
  const body=JSON.stringify({device,rows});
  if(body===loyaltyLast&&now-loyaltySyncAt<15*60000)return;
  loyaltyBusy=true;
  try{
    const response=await fetch('/api/loyalty',{method:'POST',headers:{Authorization:'Bearer '+aiToken,'Content-Type':'application/json'},body});
    if(!response.ok)throw Error();
    const {events}=await response.json();
    loyaltyLast=body;loyaltySyncAt=now;loyaltyState='Rotina diária sincronizada';
    if(events?.length)processReturnCoupons(Date.now(),events);
  }catch{loyaltyState='Sincronização pendente'}finally{loyaltyBusy=false}
}
function loyaltyAction(u){
  if(u.event!=='profile_request')return '';
  const p=loyaltyData()[chatCustomerIdentity()]||{};
  return '<button type="button" onclick="loyaltyForm()">'+(p.responded?'Preferências de aniversário':'Completar cadastro')+'</button>';
}
function loyaltyForm(){
  const k=chatCustomerIdentity(),items=loyaltyGroups(orders).get(k);
  if(!items)return;
  const {name,email,day,p}=loyaltyDetails(k,items,loyaltyData(),readCustomers());
  crmDialog(`<form class="birthday-form" onsubmit="event.preventDefault();saveBirthday(this)">
    <h2>Seu aniversário no Prensa</h2>
    <input type="hidden" name="contact" value="${esc(k)}">
    ${!name||name==='Cliente teste'?'<label>Como podemos te chamar?<input name="first" maxlength="80"></label>':''}
    ${!email?'<label>E-mail (opcional)<input type="email" name="email" maxlength="150"></label>':''}
    <label>Aniversário (dia/mês)<input name="day" inputmode="numeric" placeholder="DD/MM" maxlength="5" value="${esc(day.split('-').reverse().join('/'))}"></label>
    <label><input type="checkbox" name="accept" ${p.optIn?'checked':''}> Quero receber parabéns e um cupom pelo WhatsApp no meu aniversário.</label>
    <small>Opcional. Você pode mudar sua escolha aqui a qualquer momento.</small>
    <button class="primary">Salvar</button><button type="button" onclick="this.form.elements.accept.checked=false;saveBirthday(this.form,true)">Não quero receber</button>
    <button type="button" onclick="this.closest('dialog').close()">Fechar</button></form>`);
}
function saveBirthday(form,decline=false){
  const f=form.elements,k=chatCustomerIdentity();
  if(f.contact.value!==k)return;
  const data=loyaltyData(),p=data[k];
  if(!p)return;
  const raw=f.day.value.trim(),day=raw.replace(/^(\d{2})\/?(\d{2})$/,'$2-$1');
  if(!decline&&(raw||f.accept.checked)&&!loyaltyRules.validDay(day)){alert('Informe um dia e mês válidos, como 25/09.');return}
  if(!decline){
    p.day=day;
    if(f.first?.value.trim())p.name=f.first.value.trim();
    if(f.email?.value.trim())p.email=f.email.value.trim();
    if(k.startsWith('tel:')){
      const phone=k.slice(4),old=readCustomers()[phone]||{};
      if(old.birth&&old.birth.slice(5)!==day){alert('Corrija a data no cadastro do cliente antes de continuar.');return}
      saveCustomerProfile(phone,{...(p.email?{email:p.email}:{}),...(p.name?{name:p.name}:{}),birthdayDay:day});
    }
  }
  p.optIn=!decline&&f.accept.checked;p.responded=Date.now();
  loyaltySave(data);form.closest('dialog').close();processReturnCoupons();refreshChat();
}
function loyaltySummary(){
  const data=loyaltyData(),registry=readCustomers(),today=loyaltyRules.dateAt(Date.now());
  const thirds=[],birthdays=[];
  for(const [k,items] of loyaltyGroups(orders)){
    const {count,name,day,p,invited}=loyaltyDetails(k,items,data,registry);
    const label=esc(name||'Cliente')+(k.startsWith('tel:')?' · '+customerPhoneLabel(k.slice(4)):'');
    if(count===3)thirds.push(label+' · '+(p.responded?(p.optIn?'Autorizado':'Recusou'):invited?'Convite enviado':'Pendente'));
    if(p.optIn&&loyaltyRules.due({count,day},Date.parse(today+'T18:00Z')).birthday)birthdays.push(label+' · '+(p.issued===today.slice(0,4)?'Cupom gerado':'Pendente'));
  }
  return '<details><summary>3ª compra ('+thirds.length+') · Aniversários de hoje ('+birthdays.length+')</summary><p>'+loyaltyState+' · 10h de Brasília · Simulação</p><b>Clientes com três compras</b><p>'+thirds.join('<br>')+'</p><b>Aniversariantes autorizados</b><p>'+birthdays.join('<br>')+'</p></details>';
}
setInterval(()=>processReturnCoupons(),60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)processReturnCoupons()});
function linkSimulation(phone){
  const k=simulationKey(),target='tel:'+phone,data=loyaltyData();
  for(const o of orders)if(o.simContact===k&&!o.customerPhone)o.customerPhone=phone;
  if(data[k]){
    data[target]={...data[k],...data[target]};
    delete data[k];loyaltySave(data);
  }
  localStorage.setItem('gerencia-demo-v1',JSON.stringify(orders));
}
function loyaltyProfileNote(phone){
  const p=loyaltyData()['tel:'+phone];
  return p?.responded?'<p>Aniversário · '+esc((p.day||'').split('-').reverse().join('/'))+' · '+(p.optIn?'Autorizado':'Sem autorização')+'</p>':'';
}
