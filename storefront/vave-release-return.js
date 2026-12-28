'use strict';
const q=new URLSearchParams(location.search),id=q.get('token'),status=document.querySelector('[role=status]'),button=document.getElementById('recheck');
async function show(){
 if(!/^[A-Z0-9]{8,36}$/.test(id||'')){status.textContent='No order reference. Return to the store or contact support.';button.disabled=true;return}
 button.disabled=true;status.textContent='Checking your payment…';
 try{
  const r=await fetch('/.netlify/functions/vave-release-checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'status',id}),redirect:'error'});
  if(!r.ok)throw Error();const x=await r.json();
  if(x.payment==='paid'){status.textContent=x.receipt==='sent'?'Payment received. Check your PayPal email address for the private download.':'Payment received. Receipt pending review; contact support with your order reference.';document.getElementById('new').hidden=false}
  else if(x.payment==='refunded'){status.textContent='Payment refunded.';document.getElementById('new').hidden=false}
  else status.textContent='Payment not yet confirmed. Do not pay again; recheck or contact support with order '+id+'.';
 }catch{status.textContent='Unable to verify your order. Contact support with order '+id+'. Do not pay again.'}
 finally{button.disabled=false}
}
button.onclick=show;
if(q.has('cancelled'))status.textContent='Checkout was cancelled. No capture requested.';else show();
