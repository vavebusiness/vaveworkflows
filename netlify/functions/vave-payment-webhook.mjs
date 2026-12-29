import handler from '../lib/vave-release/http.cjs';
export default handler('/.netlify/functions/vave-payment-webhook');
export const config = {
 path: '/.netlify/functions/vave-payment-webhook',
 rateLimit: {windowLimit: 120, windowSize: 60, aggregateBy: ['ip','domain']}
};
