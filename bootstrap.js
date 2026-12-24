const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const mysql = require('mysql2/promise');

const ROOT = __dirname;
const indexPath   = path.join(ROOT, 'index.js');
const deployPath  = path.join(ROOT, 'deploy-commands.js');
const packagePath = path.join(ROOT, 'package.json');

function fail(msg) { console.error(`❌ ${msg}`); process.exit(1); }
function ok(msg)   { console.log(`✅ ${msg}`); }
function info(msg) { console.log(`ℹ️  ${msg}`); }

// config.json (optional) + environment variables — see utils/config.js and docs/guide/installation.md
function readConfig() {
  try { return require('./utils/config').loadConfig(); }
  catch (e) { fail(e.message); }
}

// Names a missing value by its environment variable and its config.json key
const where = (envName, key) => `${envName} (variable d'environnement) ou ${key} (config.json)`;

function validateConfig(config) {
  if (!config.hasFile && !config.token && !config.database?.password) {
    fail('Aucune configuration trouvée : ni config.json, ni variables d\'environnement. Lance scripts/setup.sh ou lis https://docs.bot.daryu.xyz/guide/installation');
  }
  // Discord is optional (v4): the bot (DISCORD_TOKEN) and the Discord sign-in (DISCORD_CLIENT_ID +
  // DISCORD_CLIENT_SECRET) are each used only when configured
  if (config.token && !config.clientId) fail(`Champ manquant : ${where('DISCORD_CLIENT_ID', 'clientId')} (nécessaire avec DISCORD_TOKEN)`);
  if (!config.token) info('Sans DISCORD_TOKEN : Datick démarre sans le bot Discord (dashboard, e-mail et API seulement).');
  if (!config.database?.password) fail(`Champ manquant : ${where('DB_PASSWORD', 'database.password')}`);
  if (config.webEnabled !== false) {
    if (!config.webServerBaseUrl) fail(`Champ manquant : ${where('PUBLIC_URL', 'webServerBaseUrl')}`);
    if (!config.dashboard?.sessionSecret) fail(`Champ manquant : ${where('SESSION_SECRET', 'dashboard.sessionSecret')}`);
    if (config.dashboard.sessionSecret.length < 32)
      fail('Secret de session trop court (min 32 caractères) — génère-en un avec : openssl rand -hex 32');
    // Discord sign-in: only when both its values are there (else the sign-in page hides it)
    if (config.clientId && !config.dashboard?.discordClientSecret) info('Sans DISCORD_CLIENT_SECRET : la connexion avec Discord est désactivée.');
    if (!config.webServerBaseUrl.startsWith('https://') && config.dashboard.discordCallbackUrl?.startsWith('https://')) {
      console.warn('⚠️  L\'URL publique utilise http:// mais l\'URL de retour OAuth utilise https://.');
      console.warn('   Le cookie de session sera Secure grâce à l\'URL de retour.');
      console.warn('   Mets PUBLIC_URL (webServerBaseUrl) en https:// pour supprimer ce message.');
    }
  }
  ok(config.hasFile ? 'Configuration valide (config.json + environnement).' : 'Configuration valide (environnement).');
}

function ensureFilesExist() {
  if (!fs.existsSync(indexPath))   fail('index.js introuvable.');
  if (!fs.existsSync(deployPath))  fail('deploy-commands.js introuvable.');
  if (!fs.existsSync(packagePath)) fail('package.json introuvable.');
  ok('Fichiers principaux trouvés.');
}

function ensureDependenciesInstalled() {
  ['discord.js', 'mysql2', 'otplib', 'qrcode'].forEach(pkg => {
    try { require.resolve(pkg, { paths: [ROOT] }); }
    catch { fail(`${pkg} n'est pas installé. Fais: npm install`); }
  });
  ok('Dépendances installées.');
}

