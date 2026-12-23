// Shared by the browser simulator and the scheduled Worker.
globalThis.prensaLoyalty = (() => {
  const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
  function dateAt(now){return clock.format(now).slice(0,10)}
  function validDay(value){
    if(!/^\d\d-\d\d$/.test(value))return false;
    const d=new Date('2000-'+value+'T12:00:00Z');
    return Number.isFinite(+d)&&d.toISOString().slice(5,10)===value;
  }
  function due(row,now){
    const today=dateAt(now),year=today.slice(0,4);
    const birthday=row.day===today.slice(5)||(row.day==='02-29'&&today.endsWith('02-28')&&new Date(year+'-02-29T12:00Z').getUTCMonth()===2);
    return {invite:!row.hold&&row.count===3&&row.missing,
      birthday:!row.hold&&row.count>0&&birthday&&row.issued!==year&&Number(clock.format(now).slice(-2))>=10};
  }
  return {dateAt,validDay,due};
})();
