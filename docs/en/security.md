# Security

The project has been through several audits, including an OWASP Top 10 audit, all fixed. Found a flaw? Report it privately: [Report a vulnerability](./report-a-vulnerability).

## Accounts and sessions

| | |
|---|---|
| **Accounts** | One account per person, created at their first sign-in and can be disabled; **Profile → Security** lists its sign-in methods |
| **Sign-in** | Discord OAuth2, with state verification (CSRF protection of the OAuth return); e-mail address and password (see below); Google, Microsoft or OpenID Connect ([ways to sign in](./instance#ways-to-sign-in)) |
| **LDAP / AD directory** | LDAPS or StartTLS only, server certificate checked (system or given authority); password checked by the directory (bind as the person), never kept; empty password refused (no anonymous bind); values escaped in filters (RFC 4515); same answer for an unknown login and a wrong password, 10 failures in 15 minutes lock the login; no account created at sign-in |
| **OpenID Connect** | *Authorization code* flow with `state`, `nonce` and PKCE (S256); ID token received straight from the provider, issuer, application, expiry and nonce checked; automatic link to an account only on an e-mail address **verified** by the provider; no account created at sign-in |
| **Passwords** | Hashed with scrypt (salt per account), at least 10 characters; 10 failures in 15 minutes lock the password sign-in of the account (the addresses the person usually signs in from have their own count: someone else's attempts do not lock them out); same answer and same computing time whether the address exists or not; the account's 2FA applies |
| **Sessions** | `Secure`, `HttpOnly`, `SameSite=Lax` cookie, stored in Redis, regenerated on every change of rights, revocable from the profile, which shows the device and the last activity of each one |
| **Identity confirmation** | Password, 2FA code or passkey asked again before the most sensitive settings (API keys, roles, space backup and import, sign-in methods, instance settings that affect access); valid for 15 minutes. An account with neither password nor 2FA (sign-in through Discord or a provider) is never blocked |
| **2FA** | TOTP with backup codes, a code never accepted twice, can be required of the founders or of the whole staff (**Settings → Sign-in and security**), whatever the sign-in method (an organisation provider included) |
| **Passkeys** | WebAuthn (v11): sign in without a password, or second factor instead of the code; origin and signature counter checked; a passkey that does not check the person does not replace the TOTP code |
| **Antivirus** | ClamAV, when connected, scans every file: kept, sent by the staff (dashboard, API) and relayed from Discord (v11) |
| **New device** | DM to the account holder: device, IP address, date |
| **Sign-ins** (menu) | What is unusual is said: repeated failures, a sign-in given up at the code, a new device. Everyone sees their own; a founder, those of the members of their space |
| **Inactivity** | Adjustable automatic sign-out, also checked on the server side, with a duration **of their own for the founders** (v11) |
| **Limits** | 20 sign-in attempts per 15 minutes and per address, 200 requests per minute on the API, DM anti-flood |

## Signing in without Discord

An account can also sign in with an **e-mail address and a password**, from **Profile → Security**:

1. **E-mail address**: enter it, then open the confirmation link you receive (valid 24 hours, once).
2. **Password**: at least 10 characters. Changing it closes your other sessions; changing the address removes it.
3. On the sign-in page, **E-mail address** and **Password** under the Discord button. **Forgot your password?** sends a link valid 30 minutes; using it closes every session of the account.

These e-mails go out through the [e-mail of the instance](./instance#e-mail-of-the-instance), to be set up first. The password can only be removed, and a provider unlinked, if another way to sign in turned on on the instance remains. Google, Microsoft and OpenID Connect are linked from the same page (**Link**), if the owner turned them on.

## Offline reading

Since v15.0, a space can allow its team to read their latest tickets again without a network (**Settings → Sign-in and security**, not allowed by default). Everyone then turns it on in their **Profile**, for the device they are using.

![A ticket read again without a network, on the “No connection” page](/images/hors-ligne.png)

- **What is kept**, in the browser of the device: the subject, the requester and the text of the messages of the last 30 tickets opened, internal notes included, for 7 days at most.
- **What never is**: the files, the tickets that are confidential or reserved for a grade, the anonymised tickets.
- **When it is erased**: at sign-out, when another account signs in, when the box is unticked. If the session is closed remotely or the space withdraws the permission, it happens when the network is back, the next time the dashboard is opened.

Datick does not encrypt these texts: they are protected like the rest of the device. Allow this option only if the devices of the team are locked and have an encrypted disk.

## Access to data

| | |
|---|---|
| **Access control** | Grade permissions and visibility checked on the server side, everywhere: API, real time, push, Discord commands, channels |
| **Isolation** | One database per Discord server; nothing leaks from one server to another. Checked for every release: every route of the web server (over 800) is called by the founder, the support, a member, an API key and a signed-out person of one space, with another space's id in the address, the parameters, the body and the headers; no response may contain data of the other space, and nothing may change there. The writes are played again with the valid bodies sent by the rest of the tests, turned towards the other space |
| **Confidential tickets** | Visible to the founders only; each view is written to the log |
| **Instance** | Reserved to the owner of the Discord application, checked on every request, never reachable from the demonstration |
| **Secrets in tickets** | Passwords, keys and card numbers recognised in messages, flagged or masked on arrival; sharing through a one-time link ([details](./tickets#secrets-passwords-keys-cards)) |
| **Member space and guests** | Separate sessions, without any right on the dashboard, limited to their own tickets |
| **IP allowlist** | Per server (IPv4, IPv6, CIDR ranges) |
| **Log** | Every action of the dashboard, Discord, the API and the instance, with its author |

### Reading the log of a space

**Activity log** lists what each person did, in sentences. Four quick views go straight to the point (v20.4): **Access and rights**, **Deletions**, **Exports, imports and backups**, **What failed**. The view and the filters stay in the address, and the CSV export follows them. A line leads to what it speaks of when the page still exists.

### A log that shows whether it was changed

Each row of a space's **activity log** is linked to the previous one by a hash, and the end of the chain is signed with a key derived from the encryption key, which is not in the database. This does not prevent a row from being changed, deleted or moved straight in the database, but it **shows**: at the check run every night (the founders get one notification) or when you click **Check now** (**Activity log → Integrity**).

- **What Datick erases itself stays valid.** Erasing a member's data (GDPR), anonymising tickets and the log's retention period really remove the data and leave a signed mark. The rest of the chain can still be checked.
- **Proof to keep elsewhere**: a small signed file, without any data from the log, that records its state that day. Keep it off the server; **Compare a proof** later says whether what the log contained then has changed. With a [SIEM](./instance#journal-to-a-siem), the end of the chain of each intact space is also sent there daily (`audit_anchor` event).
- **Restart the chain** (founders, only when it is broken): a new chain begins on the log as it is; the explanation and what was found are written in it.
- **Restoring a backup** keeps the chain if it is intact, and starts a new one otherwise.

Its limits:

- Rows written before v12 are sealed as they were at the update: nothing vouches for what happened before.
- A row is sealed about one second after the action (one minute at most if the server restarts at that moment). Changed before that, it is sealed as changed.
- A row **added** straight into the database is usually sealed like the others: the chain protects what is written, it does not say who wrote it.
- Someone who has **both** the database and the encryption key (a server administrator) can rebuild the whole chain. Only a proof or a SIEM outside the server shows it.
- The instance's own log is not chained.

## Web application

| | |
|---|---|
| **Headers** | Strict Content-Security-Policy (no inline script, no page inside another site's frame: `frame-ancestors 'self'`, except the widget, limited to the sites declared), HSTS, `X-Frame-Options`, `Referrer-Policy: no-referrer`, `Permissions-Policy` |
| **CSRF** | Every change requires the `X-Requested-With` header |
| **SQL injection** | Parameterised queries everywhere, dynamic column names taken from allowlists |
| **SSRF** | Webhooks, extension manifests, GitLab and Jira, and the servers of tickets by e-mail: DNS resolution, blocking of private and internal addresses, pinned address; standard IMAP/SMTP ports only |
| **Tickets by e-mail** | An answer enters a ticket only with the token of the subject **and** from the address that opened it; automatic replies ignored; 10 e-mails per hour per sender, 60 new tickets per hour per server; IMAP/SMTP passwords encrypted |
| **Metrics** | `/metrics` absent until the owner turns it on, then protected by a token of which only the fingerprint is kept; no name or subject |
| **IP address** | `X-Forwarded-For` is only trusted coming from the reverse proxy itself |
| **Attachments** | Relay limited to Discord links and to signed-in users; those of the e-mails served only to the staff who can see the ticket, as downloads (`nosniff`, sandbox), under a random name, executable types refused by their content and not only their name |

## Data and infrastructure

| | |
|---|---|
| **Encryption** | 2FA secrets, mailbox passwords, secrets of the connected services and of the tickets, transcripts in AES-256-GCM, encrypted backups (AES-256 + HMAC) |
| **Secrets** | In `.env` (private), never on a command line nor in the repository |
| **Docker** | Minimal image (Alpine and Node.js only, without npm or any JavaScript package manager), bot as a non-root user, `no-new-privileges`, no Linux capability; MariaDB and Redis on the internal network only, Redis password-protected; `botuser` account limited to the bot's databases. The optional update service is the only one with access to Docker, and runs nothing the bot sends it; the bot never reads the backup archives: a restore is done by the backup service, on a request whose format is checked |
| **Dependencies** | `npm audit` on every pull request, Dependabot updates tested by the CI (tests, build of the dashboard, the site and the image; minor ones merged automatically when everything is green), GitHub actions pinned by hash |

### Automatic analysis and component inventory

- **Code**: CodeQL reads all the code of the server, the dashboard and the workflows once a week.
- **Image**: the published image is scanned every week (Grype), as a vulnerability can appear in it without any change on our side. A new image is not published if it contains a high or critical vulnerability **that has a fix**; accepted exceptions are in `.grype.yaml`, with their reason.
- **Inventory (SBOM)**: from v12 on, each release carries the list of its components in SPDX format: one file per architecture for the image, one for the dashboard. To know whether a vulnerability concerns you:

```bash
grype sbom:datick-v12.0.0-amd64.spdx.json
```

The inventory is also attached to the image:

```bash
docker buildx imagetools inspect ghcr.io/luquypest/datick:latest --format '{{ json .SBOM }}'
```

## Rotating the encryption key

To change `ENCRYPTION_KEY` without making anything unreadable:

1. Generate a key: `docker compose exec bot node scripts/rotate-encryption-key.js --generate`
2. Put the new key in `ENCRYPTION_KEY` and the old one in `dashboard.previousEncryptionKeys` of a [`config.json`](./configuration#rare-settings-config-json), then restart the bot.
3. Re-encrypt everything: `docker compose exec bot node scripts/rotate-encryption-key.js` (report per table, safe to run again). Since v12 it covers every encrypted value: mailboxes, sign-in, SMS, LDAP, SIEM, CRM, development trackers, off-site backup, ticket secrets. The signatures of the logs are redone too: if the old key is removed before that, the check reports an invalid signature.
4. Check that the report shows no failure (`failed` at 0 everywhere), then remove the old key and restart.

::: warning Rotation done before v12
The script forgot several settings (SMS, LDAP, SIEM, SAML, CRM, development trackers, chat, off-site backup, organisation SSO). If you already changed the key, put the old one back in `previousEncryptionKeys`, run the script again, then remove it. Without the old key, enter these secrets again in the settings.
:::
