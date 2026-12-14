/* Vave storefront: no client-side analytics. Hosting-level aggregate statistics only. */
(function(){
'use strict';
const footer=document.querySelector('footer');
if(!footer)return;
const details=document.createElement('details');
details.style.cssText='margin:8px 16px;font:inherit;font-size:12px;color:inherit;max-width:560px;text-align:left';
const summary=document.createElement('summary');
summary.style.cursor='pointer';
summary.textContent='Website privacy and statistics';
const info=document.createElement('p');
info.textContent='Our hosting provider, Netlify, processes web requests to deliver and protect this website. We may use its aggregate server-side traffic statistics, such as pageviews, approximate locations and traffic sources, to improve the store. This website does not load Google Analytics or set analytics tracking cookies. Hosting logs may contain network information; aggregate visitor statistics are estimates, not identified individuals.';
const p=document.createElement('p');
const a=document.createElement('a');
a.href='https://www.netlify.com/privacy/';
a.rel='noopener noreferrer';
a.textContent='Netlify privacy information';
p.appendChild(a);
details.appendChild(summary);details.appendChild(info);details.appendChild(p);footer.appendChild(details);
})();
