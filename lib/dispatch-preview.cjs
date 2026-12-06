"use strict";
// Synthetic staging renderer only. This module has no email provider or send operation.
function renderDispatchPreview(kind,fields={}){
 const root="https://example.invalid/vave";
 const requiredText=(key)=>{const v=fields[key];if(typeof v!=="string"||!v.trim()||v.length>240||/[\r\n<>]/.test(v))throw Error("Missing or invalid preview field: "+key);return v.trim()};
 const allowedUrl=key=>{const v=requiredText(key);if(!/^https:\/\/example\.invalid(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(v))throw Error("Only synthetic preview URLs are allowed");return v};
 const footer="\n\nVAVE WORKFLOW STORE — TEST PREVIEW ONLY\nYou received this preview because a synthetic subscription was confirmed.\nUnsubscribe preview: "+root+"/unsubscribe\nPrivacy preview: "+root+"/privacy\nNo real email delivery is enabled.";
 let subject,body;
 switch(kind){
 case "confirmation":subject="Confirm your Vave Dispatch subscription";body="You requested a subscription to The Vave Dispatch. Confirm your test subscription here: "+allowedUrl("confirmationUrl")+". If you did not request this, ignore it. No marketing subscription is created without confirmation.";break;
 case "welcome":subject="Welcome to The Vave Dispatch";body="Thanks for confirming your test subscription. Expect practical Make workflow tips, release updates and occasional offers. Vave workflows generate editable AI drafts using your own supported Make and Gemini connections. Always review the results before use. Explore the preview: "+root;break;
 case "launch":subject="Meet the seven Vave workflows";body="Explore Content Repurposer, Viral Hook Lab, Carousel & Reel Kit, AI YouTube Studio, AI UGC Ad Studio, AI Lead Magnet Builder and AI Lead Reply & Follow-up Assistant. Each planned package contains a Make blueprint, setup guidance and examples. Make and Gemini costs are separate. Outputs require human review. This is a launch message preview; purchasing is not enabled. "+root;break;
 case "tutorial":subject="Turn one source into several editable drafts";body="Start with source material you have permission to use. Specify the audience, approved facts and goal. Check generated claims and links against the source before publishing. Review the preview help guide: "+root+"/help";break;
 case "update":subject="Vave update — "+requiredText("product");body="Preview release notes: "+requiredText("change")+". Review compatibility and setup: "+allowedUrl("detailsUrl");break;
 case "discount":subject="Preview offer — "+requiredText("offerTitle");body=requiredText("offerTerms")+". Preview offer details: "+allowedUrl("detailsUrl")+". This is not an active discount or a promise of availability.";break;
 case "free":subject="A free workflow resource for your next project";body="Preview resource: "+requiredText("resourceName")+". See intended outputs, requirements and limitations at "+allowedUrl("detailsUrl")+". No customer download is authorized by this preview.";break;
 default:throw Error("Unknown preview template");
 }
 return Object.freeze({mode:"synthetic_preview",template:kind,subject:"[TEST ONLY] "+subject,text:body+(kind==="confirmation"?"\n\nTEST PREVIEW ONLY. No email sent.":footer),sendAllowed:false});
}
module.exports={renderDispatchPreview};
