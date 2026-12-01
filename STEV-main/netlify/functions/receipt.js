const { toNetlify } = require('./_adapter');
const handler = require('../../api/receipt');
exports.handler = toNetlify(handler);
