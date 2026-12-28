'use strict';
const {partner}=require('../lib/vave-release/partner.cjs'),context=require('../lib/vave-release/context.cjs');
exports.handler=async(event)=>{
 const headers=new Headers(event.headers||{});
 try{
  const raw=event.rawUrl?new URL(event.rawUrl):new URL('https://'+headers.get('host')+'/.netlify/functions/vave-release-partner');
  if(event.httpMethod!=='POST')throw Error();
  const r=await partner({env:process.env,context})(new Request(raw,{method:'POST',headers,body:event.isBase64Encoded?Buffer.from(event.body||'','base64'):event.body||''}));
  return {statusCode:r.status,headers:Object.fromEntries(r.headers),body:await r.text()};
 }catch{return {statusCode:403,headers:{'Cache-Control':'no-store'},body:'Access denied'}}
};
