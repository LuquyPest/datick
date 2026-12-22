#!/usr/bin/env node
// Metabase, Grafana, Superset… read SQL (v14.5): this prints what gives them a database of their own, with
// views on the tables of utils/biData.js and a user who can only read these views. Nothing is changed by
// the script itself: the SQL is run by the administrator of the database.
//   docker compose exec -T bot node scripts/bi-views.js <space id> > bi.sql
//   docker compose exec -T db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD"' < bi.sql
// Run again after an update that adds columns: the views are replaced, the password changes.
const crypto = require('crypto');
const { viewsSql } = require('../utils/biData');

const [space, given] = process.argv.slice(2);
if (!/^\d{17,20}$/.test(space || '')) { console.error('Usage : node scripts/bi-views.js <identifiant de l\'espace> [mot de passe]'); process.exit(1); }
if (given !== undefined && !/^[\w.-]{12,100}$/.test(given)) { console.error('Mot de passe : 12 caractères au moins, lettres, chiffres, « . », « - » et « _ »'); process.exit(1); }
const source = `ticketbot_guild_${space}`, target = `datick_bi_${space}`, user = `bi_${space}`, password = given || crypto.randomBytes(18).toString('base64url');
console.log([
  '-- Datick : vues de lecture pour Metabase, Grafana…',
  `-- Base : ${target}   Utilisateur : ${user}   Mot de passe : ${password}`,
  `CREATE DATABASE IF NOT EXISTS \`${target}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
  ...viewsSql(source, target),
  `CREATE USER IF NOT EXISTS '${user}'@'%';`,
  `ALTER USER '${user}'@'%' IDENTIFIED BY '${password}';`,
  `GRANT SELECT ON \`${target.replace(/_/g, '\\_')}\`.* TO '${user}'@'%';`,
  '',
].join('\n'));
