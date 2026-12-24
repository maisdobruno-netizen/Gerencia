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
  window.roboAlert=appAlert;
})();
