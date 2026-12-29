# Integrations

## Overview of the connections

**Settings → Other tools → Overview** (v20.3, founders): everything connected to the space, in one place, with its **real state** and the date of the last exchange.

| State | What it means |
|---|---|
| **Works** | The last exchange went through |
| **To look at** | It works, but something is waiting: quarantine, deliveries, a key expiring soon, a refused call |
| **Failing** | The last exchange failed, or the mailbox has not been read for an hour |
| **No exchange yet** | On, but nothing has passed yet |
| **Paused** | Set up, not turned on |

What is failing or to look at comes first, with the reason in plain words and **Repair**, which opens the right step of the right page.

**Connect step by step.** E-mail, messaging, SMS, telephony, widget, Slack, Teams, Jira, GitHub, GitLab, CRM and monitoring open one step at a time: prepare at the service, paste the keys, check, turn on, give the address. Keys are encrypted when saved and never come back to the page.

**Check without sending anything.** **Check** reads the account with the saved keys: no message, call or issue goes out. A monitoring alert or a call from your phone system can be pasted as JSON: Datick says what would happen, without opening a ticket. An extension shows what it asks for before it is installed. Two tries do have an effect, and say so: the test message of Slack and Teams, posted in the channel, and the test alert, which opens a ticket. An HTTP SMS gateway can only be checked by sending an SMS.

**Settings → Other tools → Exchanges**: what Datick received and sent for 30 days, by connection, direction, result or ticket number. A failure tells its reason and how to repair it. Neither the text of messages, nor addresses, numbers or keys are written there. The same failure repeated within the hour takes one line, with its count.

## Discord panels

**Panels** (founders): post a message with **buttons** or a **drop-down list** (v16.2) in a channel to open a ticket without going through DMs. Customisable embed (title, description, colour, image), up to 25 choices with label, emoji, style and subject, and an optional form opened on click.

![The page of a panel, with its preview](/images/panel.png)

The list of panels says which ones are published, in which channel, and which were **changed since they were published**. Each panel has its page: settings on the left, preview on the right, and under each button what a click does, with a link to its form. **Save** updates the message already published; if that is impossible (message deleted, bot permissions), Datick says so. **Copy** creates the same panel, not published. Deleting the panel removes the message.

## Opening forms

**Settings → Forms**: the questions asked before a ticket is opened, by a panel button, in direct messages and in the member space.

![The page of a form, tried in the Discord window](/images/formulaire.png)

- **Types of questions** (v16.2): short or long text, number, date, e-mail address, phone, checkbox, list, one or several choices, file, explanation text. A form has 5 fields at most: that is what a Discord window holds. The types Discord does not have stay visible in the list, with the reason, but cannot be picked.
- **Linked subject**: the form is asked to whoever picks that subject, or for all the subjects that have none. **Used by** lists the panel buttons that open it.
- **Try**: fill in the preview, as on Discord or in the member space. Datick checks the answers and shows the start of the ticket, without opening or sending anything.
- On Discord, a refused answer (number, date, address…) is explained and the window opens again with what was already written.