async function ensureGlobalDatabase(config) {
  const { host, port, user, password } = config.database;
  const conn = await mysql.createConnection({ host, port, user, password, multipleStatements: true });
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`ticketbot_global\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    ok('Base globale "ticketbot_global" prête.');
  } finally {
    await conn.end();
  }
}

async function ensureGlobalTables(config) {
  const { host, port, user, password } = config.database;
  const conn = await mysql.createConnection({
    host, port, user, password, database: 'ticketbot_global', multipleStatements: true
  });

  try {
    // Two containers starting together: one after the other (released with the connection)
    await conn.query("SELECT GET_LOCK('migrate:ticketbot_global', 60)");
    await conn.query(`
      CREATE TABLE IF NOT EXISTS guilds (
        id                  INT AUTO_INCREMENT PRIMARY KEY,
        guild_id            VARCHAR(32) NOT NULL UNIQUE,
        guild_name          VARCHAR(200) NOT NULL,
        guild_icon          VARCHAR(200) DEFAULT NULL,
        owner_discord_id    VARCHAR(32) NOT NULL,
        owner_discord_tag   VARCHAR(100) NOT NULL,
        inviter_discord_id  VARCHAR(32) DEFAULT NULL,
        inviter_discord_tag VARCHAR(100) DEFAULT NULL,
        status              ENUM('active','suspended') NOT NULL DEFAULT 'active',
        suspension_reason   VARCHAR(32) DEFAULT NULL,
        maintenance_mode    TINYINT(1) NOT NULL DEFAULT 0,
        db_name             VARCHAR(100) NOT NULL,
        member_count        INT DEFAULT NULL,
        last_activity_at    DATETIME DEFAULT NULL,
        created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS user_totp (
        user_id      VARCHAR(32) NOT NULL PRIMARY KEY,
        totp_secret  VARCHAR(64) NOT NULL,
        totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS login_logs (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        user_id    VARCHAR(32) NOT NULL,
        username   VARCHAR(100) NOT NULL,
        ip         VARCHAR(45) NOT NULL,
        user_agent VARCHAR(500) DEFAULT NULL,
        country    VARCHAR(3) DEFAULT NULL,
        guild_id   VARCHAR(32) DEFAULT NULL,
        status     ENUM('success','2fa_required','blocked') NOT NULL DEFAULT 'success',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ll_user (user_id),
        INDEX idx_ll_created (created_at)
      );
    `);

    // Migrations for existing rows
    const migrations = [
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS member_count INT DEFAULT NULL`,
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS last_activity_at DATETIME DEFAULT NULL`,
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS maintenance_mode TINYINT(1) NOT NULL DEFAULT 0`,
      `CREATE TABLE IF NOT EXISTS user_sessions (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        user_id      VARCHAR(32) NOT NULL,
        session_id   VARCHAR(128) NOT NULL UNIQUE,
        ip           VARCHAR(45) NOT NULL,
        user_agent   VARCHAR(500) DEFAULT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_us_user (user_id)
      )`,
      `CREATE TABLE IF NOT EXISTS error_logs (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        guild_id   VARCHAR(32) DEFAULT NULL,
        context    VARCHAR(100) NOT NULL,
        message    TEXT NOT NULL,
        stack      TEXT DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_el_guild (guild_id),
        INDEX idx_el_created (created_at)
      )`,
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS inviter_discord_id VARCHAR(32) DEFAULT NULL`,
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS inviter_discord_tag VARCHAR(100) DEFAULT NULL`,
      `CREATE TABLE IF NOT EXISTS push_subscriptions (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        user_id     VARCHAR(32) NOT NULL,
        guild_id    VARCHAR(32) NOT NULL,
        endpoint    TEXT NOT NULL,
        p256dh      TEXT NOT NULL,
        auth_key    TEXT NOT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY idx_sub_endpoint (user_id, guild_id, endpoint(200)),
        INDEX idx_sub_guild (guild_id)
      )`,
      // Encrypted TOTP secrets (utils/secretBox.js) are longer than the old base32 values
      `ALTER TABLE user_totp MODIFY totp_secret VARCHAR(255) NOT NULL`,
      // TOTP replay protection: last accepted time step
      `ALTER TABLE user_totp ADD COLUMN IF NOT EXISTS totp_last_step BIGINT NOT NULL DEFAULT 0`,
      // Dashboard 2FA recovery codes (JSON array of sha256 hashes)
      `ALTER TABLE user_totp ADD COLUMN IF NOT EXISTS recovery_codes TEXT DEFAULT NULL`,
      // Per-account preferences shared by every server (last patch notes version seen…)
      `CREATE TABLE IF NOT EXISTS user_prefs (
        user_id      VARCHAR(32) NOT NULL PRIMARY KEY,
        seen_version VARCHAR(20) DEFAULT NULL,
        updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`,
      `ALTER TABLE user_prefs ADD COLUMN IF NOT EXISTS ui_lang VARCHAR(5) DEFAULT NULL`,
      `ALTER TABLE user_prefs ADD COLUMN IF NOT EXISTS split_view TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE user_prefs ADD COLUMN IF NOT EXISTS tour_done VARCHAR(20) DEFAULT NULL`,
      `ALTER TABLE user_prefs ADD COLUMN IF NOT EXISTS ui_skin VARCHAR(10) DEFAULT NULL`,
      // v12 (ROADMAP 3.6): display preferences followed from one device to another (web/routes/profile.js)
      `ALTER TABLE user_prefs ADD COLUMN IF NOT EXISTS display_prefs TEXT DEFAULT NULL`,
      // Journal of the instance section (utils/instanceAudit.js)
      `CREATE TABLE IF NOT EXISTS instance_audit_log (
        id         BIGINT AUTO_INCREMENT PRIMARY KEY,
        actor_id   VARCHAR(32) NOT NULL,
        actor_name VARCHAR(100) NOT NULL,
        action     VARCHAR(64) NOT NULL,
        guild_id   VARCHAR(32) DEFAULT NULL,
        details    JSON DEFAULT NULL,
        ip         VARCHAR(64) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ia_created (created_at), INDEX idx_ia_guild (guild_id), INDEX idx_ia_action (action)
      )`,
      // Instance settings (error alert, demonstration server…), JSON values
      `CREATE TABLE IF NOT EXISTS instance_settings (
        k          VARCHAR(64) PRIMARY KEY,
        v          JSON NOT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`,
      // Reply templates shared by every server of the instance (utils/instanceTemplates.js)
      `CREATE TABLE IF NOT EXISTS instance_templates (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        name           VARCHAR(100) NOT NULL,
        subject        VARCHAR(100) DEFAULT NULL,
        content        TEXT NOT NULL,
        actions        JSON DEFAULT NULL,
        use_count      INT NOT NULL DEFAULT 0,
        created_by_id  VARCHAR(32) NOT NULL,
        created_by_tag VARCHAR(100) NOT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      // Accounts (v4, conception/v4.md §3.3): one per person, whatever the way they sign in.
      // An account created by a Discord sign-in keeps the Discord ID as its ID: every table that
      // stores a user ID (staff, assignees, notes…) keeps working without any copy.
      `CREATE TABLE IF NOT EXISTS accounts (
        id             VARCHAR(32) PRIMARY KEY,
        email          VARCHAR(254) DEFAULT NULL,
        email_verified TINYINT(1) NOT NULL DEFAULT 0,
        display_name   VARCHAR(100) NOT NULL,
        avatar         VARCHAR(255) DEFAULT NULL,
        password_hash  VARCHAR(255) DEFAULT NULL,
        disabled       TINYINT(1) NOT NULL DEFAULT 0,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_login_at  DATETIME DEFAULT NULL,
        UNIQUE KEY uq_accounts_email (email)
      )`,
      `ALTER TABLE login_logs MODIFY status ENUM('success','2fa_required','blocked','disabled') NOT NULL DEFAULT 'success'`,
      // v12 (ROADMAP 2.7): sign-in refused because the organisation requires its SSO
      `ALTER TABLE login_logs MODIFY status ENUM('success','2fa_required','blocked','disabled','sso_required') NOT NULL DEFAULT 'success'`,
      // Spaces (v4 PR 7): discord = 0 for a space without a Discord server (created from the
      // dashboard); every other row — a server the bot joined — is a Discord one by default.
      // discord_guild_id: the Discord server of the space; created_by: who created it from the dashboard.
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS discord TINYINT(1) NOT NULL DEFAULT 1`,
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS discord_guild_id VARCHAR(32) DEFAULT NULL`,
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS created_by VARCHAR(32) DEFAULT NULL`,
      `UPDATE guilds SET discord_guild_id = guild_id WHERE discord = 1 AND discord_guild_id IS NULL AND guild_id <> '999999999999999999'`,
      // Test space (v13, utils/testSpace.js): the space whose settings it copies, one at most
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS test_of VARCHAR(32) DEFAULT NULL`,
      `ALTER TABLE guilds ADD UNIQUE INDEX IF NOT EXISTS uq_guilds_test (test_of)`,
      // Room for the files of the space, in MB (v12, utils/fileStore.js): NULL = default of the instance, 0 = no limit
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS storage_quota_mb INT DEFAULT NULL`,
      // Owner of the instance without Discord (v4 PR 6, /installation)
      `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS instance_owner TINYINT(1) NOT NULL DEFAULT 0`,
      // Origins of the extensions' panels, the only ones the dashboard frames (v7, utils/extensions.js)
      `CREATE TABLE IF NOT EXISTS extension_frames (
        guild_id VARCHAR(32) NOT NULL,
        ext_id   INT NOT NULL,
        origin   VARCHAR(200) NOT NULL,
        PRIMARY KEY (guild_id, ext_id)
      )`,
      // Mobile number for SMS notifications (v7, utils/sms.js), confirmed by a code
      `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS phone VARCHAR(16) DEFAULT NULL, ADD COLUMN IF NOT EXISTS phone_verified TINYINT(1) NOT NULL DEFAULT 0`,
      // Ways to sign in to an account: discord (subject = Discord ID), later oidc:<provider>
      `CREATE TABLE IF NOT EXISTS account_identities (
        provider     VARCHAR(40) NOT NULL,
        subject      VARCHAR(255) NOT NULL,
        account_id   VARCHAR(32) NOT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_used_at DATETIME DEFAULT NULL,
        PRIMARY KEY (provider, subject),
        INDEX idx_ai_account (account_id)
      )`,
      // Up to v2.24 the settings lived in sa_settings: carried over once (fails harmlessly without it)
      `INSERT IGNORE INTO instance_settings (k, v, updated_at) SELECT k, v, updated_at FROM sa_settings`,
      // 'bot_removed' (auto-reactivated on re-invite) vs 'admin' (manual suspension)
      `ALTER TABLE guilds ADD COLUMN IF NOT EXISTS suspension_reason VARCHAR(32) DEFAULT NULL`,
      // Old session table (sessions live in Redis)
      `DROP TABLE IF EXISTS web_sessions`,
      // Passkeys (v11, utils/passkeys.js): WebAuthn credentials of the dashboard accounts
      `CREATE TABLE IF NOT EXISTS webauthn_credentials (
        id           VARCHAR(512) NOT NULL,
        user_id      VARCHAR(32) NOT NULL,
        public_key   VARBINARY(1024) NOT NULL,
        counter      BIGINT NOT NULL DEFAULT 0,
        transports   VARCHAR(255) DEFAULT NULL,
        name         VARCHAR(60) NOT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_used_at DATETIME DEFAULT NULL,
        PRIMARY KEY (id(255)),
        INDEX idx_webauthn_user (user_id)
      )`,
      // Scheduled backup of the whole instance (v11, utils/scheduledBackup.js, scope « instance »):
      // same columns as backup_schedule / backup_runs of a space
      `CREATE TABLE IF NOT EXISTS instance_backup_schedule (
        id               TINYINT PRIMARY KEY,
        enabled          TINYINT(1) NOT NULL DEFAULT 0,
        frequency        ENUM('daily','weekly') NOT NULL DEFAULT 'daily',
        weekday          TINYINT NOT NULL DEFAULT 1,
        hour             TINYINT NOT NULL DEFAULT 3,
        keep_count       SMALLINT NOT NULL DEFAULT 7,
        target           ENUM('s3','sftp') NOT NULL DEFAULT 's3',
        s3_endpoint      VARCHAR(255) NOT NULL DEFAULT '',
        s3_region        VARCHAR(64) NOT NULL DEFAULT '',
        s3_bucket        VARCHAR(255) NOT NULL DEFAULT '',
        s3_prefix        VARCHAR(255) NOT NULL DEFAULT '',
        s3_access_key    VARCHAR(255) NOT NULL DEFAULT '',
        s3_secret        TEXT DEFAULT NULL,
        sftp_host        VARCHAR(255) NOT NULL DEFAULT '',
        sftp_port        SMALLINT UNSIGNED NOT NULL DEFAULT 22,
        sftp_user        VARCHAR(100) NOT NULL DEFAULT '',
        sftp_password    TEXT DEFAULT NULL,
        sftp_key         TEXT DEFAULT NULL,
        sftp_path        VARCHAR(255) NOT NULL DEFAULT '',
        sftp_fingerprint VARCHAR(100) NOT NULL DEFAULT '',
        passphrase       TEXT DEFAULT NULL,
        updated_by_tag   VARCHAR(100) DEFAULT NULL,
        updated_at       DATETIME DEFAULT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS instance_backup_runs (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        kind        ENUM('scheduled','manual','test') NOT NULL DEFAULT 'scheduled',
        started_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        finished_at DATETIME DEFAULT NULL,
        ok          TINYINT(1) DEFAULT NULL,
        name        VARCHAR(255) DEFAULT NULL,
        size        BIGINT DEFAULT NULL,
        removed     INT NOT NULL DEFAULT 0,
        error       VARCHAR(500) DEFAULT NULL,
        INDEX idx_instance_backup_runs_started (started_at)
      )`,
      // The last archive read back (v20.4, utils/backupCheck.js)
      `ALTER TABLE instance_backup_runs ADD COLUMN IF NOT EXISTS checked_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS check_ok TINYINT(1) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS check_rows INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS check_files INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS check_error VARCHAR(500) DEFAULT NULL`,
      `ALTER TABLE instance_backup_schedule ADD COLUMN IF NOT EXISTS verify_monthly TINYINT(1) NOT NULL DEFAULT 0`,
      // The same error once, and what the owner has dealt with (v21.5, utils/errorGroups.js)
      `ALTER TABLE error_logs ADD COLUMN IF NOT EXISTS fingerprint CHAR(40) DEFAULT NULL, ADD INDEX IF NOT EXISTS idx_el_fingerprint (fingerprint)`,
      `CREATE TABLE IF NOT EXISTS error_handled (
        fingerprint     CHAR(40) PRIMARY KEY,
        handled_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        handled_by_id   VARCHAR(32) DEFAULT NULL,
        handled_by_name VARCHAR(100) DEFAULT NULL,
        last_id         INT NOT NULL,
        note            VARCHAR(300) DEFAULT NULL
      )`,
      // Push notifications of the requesters (v11, utils/memberPush.js)
      `CREATE TABLE IF NOT EXISTS member_push_subscriptions (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        member_id   VARCHAR(80) NOT NULL,
        endpoint    TEXT NOT NULL,
        p256dh      TEXT NOT NULL,
        auth_key    TEXT NOT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY idx_mps (member_id, endpoint(200))
      )`,
      // SCIM provisioning (v9, utils/scim.js): accounts and groups of the identity provider
      `CREATE TABLE IF NOT EXISTS scim_users (
        account_id  VARCHAR(32) PRIMARY KEY,
        external_id VARCHAR(255) DEFAULT NULL,
        user_name   VARCHAR(254) NOT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at  DATETIME DEFAULT NULL,
        INDEX idx_scim_users_ext (external_id),
        INDEX idx_scim_users_name (user_name)
      )`,
      `CREATE TABLE IF NOT EXISTS scim_groups (
        id           CHAR(36) PRIMARY KEY,
        display_name VARCHAR(200) NOT NULL,
        external_id  VARCHAR(255) DEFAULT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at   DATETIME DEFAULT NULL,
        UNIQUE KEY uq_scim_group_name (display_name)
      )`,
      `CREATE TABLE IF NOT EXISTS scim_group_members (
        group_id   CHAR(36) NOT NULL,
        account_id VARCHAR(32) NOT NULL,
        PRIMARY KEY (group_id, account_id),
        INDEX idx_scim_gm_account (account_id)
      )`,
    ];
    for (const m of migrations) await conn.query(m).catch(() => null);

    ok('Tables globales créées ou déjà présentes.');
  } finally {
    await conn.end();
  }
}

