import partnerModule from '../lib/vave-release/partner.cjs';
import context from '../lib/vave-release/context.cjs';
export default partnerModule.partner({env:process.env,context});
export const config = {
 path: '/.netlify/functions/vave-release-partner',
 rateLimit: {windowLimit: 20, windowSize: 60, aggregateBy: ['ip','domain']}
};
