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
  window.alert=appAlert;
  window.roboAlert=appAlert;
})();
