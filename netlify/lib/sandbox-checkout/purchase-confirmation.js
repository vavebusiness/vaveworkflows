"use strict";
// Pure renderer only; call after verified payment and authorized server-generated token.
// Download endpoint and transactional sender integration remain release gates.
function renderPurchaseConfirmation(input, allowedOrigin, nowMs=Date.now()) {
  if (!input || !/^[A-Za-z0-9_-]{8,80}$/.test(input.orderRef||"")) throw new Error("Invalid order reference");
  if (typeof input.product!=="string" || !input.product.trim() || input.product.length>150 || /[\x00-\x1f\x7f]/.test(input.product)) throw new Error("Invalid product");
  if (!Number.isSafeInteger(input.amountCents)||input.amountCents<=0||input.currency!=="USD") throw new Error("Invalid amount");
  if (typeof allowedOrigin!=="string"||!/^https:\/\/[a-z0-9.-]+(?::443)?$/.test(allowedOrigin)) throw new Error("Invalid configured origin");
  const link=input.downloadUrl;
  if(typeof link!=="string"||!link.startsWith(allowedOrigin+"/")||!/^\/sandbox-download\.html#token=[A-Za-z0-9_-]{43}$/.test(link.slice(allowedOrigin.length))) throw new Error("Invalid private download link");
  if (typeof input.expiresAt!=="string"||!Number.isFinite(Date.parse(input.expiresAt))||Date.parse(input.expiresAt)<=nowMs) throw new Error("Invalid download expiry");
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const price=(input.amountCents/100).toFixed(2)+" USD";
  const expiry=new Date(input.expiresAt).toISOString().replace("T"," ").replace(/\.\d+Z$/," UTC");
  const subject="Your Vave Workflow Store order — "+input.orderRef;
  const textContent=`Thank you for your purchase.\n\nProduct: ${input.product}\nOrder: ${input.orderRef}\nTotal: ${price}\n\nOne-time download: ${link}\nLink expires: ${expiry}. Keep this link private. If it expires, contact support with your order reference.\n\nSetup: Open the included start guide and use your own Make and supported Gemini accounts. Review generated drafts before use.\n\nSupport: vaveworkflowsupport@gmail.com\n\nThis message is about your purchase only. It does not subscribe you to marketing emails.`;
  const htmlContent=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Your Vave order</title></head><body style="margin:0;background:#15121d;color:#f5f1ff;font:15px/1.6 Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px"><table role="presentation" width="100%" style="max-width:580px;background:#201b2b;border:1px solid #51446a;border-radius:16px" cellspacing="0" cellpadding="0"><tr><td style="padding:20px;overflow-wrap:anywhere;word-break:break-word"><p style="font-size:12px;letter-spacing:2px;color:#c5a8ff">V/ VAVE WORKFLOWS</p><h1 style="font-size:28px">Your workflow is ready.</h1><p>Thank you for your purchase.</p><p><strong>Product:</strong> ${esc(input.product)}<br><strong>Order:</strong> ${esc(input.orderRef)}<br><strong>Total:</strong> ${esc(price)}</p><p><a style="display:inline-block;padding:14px 22px;background:#ba9cf8;color:#15121d;border-radius:10px;text-decoration:none;font-weight:bold" href="${esc(link)}">Download your workflow</a></p><p style="font-size:13px;color:#c4b9d6">This link works once and expires at ${esc(expiry)}. Keep it private. If it expires, contact support with your order reference.</p><p>Open the included start guide and connect your own Make and supported Gemini accounts. Review generated drafts before use.</p><p>Need help? <a style="color:#d5bbff" href="mailto:vaveworkflowsupport@gmail.com">vaveworkflowsupport@gmail.com</a></p><p style="font-size:12px;color:#c4b9d6">This message is about your purchase only. It does not subscribe you to marketing emails.</p></td></tr></table></td></tr></table></body></html>`;
  return {subject,textContent,htmlContent};
}
module.exports={renderPurchaseConfirmation};