For a longer form, with steps and conditions, use the [service catalogue](./member-space#the-service-catalogue) on the site.

## Public API

::: tip Examples ready to copy
Python, JavaScript, PowerShell and cURL scripts, Zapier, Make, n8n, Power Automate and receiving webhooks: [Integration examples](./api-examples).
:::

Turned on per space (**Settings → Extensions and webhooks → Webhooks and API**), with **API keys** (**API keys** page) created by the founders: permissions of your choice, a lifetime of your choice (see below). Only a fingerprint of the key is stored. The same keys work for both versions. A restricted custom field or attachment (see [Restricted fields and attachments](./tickets#restricted-fields-and-attachments)) is read and written only with the `read_restricted` permission.

**v3** (recommended: v2 plus writing) — every v2 route under `/api/v3/…`, and:

| Method | Route | Permission |
|---|---|---|
| `POST` | `/api/v3/tickets` — open a ticket for an e-mail address (`requester`, `subject`, `message`, `priority`, `tags`, `cc`, `fields`, `notify`) | `create_tickets` |
| `POST` | `/api/v3/tickets/:id/reply` — answer the requester on their channel (`message`, `anonymous`; one file in multipart, field `file`) | `reply_tickets` |
| `POST` | `/api/v3/tickets/:id/notes` — internal note | `reply_tickets` |
| `PATCH` | `/api/v3/tickets/:id` — `priority`, `stage`, `team_id`, `assignees_add` / `_remove`, `tags_add` / `_remove`, `fields`, `cc_add` / `_remove` | `update_tickets` |
| `POST` / `DELETE` | `/api/v3/tickets/:id/links` (`ticket_id`, `relation`: `related`, `duplicate_of`, `has_duplicate`, `blocks`, `blocked_by`, `child`, `parent`) and `/api/v3/tickets/:id/links/:other` — link, unlink; every ticket returns its `links` | `update_tickets` |
| `GET` / `PUT` | `/api/v3/assets` (filters `type`, `status`, `serial`, `q`; `PUT` creates or updates the element with the same `serial`) and `/api/v3/assets/:id` — the [inventory](./tickets#inventory), when turned on | `read_assets` / `write_assets` |
| `GET` / `POST` / `PATCH` | `/api/v3/object-types`, `/api/v3/objects` (filters `type_id`, `q`, `contact_id`, `organization_id`, `ticket_id`) and `/api/v3/objects/:id` — the [custom objects](./tickets#custom-objects); a type kept to some grades also needs `read_restricted` | `read_objects` / `write_objects` |
| `GET` / `POST` / `PATCH` | `/api/v3/organizations` (filters `q`, `domain`, `offset`) and `/api/v3/organizations/:id` — `name`, `parent_id`, `team_id`, `manager_id`, `domains`, `fields`, `notes` | `read_contacts` / `write_contacts` |
| `POST` / `PATCH` | `/api/v3/contacts` (`email`, `name`, `organization_id`; a known address returns its card) and `/api/v3/contacts/:id` | `write_contacts` |
| `GET` / `POST` / `PATCH` | `/api/v3/articles` (filters `q`, `status`, `visibility`, `lang`) and `/api/v3/articles/:id` — `title`, `content` (Markdown), `category`, `visibility`, `status`… A created article is a **draft** unless asked otherwise; when the space validates its articles, what a key publishes waits for a validator | `read_articles` / `write_articles` |
| `GET` / `POST` / `PATCH` | `/api/v3/problems` (filter `status`), `/api/v3/problems/:id`, `POST …/:id/tickets` (attach a ticket), `POST …/:id/resolve` — the problems | `read_itsm` / `write_itsm` |
| `GET` / `POST` / `PATCH` | `/api/v3/changes` (filter `status`), `/api/v3/changes/:id`, `POST …/:id/status` — the changes. A key asks for the approvals and carries the change out, it **never approves** | `read_itsm` / `write_itsm` |
| `GET` / `POST` | `/api/v3/loans` (`view`, `asset_id`), `POST …/:id/status` (`hand_over`, `extend`, `return`, `cancel`) — the equipment loans | `read_itsm` / `write_itsm` |
| `GET` / `POST` / `PATCH` | `/api/v3/contracts` (filter `organization_id`), `/api/v3/contracts/:id` — the contracts of the organisations, with what is used of them | `read_itsm` / `write_itsm` |
| `GET` / `POST` / `DELETE` | `/api/v3/hooks` and `/api/v3/hooks/:id` — `event`, `url`: see [Subscriptions through the API](#subscriptions-through-the-api) | `manage_hooks` and `read_tickets` |

A key acts **under its own name** (« API · key name »): each action is in the log, source *API*, and never counts as a staff member in the statistics. A change is **fully checked before writing**: an error changes nothing. The `Idempotency-Key` header on `POST /tickets` gives back the same ticket if the request is replayed (24 h), even while the first one is still running: handy for a tool that retries. Writes: 120 per minute and per key; beyond that, a 429 answer with the `Retry-After` header. Confidential tickets do not exist for a key.

**v2**:

| Method | Route | Permission |
|---|---|---|
| `GET` | `/api/v2/space` (the key's space and permissions) | any key |
| `GET` | `/api/v2/tickets?status=open\|closed&contact_id=&limit=&cursor=` | `read_tickets` |
| `GET` | `/api/v2/tickets/:id` (ticket, messages, attachments) | `read_tickets` |
| `GET` | `/api/v2/tickets/:id/attachments/:fileId` (download) | `read_tickets` |
| `POST` | `/api/v2/tickets/:id/close` | `close_tickets` |
| `GET` | `/api/v2/contacts?q=&limit=&cursor=` | `read_contacts` |
| `GET` | `/api/v2/contacts/:id` | `read_contacts` |
| `GET` | `/api/v2/stats` | `read_stats` |

Lists answer `{ "data": [...], "next_cursor": "…" }`: pass `next_cursor` back as `?cursor=` for the next page, `null` at the end (100 items per page at most, 50 by default). A ticket gives its requester with their type (`owner.kind`: `discord`, `email` or `web`), its contact card (`contact_id`), its stage and its tags. Contacts expose their identities, never the staff's internal notes; the `read_contacts` permission is ticked separately.

**v1**, kept unchanged:

| Method | Route | Permission |
|---|---|---|
| `GET` | `/api/v1/tickets?status=open\|closed&page=1` | `read_tickets` |
| `GET` | `/api/v1/tickets/:id` (ticket and messages) | `read_tickets` |
| `POST` | `/api/v1/tickets/:id/close` | `close_tickets` |
| `GET` | `/api/v1/stats` | `read_stats` |

The key goes in the `Authorization: Bearer <key>` header. The **OpenAPI 3** description is public on `/api/v3/openapi.json`, `/api/v2/openapi.json` and `/api/v1/openapi.json`, and the **API documentation** page of the dashboard shows it with an example in cURL, Python, JavaScript and PowerShell and a sample response for each route. Confidential tickets are never reachable through the API.

### Lifetime, rotation and service accounts

**Settings → API keys** lists the keys, those in use first. Each key has its page: what it can do, its activity, and on the right its end date, last call and allowed addresses. Rights are written in plain words, sorted by domain, and change **without making a new key**. A key of a service account or an extension takes its rights from there.

![The page of an API key: its rights in plain words, last call and end date](/images/cle-api.png)

- **Lifetime**: 30, 90 or 180 days, one year, a specific date, or no expiry. A founder can set a **maximum lifetime** for the space (**API keys** page, under the list): a new key must then expire within that limit. The founders, and the person responsible for a service account, get an alert in the notification centre **14 days and then 1 day** before expiry, once at each step.
- **Rotation**: the **Renew** button, on the key's page, gives a new secret, shown once. The old one stays accepted for a **grace period** of your choice (none, 1 hour, 24 hours, 3 or 7 days), so the tool using it can be updated; every response made with the old one carries the `X-Datick-Key-Rotated: true` header. **Stop now** cuts the old one off before the period ends. The key keeps its name, permissions and expiry date. An [extension](#extensions)'s key rotates with its extension, not here.
- **Allowed IP addresses**: a key can be limited to addresses (`203.0.113.7`) or ranges (`198.51.100.0/24`), 20 at most, IPv4 or IPv6. Elsewhere, it answers 403. The list can be changed at any time, without a new key; empty, the key works from anywhere.
- **Service accounts**: an identity for an application (CRM, monitoring…), with a name, a **person responsible** from the staff and its own permissions. Its keys take its permissions (changing them changes those of all its keys) and act under its name ("Service · account name") in the audit log. **Disabling** the account refuses all its keys at once, re-enabling it restores them; deleting it revokes them. If the person responsible leaves the staff, the page says so.
- The page shows each key's last use and the IP address it came from. A revoked key keeps the date and author of the revocation. Creation, renaming, rights, rotation, revocation and service account changes are in the audit log.

### Power BI, Excel and Metabase

Reporting tools read the data of the space **without being able to change anything**. Create an API key with the single permission **Data for Power BI, Excel and Metabase** (**API keys** page): it opens nothing else, and no other key opens this data.

**Power BI, Excel**: **Get data → OData feed**, the address `https://your-domain/api/odata/`, then **Basic** authentication: any user name, and the key as the password. Then choose the tables, and link them by their identifiers (`tickets.team_id` with `teams.id`, for example).

| Table | Content |
|---|---|
| `tickets` | status, stage, priority, type, subject, channel, team, organisation, first assignee, dates, SLA deadlines, durations in minutes, rating, time spent |
| `ticket_tags`, `ticket_fields` | tags and custom fields of each ticket |
| `ratings`, `time_entries` | ratings received, time spent |
| `staff`, `teams`, `organizations` | the names, to group by |
| `problems`, `changes` | problems and changes |

The feed **never** gives: a message, a file, the name or address of a requester, a ticket that is confidential, in the trash or merged into another, nor a field kept for part of the staff. A custom field can hold whatever your members write in it: look at yours before sharing a report.

The usual OData options are supported (`$select`, `$filter`, `$orderby`, `$top`, `$skip`, `$count`), with 5,000 rows a page. `https://your-domain/api/odata/tickets?$format=csv` gives a CSV file.

**Metabase, Grafana, Superset** read SQL. A script, run by the administrator of the server, writes what is needed to create a separate database, with views on these same tables and a read-only user. Read the file, then apply it:

```bash
docker compose exec -T bot node scripts/bi-views.js <space id> > bi.sql
docker compose exec -T db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD"' < bi.sql
```

The name of the database, the user and the password are at the top of the file: keep it somewhere safe or delete it. Metabase must be able to reach the database: put it on the **same Docker network** rather than opening the database port to the Internet. Run the script again after an update that adds columns; the password changes, unless you give one as the second argument.

## Outgoing webhooks

**Settings → Extensions and webhooks**: an HTTPS address notified of the ticked events. By default: a ticket opens, closes or is taken. No box ticked: `ticket_open`, `ticket_close`, `ticket_claim`, `ticket_note` and `ticket_priority`; the others are chosen.

| Event | When | Content specific to the event |
|---|---|---|
| `ticket_open`, `ticket_close`, `ticket_claim` | Ticket opened, closed, taken | |
| `ticket_note` | Internal note written by a staff member (dashboard, `/note`) or through the API | `noteId`, `author`, `via` (`dashboard`, `discord` or `api`); **never the text** |
| `ticket_priority` | Priority changed, by hand, by a rule or through the API | `from`, `to`, `changedBy`; `fromLevel` and `toLevel` when it comes from the impact × urgency matrix |
| `ticket_message`, `ticket_reply` | Message from the requester, reply from the staff | `by`; **never the text** |
| `ticket_stage`, `ticket_team`, `ticket_unassign`, `ticket_tags` | Stage or team changed, person removed, tag added or removed | `by`, and `from` / `to`, `team`, or `change` (`added`, `removed`) and `tagId` |
| `ticket_resolve`, `ticket_reopen`, `ticket_rating` | Solution proposed, ticket reopened, rating received | `by`, `rating` |
| `ticket_merge` | Tickets merged (one call for each of the two) | `from`, `into` |
| `problem_open`, `problem_resolve` | Problem created, resolved | `problemId`, `title` at creation |
| `change_status` | Change moving forward | `changeId`, `from`, `to` |
| `asset_loan` | Loan booked, handed over, extended, returned, cancelled, about to end or overdue | `assetId`, `loanId`, `step` |
| `contract_alert` | Contract nearly used up or about to end | `organizationId`, `contractId` |
| `rule_applied` | « Webhook » action of a rule | Always sent: the rule itself asks for it |

An integration that writes notes through the API would also receive its own: ignore `ticket_note` when `via` is `api`, so that you do not answer yourself endlessly.

- `X-TicketBot-Event` header, and an `X-TicketBot-Signature-256` signature (HMAC-SHA256 of the body) if a secret is set.
- Private and internal addresses refused (SSRF protection), 5-second timeout.
- Confidential ticket: only `{ ticketId, confidential: true }`.

**Deliveries (v12)**: each call, to the space's webhook as to the [extensions'](#extensions), is recorded with its answer. Without a `2xx` answer (error, timeout), it is **sent again on its own** after 1 min, 5 min, 15 min, 1 h, 3 h, 6 h, 12 h and 24 h, then **given up**; a refused address gives up at once. After **10 deliveries given up in a row**, the space's webhook is **turned off** (in the log): turning it back on is the founder's choice. The list (Settings → Extensions and webhooks, founders) can **Send again** a delivery, **Cancel** a waiting one and **Test the webhook**; the history is kept 30 days, erased with the ticket it names (anonymisation, GDPR erasure).

Each call also carries:

| Header | Value |
|---|---|
| `X-Datick-Delivery` | Id of the delivery, **the same on every attempt**: ignore a delivery already received |
| `X-Datick-Event` | The event |
| `X-Datick-Timestamp` | Unix time of this attempt |
| `X-Datick-Signature` | When a secret is set: `t=<timestamp>,v1=<HMAC-SHA256 hex of "<timestamp>.<body>">` |

To refuse a replayed call, check `v1` with your secret and refuse a `t` older than 5 minutes. The secret is read again at each attempt: after a secret change, the new attempts are signed with the new one. Complete receivers in Python and Node.js: [Integration examples](./api-examples#receiving-the-webhooks). The essentials, in Node.js:

```js
const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(req.get('X-Datick-Signature')) || [];
const expected = crypto.createHmac('sha256', SECRET).update(`${t}.${rawBody}`).digest('hex');
const ok = t && Math.abs(Date.now() / 1000 - Number(t)) < 300
  && crypto.timingSafeEqual(Buffer.from(v1, 'hex'), Buffer.from(expected, 'hex'));
```

### Subscriptions through the API

Since v12.4, a key with the permissions `manage_hooks` and `read_tickets` can subscribe by itself, without touching the webhook of the space: this is what the [Zapier](./api-examples#zapier) app does.

- `POST /api/v3/hooks` with `event` and `url` (https) gives the `id` of the subscription and its `secret`, shown only once: it signs `X-Datick-Signature`. 50 subscriptions at most per key. A problem, a change, a loan or a contract also needs `read_itsm`.
- `GET /api/v3/hooks` lists the subscriptions of the key, `DELETE /api/v3/hooks/:id` removes one.
- Same contents and same new tries as above. The calls stop as soon as the key is revoked, expires or loses its permissions. An address answering `410` is unsubscribed.

## Push notifications

Each staff member can get new messages and replies as browser notifications (**Profile → Notifications → Browser and phone**, in each space), only for the tickets they can see. This needs the `VAPID_*` keys of `.env`, generated by `setup.sh`.

## The dashboard on a phone

The dashboard **installs like an app** (PWA), on Android, iPhone and desktop: browser menu → **Install app** (Chrome, Edge) or **Share → Add to Home Screen** (Safari). It then opens full screen, under the instance's name, with shortcuts (long press on the icon) to **My queue**, **Tickets** and **All my spaces**, and gets the push notifications above. Without network, a « No connection » page shows instead of an error; no ticket is kept on the phone. Nothing to set up: the instance only needs to be served over HTTPS.

## Guest access

**Guest access** (founders): a temporary read-only link to chosen tickets, for an outside person without a Discord account (a partner's moderator, an adviser…). From one hour to 30 days, internal notes included or not, each view written to the log, revocable at any time. Tickets are found by title, person or numbers (« 12, 45 »); beside it, the page says what the person will see. An expired or revoked access is **made again** in one click, with a new link.

## Tickets by e-mail

For people who are not on Discord: each e-mail received on the support address opens a ticket, exactly like a DM to the bot (same channel, or thread, or no channel; same subjects, rules and automations). **Settings → E-mail**, founders:

| | |
|---|---|
| **Address** | The support one (`support@your-domain`), with an optional display name |
| **Receiving (IMAP)** | Server, port 993 (TLS) or 143, username and password of the mailbox: it is read **every minute**, each handled e-mail is marked as read |
| **Sending (SMTP)** | Server, port 587, 465, 25 or 2525, username and password: replies go out from the support address |

**Test the connection** checks both before turning it on. Passwords are encrypted in the database (`ENCRYPTION_KEY`) and never shown again.

### Gmail and Microsoft 365, without a password

Google and Microsoft refuse ordinary passwords in IMAP and SMTP (Microsoft turned this sign-in off, Google requires app passwords). In **Mailbox connection**, pick **Google (Gmail, Workspace)** or **Microsoft 365 (Outlook)**, then **Sign in with…**: you pick the support mailbox at the provider and allow Datick to read it and send from it.

- Servers and account are set on their own; no password is stored. Datick keeps an **access token** renewed on its own, encrypted in the database like the passwords.
- **Reconnect** if the provider withdraws the access (account password changed, access revoked): the error message under the settings says so. **Disconnect** removes the access (at Google it is revoked too) and stops reading the mailbox.
- The owner of the instance must first declare the application, once for all spaces: [Instance → Connexion → Mailboxes](./instance#mailboxes-gmail-microsoft-365).

### Receiving by webhook (Mailgun, Postmark, SendGrid, Amazon SES)

Instead of reading the mailbox every minute, an e-mail service can **send each message to Datick as soon as it arrives**. In **How e-mails arrive**, pick **Sent by a service (webhook)** and the service, then paste the **reception address** shown there at the service (it holds a secret of the space):

| Service | Where to paste it | Check |
|---|---|---|
| **Mailgun** | *Receiving → Create route*, `forward` action to the address (add `/mime` at the end to get the raw message) | The **webhook signing key** (*Sending → Webhooks*): each request is signed, a replayed request is refused |
| **Postmark** | *Default Inbound Stream → Settings → Webhook URL*; tick *Include raw email content* for the original message | The secret of the address |
| **SendGrid** | *Settings → Inbound Parse*, with **POST the raw, full MIME message** ticked | The secret of the address |
| **Amazon SES** | A receipt rule with an **SNS** action (Base64 encoding) to a topic, then an HTTPS subscription of the topic to the address (confirmed on its own) | **Amazon's signature** on each message, and the given **topic ARN** |

An e-mail received this way follows exactly the path of one read from the mailbox: threads, rules, attachments, automatic replies ignored. **Replies** still leave through the mailbox's **SMTP** (or Google / Microsoft). **New address** replaces the reception address (if it leaked): the old one stops working at once. An error (signature refused, raw message missing) shows under the settings.

**What goes out by e-mail**: everything the bot would have sent by DM — acknowledgement, staff replies (dashboard, `/reply`, templates), status changes, closing. The subject carries `[#<ticket>-<token>]`: an answer lands in its ticket only with this token **and** from the address that opened it — a forged sender cannot write into someone else's ticket. A **new e-mail**, without this token nor answering a message from the support, opens a **new ticket**, even if the person already has one open. When they have several open tickets, each staff reply goes in the thread of the ticket it is about.

**Copies**: the people in copy (Cc) of the e-mail that opens a ticket, and its other recipients, become the ticket's **copies** (except the support's addresses and the requester, 10 at most). They receive in copy everything sent to the requester, and can **answer in the thread**: their message goes into the ticket, under their name. Someone the requester puts in copy later is added too. On the ticket view, the **Copies** panel lists them; whoever can reply to the ticket adds or removes some (in the log). A **confidential** ticket never has copies.

**Formatting and signatures**: replies leave in **HTML**, with a text version next to it: bold, italic, lists, quotes, code and links written as in a message (`**bold**`, `- item`, `[text](https://…)`). They are shown in the space's colours (name, logo and colour of the [member space](./member-space#in-the-server-s-colours)), unless **Format in the space's colours** is unticked. Under each staff reply come the **person's signature** (Profile → E-mail signature, per space, never under an anonymous reply), then the **space's signature** (set here). No HTML written by anyone is kept as is: only these marks become formatting, and only `https://` and `mailto:` links are clickable.

**E-mail template** (under the same box, founders and the **Settings** permission): a **logo** (https address) and a **colour** of the e-mails' own, else those of the member space; a **header** above the message (hours, warning) and a **footer** (company name, legal notice, links), in markdown. The **preview** shows an example e-mail while typing. It applies to the staff's replies and to the automatic messages sent by e-mail. Emptying everything goes back to the member space's template.

**Filtering** (*Filtering of received e-mails*) — before an e-mail becomes a ticket:

| Rule | Effect |
|---|---|
| **Refused senders** | Domains (sub-domains included) or addresses: ignored, without reply |
| **Only these domains** | Empty = everyone; otherwise the other senders go to the **quarantine** (handy for an internal support) |
| **Spam reported by the mail server** | Read in the headers set by SpamAssassin, Microsoft 365 (SCL), Mailgun, Amazon SES, or a **DMARC** failure (sender maybe forged): **quarantine** (default), ignored, or let through as before. The **score** from which to filter is adjustable (5 by default) |
| **Maximum size** | Beyond it (10 MB at most): quarantine |

Automatic replies (out of office, robots, bounces) are always ignored, and so are **loops**: the same message received more than 3 times in 24 h from the same sender, or our own message coming back (our e-mails carry the `X-Loop` header).

The **quarantine** lists the messages set aside, with the reason, for **30 days** (500 at most). **Release** processes the message as if it had just arrived (a ticket, or the answer to one); **Delete** erases it. Both are in the log; founders only.

**Each message is handled once**: an e-mail received twice (an inbound service that sends its webhook again, a message read again in the mailbox) is recognised by its `Message-ID`, or else by its sender, date, subject and text, and ignored the second time (fingerprints kept 30 days). A message whose handling fails (database briefly unavailable…) is not lost: it is read again the next minute, five times a day at most.

The **diagnostics** (Settings → E-mail, founders) sum up the health of tickets by e-mail:
- an **All good / To watch / Problem** light;
- the checks: mailbox read within the last 10 minutes (or last message received by webhook), last recorded error, messages given up over 7 days, a message waiting for more than an hour, quarantine;
- the counters: received over 24 h and 7 days, tickets opened by e-mail, sent, given up, waiting;
- the most frequent sending errors of the week.

The **outbox** keeps the e-mails the sending server did not take (outage, temporary `4xx` refusal, credentials to check) and sends them again on its own, further and further apart (1 min, 5 min, 15 min, 1 h, 3 h, 6 h, 12 h, 24 h), before marking them **given up**. A permanent refusal (`5xx`: unknown address…) gives up at once. The message keeps its `Message-ID` from one attempt to the next: the ticket's thread stays right and the person gets no duplicate. **Send again** retries a waiting or given-up message, **Cancel** removes it; both are in the log. The sending history (without content once sent) is kept 30 days; founders only. Erasing a requester's data also empties their messages from the outbox.

**Undelivered e-mails**: when a mail server reports that a reply did not arrive (deleted address, full mailbox…), the ticket shows it with the reason, a note says so in the conversation, and the people assigned to or following the ticket are told. The message becomes **Not delivered** in the outbox. A simple delay is not reported. The reports go to the sending address: Datick must read it.

**Blind copy (Bcc)**: in the copies block of an e-mail ticket, tick **Blind copy (Bcc)** when adding the address. It receives the replies, and neither the requester nor the other copies see it; the staff and the log do.

**Images pasted in an e-mail**: a screenshot placed in the text is kept and shown under the message (with the attachment settings). Images under 6 KB, those of the quoted message and those already received from the same person (signature logo) are left out; 10 at most per message.

**Answer to a closed ticket**: by default (0), an answer in the thread of a closed ticket opens a new ticket. With a delay (1 to 90 days), the requester's answer in the thread of a ticket closed for less time **reopens it** and adds their message (reason « email_reply » in the log). Only the requester's address reopens the ticket; an anonymised ticket is never reopened.

**Ignored**: automatic replies (out of office, `Auto-Submitted`), bounces, mailing lists, the support address itself; beyond 10 e-mails per hour from the same sender. The quoted text of the previous message is removed. The person can also follow their tickets in the [member space](./member-space), signed in with a link received by e-mail.

**Several addresses**: under **Other addresses**, add addresses that arrive in **the same mailbox** (aliases or redirections: `billing@`, `tech@`…), up to 20. For each:

| | |
|---|---|
| **Subject** | The ticket's subject (among those of Settings → Subjects and priorities); the e-mail's subject line stays at the top of the first message. Without a subject: the e-mail's subject line, as for the main address |
| **Tag** | Added to the ticket when it opens: with the [access by tag](./team#reserve-tickets-for-part-of-the-team), the ticket is reserved for that group |
| **Reply from this address** | The ticket's replies leave from this address, with its display name. Your sending server must accept this address as sender; otherwise leave it unticked: replies leave from the main address, in the same thread |

The receiving address is recognised in `To`, `Cc`, or the headers added by the mailbox (`Delivered-To`, `X-Original-To`) for a redirection. Subject rules then apply as usual. An e-mail coming from one of these addresses is ignored (no loop). Every addition, change or removal is in the journal.

**Attachments**: kept on the server, downloadable from the ticket view (under their message, preview for images), with the same rights as the ticket. Everything is set in the same section:

| Setting | Default |
|---|---|
| Keep the attachments | yes (otherwise, only their name is noted) |
| Maximum size per file | 10 MB (up to 25) |
| Total space of the server | 500 MB; beyond it, new ones are no longer kept |
| Keep after the ticket is closed | 0 = forever; deleted every night after that. As long as the page has never been saved, nothing is deleted: choose a duration (90 days for example) and save |
| Refused types | executables and scripts (`exe`, `bat`, `js`, `html`, `svg`…), editable |
| Also post in the Discord channel | yes, up to 8 MB per file |

The space used is shown, with **Apply the retention now** and **Delete those of closed tickets**. A refused attachment is noted with the reason (« type refused », « over 10 MB »…). Files live in the `attachments` Docker volume, copied by the [nightly backups](./backups).

**Real type (v12)**: Datick reads the content of each file and trusts neither its name nor the announced type. A program sent as `invoice.pdf` is refused like an `.exe` (« type refusé, contenu .exe » in the ticket), and only a real image is shown in the page. A text file that contains HTML is still accepted under a text name: nothing is run or shown from Datick. A file sent by the **staff** is refused only when it is a program hidden under a document name.

**Room**: the owner of the instance can also set a [limit per space](./instance#file-storage), which counts the images of the knowledge base too. Founders get a notification at 80%, then when a file is refused for lack of room. When a ticket is anonymised, purged or deleted, or when a member's data is erased, the files go at once.

::: tip Mail server on your local network
For safety, the IMAP and SMTP servers must have a public address (the bot never connects to an internal address chosen from the dashboard). For a mail server at home, `EMAIL_ALLOW_PRIVATE_HOSTS=true` in `.env`.
:::

## WhatsApp, Messenger, Instagram, Telegram and SMS

Since v12.4, a message sent to your number, your bot or (v14.9) your page opens a ticket. The rest of the conversation goes into the same ticket, and the team's answers go back through the same channel. **Settings → Messaging and SMS**, founders: each space connects its own accounts.

| | WhatsApp | Messenger and Instagram | Telegram | SMS |
|---|---|---|---|---|
| **What you need** | A WhatsApp Business number and a Meta app (Cloud API) | A Facebook page and a Meta app; for Instagram, a professional account linked to the page | A bot created with [@BotFather](https://t.me/BotFather) | A Twilio number, or an HTTP gateway |
| **Files received** | Yes, 20 MB at most | Yes, 20 MB at most | Yes, 20 MB at most | MMS, with Twilio |
| **Files sent** | Yes | Yes, 8 MB at most | Yes | Only the name of the file |
| **Cost** | Set by Meta | Free | Free | Each SMS, set by the provider |

The attachments follow the limits set for [e-mails](#tickets-by-e-mail).

- **Which ticket?** The person's open ticket. When it was closed less than 24 hours ago (you can change it, 0 for never), it is reopened. Otherwise, a new ticket is opened.
- **Rules, SLA and reports**: these channels can be chosen like Discord, e-mail and the web.
- **Answer not delivered**: an internal note says so in the ticket, with the reason, and the people assigned are told.
- Telegram groups and reactions are ignored. The buttons of the Discord messages (close, rate…) do not exist on these channels.

### WhatsApp

1. On [developers.facebook.com](https://developers.facebook.com), create an app with the **WhatsApp** product and add your number.
2. Copy into Datick the **Phone number ID** (not the number itself), a **permanent access token** (system user, `whatsapp_business_messaging` permission) and the **App secret**. Tick **Active**, then **Save**.
3. In the Meta app, **WhatsApp → Configuration**: paste the **Callback URL** and the **Verify token** shown by Datick, then subscribe to the **messages** field.

::: warning The 24-hour rule
WhatsApp only accepts a free answer within 24 hours of the person's last message. After that, the ticket warns you and nothing is sent. 

Since v14.9, you can then send a **message template** approved by Meta: **Send a WhatsApp template** button in the ticket. Choose the template, fill in the missing words and read the message again. It becomes an answer of the ticket. Meta charges for these messages.
:::

![A WhatsApp template chosen and filled in from the ticket](/images/modele-whatsapp.png)

For templates, also fill in the **WhatsApp Business account ID** in the settings, and give the token the `whatsapp_business_management` permission. Datick offers the approved templates that hold text only; it counts the others (picture, button to complete) without offering them. Templates are created on Meta's side.

Someone who hides their number behind a WhatsApp username can write and get the answers: Datick identifies them with the ID that Meta gives to your business.

### Messenger and Instagram

1. In your app on [developers.facebook.com](https://developers.facebook.com), add the **Messenger** product, and **Instagram** if you use it. Link your Facebook page and create its **page token**. Permissions: `pages_messaging` and `pages_manage_metadata`; for Instagram, `instagram_basic` and `instagram_manage_messages`.
2. In Datick, paste the **page ID**, the **page token** and the **App secret**. For Instagram, add the **Instagram account ID**. Tick **Active**, then **Save**: Datick subscribes the page to messages.
3. In the Meta app, set up the **webhooks** ("Page" object for Messenger, "Instagram" for Instagram): paste the **Callback URL** and the **Verify token** shown by Datick, then tick **messages**.

Until Meta has approved your app, only the people who have a role in the app can write.

The 24-hour rule applies here too, and there are no templates: after that, you have to wait for a new message from the person. A file sent by the team stays 15 minutes at a secret address, long enough for Meta to read it.

### Telegram

Write `/newbot` to [@BotFather](https://t.me/BotFather), paste the token into Datick, tick **Active** and save. Datick gives its own address to Telegram, which must be able to reach it over https.

### SMS

- **Twilio**: number, Account SID and token. In the Twilio console, on the number, **A message comes in → Webhook**, `HTTP POST`, with the address shown by Datick.
- **Generic HTTP**: the gateway calls the address shown with `{ "from": "+33…", "text": "…", "id": "…" }` (`id` avoids duplicates), and gets the answers on its sending address: `{ "to": "+33…", "text": "…" }`. Its calls are not signed: keep the address secret.

At most 1,000 SMS leave per day and per space. This gateway is separate from the one of the staff notifications, set on the instance.

### Security and data

The tokens are encrypted in the database and never shown again. Meta's signature, Telegram's secret word and Twilio's signature are checked on every call. If an address leaked, **Change the address** cuts the old one at once. The person's number or account is kept to answer them: **Personal data → Data of a person** finds it by the number and erases it.

::: info What is tested
These channels were tested with servers that imitate Meta, Telegram and Twilio, from their documentation, **not yet with real accounts**.
:::
### Signing the e-mails sent

**Settings → E-mail → E-mail signing** (founders). Two independent signatures, off until something is set.

| | DKIM | S/MIME |
|---|---|---|
| **What it proves** | The e-mail does come from your domain | Who sent the message, and that it was not changed |
| **Who checks it** | The recipient's server, to sort out junk mail | The recipient's software, which shows the signature |
| **What it takes** | Access to the DNS of the domain | A certificate made for the address, issued by a certificate authority |

**DKIM**: **Create a key**, add the TXT record shown to the DNS of the domain, then **Check and turn on**. Signing starts once the record is found. **Change the key** prepares a new one; the old one signs until the new one is checked. It is useless if your sending server already signs: Gmail, Microsoft 365 and sending services do so once your domain is set up with them.

**S/MIME**: import the `.p12` or `.pfx` file of the address, with its password. The password is not kept. RSA keys (2048 bits at least) and elliptic curve keys (P-256, P-384, P-521) are accepted. Each sending address has its own certificate.

Private keys are encrypted in the database and never shown again. Every morning, Datick checks that the DKIM key is still in the DNS and warns the founders 30 days, 7 days and on the very day before a certificate ends. An expired certificate does not stop the replies: they leave without a signature, and the **diagnostic** says so.

Messages are only signed, not encrypted. The e-mails of the instance (invitations, sign-in links) are not concerned.

## Telephony

Since v13, the team's calls arrive in Datick: a card shows while the phone rings (who is calling, their open tickets), every call is in the journal, and a missed call or a voice message opens a ticket. **Settings → Telephony**, founders. Off until something is set.

| | Twilio | Other phone system |
|---|---|---|
| **For whom** | You have no phone system: Datick answers the number | You already have one (3CX, Asterisk…) |
| **What you need** | A Twilio number, the Account SID and the token | A phone system, or a tool such as Zapier or Make, able to call a web address |
| **Greeting and voicemail** | Done by Datick | Done by your phone system |
| **Cost** | Calls received and forwarded, set by Twilio | Nothing more |

### With Twilio

Fill in the number, the Account SID, the token and the team's phone, then **Save**: Datick connects the number by itself. It must be reachable over https. The person hears the greeting, then the team's phone rings. Without an answer, they can leave a message of 3 minutes at most, attached to the ticket with its sound.

::: tip The mobile's own voicemail
When the team's phone is a mobile, its own voicemail counts as an answer. Keep the ringing shorter than its own: 15 to 20 seconds.
:::

### With another phone system

Choose **Other phone system**, save, and have the address shown called (`POST`, JSON) at each step of a call:

```json
{ "id": "call-42", "event": "ringing", "from": "+33612345678", "agent": "firstname" }
```

| Field | Value |
|---|---|
| `id` | Required, the same for every event of a call |
| `event` | Required: `ringing`, `answered`, `ended`, `missed` or `voicemail` |
| `direction` | `in` (by default) or `out` for a call made |
| `from`, `to` | Numbers in international format |
| `agent` | Datick ID or username of the person who answers |
| `name` | Name of the caller, when known |
| `seconds` | Length, at the end |
| `text`, `recording` | Transcription and address of the voice message |

These calls are not signed: keep the address secret. If it leaked, **Change the address** cuts the old one at once.

### Every day

![The page of a call, with the other calls from the same number](/images/appel.png)

- **The call card** shows at the bottom right for whoever can see the tickets. It goes away when somebody else answers. From it you can link the call to an open ticket, or open one with what the person asks for.
- **Calls** (menu): the journal of one year, with the missed calls without a ticket at the top. The list can be searched, sorted and filtered (direction, team member, period), and the filter stays in the address. The CSV file needs **manage settings**, like the one of the contacts.
- **The page of a call** (a click on its line): the person, the length, the time before it was answered, the linked ticket or a way to open one, and the **other calls from the same number**. A hidden number has no other calls: nothing says it is the same person.
- **Calling back**: a click on a number dials it with the phone or the calling software of your computer.
- **Who is calling?** Datick recognises a number already seen by WhatsApp or SMS, or a phone identity merged with a contact. Otherwise, a contact is created for the number.
- **Answering**: an answer written in a ticket opened by phone does not reach the person. The ticket says so and gives the number to call back. When the caller also has a known e-mail address or account, the ticket is opened in that name and the answer goes there.
- **Rules and SLA**: the **Phone** channel can be chosen like the others.

### Limits

- Conversations are **never recorded**, only the messages left on the voicemail. No calls from the browser.
- The number shown can be forged: give nothing confidential on its word alone. Datick tells the caller nothing about the tickets.
- A hidden number is in the journal, without a ticket for a missed call.

::: info What is tested
Tested with a server that imitates Twilio, from its documentation, **not yet with a real account or a real phone system**.
:::

## Web widget

A ticket form to paste on **your site**, for people without a Discord account. **Settings → Web widget**:

1. Tick **Turn the widget on**. Optionally list the **sites allowed** to show it (one per line, `https://example.com`); empty, any site can show it.
2. **Save** gives the code to paste before the end of the `<body>` tag:

   ```html
   <script src="https://your-domain/widget.js" data-datick-widget="…" async></script>
   ```

   A **Support** button appears at the bottom right and opens the form. Options: `data-label` (button text), `data-color` (`#5865f2`), `data-side` (`left` or `right`), `data-lang` (`fr`, `en`, `es`, `de`, `it`, `pt`; otherwise the browser's language), `data-mode="inline"` (the form shows where the code is, height set with `data-height`).

The person gives their name (optional), their **e-mail address**, the subject if the space offers some, and their message. The ticket is theirs as in the [member space](./member-space) without Discord: the confirmation and the staff's answers reach them through the [e-mail of the instance](./instance#e-mail-of-the-instance), with the link to follow and answer in the member space. **Without the e-mail of the instance, the form stays unavailable.** Custom fields and the intake form are not asked by the widget. The visitor can attach up to 3 files, with the rules of the e-mail attachments. If the [public knowledge base](./member-space#public-knowledge-base) is online, the articles that look like the message are suggested while typing, each opened in a new tab.

**Look and texts** sets, with a preview beside, the text, colour and side of the button, the title and the welcome message. A text left empty stays Datick's, in the visitor's language; yours is shown as you write it. An option written in the pasted code comes before these settings. A change takes up to 5 minutes to show on the site's button.

**Anti-spam**, with no third party: a hidden field only robots fill in, at least 3 seconds between opening the form and sending it (signed time, valid 2 hours), **5 sends per hour per IP address**, **3 per e-mail address**, 60 new web tickets per hour for the space, the space's daily ticket limit and the blacklist. **New code** invalidates the code already pasted (in case of abuse); every change is in the journal.


### Live chat

With **Offer live chat** ticked, the widget offers **Chat now** as soon as at least one staff member has the availability **Available** (and is not on holiday); otherwise it keeps the form. The visitor gives their name, address and question: a ticket opens (web channel, like a widget ticket), and the conversation shows in the widget. The staff answers from the ticket view as usual; the view says whether the visitor is **there**. While they are (seen less than 45 seconds ago), the answers are not also e-mailed to them; when they close the chat or leave, what follows goes by e-mail with the follow link, as for any web ticket. The ticket keeps the whole conversation; internal notes never show in the widget. Same protections as the form, plus 20 messages a minute.

**The conversation is found again** when the visitor reloads the page or goes to another page of the same site, until they choose **End the conversation**, or for the time you set (1 day by default). On a shared computer, they tick **Shared computer**: it is forgotten when the tab is closed. If their browser refuses to keep data, the chat works but the conversation is lost with the page; they are told, and get what follows by e-mail.

They can attach **files** (3 at a time, same rules as the form). Each side sees when the other is **writing**; the ticket says whether the last answer was **read**. An answer the visitor never displayed is e-mailed to them once they are gone.

**Chat hours** picks a [calendar](./setting-up-sla): outside it, or when nobody is available, the visitor reads your away message and the next opening, and goes to the form without typing anything again.

#### The « Site chats » page

In the menu, as soon as the chat is on. It first shows **who is waiting, and since when**, then the conversations in progress, the visitors who left and the chats ended in the last 7 days. **Take** assigns you the ticket and opens it beside the list to answer. Only the tickets you may see are there.

![Site chats: who waits, the conversations in progress, the visitors who left](/images/chats.png)

By default, the **Available** people are told on the dashboard when a visitor opens a chat: **Settings → Notifications → Site chat**.

### Question tree

Under the widget settings, **Question tree** (no AI): **steps** written by the team, each with a message and up to six **buttons**. A button leads to another step, opens a **public article** of the knowledge base (in a new tab), or hands over: **Talk to someone** (the live chat when someone is available, else the form) or **Write a message** (the form). **Talk to someone** stays offered at every step. The **path** followed (« A delivery › Late parcel ») is added to the ticket's first message, so the staff knows what was already seen. 50 steps at most; an article must be public and published.
## Slack and Microsoft Teams

**Settings → Slack and Teams** (founders) connects a channel of each tool; **Settings → Notifications** chooses what goes there (« Slack » or « Teams » channel: one message per event, whatever the recipients). A confidential ticket gives only its number there.

| | Slack | Microsoft Teams |
|---|---|---|
| **Connect** | A Slack app with *Incoming Webhooks*: paste the `https://hooks.slack.com/services/…` address | In the channel, *Workflows* → « post to a channel when a webhook request is received »: paste the address it gives |
| **Take** | A real button: paste the app's *Signing secret* (*Basic Information → App Credentials*) and, under *Interactivity*, the address shown (`…/api/chat/slack/actions/<space>`). The first time, the person gets (visible to them only) a link to connect their Slack account to their account; then « Take » assigns them the ticket, with their rights | Opens the ticket in the dashboard, which offers to take it (Teams does not send back the clicks of a webhook) |
| **Reply** | Opens the ticket in the dashboard | Opens the ticket in the dashboard |

Each Slack call is checked (the app's HMAC signature, 5 minutes at most); the button refuses someone without the **Take charge** permission or who cannot see the ticket. The webhook addresses and the secret are encrypted and never shown again; **Test** sends a trial message.

## CRM: HubSpot or Salesforce

**Settings → Jira, GitHub and CRM → CRM** (founders) connects the space's CRM, **read only**:

- **Requester's card** on each ticket: name, job title, company (industry, revenue), owner, stage, phone and a link to the record. It is looked up by the requester's e-mail address (ticket by e-mail or web, or the address of their contact card) and kept 10 minutes; only those who see the ticket see it.
- **Synchronisation** of the companies into **organisations** (with their website's domain) and of the contacts into **contacts** (attached to their company), by hand (**Synchronise now**, three times at most in 10 minutes) or every night. A second synchronisation updates what it already created, without duplicates; each run is in the log.

| CRM | What you need |
|---|---|
| **HubSpot** | A **private app token** (HubSpot settings → Integrations → Private apps) with read access to contacts, companies and owners; the portal ID (optional) for the links |
| **Salesforce** | The instance address (`https://company.my.salesforce.com`) and a **connected app** with the *client credentials* flow (ID and secret), or an access token |

The token and secret are **encrypted** and never sent back to the browser; Datick only calls `api.hubapi.com` or the Salesforce instance given, and never writes to the CRM.

## Jira, GitHub and GitLab

**Settings → Jira, GitHub and CRM** (founders): from a ticket's view, **Development → Create an issue** (title and description taken from the ticket, editable) or **Link an issue** that exists (`#34`, `ABC-12`). The issue shows on the ticket with its state; when it is **closed** (or reopened), an internal note says so.

| Tool | What you need | Webhook (for the state) |
|---|---|---|
| **GitHub** | The repository (`owner/repo`) and a fine-grained token with *Issues: read and write* access | **Issues** event, type `application/json`, **secret** = the last part of the address shown (the signature is checked) |
| **GitLab** | The address (gitlab.com or yours, https), the project (`group/project` or its ID) and a token with the `api` scope | **Issues events**, **secret token** = the last part of the address shown |
| **Jira** | The address (`https://company.atlassian.net`), the account's e-mail, its **API token**, the project key and the issue type (`Task`) | « issue updated » events, at the address shown |

Tokens are encrypted and never sent back to the browser; **New secret** changes the webhook address. Creating or linking needs the **Reply** permission on a ticket one sees; each link is in the ticket's log.

The GitLab or Jira must have a public address. If it is on your local network, set `DEV_ALLOW_PRIVATE_HOSTS=true` in `.env` then run `docker compose up -d` again; avoid it if people you do not trust are founders of a space.

## Monitoring alerts

**Settings → Monitoring alerts** (founders and the **Settings** permission): each **source** has a secret address to paste as a webhook in the tool, a subject, a team, a priority (urgent by default) and the choice to **close the ticket when the alert ends**.

| Tool | Setting in the tool |
|---|---|
| **Prometheus Alertmanager** | A `receiver` with `webhook_configs: - url: <address>` and `send_resolved: true` |
| **Grafana** | **Webhook** contact point to the address (unified alerting) |
| **Uptime Kuma** | **Webhook** notification, `application/json` body |
| **Zabbix** | **Webhook** media sending `event_id`, `status` (`PROBLEM` / `RESOLVED`), `subject`, `message`, `host` |
| **Generic** | `POST` JSON `{ "key": "…", "status": "firing" | "resolved", "title": "…", "message": "…" }` (or a list) |

An alert that fires **opens a ticket** (« Supervision · *source* »), which follows the rules, the SLA and the notifications like the others; the same alert still firing adds at most one note an hour to the open ticket; its **end** adds a note and **closes** it (or leaves it open if the source says so); if it comes back later, a new ticket opens. Different alerts received at the same moment each open their own. **New address** replaces the secret address; a turned-off source receives nothing.

## Extensions

**Settings → Extensions and webhooks** (founders) installs an extension from its **manifest** (pasted, or its https address):

```json
{
  "name": "Inventory",
  "version": "1.0.0",
  "description": "The requester's devices",
  "panel": { "url": "https://extension.example.com/panel", "height": 240 },
  "permissions": ["read_tickets", "reply_tickets"],
  "webhook": { "url": "https://extension.example.com/events", "events": ["ticket_open", "ticket_close"] }
}
```

| | |
|---|---|
| **Panel** | Shown in the ticket view, in a **sandboxed frame** (`sandbox` without `allow-same-origin`: it reaches neither the session nor the page). When it loads, it receives by `postMessage` `{ type: "datick:context", ticket: { id, subject, status, priority, stage, requester } }` (no requester for a confidential ticket). It may send `{ type: "datick:resize", height }` and `{ type: "datick:insertReply", text }` (text added to the reply, if the person can reply) — nothing else |
| **Permissions** | Those of an [API v3 key](#public-api): `read_tickets`, `reply_tickets`, `update_tickets`, `create_tickets`, and reading or writing contacts, inventory, objects, articles (`read_…`, `write_…`), problems, changes, loans and contracts (`read_itsm`, `write_itsm`). The extension gets **its own key**, limited to these permissions, shown once at installation; turning the extension off suspends it, removing it erases it |
| **Webhook** | The events chosen among those of the [webhooks](#outgoing-webhooks), signed with **its own secret**: header `X-Datick-Signature-256` = `sha256=` + HMAC-SHA256 of the body; public https address only |

**Catalogue**: the owner of the instance chooses extensions in **Instance → Extensions**. They are then offered to every space, with what they ask for, and install in one click. A new version in the catalogue does not change the one a space already installed.

Only the addresses of the installed panels can be framed by the dashboard (content security policy). Each installation and removal is in the log.

## Backing up the configuration

**Settings → Backups**: JSON export of the configuration (settings, grades, tags, forms, panels, fields, FAQ and articles, templates and macros, rules, checklists, custom statuses, teams) and import on this server or another. Secrets are never exported.

Since v20.4, choosing a file first shows **what it would change**: each new or changed item, and each setting before and after. Nothing is written before **Import the configuration**. Required two-factor authentication, Discord channels and roles are not in this list.

Since v6, the export also holds the **SLA objectives** (without their escalation levels, which name people), the **service catalogue** and the **task templates**; organisations, fields and objectives named by rules are named by name. The import merges by name and deletes nothing. A macro that changes the status finds the status with the same name in the target space. A status's Discord category is only carried over if you tick the channels option. Teams come with their settings, subjects and tags, but without members: those are accounts of each space, and a team already there keeps its own.

### Test space

**Settings → Test space** (founders): a copy of your settings, to change them safely.

1. **Create the test space**: Datick copies the settings, without the tickets, contacts or team.
2. **Enter the test space**: change what you like, open tickets to see what your rules do. No message is sent: no e-mail, Discord message, SMS or push notification.
3. **Back to the real space to compare**: the page lists each change made in the test space. Tick the ones you keep, then **Apply to the real space**.

Good to know:

- A setting also changed in the real space since the copy is flagged and not ticked beforehand.
- Nothing is deleted in the real space. Something deleted in the test space has to be deleted by hand.
- A rule that names people (assign, notify) has to be copied over by hand, so that those people are not lost.
- Stay with each space: Discord channels and roles, webhooks, API keys, portal, IP addresses, two-factor authentication, calendars.
- AI help, when it is on, calls the AI provider just as in the real space.
- One test space per space. Replaced settings are kept in **Change history**.

## Coming from another ticket bot

**Settings → Import → Import from another bot** takes over the **still open** tickets of another bot (Ticket Tool, Tickets, Helper.gg…), without deleting anything:

1. pick the Discord category where the other bot keeps its tickets, then **Scan**;
2. for each channel, the dashboard finds the member who opened it (in the channel's permissions, or a mention in its topic); channels without an identifiable member are flagged;
3. tick the channels to take over and **Take over**: each one becomes a ticket of this bot.

Options: copy the last 100 messages of the channel into the ticket history (the member's messages and the staff's replies; those of bots are ignored), tell each member by DM — in their language — that they can now reply to the bot, and move the channels into the « Open » category. Then remove the old bot from your server: new tickets go through this one.

Old tickets **already closed** are not imported: none of these bots lets you export its data. Keep their transcripts where the other bot put them.

## Coming from another helpdesk tool

**Settings → Import → Import from another tool** (founders) takes an export from **Zendesk, Freshdesk, GLPI, osTicket, Zammad**, or any CSV / JSON with the usual columns:

1. export from the other tool (CSV, JSON, or one JSON object per line); split exports over 10 MB or 20,000 rows;
2. pick the tool it comes from (the page says where that tool keeps its export), then the file and what it holds: **tickets**, **contacts**, **organisations** or knowledge base **articles**;
3. **Check the columns**: each field shows the column it recognised and its first value; pick another one if it is wrong;
4. **See what would be imported**: the first twenty lines as they would be written, the number of additions, updates, lines already there and lines refused, with their number and the reason. Nothing is written before that;
5. **Import**.

**Previous imports** (v20.4) keeps each import: when, by whom, how many lines were added, updated or refused. Only the counts, the numbers of the refused lines and the reason are kept, never what the file contains.

Columns are recognised by name, in English or French, ignoring case and accents (`subject`, `Titre`, `requester.email`, `Demandeur`, `Status`…). The requester is matched by **e-mail address**: they find their tickets in the member space as for an e-mail ticket. Solved or closed statuses (including GLPI and Freshdesk codes) give closed tickets, the others open ones; priority, dates and organisation are kept, the organisation created if needed. When the export holds the conversation (`comments`, `conversations`, `articles`), public messages become the ticket history and private notes internal notes. Articles arrive **as drafts**, without HTML, to review before publishing. Each imported row is remembered by its original identifier (`ID`, `Contact ID`, `Company ID`…, or, without an identifier column, by its content): importing the same export again creates no duplicate. Tick **Update what is already imported** to take a more recent export: contacts' names and organisations, organisations' domains, articles' text (the old one stays in the previous versions) and, for a ticket, only its status and priority (its conversation stays the one imported the first time). Each import is written to the audit log.
