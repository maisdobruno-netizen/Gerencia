(()=>{
  let dialog,title,message,closeButton;
  function ensureDialog(){
    if(dialog?.isConnected)return;
    dialog=document.createElement('dialog');
    dialog.className='robo-alert';
    dialog.setAttribute('aria-labelledby','roboAlertTitle');
    dialog.setAttribute('aria-describedby','roboAlertMessage');
    dialog.innerHTML='<div class="robo-alert-mark" aria-hidden="true">!</div><div class="robo-alert-copy"><h2 id="roboAlertTitle">Atenção</h2><p id="roboAlertMessage"></p></div><button type="button" class="robo-alert-close">Entendi</button>';
    document.body.append(dialog);
    title=dialog.querySelector('#roboAlertTitle');
    message=dialog.querySelector('#roboAlertMessage');
    closeButton=dialog.querySelector('.robo-alert-close');
    closeButton.addEventListener('click',()=>dialog.close());
    dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close();});
  }
  function appAlert(text=''){
    if(!document.body){document.addEventListener('DOMContentLoaded',()=>appAlert(text),{once:true});return;}
    ensureDialog();
    title.textContent='Atenção';
    message.textContent=String(text);
    if(!dialog.open)dialog.showModal();
    closeButton.focus();
  }

  function appConfirm(text=''){
    return new Promise(resolve=>{
      const confirmDialog=document.createElement('dialog');
      confirmDialog.className='robo-alert robo-confirm';
      confirmDialog.setAttribute('aria-labelledby','roboConfirmTitle');
      confirmDialog.setAttribute('aria-describedby','roboConfirmMessage');
      confirmDialog.innerHTML='<div class="robo-alert-mark" aria-hidden="true">?</div><div class="robo-alert-copy"><h2 id="roboConfirmTitle">Confirmar ação</h2><p id="roboConfirmMessage"></p></div><div class="robo-alert-actions"><button type="button" class="robo-alert-cancel">Cancelar</button><button type="button" class="robo-alert-proceed">Continuar</button></div>';
      document.body.append(confirmDialog);
      confirmDialog.querySelector('#roboConfirmMessage').textContent=String(text);
      let answer=false,settled=false;
      const finish=value=>{if(settled)return;settled=true;answer=value;confirmDialog.close();resolve(value);};
      confirmDialog.querySelector('.robo-alert-cancel').addEventListener('click',()=>finish(false));
      confirmDialog.querySelector('.robo-alert-proceed').addEventListener('click',()=>finish(true));
      confirmDialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});
      confirmDialog.addEventListener('close',()=>{if(!settled)resolve(false);confirmDialog.remove();},{once:true});
      confirmDialog.showModal();
      confirmDialog.querySelector('.robo-alert-proceed').focus();
    });
  }
  window.roboConfirm=appConfirm;
  window.alert=appAlert;
  let whatsappDialog=null,whatsappAttentionMessage=null,whatsappAttentionCount=0;
  function ensureWhatsappAttentionDialog(){
    if(whatsappDialog?.isConnected)return;
    if(!document.querySelector('#whatsappAttentionStyles')){
      const style=document.createElement('style');
      style.id='whatsappAttentionStyles';
      style.textContent='dialog.robo-alert.robo-whatsapp-attention{width:min(640px,calc(100vw - 32px));max-width:640px;padding:32px;grid-template-columns:minmax(0,1fr);justify-items:center;gap:20px;text-align:center}dialog.robo-alert.robo-whatsapp-attention .robo-alert-mark{width:72px;height:72px;font-size:42px}dialog.robo-alert.robo-whatsapp-attention .robo-alert-copy h2{margin:0 0 8px;color:#b42318;font-size:clamp(26px,5vw,38px);line-height:1.1;font-weight:850}dialog.robo-alert.robo-whatsapp-attention .robo-alert-copy p{font-size:18px;line-height:1.5}dialog.robo-alert.robo-whatsapp-attention .robo-alert-actions{grid-column:1;justify-self:stretch;display:flex;justify-content:center;flex-wrap:wrap;gap:12px;width:100%;margin-top:2px}dialog.robo-alert.robo-whatsapp-attention .robo-alert-actions button{min-width:160px;min-height:48px;font-size:15px}dialog.robo-alert.robo-whatsapp-attention .robo-alert-actions .robo-alert-proceed{background:#c44c0b!important;border-color:#c44c0b!important;color:#fff!important;font-weight:800}@media(max-width:480px){dialog.robo-alert.robo-whatsapp-attention{padding:24px 18px;gap:16px}dialog.robo-alert.robo-whatsapp-attention .robo-alert-mark{width:58px;height:58px;font-size:34px}dialog.robo-alert.robo-whatsapp-attention .robo-alert-copy p{font-size:16px}dialog.robo-alert.robo-whatsapp-attention .robo-alert-actions{flex-direction:column}dialog.robo-alert.robo-whatsapp-attention .robo-alert-actions button{width:100%}}';
      document.head.append(style);
    }
    whatsappDialog=document.createElement('dialog');
    whatsappDialog.className='robo-alert robo-whatsapp-attention';
    whatsappDialog.setAttribute('role','alertdialog');
    whatsappDialog.setAttribute('aria-labelledby','whatsappAttentionTitle');
    whatsappDialog.setAttribute('aria-describedby','whatsappAttentionMessage');
    whatsappDialog.innerHTML='<div class="robo-alert-mark" aria-hidden="true">⚠️</div><div class="robo-alert-copy"><h2 id="whatsappAttentionTitle">ATENÇÃO AO WHATSAPP</h2><p id="whatsappAttentionMessage"></p></div><div class="robo-alert-actions"><button type="button" class="robo-alert-cancel">Dispensar aviso</button><button type="button" class="robo-alert-proceed">Abrir atendimento</button></div>';
    document.body.append(whatsappDialog);
    whatsappAttentionMessage=whatsappDialog.querySelector('#whatsappAttentionMessage');
    whatsappDialog.querySelector('.robo-alert-cancel').addEventListener('click',()=>whatsappDialog.close());
    whatsappDialog.querySelector('.robo-alert-proceed').addEventListener('click',()=>{
      whatsappDialog.close();
      window.dispatchEvent(new CustomEvent('robozeenho:open-whatsapp-attention'));
    });
    whatsappDialog.addEventListener('cancel',event=>{event.preventDefault();whatsappDialog.close();});
    whatsappDialog.addEventListener('close',()=>{whatsappAttentionCount=0;});
  }
  function appWhatsappAttention(text='Um cliente precisa de ajuda no WhatsApp.'){
    if(!document.body){document.addEventListener('DOMContentLoaded',()=>appWhatsappAttention(text),{once:true});return;}
    ensureWhatsappAttentionDialog();
    whatsappAttentionCount++;
    whatsappAttentionMessage.textContent=whatsappAttentionCount===1?String(text):whatsappAttentionCount+' situações aguardam atenção. Última: '+String(text);
    if(!whatsappDialog.open)whatsappDialog.showModal();
    whatsappDialog.querySelector('.robo-alert-proceed').focus();
  }
  window.whatsappAttention=appWhatsappAttention;

  window.roboAlert=appAlert;
})();
