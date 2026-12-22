// Compares two secrets in constant time. Both go through a keyed hash first: texts of different lengths, or with
// characters of several bytes, compare as different instead of throwing.
const crypto = require('crypto');
const key = crypto.randomBytes(32); // of this process only: the results are compared, never kept
const mac = v => crypto.createHmac('sha256', key).update(v).digest();
const safeEqual = (a, b) => typeof a === 'string' && typeof b === 'string' && crypto.timingSafeEqual(mac(a), mac(b));

module.exports = { safeEqual };
