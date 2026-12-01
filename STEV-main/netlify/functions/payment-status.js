const { toNetlify } = require('./_adapter');
const handler = require('../../api/payment-status');
exports.handler = toNetlify(handler);
