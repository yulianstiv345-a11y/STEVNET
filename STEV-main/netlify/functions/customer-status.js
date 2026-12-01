const { toNetlify } = require('./_adapter');
const handler = require('../../api/customer-status');
exports.handler = toNetlify(handler);
