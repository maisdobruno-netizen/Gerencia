/* Supabase-backed login and persistence for the existing localStorage UI. */
(()=>{
  'use strict';
  const SUPABASE_URL='https://exxelgvorordzjkjgvfu.supabase.co';
  const SUPABASE_KEY='sb_publishable_5L45aN17CovYY2J_Rvfa-Q_QWc_BSnx';
  const TEMP_LOCAL_DEMO_MODE=true;
  const SESSION_KEY='robo-supabase-session-v1';
  const RECOVERY_SESSION_KEY='robo-supabase-recovery-access-v1';
  const BACKUP_KEY='robo-supabase-local-backup-v1';
  const LAST_RESTAURANT_KEY='robo-supabase-restaurant-v1';
  const stateKeys=new Set([
    'gerencia-demo-v1','gerencia-menu-prensa-v1','gerencia-store-settings','gerencia-coupons-v1',
    'gerencia-customers-v1','gerencia-chat-customer-phones','gerencia-archived-chat-updates-v1',
    'gerencia-freight-rates','gerencia-freight-origin-v1','gerencia-order-windows',
    'gerencia-auto-accept','gerencia-auto-courier','gerencia-print-v1','gerencia-stations-v2',
    'gerencia-salon-count','gerencia-salon-tables','gerencia-salon-shared',
    'gerencia-cash-demo-mode','gerencia-cash-session-v1','gerencia-alert-settings-v1',
    'gerencia-alert-ack-v1','gerencia-kds-checks-v1','gerencia-quick-replies','prensa-loyalty-v1'
  ]);
  const originalSet=Storage.prototype.setItem;
  const originalRemove=Storage.prototype.removeItem;
  const revisions=new Map(),pending=new Map(),timers=new Map();
  let session=null,user=null,restaurantId='',role='',restaurantName='Prensa Americana';
  let ready=false,starting=false,blocked=false,localOnly=false,pollTimer=0,lastError='';
  const gate=()=>document.getElementById('supabase-auth-gate');
  const statusNode=()=>document.getElementById('supabase-sync-status');
  const inScope=key=>stateKeys.has(String(key));
  const rawSet=(key,value)=>originalSet.call(localStorage,key,String(value));
  const rawRemove=key=>originalRemove.call(localStorage,key);
  const parseValue=value=>{try{return JSON.parse(value)}catch{return value}};
  const toStorage=value=>typeof value==='string'?value:JSON.stringify(value);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const messageOf=data=>data?.msg||data?.message||data?.error_description||data?.error||'Não foi possível concluir. Confira os dados e tente novamente.';

  function status(text,kind='info',action=''){
    const node=statusNode();if(!node)return;
    node.className='robo-sync-status '+kind;
    node.innerHTML='<span>'+esc(text)+'</span>'+(action?'<button type="button" onclick="'+action+'">Recarregar</button>':'');
    node.hidden=false;
  }
  function clearStatus(){const node=statusNode();if(node){node.hidden=true;node.textContent='';}}
  function gateMessage(text='',kind='error'){
    const node=document.getElementById('supabase-auth-message');
    if(node){node.textContent=text;node.className='supabase-auth-message '+kind;node.hidden=!text;}
  }
  function setGateMode(mode){
    const box=gate();if(!box)return;
    const previousEmail=box.querySelector('#supabase-auth-form input[name="email"]')?.value||'';
    const signup=mode==='signup',forgot=mode==='forgot',reset=mode==='reset';
    const title=signup?'Criar acesso':forgot?'Recuperar senha':reset?'Criar nova senha':'Entrar no sistema';
    const submitMode=signup?'signup':forgot?'forgot':reset?'reset':'login';
    const submitLabel=signup?'Criar conta da equipe':forgot?'Enviar link de recuperação':reset?'Salvar nova senha':'Entrar';
    const emailField=reset?'':'<label>E-mail<input name="email" type="email" autocomplete="username" required maxlength="254" placeholder="nome@empresa.com" value="'+esc(forgot?previousEmail:'')+'"></label>';
    const passwordFields=forgot?'':reset
      ?'<label>Nova senha<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="Mínimo de 8 caracteres"></label><label>Confirmar nova senha<input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="Digite a nova senha novamente"></label>'
      :'<label>Senha<input name="password" type="password" autocomplete="'+(signup?'new-password':'current-password')+'" required minlength="8" maxlength="128" placeholder="Mínimo de 8 caracteres"></label>';
    const copy=forgot?'Informe o e-mail da sua conta. Enviaremos um link para confirmar a troca da senha.':reset?'Confirme a nova senha para concluir a recuperação da sua conta.':'Acesse os pedidos e dados da Prensa Americana com sua conta da equipe.';
    const switchButton=signup
      ?'<button class="supabase-auth-switch" type="button" onclick="window.roboStore.setGateMode(\'login\')">Já tenho acesso</button>'
      :forgot||reset
        ?'<button class="supabase-auth-switch" type="button" onclick="window.roboStore.setGateMode(\'login\')">Voltar para entrar</button>'
        :'<button class="supabase-auth-switch" type="button" onclick="window.roboStore.setGateMode(\'signup\')">Primeiro acesso da equipe</button><button class="supabase-auth-switch" type="button" onclick="window.roboStore.setGateMode(\'forgot\')">Esqueci minha senha</button>';
    box.innerHTML='<section class="supabase-auth-card" aria-labelledby="supabase-auth-title">'+
      '<div class="supabase-auth-mark">R</div><p class="supabase-auth-kicker">ROBOZEENHO · EQUIPE</p><h1 id="supabase-auth-title">'+title+'</h1>'+
      '<p class="supabase-auth-copy">'+copy+'</p>'+
      '<form id="supabase-auth-form" onsubmit="window.roboStore.submitAuth(event,\''+submitMode+'\')">'+
      emailField+passwordFields+
      '<div id="supabase-auth-message" class="supabase-auth-message" role="status" hidden></div>'+
      '<button class="primary supabase-auth-submit" type="submit">'+submitLabel+'</button></form>'+
      switchButton+
      (!forgot&&!reset&&session?.access_token?'<button class="supabase-auth-switch" type="button" onclick="window.roboStore.signOut()">Usar outra conta</button>':'')+
      '<small>Os dados operacionais ficam no Supabase e só são liberados a contas autorizadas.</small></section>';
    box.hidden=false;
    const status=document.getElementById('supabase-auth-message');if(status)status.hidden=true;
  }
  let recoveryAccessToken='',recoveryLinkError='';
  function preparePasswordRecovery(){
    const url=new URL(location.href),hash=new URLSearchParams(url.hash.replace(/^#/,''));
    const search=url.searchParams,callback=search.get('auth')==='recovery'||hash.get('type')==='recovery';
    if(!callback)return false;
    recoveryAccessToken=hash.get('access_token')||search.get('access_token')||'';
    if(recoveryAccessToken){try{sessionStorage.setItem(RECOVERY_SESSION_KEY,recoveryAccessToken)}catch{}}
    else{try{recoveryAccessToken=sessionStorage.getItem(RECOVERY_SESSION_KEY)||''}catch{}}
    recoveryLinkError=hash.get('error_description')||search.get('error_description')||'';
    if(!recoveryAccessToken&&!recoveryLinkError)recoveryLinkError='Este link de recuperação expirou ou já foi usado. Solicite um novo link.';
    url.hash='';
    history.replaceState(null,document.title,url.pathname+url.search);
    return true;
  }
  function lock(){
    ready=false;document.documentElement.classList.add('auth-locked');
    const box=gate();if(box&&!box.hidden)return;
    setGateMode('login');
  }
  function unlock(){
    ready=true;document.documentElement.classList.remove('auth-locked');
    const box=gate();if(box)box.hidden=true;
  }
  async function request(url,options={},authToken=''){
    const headers={apikey:SUPABASE_KEY,'Content-Type':'application/json',...(options.headers||{})};
    if(authToken)headers.Authorization='Bearer '+authToken;
    const response=await fetch(SUPABASE_URL+url,{...options,headers});
    let data=null;try{data=await response.json()}catch{}
    if(!response.ok){const error=new Error(messageOf(data));error.status=response.status;error.payload=data;throw error;}
    return data;
  }
  async function refreshSession(){
    if(!session?.refresh_token)return false;
    try{
      const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})});
      session={...next,expires_at:Date.now()+Number(next.expires_in||3600)*1000};rawSet(SESSION_KEY,JSON.stringify(session));return true;
    }catch{session=null;rawRemove(SESSION_KEY);return false;}
  }
  async function ensureSession(){
    try{session=JSON.parse(localStorage.getItem(SESSION_KEY)||'null')}catch{session=null}
    if(!session?.access_token)return false;
    if(Number(session.expires_at||0)<Date.now()+60000&&!await refreshSession())return false;
    try{user=await request('/auth/v1/user',{method:'GET'},session.access_token);return Boolean(user?.id)}
    catch{if(await refreshSession()){try{user=await request('/auth/v1/user',{method:'GET'},session.access_token);return Boolean(user?.id)}catch{}}return false;}
  }
  function saveSession(value){
    if(!value?.access_token||!value?.refresh_token)throw new Error('O Supabase não devolveu uma sessão válida.');
    session={...value,expires_at:Date.now()+Number(value.expires_in||3600)*1000};
    rawSet(SESSION_KEY,JSON.stringify(session));
  }
  async function submitAuth(event,mode){
    event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]');
    const email=String(form.elements.email?.value||'').trim().toLowerCase(),password=String(form.elements.password?.value||'');
    const labels={signup:['Criando conta…','Criar conta da equipe'],login:['Entrando…','Entrar'],forgot:['Enviando link…','Enviar link de recuperação'],reset:['Salvando senha…','Salvar nova senha']};
    button.disabled=true;button.textContent=labels[mode]?.[0]||'Aguarde…';gateMessage('');
    try{
      if(mode==='forgot'){
        const redirectTo=new URL('/?auth=recovery',location.origin).toString();
        await request('/auth/v1/recover?redirect_to='+encodeURIComponent(redirectTo),{method:'POST',body:JSON.stringify({email})});
        gateMessage('Se este e-mail estiver cadastrado, enviaremos um link para confirmar a troca da senha. Verifique sua caixa de entrada e o spam.','success');
        return;
      }
      if(mode==='reset'){
        if(!recoveryAccessToken)throw new Error('O link de recuperação não está mais válido. Solicite outro pelo e-mail.');
        if(password!==String(form.elements.confirmPassword?.value||'')){gateMessage('As senhas não conferem. Revise os dois campos.');return;}
        await request('/auth/v1/user',{method:'PUT',body:JSON.stringify({password})},recoveryAccessToken);
        try{sessionStorage.removeItem(RECOVERY_SESSION_KEY)}catch{}
        recoveryAccessToken='';session=null;user=null;rawRemove(SESSION_KEY);
        location.replace(location.origin+'/#/pedidos');
        return;
      }
      const data=mode==='signup'
        ?await request('/auth/v1/signup',{method:'POST',body:JSON.stringify({email,password,data:{display_name:email.split('@')[0]}})})
        :await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});
      if(data?.access_token){saveSession(data);location.reload();return;}
      gateMessage('Conta criada. Confirme o e-mail enviado pelo Supabase e depois entre com sua senha.','success');
    }catch(error){gateMessage(error.message||'Falha ao acessar a conta.');}
    finally{if(document.body.contains(button)){button.disabled=false;button.textContent=labels[mode]?.[1]||'Continuar';}}
  }
  async function claimMembership(){
    const rows=await request('/rest/v1/memberships?select=restaurant_id,role&user_id=eq.'+encodeURIComponent(user.id),{method:'GET'},session.access_token);
    if(Array.isArray(rows)&&rows.length){
      if(rows.length!==1)throw new Error('Esta conta está vinculada a mais de uma loja. O app precisa escolher uma loja antes de continuar.');
      return {restaurantId:rows[0].restaurant_id,role:rows[0].role};
    }
    try{await request('/rest/v1/rpc/claim_team_membership',{method:'POST',body:'{}'},session.access_token);}
    catch(error){
      const detail=error.message||'';
      if(detail.includes('EMAIL_NOT_VERIFIED'))throw new Error('Confirme o e-mail enviado pelo Supabase antes de entrar.');
      if(detail.includes('NO_TEAM_ACCESS')||detail.includes('claim_team_membership'))throw new Error('Este e-mail ainda não tem acesso. Peça ao administrador para liberar a conta.');
      throw error;
    }
    const claimed=await request('/rest/v1/memberships?select=restaurant_id,role&user_id=eq.'+encodeURIComponent(user.id),{method:'GET'},session.access_token);
    if(!claimed?.length)throw new Error('A conta entrou, mas ainda não está vinculada à equipe. Peça ao administrador para liberar este e-mail.');
    return {restaurantId:claimed[0].restaurant_id,role:claimed[0].role};
  }
  function saveBackupIfNeeded(rows){
    if(!rows.length||localStorage.getItem(BACKUP_KEY))return;
    const local={};for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(inScope(key))local[key]=localStorage.getItem(key);}
    if(Object.keys(local).length)rawSet(BACKUP_KEY,JSON.stringify({savedAt:new Date().toISOString(),values:local}));
  }
  async function saveRemote(key,value,expected){
    const result=await request('/rest/v1/rpc/save_restaurant_state',{method:'POST',body:JSON.stringify({p_restaurant_id:restaurantId,p_state_key:key,p_state_value:value,p_expected_revision:expected})},session.access_token);
    const row=Array.isArray(result)?result[0]:result;
    if(!row?.revision)throw new Error('O Supabase não confirmou a gravação.');
    revisions.set(key,Number(row.revision));return row;
  }
  function enqueue(key,value){
    if(localOnly)return;
    pending.set(key,value);clearTimeout(timers.get(key));timers.set(key,setTimeout(()=>flushKey(key),280));
  }
  async function flushKey(key){
    if(blocked||!ready||!pending.has(key))return;
    clearTimeout(timers.get(key));timers.delete(key);
    const value=pending.get(key);pending.delete(key);
    try{
      const row=await saveRemote(key,value,revisions.get(key)||0);
      if(pending.has(key))void flushKey(key);
      else status('Salvo no Supabase · '+new Date(row.updated_at||Date.now()).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),'ok');
    }catch(error){
      pending.set(key,value);
      if(error.message.includes('STATE_CONFLICT')||error.message.includes('40001')){
        blocked=true;status('Outro computador salvou uma alteração. Recarregue os dados antes de continuar.','error','window.roboStore.reloadCloud()');
      }else{lastError=error.message;status('Falha ao salvar no Supabase. A alteração continua neste navegador e será reenviada.','error');setTimeout(()=>{if(ready&&!blocked)void flushKey(key)},4000);}
    }
  }
  function rawStateKeys(){
    const keys=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(inScope(key))keys.push(key);}return keys;
  }
  async function syncState(){
    let rows=await request('/rest/v1/restaurant_state?select=state_key,state_value,revision,updated_at&restaurant_id=eq.'+encodeURIComponent(restaurantId),{method:'GET'},session.access_token);
    if(!Array.isArray(rows))throw new Error('Resposta inesperada do Supabase ao carregar os dados.');
    if(rows.length===0){
      const local={};for(const key of rawStateKeys())local[key]=parseValue(localStorage.getItem(key));
      if(Object.keys(local).length){
        await request('/rest/v1/rpc/seed_restaurant_state',{method:'POST',body:JSON.stringify({p_restaurant_id:restaurantId,p_values:local})},session.access_token);
        rows=await request('/rest/v1/restaurant_state?select=state_key,state_value,revision,updated_at&restaurant_id=eq.'+encodeURIComponent(restaurantId),{method:'GET'},session.access_token);
      }
      if(!rows.length)return;
    }
    saveBackupIfNeeded(rows);
    const remote=new Map(rows.map(row=>[row.state_key,row]));
    for(const key of rawStateKeys())if(!remote.has(key))rawRemove(key);
    for(const row of rows){
      revisions.set(row.state_key,Number(row.revision));
      if(row.state_value===null)rawRemove(row.state_key);else rawSet(row.state_key,toStorage(row.state_value));
    }
  }
  async function poll(){
    if(localOnly||!ready||blocked||document.hidden)return;
    try{
      const rows=await request('/rest/v1/restaurant_state?select=state_key,revision&restaurant_id=eq.'+encodeURIComponent(restaurantId),{method:'GET'},session.access_token);
      const changed=rows.some(row=>Number(row.revision)>(revisions.get(row.state_key)||0));
      if(changed){blocked=true;status('Outro computador salvou uma alteração. Recarregue os dados antes de continuar.','error','window.roboStore.reloadCloud()');}
    }catch{status('Sem conexão temporária com o Supabase. As alterações locais aguardam sincronização.','error');}
  }
  async function start(){
    if(starting)return false;starting=true;
    try{
      if(TEMP_LOCAL_DEMO_MODE){
        session=null;user=null;restaurantId='';role='';localOnly=true;ready=true;blocked=false;
        const box=gate();if(box){box.hidden=true;box.textContent='';}
        document.documentElement.classList.remove('auth-locked');
        status('Modo de teste local: dados e alterações ficam apenas neste navegador; não sincronizam com o Supabase.','info');
        return true;
      }
      if(preparePasswordRecovery()){
        if(recoveryAccessToken)setGateMode('reset');
        else{setGateMode('login');gateMessage(recoveryLinkError||'Não foi possível validar o link. Solicite uma nova recuperação de senha.');}
        return false;
      }
      lock();
      if(!await ensureSession()){setGateMode('login');return false;}
      const membership=await claimMembership();restaurantId=membership.restaurantId;role=membership.role;
      const priorRestaurant=localStorage.getItem(LAST_RESTAURANT_KEY);
      if(priorRestaurant&&priorRestaurant!==restaurantId)for(const key of rawStateKeys())rawRemove(key);
      rawSet(LAST_RESTAURANT_KEY,restaurantId);
      await syncState();
      unlock();clearStatus();
      if(!pollTimer)pollTimer=setInterval(poll,8000);
      return true;
    }catch(error){
      setGateMode('login');gateMessage(error.message||'Não foi possível carregar os dados da equipe.');return false;
    }finally{starting=false;}
  }
  async function reloadCloud(){
    if(localOnly){status('Modo local ativo: os dados não estão sincronizados com o Supabase.','info');return;}
    blocked=false;pending.clear();for(const timer of timers.values())clearTimeout(timer);timers.clear();
    try{await syncState();location.reload();}catch(error){blocked=true;status('Falha ao atualizar: '+error.message,'error','window.roboStore.reloadCloud()');}
  }
  async function signOut(){
    if(localOnly){status('O modo local continua ativo neste navegador.','info');return;}
    try{if(session?.access_token)await request('/auth/v1/logout',{method:'POST'},session.access_token);}catch{}
    rawRemove(SESSION_KEY);session=null;user=null;restaurantId='';role='';ready=false;location.reload();
  }
  function teamButtonHtml(){
    return role==='owner'?'<button class="supabase-team-button" type="button" onclick="window.roboStore.openTeamDialog()">Equipe</button>':'';
  }
  function openTeamDialog(){
    if(role!=='owner')return;
    const dialog=document.getElementById('teamAccessDialog');if(!dialog)return;
    dialog.innerHTML='<form class="supabase-team-card" onsubmit="window.roboStore.inviteTeamMember(event)"><header><div><small>ACESSO DO ROBOZEENHO</small><h2>Adicionar pessoa à equipe</h2></div><button type="button" onclick="this.closest(\'dialog\').close()">Fechar</button></header><label>E-mail da pessoa<input name="email" type="email" autocomplete="off" maxlength="254" required placeholder="pessoa@empresa.com"></label><label>Permissão<select name="role"><option value="operator">Operação</option><option value="manager">Gerência</option></select></label><div id="team-invite-message" class="supabase-team-message" role="status" hidden></div><p>A liberação fica vinculada ao e-mail informado. A pessoa precisa criar a própria senha e confirmar o e-mail no primeiro acesso.</p><button class="primary" type="submit">Liberar acesso</button></form>';
    if(!dialog.open)dialog.showModal();
  }
  async function inviteTeamMember(event){
    event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),message=form.querySelector('#team-invite-message');
    button.disabled=true;button.textContent='Salvando…';message.hidden=true;
    try{
      const result=await request('/rest/v1/rpc/create_team_invite',{method:'POST',body:JSON.stringify({p_email:String(form.elements.email.value||'').trim().toLowerCase(),p_role:form.elements.role.value})},session.access_token);
      if(!Array.isArray(result)||!result.length)throw new Error('O Supabase não confirmou a liberação.');
      message.className='supabase-team-message success';message.textContent='Acesso liberado. Envie o endereço deste sistema para a pessoa; ela deve usar exatamente este e-mail ao criar a conta.';message.hidden=false;form.reset();
    }catch(error){message.className='supabase-team-message error';message.textContent=error.message||'Não foi possível liberar o acesso.';message.hidden=false;}
    finally{button.disabled=false;button.textContent='Liberar acesso';}
  }
  Storage.prototype.setItem=function(key,value){
    originalSet.call(this,key,value);
    if(this===localStorage&&inScope(key)&&ready&&!blocked)enqueue(String(key),parseValue(String(value)));
  };
  Storage.prototype.removeItem=function(key){
    originalRemove.call(this,key);
    if(this===localStorage&&inScope(key)&&ready&&!blocked)enqueue(String(key),null);
  };
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void poll()});
  window.roboStore={start,submitAuth,setGateMode,signOut,reloadCloud,isReady:()=>ready,teamButtonHtml,openTeamDialog,inviteTeamMember};
  document.documentElement.classList.add('auth-locked');
})();
