'use strict';
const {integrated}=require('./integrated-core.cjs');
const origin=require('./preview-config.cjs');
module.exports=path=>async(event)=>{
 try{
  const headers=new Headers(event.headers||{});
  const raw=event.rawUrl ? new URL(event.rawUrl) : new URL('https://'+headers.get('host')+path);
  if(raw.origin!==origin||raw.pathname!==path||raw.search||event.httpMethod!=='POST')return {statusCode:403,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:'{"error":"Preview only"}'};
  const body=event.isBase64Encoded?Buffer.from(event.body||'','base64'):event.body||'';
  const r=await integrated({env:process.env,origin})(new Request(raw,{method:'POST',headers,body}));
  const binary=r.headers.get('content-type')==='application/zip';
  return {statusCode:r.status,headers:Object.fromEntries(r.headers),body:binary?Buffer.from(await r.arrayBuffer()).toString('base64'):await r.text(),isBase64Encoded:binary};
 }catch{return {statusCode:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:'{"error":"Preview configuration unavailable"}'}}
};
