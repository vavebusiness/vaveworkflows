'use strict';
const get=id=>document.getElementById(id);
const order=get('order'),link=get('approve'),out=document.querySelector('output');
const params=new URLSearchParams(location.search);
order.value=params.get('token')||'';
if(params.has('cancelled'))out.textContent='Cancelled. No capture requested.';
if(params.has('approved'))out.textContent='Return to your original tab, or enter the QA token here and capture the displayed order.';
history.replaceState(null,'',location.pathname);
const buttons=['ready','start','verify'].map(get);
async function run(action){
 if(buttons.some(b=>b.disabled))return;
 const token=get('key').value;
 if(token.length<32){out.textContent='Enter your private QA token.';return}
 if(action==='verify'&&!/^[A-Z0-9]{8,36}$/.test(order.value)){out.textContent='Check the order ID.';return}
 if(action==='create'&&order.value&&!window.confirm('Create a new sandbox order instead of using the existing order?'))return;
 buttons.forEach(b=>b.disabled=true);
 out.textContent='Checking…';
 try{
  const r=await fetch('/.netlify/functions/sandbox-checkout',{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json','x-vave-qa-token':token},
   body:JSON.stringify(action==='verify'?{action,id:order.value}:{action})});
  const data=await r.json();
  if(!r.ok){out.textContent=data.error||'Request could not be verified.';return}
  if(action==='create'){
   const url=new URL(data.approval);
   if(url.origin!=='https://www.sandbox.paypal.com'||url.searchParams.get('token')!==data.id)throw Error();
   order.value=data.id;link.href=url.href;link.hidden=false;
   out.textContent='Click Approve in PayPal Sandbox. Approve as the sandbox buyer, return to this tab, then click Capture or recheck this order.';
  }else if(action==='ready'){
   out.textContent=data.ready?'PASS: PayPal Sandbox, private database and Brevo authentication. No order created or email sent.':'Connection not verified.';
  }else{
   link.hidden=true;
   out.textContent=JSON.stringify(data,null,2);
   if(data.payment==='paid'&&data.receipt==='sent')out.textContent+='\nCheck the store inbox and download the ZIP within five minutes. Refund only in the PayPal sandbox; then click recheck.';
  }
 }catch{out.textContent='Could not verify. Check the existing order before creating another.'}
 finally{buttons.forEach(b=>b.disabled=false)}
}
get('ready').onclick=()=>run('ready');get('start').onclick=()=>run('create');get('verify').onclick=()=>run('verify');
