import handler from '../lib/vave-release/http.cjs';
export default handler('/.netlify/functions/vave-release-checkout');
export const config = {
 path: '/.netlify/functions/vave-release-checkout',
 rateLimit: {windowLimit: 30, windowSize: 60, aggregateBy: ['ip','domain']}
};
