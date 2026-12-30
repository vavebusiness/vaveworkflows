'use strict';
(async()=>{
 const q=new URLSearchParams(location.search),ref=q.get('ref'),wanted=q.get('product');
 const status=document.querySelector('[role=status]'),items=document.getElementById('items'),select=document.getElementById('item'),pay=document.getElementById('pay'),consent=document.getElementById('consent'),resume=document.getElementById('resume');
 const call=async d=>{const r=await fetch('/.netlify/functions/vave-release-checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d),credentials:'same-origin',redirect:'error'});if(!r.ok)throw Error();return r.json()};
 try{
  const c=await call({action:'catalog'});
  if(!c.enabled||!c.products.length)throw Error();
  if(['pending','review'].includes(c.prior?.state)&&c.prior.order){resume.href='/checkout-return.html?token='+encodeURIComponent(c.prior.order);resume.hidden=false;status.textContent='You have an order awaiting confirmation. Recheck it before purchasing again.';return}
  if(c.prior?.state==='review'){status.textContent='Your previous order requires support review. Do not purchase again.';return}
  const recovery=c.prior?.state==='pending'&&!c.prior.order;
  if(recovery&&!c.products.some(p=>p.slug===c.prior.slug)){status.textContent='Your original order needs support review. Do not purchase again.';return}
  await call({action:'session',newOrder:true});
  for(const p of c.products.filter(p=>!recovery||p.slug===c.prior.slug)){const o=document.createElement('option');o.value=p.slug;o.textContent=p.title+' — $'+(p.cents/100).toFixed(2)+' USD';select.appendChild(o)}
  if(c.products.some(p=>p.slug===wanted))select.value=wanted;
  if(ref&&/^[a-z0-9_-]{3,64}$/.test(ref))document.getElementById('referral').hidden=false;
  items.hidden=false;status.textContent=recovery?'Resume the original order; no new order will be created.':'Select a workflow.';pay.disabled=false;
  pay.onclick=async()=>{
   pay.disabled=true;status.textContent='Preparing PayPal checkout…';
   try{
    if(!document.getElementById('referral').hidden&&consent.checked)await call({action:'referral',code:ref,consent:true});
    const c=await call({action:'create',slug:select.value,referralConsent:consent.checked&&!document.getElementById('referral').hidden});
    const url=new URL(c.approval);if(url.origin!=='https://www.paypal.com'||url.searchParams.get('token')!==c.id)throw Error();
    location.assign(url.href);
   }catch{status.textContent='Checkout unavailable. Check your original order before trying again.';pay.disabled=false}
  };
 }catch{status.textContent='Checkout is currently unavailable.'}
})();
