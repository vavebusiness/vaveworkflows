"use strict";
const {renderDispatchPreview}=require("../lib/dispatch-preview.cjs");
const assert=require("node:assert/strict");
const cases=[["confirmation",{"confirmationUrl":"https://example.invalid/confirm"}],["welcome",{}],["launch",{}],["tutorial",{}],["update",{"product":"Demo workflow","change":"Demo change","detailsUrl":"https://example.invalid/notes"}],["discount",{"offerTitle":"Demo","offerTerms":"Synthetic terms","detailsUrl":"https://example.invalid/offer"}],["free",{"resourceName":"Demo workflow","detailsUrl":"https://example.invalid/free"}]];
for(const [kind,fields] of cases){const r=renderDispatchPreview(kind,fields);assert.equal(r.sendAllowed,false);assert.ok(r.subject.startsWith("[TEST ONLY]"));assert.ok(r.text.includes("TEST PREVIEW ONLY"));if(kind!=="confirmation")assert.ok(r.text.includes("/unsubscribe"));}
const invalid=[["missing dynamic content","update",{}],["real URL rejected","confirmation",{"confirmationUrl":"https://example.com/confirm"}],["header injection rejected","discount",{"offerTitle":"Demo\nBcc: test","offerTerms":"demo","detailsUrl":"https://example.invalid"}],["unknown kind","invalid",{}]];
for(const [name,kind,fields] of invalid){assert.throws(()=>renderDispatchPreview(kind,fields),name)}
console.log("11/11 template checks passed");
