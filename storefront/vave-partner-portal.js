'use strict';
(()=>{
 const key=window.VAVE_PARTNER_PUBLIC_KEY,db='https://xxtltssqvjssollekzxq.supabase.co',status=document.querySelector('[role=status]'),get=id=>document.getElementById(id),login=get('login'),application=get('apply'),report=get('report'),logout=get('logout');
 let session=null;
 if(typeof key!=='string'||!key.startsWith('sb_publishable_'))return;
 login.hidden=false;status.textContent='Sign in to your approved Vave partner account.';
 const dollar=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(n)/100);
 function table(id,rows,fields){const body=get(id);body.replaceChildren();for(const row of rows){const tr=document.createElement('tr');for(const f of fields){const td=document.createElement('td');td.textContent=f(row);tr.appendChild(td)}body.appendChild(tr)}}
 async function api(input){
  const r=await fetch('/.netlify/functions/vave-release-partner',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session},body:JSON.stringify(input),redirect:'error'});
  if(!r.ok)throw Error('Account or session unavailable');return (await r.json()).partner;
 }
 function display(p){
  report.hidden=true;application.hidden=true;
  if(!p){application.hidden=false;status.textContent='No application on file. Request access.';return}
  if(p.status!=='approved'){status.textContent=p.status==='pending'?'Application awaiting review.':'Partner access is suspended.';return}
  status.textContent='Signed in as '+p.name;report.hidden=false;const link=new URL('/checkout.html',location.origin);link.searchParams.set('ref',p.code);get('ref').href=link.href;get('ref').textContent=link.href;
  get('balance').textContent=dollar(p.balanceCents);
  table('sales',p.sales,[r=>r.product,r=>dollar(r.commissionCents),r=>r.state]);table('payouts',p.payouts,[r=>new Date(r.cutoff).toLocaleDateString(),r=>dollar(r.amountCents),r=>r.state]);
 }
 async function refresh(){try{display(await api({action:'report'}))}catch{report.hidden=application.hidden=true;status.textContent='Session or partner access unavailable. Sign out and sign in again.'}}
 login.onsubmit=async e=>{
  e.preventDefault();const b=login.querySelector('button');b.disabled=true;
  try{
   // Password is sent directly to Supabase Auth, never to the store's function.
   const r=await fetch(db+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email:get('email').value,password:get('password').value}),redirect:'error'});
   get('password').value='';if(!r.ok)throw Error();const j=await r.json();if(typeof j.access_token!=='string')throw Error();
   session=j.access_token;login.hidden=true;logout.hidden=false;await refresh();
  }catch{get('password').value='';status.textContent='Unable to sign in. Check your invited account.'}finally{b.disabled=false}
 };
 application.onsubmit=async e=>{e.preventDefault();try{display(await api({action:'apply',name:get('name').value}));if(!application.hidden)status.textContent='Applications are currently closed.'}catch{status.textContent='Application not submitted.'}};
 get('refresh').onclick=refresh;logout.onclick=()=>{session=null;report.hidden=application.hidden=logout.hidden=true;login.hidden=false;get('email').value='';status.textContent='Signed out.'};
})();
