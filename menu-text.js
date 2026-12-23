// Same plain text in the WhatsApp simulator, quick reply and Worker.
globalThis.prensaMenuText = function(products,manual=false){
  const groups=new Map();
  const clean=s=>s.replace(/\s+/g,' ').trim();
  for(const p of products){
    const group=clean(p.category||'Outros');
    if(!groups.has(group))groups.set(group,[]);
    const name=clean(p.name);
    const price=(p.priceCents/100).toFixed(2).replace('.',',');
    const dashes='-'.repeat(Math.max(2,28-name.length-price.length-2));
    groups.get(group).push(name+' '+dashes+' '+price);
  }
  const heading=manual?'Cardápio do Prensa Americana':'Estas são as opções disponíveis:';
  const sections=[...groups].map(([group,rows])=>'• '+group+' (R$)\n'+rows.join('\n'));
  return [heading,...sections,...(manual?[]:['O que você gostaria?'])].join('\n\n');
};
