'use strict';
const fs=require('node:fs'),path=require('node:path');
const context=process.env.CONTEXT;
if(context==='production'&&process.env.VAVE_RELEASE_BUILD_APPROVED!=='YES'){
 console.error('Release approval required. No production deployment performed.');process.exit(1);
}
if(!['production','deploy-preview'].includes(context))process.exit(1);
fs.writeFileSync(path.join(__dirname,'netlify/lib/vave-release/context.cjs'),'module.exports='+JSON.stringify(context)+';\n');
const pub=context==='production'&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(process.env.VAVE_AUTH_PUBLISHABLE_KEY||'')?process.env.VAVE_AUTH_PUBLISHABLE_KEY:null;
fs.writeFileSync(path.join(__dirname,'storefront/vave-partner-config.js'),'window.VAVE_PARTNER_PUBLIC_KEY='+JSON.stringify(pub)+';\n');
console.log('Release candidate context recorded; no payment initiated.');
