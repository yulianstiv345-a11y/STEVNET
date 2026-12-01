const { toNetlify } = require('./_adapter');
const handler = require('../../api/config');
exports.handler = toNetlify(handler);