async function verifyDiscordToken(config) {
  info('Vérification du token Discord...');
  const { Client, GatewayIntentBits } = require('discord.js');
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  try {
    await client.login(config.token);
    ok(`Token Discord valide — ${client.user.tag}`);
  } catch (e) {
    fail(`Token Discord invalide: ${e.message}`);
  } finally {
    client.destroy();
  }
}

function runNodeScript(scriptFile, label) {
  return new Promise((resolve, reject) => {
    info(`${label}...`);
    const child = spawn(process.execPath, [scriptFile], { cwd: ROOT, stdio: 'inherit' });
    child.on('error', e => reject(new Error(`${label} impossible: ${e.message}`)));
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${label} a échoué (code ${code})`)));
  });
}

function launchBot() {
  info('Lancement du bot...');
  const child = spawn(process.execPath, ['index.js'], { cwd: ROOT, stdio: 'inherit' });
  child.on('error', e => fail(`Impossible de lancer le bot: ${e.message}`));
  child.on('exit', code => process.exit(code ?? 0));
  // docker stop only speaks to this process: passed on, so that the bot closes what is under way and
  // gives the lock of the active container (utils/leader.js) instead of being killed 10 s later
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
}

async function main() {
  try {
    info('Vérification de l\'environnement...');
    const config = readConfig();
    validateConfig(config);
    ensureFilesExist();
    ensureDependenciesInstalled();

    info('Connexion MariaDB...');
    await ensureGlobalDatabase(config);
    await ensureGlobalTables(config);

    if (config.token) {
      await verifyDiscordToken(config);
      await runNodeScript('deploy-commands.js', 'Déploiement des commandes slash');
    }

    ok('Tout est prêt. Démarrage du bot multitenant.');
    launchBot();
  } catch (e) {
    fail(e.message || String(e));
  }
}

// Run when started directly (npm start); the test suite only imports the setup functions.
if (require.main === module) main();

module.exports = { ensureGlobalDatabase, ensureGlobalTables, validateConfig };
