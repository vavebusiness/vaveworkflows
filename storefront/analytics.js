/* Vave storefront analytics: optional, first-party consent choice; no ads or contact-form measurement. */
(function(){
'use strict';
const ID='G-6Q4N06CBYW', HOST='vaveworkflows.netlify.app', KEY='vave-analytics-consent-v1';
const ttl=180*24*60*60*1000;
const trackedPage=location.hostname===HOST && location.protocol==='https:' && ['/', '/index.html','/affiliates.html'].includes(location.pathname) && !location.search && !location.hash;
const blocked=navigator.globalPrivacyControl===true || navigator.doNotTrack==='1';
const products=new Set(['Vave Content Repurposer','Vave Carousel and Reel Kit','Vave Viral Hook Lab','Vave AI UGC Ad Studio','Vave AI Lead Magnet Builder','Vave AI YouTube Studio','Vave AI Lead Reply & Follow-up Assistant']);
let loaded=false, choice=null;
try {const v=JSON.parse(localStorage.getItem(KEY)||'null');if(v&&['yes','no'].includes(v.choice)&&Date.now()-v.at>=0&&Date.now()-v.at<ttl)choice=v.choice;} catch(e){}
window['ga-disable-'+ID]=true;
function start(){
 if(loaded||blocked||!trackedPage||choice!=='yes')return;
 loaded=true;window['ga-disable-'+ID]=false;
 window.dataLayer=window.dataLayer||[];
 window.gtag=function(){window.dataLayer.push(arguments);};
 window.gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
 window.gtag('consent','update',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
 window.gtag('js',new Date());
 let ref='';try{if(document.referrer)ref=new URL(document.referrer).origin+'/';}catch(e){}
 window.gtag('config',ID,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:location.origin+location.pathname,page_referrer:ref});
 window.gtag('event','page_view',{send_to:ID,page_location:location.origin+location.pathname,page_referrer:ref});
 const tag=document.createElement('script');tag.async=true;tag.src='https://www.googletagmanager.com/gtag/js?id='+ID;tag.referrerPolicy='no-referrer';document.head.appendChild(tag);
}
window.vaveTrackProduct=function(name){
 if(loaded&&choice==='yes'&&!blocked&&products.has(name)){window.gtag('event','view_item',{send_to:ID,items:[{item_name:name}],page_location:location.origin+location.pathname});}
};
function clearCookies(){
 document.cookie.split(';').forEach(function(c){const n=c.trim().split('=')[0];if(n==='_ga'||n.startsWith('_ga_')){document.cookie=n+'=; Max-Age=0; path=/; Secure; SameSite=Lax';document.cookie=n+'=; Max-Age=0; path=/; domain='+location.hostname+'; Secure; SameSite=Lax';}});
}
function save(value){
 const wasLoaded=loaded;
 choice=value;try{localStorage.setItem(KEY,JSON.stringify({choice:value,at:Date.now()}));}catch(e){}
 panel.hidden=true;
 if(value==='yes'){start();}else{window['ga-disable-'+ID]=true;if(wasLoaded&&window.gtag)window.gtag('consent','update',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});clearCookies();if(wasLoaded)location.reload();}
 settings.focus();
}
const footer=document.querySelector('footer');if(!footer)return;
const settings=document.createElement('button');settings.type='button';settings.className='vave-analytics-settings';settings.textContent='Analytics preferences';settings.setAttribute('aria-controls','vave-analytics-panel');footer.appendChild(settings);
const panel=document.createElement('section');panel.className='vave-analytics-panel';panel.id='vave-analytics-panel';panel.setAttribute('role','region');panel.setAttribute('aria-labelledby','vave-analytics-title');panel.hidden=true;
panel.innerHTML='<h2 id="vave-analytics-title">Optional website analytics</h2><p>With your permission, Google Analytics measures visits, device information, approximate region and product-detail views using cookies. Advertising personalization is disabled. Declining does not affect access. Your preference is saved on this device for up to 180 days; you can change it at any time here.</p><p><a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google privacy information</a></p><div class="vave-analytics-actions"><button type="button" data-choice="no">Decline analytics</button><button type="button" data-choice="yes">Accept analytics</button></div>';
document.body.appendChild(panel);
const style=document.createElement('style');style.textContent='.vave-analytics-settings{font:inherit;font-size:12px;color:inherit;background:transparent;border:0;text-decoration:underline;cursor:pointer;margin:8px 16px;padding:4px}.vave-analytics-panel[hidden]{display:none!important}.vave-analytics-panel{position:fixed;z-index:9999;bottom:16px;left:16px;max-width:440px;width:calc(100% - 32px);max-height:calc(100dvh - 32px);overflow:auto;padding:20px;background:#181622;border:1px solid #514064;border-radius:14px;color:#f6f4fa;font:14px/1.55 system-ui,sans-serif;box-shadow:0 12px 40px #0008}.vave-analytics-panel h2{font:700 18px/1.3 system-ui,sans-serif;margin:0 0 10px;color:inherit;letter-spacing:normal}.vave-analytics-panel p{font:inherit;color:#e0dbe9;margin:8px 0}.vave-analytics-panel a{color:#d1bafa;text-decoration:underline}.vave-analytics-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.vave-analytics-actions button{flex:1;min-width:135px;font:600 13px/1.3 system-ui,sans-serif;padding:12px;background:#272332;border:1px solid #8876a4;color:#f6f4fa;border-radius:8px;cursor:pointer}.vave-analytics-actions button:focus-visible,.vave-analytics-settings:focus-visible{outline:2px solid #d1bafa;outline-offset:3px}';document.head.appendChild(style);
settings.addEventListener('click',function(){panel.hidden=!panel.hidden;if(!panel.hidden)panel.querySelector('button').focus();});
panel.addEventListener('click',function(e){const b=e.target.closest('button[data-choice]');if(b)save(b.dataset.choice);});
if(blocked){choice='no';clearCookies();panel.querySelector('[data-choice="yes"]').disabled=true;panel.querySelector('p').textContent='Analytics is disabled because your browser has requested not to be tracked.';}
if(choice==='yes')start();else if(choice===null&&trackedPage)panel.hidden=false;
})();
