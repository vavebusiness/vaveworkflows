import handler from '../lib/vave-release/http.cjs';
export default handler('/.netlify/functions/vave-release-download');
export const config = {
 path: '/.netlify/functions/vave-release-download',
 rateLimit: {windowLimit: 10, windowSize: 60, aggregateBy: ['ip','domain']}
};
