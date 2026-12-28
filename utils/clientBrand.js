// The look of a page opened from a link (v22.5): the name, the logo, the colour and the tab icon the space
// already shows in its member space, or those of the organisation of the person the link was sent to
// (utils/portalBranding.js). Nothing else of the settings leaves with it.
async function clientBrand(db, name, ids = []) {
  const b = await require('./portalBranding').brandingFor(db, ids.filter(Boolean)).catch(() => null);
  return { name: b?.name || name || 'Support', logo: b?.logo || null, color: b?.color || null, favicon: b?.favicon || null };
}
// The identities an e-mail address may have in a space
const idsOfEmail = address => (address ? [require('./emailTickets').ownerIdFor(address), require('./webRequesters').webOwnerIdFor(address)] : []);

module.exports = { clientBrand, idsOfEmail };
