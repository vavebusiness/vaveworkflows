import core from '../lib/sandbox-checkout/integrated-core.cjs';
import origin from '../lib/sandbox-checkout/preview-config.cjs';
export const config = {path:['/api/sandbox-checkout-qa','/api/sandbox-checkout-download']};
export default async function handler(req) {
  try { return await core.integrated({env:process.env,origin})(req); }
  catch { return Response.json({error:'Preview configuration unavailable'},{status:503,headers:{'Cache-Control':'no-store'}}); }
}
