'use strict';
(()=>{
 const button=document.querySelector('button'),status=document.querySelector('[role="status"]');
 let token=null, busy=false, revision=0;
 function readLink(){
   revision++;
   token=/^#token=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1] || null;
   history.replaceState(null,'',location.pathname);
   button.disabled=busy||!token;
   status.textContent=token?'Keep this page open until your download starts.':'Open the complete link from your receipt.';
 }
 addEventListener('hashchange',readLink);
 readLink();
 button.onclick=async()=>{
   if(button.disabled||busy||!token)return;
   const current=revision;
   busy=true;button.disabled=true;
   status.textContent='Checking your download…';
   try{
     const r=await fetch('/.netlify/functions/sandbox-checkout-download',{method:'POST',headers:{'Content-Type':'text/plain'},
       body:token,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
     if(!r.ok||r.headers.get('content-type')!=='application/zip')throw Error();
     const name=/^attachment; filename="([a-z0-9-]+\.zip)"$/.exec(r.headers.get('content-disposition'))?.[1];
     if(!name)throw Error();
     const a=document.createElement('a');
     a.href=URL.createObjectURL(await r.blob());a.download=name;
     document.body.appendChild(a);a.click();a.remove();
     setTimeout(()=>URL.revokeObjectURL(a.href),60000);
     if(revision===current){token=null;status.textContent='Check your downloads for '+name+'.'}
   }catch{
     if(revision===current)status.textContent='Download unavailable. Retry or contact support with your order number.';
   }finally{busy=false;button.disabled=!token}
 };
})();
