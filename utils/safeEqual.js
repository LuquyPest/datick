// Compares two secrets in constant time. Both are hashed first: texts of different lengths, or with
// characters of several bytes, compare as different instead of throwing.
const crypto = require('crypto');
const sha = v => crypto.createHash('sha256').update(v).digest();
const safeEqual = (a, b) => typeof a === 'string' && typeof b === 'string' && crypto.timingSafeEqual(sha(a), sha(b));

module.exports = { safeEqual };
