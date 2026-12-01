const { toNetlify } = require('./_adapter');
const handler = require('../../api/orders');
exports.handler = toNetlify(handler);
