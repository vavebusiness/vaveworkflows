"use strict";
const {renderPurchaseConfirmation}=require("./purchase-confirmation");
function checkRenderer(render) {
 const origin="https://vaveworkflows.netlify.app", now=Date.parse("2026-12-16T00:00:00Z");
 const base={orderRef:"QA-order-001",product:"Vave Content Repurposer <script>",amountCents:1999,currency:"USD",downloadUrl:origin+"/download?token="+"A".repeat(43),expiresAt:"2026-12-17T00:00:00Z"};
 const output=render(base,origin,now);if(!output.htmlContent.includes("&lt;script&gt;")||output.htmlContent.includes("<script>")||!output.textContent.includes("19.99 USD")||!output.subject.includes(base.orderRef))throw Error("Valid rendering failed");
 let count=1;
 for(const patch of [{orderRef:"bad\nsubject"},{product:"bad\nbody"},{amountCents:0},{currency:"EUR"},{downloadUrl:"https://example.invalid/download?token="+"A".repeat(43)},{downloadUrl:"http://vaveworkflows.netlify.app/download?token="+"A".repeat(43)},{downloadUrl:origin+"/not-download?token="+"A".repeat(43)},{downloadUrl:base.downloadUrl+"#bad"},{downloadUrl:origin+"/download?token=short"},{expiresAt:"2000-01-01T00:00:00Z"}]){let rejected=false;try{render({...base,...patch},origin,now)}catch{rejected=true}if(!rejected)throw Error("Unsafe fixture accepted");count++}
 return count;
}
console.log("Passed "+checkRenderer(renderPurchaseConfirmation)+" purchase email fixtures");
