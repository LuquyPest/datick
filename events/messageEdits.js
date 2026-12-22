// Member DMs edited or deleted after being relayed to a ticket (see utils/dmEdits.js)
const { handleDmEdit, handleDmDelete } = require('../utils/dmEdits');

module.exports = {
  name: 'raw',
  haKey: ({ t, d }) => (t === 'MESSAGE_UPDATE' ? `mu:${d.id}:${d.edited_timestamp || ''}` : t === 'MESSAGE_DELETE' ? `md:${d.id}` : null), // utils/haActive.js
  async execute(client, packet) {
    try {
      if (packet.t === 'MESSAGE_UPDATE') await handleDmEdit(client, packet.d);
      else if (packet.t === 'MESSAGE_DELETE') await handleDmDelete(client, packet.d);
    } catch (err) {
      console.error('Erreur suivi des MP modifiés:', err.message);
    }
  },
};
