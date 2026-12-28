'use strict';
const fs=require('node:fs'),path=require('node:path');
const context=process.env.CONTEXT;
if(context==='production'&&process.env.VAVE_RELEASE_BUILD_APPROVED!=='YES'){
 console.error('Release approval required. No production deployment performed.');process.exit(1);
}
if(!['production','deploy-preview'].includes(context))process.exit(1);
fs.writeFileSync(path.join(__dirname,'netlify/lib/vave-release/context.cjs'),'module.exports='+JSON.stringify(context)+';\n');
console.log('Release candidate context recorded; no payment initiated.');
