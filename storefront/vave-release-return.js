'use strict';
const q=new URLSearchParams(location.search),cancelled=q.has('cancelled'),status=document.querySelector('[role=status]'),button=document.getElementById('recheck'),resume=document.getElementById('resume-payment'),fresh=document.getElementById('new');
let id=q.get('token');
const valid=x=>typeof x==='string'&&/^[A-Z0-9]{8,36}$/.test(x);
async function call(d){const r=await fetch('/.netlify/functions/vave-release-checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d),credentials:'same-origin',redirect:'error'});if(!r.ok)throw Error();return r.json()}
async function show(){
 button.disabled=true;resume.hidden=true;fresh.hidden=true;status.textContent='Checking your payment…';
 try{
  if(!valid(id)){
   const c=await call({action:'catalog'});id=c.prior?.order;
   if(!valid(id)){status.textContent='No attached order reference. Return to checkout to recover your original order or contact support.';fresh.textContent='Return to checkout';fresh.hidden=false;return}
  }
  // A browser cancellation return never itself requests capture. Only verified provider facts can close an order.
  const x=await call({action:cancelled?'inspect':'status',id});
  if(x.payment==='paid'){status.textContent=x.receipt==='sent'?'Payment received. Check your PayPal email address for the private download.':'Payment received. Receipt pending review; contact support with your order reference.';fresh.hidden=false}
  else if(x.payment==='refunded'){status.textContent='Payment refunded.';fresh.hidden=false}
  else if(x.payment==='cancelled'){status.textContent='PayPal confirms this order is voided. No payment was captured.';fresh.hidden=false}
  else if(x.payment==='review')status.textContent='Your order requires support review. Do not pay again. Reference: '+id+'.';
  else {status.textContent=(cancelled?'You returned from checkout without completing it. ':'Payment not yet confirmed. ')+'Resume the same order if available, recheck or contact support with reference '+id+'.';resume.hidden=x.canResume!==true;}
 }catch{status.textContent='Unable to verify your order. '+(valid(id)?'Contact support with order '+id+'. ':'Return to checkout or contact support. ')+'Do not pay again.'}
 finally{button.disabled=false}
}
resume.onclick=async()=>{resume.disabled=true;try{const c=await call({action:'resume',id});const u=new URL(c.approval);if(u.origin!=='https://www.paypal.com'||u.searchParams.get('token')!==id||c.id!==id)throw Error();location.assign(u.href)}catch{status.textContent='Unable to resume safely. Recheck or contact support.';resume.disabled=false}};
button.onclick=show;show();
