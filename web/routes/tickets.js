// The tickets (/api/tickets), by subject: each file of web/routes/tickets/ holds its own routes and is
// tried in this order. « list » and « personal » come first: their fixed addresses (/search, /pinned…)
// must be read before /:id, in « detail ».
const express = require('express');
const router = express.Router();

for (const part of [
  require('./tickets/list'),
  require('./tickets/board'),
  require('./tickets/personal'),
  require('./tickets/work'),
  require('./tickets/lifecycle'),
  require('./tickets/properties'),
  require('./tickets/people'),
  require('./tickets/messages'),
  require('./tickets/side'),
  require('./tickets/bulk'),
  require('./tickets/detail'),
]) router.use(part);

const { loadTicket, traceConfidential } = require('./tickets/common');
require('./ticketSecrets').register(router, { loadTicket, traceConfidential });
require('./ai').register(router, { loadTicket });

module.exports = router;
module.exports.sendStaffReply = require('./tickets/messages').sendStaffReply;
