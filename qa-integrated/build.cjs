'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {CONTEXT,DEPLOY_PRIME_URL}=process.env;
if(CONTEXT!=='deploy-preview'||!/^https:\/\/deploy-preview-[1-9][0-9]*--vaveworkflows\.netlify\.app$/.test(DEPLOY_PRIME_URL||'')){
 console.error('Refusing to build integrated sandbox checkout outside a Vave deploy preview.');
 process.exit(1);
}
fs.writeFileSync(path.join(__dirname,'../netlify/lib/sandbox-checkout/preview-config.cjs'),'module.exports='+JSON.stringify(DEPLOY_PRIME_URL)+';\n');
console.log('Sandbox preview origin configured.');
