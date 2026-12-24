# Instance section

The **instance** is your install: all its **spaces** (one per support team or community), with or without a linked Discord server. It has one owner, and one place to manage it.

## The owner

The **owner of the instance** is the Discord account that owns the bot's application (developer portal → *General Information*). For a team application: the owner and the admins of the team. You can add co-owners with `OWNER_IDS` in `.env`.

- They sign in to the dashboard like everyone, with the [ways to sign in](#ways-to-sign-in) of the instance.
- They are a **founder in every space** of the instance.
- Only they see the list of all spaces at sign-in, get the bot's invite link and reach the **Instance** section (Administration menu, or `/instance`).

## Spaces

### One space (the default since v10)

An instance serves **one space**: you enter it straight after signing in, with no choice page, and the menu no longer has « All my spaces ». **Instance → Spaces → Mode of the spaces** shows it and lets you change it.

- **Instance → Spaces** no longer offers to create a second space (unless the instance has none yet).
- **Discord**: the space is linked to one server. If the bot is added to another server, it leaves it, and the instance log says so. If the space has no Discord server yet, the first server the bot arrives on is linked to it, with all its content.
- An instance that **already had several spaces** at the update stays on « several spaces »: nobody loses access. **Switch to one space** asks for the space to keep; the others are **suspended, not deleted**, and **Switch to several spaces** gives them back.
- The [demonstration](#demonstration) stays apart.

The rest of this section describes the **several spaces** mode.

### Several spaces

A space is where tickets, a team and settings live (up to v3 it was called a « server »). Inviting the bot to a Discord server **creates a space linked to that server, active as soon as the bot arrives**: its database is created, the person who invited the bot becomes its founder and gets a DM with the link to the dashboard. There is no approval step.

::: warning Private bot
In the Discord portal, *Bot* tab, untick **Public Bot**: otherwise anyone can add your bot to their server, and that server would become a space of your instance. `ALLOWED_GUILDS` further restricts the list of accepted Discord servers; a warning shows at start-up if the bot is public without that list.
:::

**Several communities**: a reply template created with the **All spaces** scope (ticket view → Templates) is offered to the staff of each of your spaces, without being copied. The staff uses it, only you edit it; it cannot add a tag, since tags belong to each space.

**A space without Discord**: **Instance → Spaces → Create a space**. It is a support space without a Discord server: tickets by [e-mail](./integrations#tickets-by-e-mail), member space, dashboard, with its own settings, team and journal. Its tickets have no channel (« No channel » format), nothing is ever asked to Discord about it, and the dashboard hides the Discord features there (panels, roles, server health, newsletter, channels). You are its founder; it shows up in **My spaces** whatever the way you sign in.

**Like another space**: at creation, pick « Like « *space* » » to take its configuration, that of the [configuration export](./integrations#backing-up-the-configuration): statuses, subjects, fields, grades, tags, forms, SLA objectives, rules, service catalogue, task and reply templates, knowledge base. The team, tickets, contacts and Discord channels are never taken; the new space stays without Discord.

**Linking or unlinking Discord**: on the row of a space without Discord, the **Link to Discord** button asks for the Discord server ID then gives the bot's invite link, valid for one hour. When the bot arrives, the space becomes the server's: tickets, settings, team and journal are kept, no new space is created. Conversely, **Unlink from Discord** (confirmed by typing the name) keeps the space and all its content: its open tickets go on without a channel, the format switches to « No channel », and the bot leaves the server. Inviting the bot to that server again links it again.

## Pages

| Page | |
|---|---|
| **Overview** | What needs an action, most urgent first (backup, restore drill, disk, jobs, databases, errors, update), with a link to the page that fixes it; spaces, open tickets, tickets per day over 30 days, staff, errors of the last 24 hours, table per space |
| **Spaces** | The list of your spaces, those waiting for something first, and the [page](#the-page-of-a-space) of each; create a space, one space or several |
| **Sign-in** | The [ways to sign in](#ways-to-sign-in) to the dashboard, each with where it really stands, its last use and a trial: Discord, Google, Microsoft, OpenID Connect, LDAP / AD directory |
| **Health** | Four parts (v20.4): **State**, **Backups**, **Services**, **Jobs and databases**. Running version and [update](./updates), state of the [backups](./backups#monitoring-and-alerts), Discord connection, database, Redis, scheduled jobs, memory, schema version of each database, **Discord servers** (diagnostic of each, below); demonstration space (fictitious tickets, teams with levels, skills, organisations and contracts, inventory, changes, release, advisory board and status page; nothing leaves it), [Prometheus metrics](#monitoring-prometheus) |
| **Extensions** | The catalogue offered to every space. Before adding an extension you read what it asks for; afterwards you see which spaces installed it. Removed, it stays with them. See [Extensions](./integrations#extensions) |
| **Errors** | The errors of the bot, the dashboard and browsers, [once each](#errors); **alert** by DM (to the owner by default) or webhook beyond a threshold, and when the bot is disconnected from Discord |
| **Log** | Every change made from the section, with its author and the space concerned |
| **Blocks** | IP addresses stopped by the sign-in or API limits: what each limit protects, and unblocking |

### The page of a space

![Instance, Spaces: those that need something first](/images/instance-espaces.png)

**Instance → Spaces** puts first the spaces waiting for something: no founder, bot absent from the Discord server, database not up to date, storage almost full, maintenance under way, errors to handle, no activity for three months. A click opens the page:

- **Right now**: what is waiting and how to settle it, open tickets, the team, tickets per day over 30 days;
- **Founders**: appoint or remove them;
- **Discord**: whether the bot is on the server, link or unlink (the name of the space has to be typed);
- **Data**: the database, the storage used, the backup of the space, restoring;
- **Log**: what you did to this space from the instance.

At the top: maintenance, suspend or reactivate, delete (its database is erased, the bot leaves the linked Discord server). Suspending and deleting ask for confirmation.

The page only shows numbers, dates and settings: no subject, no message, no name of a requester.

### Errors

![An error: how often, the spaces concerned and its occurrences](/images/instance-erreur.png)

The same error appears only once, with the first and last time, the number of occurrences and the spaces affected. Open it to read its occurrences and their trace.

Once the cause is fixed, **Mark as handled** (with a note if you like): the error leaves the « To handle » list, its occurrences stay. If it comes back, it reopens by itself, marked « Came back ». Clearing only deletes what the list shows.

Keys, tokens, e-mail addresses and texts written in tickets are hidden before the error is saved. Still, read a trace again before giving it to somebody.

## Ways to sign in

![The ways to sign in, each with its real state](/images/instance-connexion.png)

**Instance → Sign-in** chooses how people sign in to the dashboard. **E-mail address and password** always remain possible: it is the fallback if a provider is down.

| Provider | To set |
|---|---|
| **Discord** | Nothing: it uses the instance's Discord application. **On** for an instance coming from v3 |
| **Google** | Google Cloud console → APIs & Services → Credentials → *OAuth client ID* (Web application): paste the ID and the secret |
| **Microsoft** | Azure portal → Microsoft Entra ID → *App registrations* (Web platform), then *Certificates & secrets*. Directory: `common` (every account), `organizations` (work accounts) or your directory ID |
| **OpenID Connect** | Keycloak, Authentik, Okta, Zitadel…: a display name, the provider address (*issuer*, in `https://`), the ID and secret of a confidential client |

Each provider shows its **redirect address**, to declare as is on its side (`https://your-domain/api/auth/oidc/google/callback`, etc.). Secrets are encrypted in the database, never shown again, and masked in the instance journal.

**Where each way stands** can be read without opening it: on, incomplete, refused at the last trial, how many people use it and when it was last used. Each way is saved on its own.

**Try without signing anybody in** checks what is on the screen, saved or not: the public address, the provider, then the identifier and the secret, with an invented code that the provider refuses. No account is touched. With Microsoft, the trial cannot always tell whether the secret is right: it says so.

**Who can sign in this way**: nobody gets an account by signing in; accounts come from [invitations](./team#accounts), from Discord or from the installation. At the first Google, Microsoft or OpenID Connect sign-in, the identity is linked to the account with **the same confirmed e-mail address**, and only if the provider vouches for that address. Otherwise everyone links it themselves from **Profile → Security → Link**, once signed in. Microsoft does not vouch for its accounts' addresses: unless your application returns the optional claim `xms_edov`, everyone links Microsoft from their profile.

**Discord**: turning off the Discord sign-in does not turn off the integration (bot, DMs, channels, panels); the member space also keeps its Discord sign-in for requesters. You cannot turn off the last way to sign in of your own account: first set a password or link another provider in **Profile → Security**.

### SAML 2.0

**Instance → Sign-in → SAML 2.0** connects the organisation's identity provider (Entra ID, Okta, ADFS, Keycloak, Authentik…). Datick is declared there as a service provider with two addresses shown in the form: the **identifier (entity ID) and metadata** `https://<your domain>/api/auth/saml/metadata`, and the **return address (ACS)** `…/api/auth/saml/acs` (HTTP-POST binding). You need the provider's sign-in address (SSO, HTTP-Redirect binding), its **signing certificate** (PEM) and, if needed, its identifier, the attribute names (address, name, groups) and an **allowed group**.

- The **response and the assertion must be signed** by this certificate; the recipient, the audience, the request it answers (kept 10 minutes, consumed once) and the date (3 minutes of skew at most) are checked; a replayed response is refused.
- The person is recognised by their identifier (NameID), else attached to the account with the same **verified address**; nobody gets an account by signing in this way. The account's two-factor authentication applies.
- The instance must be served over **https**. The « Continue with … » button shows on the sign-in page.
- **Check the settings** reads the certificate (and its end date) and reaches the provider's address; **Test sign-in** opens the provider in a new tab and shows what it sends back (identifier, address, groups, Datick account found), without opening a session.
- **Single logout (SLO)**, optional: with the provider's logout address (HTTP-Redirect binding), signing out of Datick goes on to the provider's, and a **signed** logout request of the provider closes all the person's Datick sessions (an unsigned request is refused). The address `…/api/auth/saml/slo` is then to be declared at the provider and is in the metadata. If the provider requires signed requests, give a private key and a certificate of Datick's own (the key is encrypted, never sent back).

### Organisations (identity providers)

Since v10, **Instance → Sign-in → Organisations** connects **as many identity providers as there are client organisations** (Entra ID, Okta, Google Workspace, Keycloak…), each one for **its own address domains** (`client-a.fr`, `client-a.com`). On the dashboard sign-in page and on the member space's, **Continue with my organisation's address** asks for the address and sends the person to the provider of their domain. Each provider's **direct sign-in link** can also be given to the organisation.

- **Protocol**: OpenID Connect (issuer, client ID and secret; return address to declare at the provider) or SAML 2.0 (sign-in address, signing certificate; identifier and ACS return address of this provider, to declare there).
- **A provider is only believed for its domains**: an answer whose address is not in one of them is refused, even signed. A domain has one provider only, and public mailboxes (Gmail, Outlook…) cannot be covered.
- **These people are**:
  - *requesters*: signing in opens the **member space**, exactly like the link received by e-mail; no staff account is created;
  - *staff*: signing in opens the dashboard. With **Create the account at the first sign-in**, an account is created (verified address, no password) and added to the team with the role chosen (*New*, to approve, or *Support*; never *Founder*). Otherwise an existing account is needed (invitation). The account's two-factor authentication applies.
- **Organisation of the space**: the provider's domains are attached to this [organisation](./tickets#organisations); its requesters and their tickets go there (contracts, SLA).
- The **owner of the instance** cannot sign in through an organisation provider. Secrets and certificates are never sent back.
- **Domain proof** (v12): each provider shows a TXT record for the organisation to add, `_datick-challenge.<domain>` = `datick-domain-verification=…`, then **Verify the domains** reads it in the DNS (the check is in the instance log; a domain whose record disappeared loses its proof at the next check). As long as a domain is not verified, the provider works for requesters and for the accounts it creates, but **an account that already exists is not linked by its address** (neither by signing in nor by the organisation's SCIM token). A **space founder**'s account is never linked by its address, even on a verified domain: they sign in their usual way.
- **Several providers for one organisation** (v12): two providers (or more) can cover the same domains if they belong to the **same organisation** (never to two organisations, nor without one). After typing their address, the person chooses theirs.
- **SSO required** (v12): on a provider, **SSO required on the verified domains**. For the staff, an account whose confirmed address is on a **verified** domain only signs in through a provider of its organisation: the password, passkey, LDAP, Discord and the instance's own OpenID Connect or SAML are refused (« sso_required » in the sign-in log). For requesters, these addresses no longer get a link by e-mail. As long as no domain is verified, the requirement does not apply. The **instance owner** and the **space founders** are never affected. A session already open stays valid until it ends.
- **Break-glass accounts** (v12, staff, 10 at most): their account IDs (`u_…` or the Discord ID); they sign in as usual when the provider is down, and each of their sign-ins is written in the instance journal (`sso_break_glass`).
- **Advanced settings** (v11):
  - **Test** checks the settings without signing in (OpenID Connect discovery, or SAML certificate and its end date); **Sign-in test** opens the provider in a new tab and shows what it sends back (address, groups, account found or created, rules that would apply), without opening a session;
  - **Groups → role and team** (staff provider): according to the groups sent (claim or attribute `groups`, to change if needed), the person gets the *New* or *Support* role and joins a team; never *Founder*, and a role given by hand is not touched;
  - **Logo and own addresses**: with `?org=<identifier>` in the address of the sign-in page, or through an **own address** of the organisation (`support.client-a.fr`, to point at Datick in the DNS and the proxy), the page shows the organisation's name and logo and offers its provider straight away;
  - **Single logout (SLO)**, SAML providers: with the provider's logout address, signing out of Datick signs out there too, and a **signed** request of the provider closes the person's Datick sessions; Datick's logout address is to declare there;
  - **SCIM token of the organisation**: the organisation's provider provisions its own accounts (SCIM address of the instance, its own token, shown only once); this token only acts on its domains, and not on groups (kept for the instance token). An account it creates joins the team as at the first sign-in.

### SCIM 2.0 provisioning

Since v9, **Instance → Sign-in → SCIM 2.0** lets the identity provider (Entra ID, Okta, Authentik, Keycloak…) **create, change and disable** the staff accounts, instead of inviting them one by one. The accounts created this way sign in with [SAML](#saml-2-0): both are needed.

1. Tick **Turn on SCIM provisioning**, click **Generate a token** and copy it (it is shown only once; generating another one makes the old one useless).
2. At the provider, declare a SCIM application with the **address** shown (`https://<your domain>/scim/v2`, « Tenant URL ») and this **token** (« Secret Token », *Bearer* authentication).
3. **Map the provider's groups** to a space and a role (*Support* or *Founder*), then save.

- **Users**: an account is created with the person's address (verified, no password). If an account already has this address (invitation), SCIM takes it over instead of creating a second one. The name, the address and the state follow the provider. `active: false` **disables the account and closes all its sessions**. A deletion also disables the account, without erasing it: the tickets keep their author.
- **Groups**: being a member of a mapped group gives access to the space with that role (*Founder* wins when several groups point at the same space). Leaving it removes it, but **only what SCIM gave**: an access added by hand or by invitation stays. A group mapped to nothing gives no right.
- The **owner of the instance** cannot be disabled through SCIM. The demonstration server cannot be targeted.
- Supported: `Users` and `Groups` (create, read, `PUT`, `PATCH`, delete), filters `userName eq`, `externalId eq`, `emails.value eq`, `displayName eq`, paging, `ServiceProviderConfig`, `ResourceTypes`, `Schemas`. No bulk operations and no sorting.
- Each creation, disabling, access added or removed is in the **instance log** (actor « SCIM »).

### LDAP / Active Directory directory

Under the providers, **LDAP / Active Directory directory** lets the staff sign in with **their directory login and password** (a « Continue with… » form on the sign-in page). The **OpenLDAP** and **Active Directory** buttons fill in the usual values.

| Setting | Example |
|---|---|
| **Server address** | `ldaps://directory.example.com:636`, or `ldap://directory.example.com:389` with **StartTLS** ticked: never in clear |
| **Service account** | A read-only account (`cn=datick,ou=services,dc=example,dc=com`) and its password, encrypted in the database and never shown again |
| **Search base** | `ou=people,dc=example,dc=com` |
| **Login attribute** | `uid` (OpenLDAP), `sAMAccountName` (Active Directory) |
| **People filter** | `(objectClass=person)`; for Active Directory, disabled accounts are left out |
| **Allowed group** | Optional: only its members sign in (`member`, `uniqueMember` or `memberUid`) |
| **Authority certificate** | If the directory uses an internal authority. The server certificate is always checked, unless you untick the check (not advised) |

**Test** checks the service account and counts the people found, before saving. At sign-in, the person is looked up with the service account, then their password is checked by the directory itself: Datick does not keep it. As with the other providers, nobody gets an account: the directory account is linked to the account with **the same confirmed e-mail address**, then recognised by its stable identifier (`entryUUID`, `objectGUID`). The account's two-factor authentication applies; 10 failures in a quarter of an hour lock the login.

Founders also import the directory's people as **contacts**, attached to their organisation: **Settings → Import → Import from another tool → LDAP / AD directory** (instance owner only), with the contacts base and filter set here.

**Sync**: pick a frequency (**every hour**, **every day**, or by hand) and the spaces that receive the contacts; the directory's people become contacts there, and those already imported are **updated** (name, organisation). **Sync now** runs it right away; the date and result of the last sync are shown below.

**Accounts created at sign-in** (off by default): a member of the **allowed group** without an account gets one at their first sign-in, with the directory address (taken as confirmed), and joins the chosen spaces with the **support** role (a founder then gives other rights). An allowed group is required; an address already taken by an account, even unconfirmed, does not get a second one. Each account created is written to the instance journal.

### Mailboxes (Gmail, Microsoft 365)

Below the ways to sign in, **Mailboxes** declares the applications the spaces use to connect their support mailbox [without a password](./integrations#gmail-and-microsoft-365-without-a-password). Each shows its redirect address (`https://your-domain/api/email/oauth/google/callback`, etc.); the secret is encrypted and never shown again.

| Provider | To set |
|---|---|
| **Google** | Google Cloud console: turn on the **Gmail API**, then *OAuth client ID* (Web application). For Google Workspace, audience **Internal**: in *Testing* mode, Google cuts the access after 7 days |
| **Microsoft** | Azure portal → Microsoft Entra ID → *App registrations* (Web platform), delegated permissions of *Office 365 Exchange Online*: `IMAP.AccessAsUser.All`, `SMTP.Send`, plus `offline_access`. Authenticated SMTP must be allowed on the mailbox. Directory: `common`, `organizations` or your directory's ID |

It can be the same application as for signing in to the dashboard, with both redirect addresses declared.

## Demonstration

A fictitious server filled with realistic data, open to everyone from the sign-in page (« Discover the dashboard ») or directly at the `/demo` address of your domain. **Off by default**, it is turned on in **Instance → Health**. Isolated from everything else: no DM leaves it, actions towards Discord and the outside are refused, and it is reset every night.

## E-mail of the instance

The sending server (SMTP) Datick uses to **write to people itself**: invitations, sign-in links, password resets. It is set in **Instance → Health → E-mail of the instance**: server, port (587, 465, 25 or 2525), optional username and password, sender address and name. **Send the test** checks it right away.

It is distinct from the support mailboxes of each space ([tickets by e-mail](./integrations#tickets-by-e-mail)), with the same protections: server with a public address only (`EMAIL_ALLOW_PRIVATE_HOSTS=true` for a server at home), password encrypted and never shown again, every change in the instance journal. E-mails go out in French or English depending on the person.

## File storage

**Instance → Health → File storage** (v12) shows the room taken by each space: attachments of the tickets and images of the knowledge base. Two limits, in MB, `0` = none:

- **by default**, for each space (none at installation);
- **for one space**, which replaces the default one. Empty, the space goes back to the default.

It comes on top of the **total space** that founders set for their [attachments](./integrations#tickets-by-e-mail): the smaller of the two counts. Lowering a limit erases nothing, it only stops new files from being kept.

Every night, and with **Clean up unused files**:

- files that no ticket or article names are erased (not while a restore can still be [cancelled](./backups));
- an image of the knowledge base removed from every text of the space, versions of articles and messages included, is erased 30 days after it was added;
- files of a space that no longer exists are erased after 30 days; deleting a space erases its own at once;
- files left behind by a space linked to Discord before v12 are given back to it;
- a file that is named but missing from the disk is only counted. The [backups](./backups) can put it back.

## Monitoring (Prometheus)

To follow the instance in **Prometheus**, **Grafana** or **Uptime Kuma**. **Off by default**: **Instance → Health → Prometheus metrics → Turn on** creates a token, shown only once (only its fingerprint is kept). The address `https://your-domain/metrics` then answers whoever presents this token, and `404` to everyone while it is off.

```yaml
scrape_configs:
  - job_name: ticketbot
    scheme: https
    authorization:
      credentials: tbm_…        # the token
    static_configs:
      - targets: ['tickets.example.com']
```

| Metric | Content |
|---|---|
| `ticketbot_tickets_open`, `_unassigned`, `_waiting` | Open tickets, with nobody assigned, waiting — per server (`guild_id`, `guild`) |
| `ticketbot_tickets_opened_24h`, `_closed_24h` | Opened and closed over 24 hours |
| `ticketbot_oldest_unanswered_ticket_seconds` | Age of the oldest open ticket without a staff answer |
| `ticketbot_discord_connected`, `_discord_ping_seconds` | Connection to Discord |
| `ticketbot_database_up`, `ticketbot_redis_up` (and `_latency_seconds`) | Database and Redis |
| `ticketbot_jobs{state}` | Scheduled jobs waiting, running, failed |
| `ticketbot_live_chats`, `ticketbot_live_chats_waiting` | Live chats going on, and those without a staff answer (per server) |
| `ticketbot_monitoring_alerts_firing`, `ticketbot_monitoring_alerts_24h` | Monitoring alerts still firing, and received over 24 h (per server) |
| `ticketbot_sms_today{result}` | SMS sent (`sent`) and failed (`failed`) today (UTC, per server) |
| `ticketbot_backup_last_success_timestamp_seconds{kind}`, `ticketbot_backup_problems` | [Backups](./backups): last success, check, off-site copy |
| `ticketbot_update_available`, `ticketbot_info{version}` | Version |

Numbers only: no ticket subject, no member name. Values are computed at most every 15 seconds. **Uptime Kuma**: *HTTP(s) - Keyword* monitor on `/metrics`, header `Authorization: Bearer tbm_…`, keyword `ticketbot_discord_connected 1`.

### Grafana dashboard and alerts

The repository provides, in `deploy/monitoring/`:

- `grafana-dashboard.json`: a dashboard ready to import (**Dashboards → New → Import**, then pick the Prometheus source): state of Discord, MariaDB and Redis, tickets per space, oldest unanswered ticket, latencies, database connections, memory, scheduled jobs, antivirus.
- `prometheus-rules.yml`: alert rules (bot unreachable, Discord disconnected, database or Redis down, saturated connections, backup problem or missing backup, ticket unanswered for 4 h, virus detected, failing jobs, memory, new version). Load it with `rule_files:`; the job name expected by the first one is `datick`. The thresholds are a starting point.

## Journal to a SIEM

**Instance → Health → Journal to a SIEM** (owner of the instance) sends each event of the **spaces' journal** and of the **instance journal** to your SIEM (Splunk, Elastic, Wazuh, Graylog, Sentinel…), read every minute:

- **Syslog**: RFC 5424 messages (facility 13 « log audit », severity « info »), framed by their length (RFC 6587), over **TCP** or **TLS** (server certificate checked; an own authority can be given in PEM). Each message carries `[datick@32473 source=… id=… space=… actor=…]` then the event in JSON.
- **Signed webhook**: `POST` JSON `{ source: "datick", events: [...] }`, with `X-Datick-Timestamp` and `X-Datick-Signature: sha256=<HMAC-SHA256(secret, timestamp + "." + body)>`. `https://` only.

Turning it on starts from **now**: the past journal is not sent. If the SIEM does not answer, the failure is shown and **nothing is lost**: sending resumes at the last event sent (500 per journal and per minute at most). **Send a test event** checks the destination. Like the other destinations, the address must be public, unless `SIEM_ALLOW_PRIVATE_HOSTS=true`.

## Privacy

A privacy page is built in (`/confidentialite`, in French) and linked from the sign-in page and the member space: what is stored, why, who can access it, for how long. Give a contact e-mail with `CONTACT_EMAIL`, or replace the page with your own with `PRIVACY_URL`.
