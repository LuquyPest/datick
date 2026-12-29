# Automations

Every scheduled job goes through **BullMQ** (Redis): each one runs only once, and the schedule survives restarts.

| Automation | What it does |
|---|---|
| **Member inactivity** | Warning, then closing if the member stops answering |
| **Staff inactivity** | Warning, then closing if the staff does not answer |
| **Staff reminder** | DM to the person in charge of a ticket without an answer for N hours (at most once a day) |
| **Escalation** | Alert in a channel, then closing, for urgent tickets without an answer for too long |
| **Time limit per status (SLA)** | Time left shown, ticket « Overdue » beyond it |
| **Scheduled messages** | Sent at a precise date and time ([details](./tickets#scheduled-messages)) |
| **Unanswered questions** | Opens without a subject the ticket of a member who did not answer the subject question |
| **Planned absences** | Holiday mode at the start of the absence, removed at the end |
| **Personal reminders** | Notification, push and DM when due |
| **Weekly report** | Every Monday at 9 am, statistics and ranking in a channel |
| **Monthly report** | On the 1st of the month at 9 am, a PDF of the past month in a channel |
| **Server health** | Every 15 minutes: bot permissions, configured channels and roles; a new problem is reported by DM to the founders |
| **Discord watch** | Alerts the owner if the bot stays disconnected from Discord, then on reconnection |
| **Error alert** | Warns the owner beyond an error threshold |
| **Retention** | Every night, purges old logs and, if `TRANSCRIPT_RETENTION_DAYS` is set, transcripts |
| **Backup** | Every night at 3 am, an encrypted backup of every database ([details](./backups)) |
| **Public statistics** | Every hour, updates the support statistics message in the chosen channel ([details](#public-statistics)) |
| **Backup monitoring** | Every hour: a backup, check or off-site copy that failed or is late → DM to the owner |
| **New versions** | Every day: DM to the owner when a new version is published ([details](./updates)) |

## Overview

**Settings → Automations** (founders) gathers everything the space does on its own, sorted by when it happens: when a ticket opens, while it is handled, as time passes, after closing, on a schedule. It lists the rules, SLA escalations, reminders, automatic closing, the survey, retention, recurring tickets, monitoring alerts and scheduled reports. Each line gives its last run and the tickets touched in 7 days (« Not counted » when Datick does not keep that figure), and leads to its settings. Failing rules and drafts to publish come first.

## Automatic rules

**Settings → Automations → Rules** (founders, or a grade's **Manage automatic rules** permission): *when* something happens to a ticket, *if* its conditions are met, *then* the rule acts.

| | |
|---|---|
| **When** | A ticket is opened · the requester writes · the staff replies · the status changes · the priority changes · **a tag is added** or **removed** · **someone is assigned** or **no longer assigned** · **an SLA deadline is close** (one or more) · **time passes** or **call of the incoming webhook** (alone, see below) |
| **If** (all, or at least one) | Channel (Discord, e-mail, web) · receiving address · type · subject (a category covers its sub-categories) · words in the message · requester (address, domain `@client.com`, name) · priority · status · tag · hours (support open or closed) · requester's language · requester's organisation (an organisation covers its sub-organisations) · **custom field** (its value among the given ones, letter case ignored) · **assigned person** · **tag added or removed** (the one of the event) · **SLA objective getting close** (first response, resolution, next response); each condition can be reversed (« is not »); conditions can be put in **groups** (« all » or « at least one »), up to two levels of groups |
| **Then** | Priority · urgency and impact · type · subject · team · assign to someone · add or remove a tag · status · restrict to a grade · watchers · notify staff members · automatic reply to the requester · internal note · task template · **SLA objective** (kept by the ticket instead of the automatic choice) · **e-mail to a [third party](./tickets#writing-to-a-third-party)** (`{id}` and `{subject}` are replaced; the requester does not see it; never on a confidential ticket) · **ask for an approval** from someone of the staff · webhook · close · **wait** and **in parallel** (below) |
| **Otherwise** | The same actions, when the conditions are **not** met (a rule with « Otherwise » has at least one condition) |

The list shows each rule as a sentence (« When… If… Then… »), its state, its last run, its runs and its **failures**. Each rule has its own page: the diagram on the left, a single card opened on the right with the **trial** below it, and the **versions**. Click a card (*When*, *If*, a step, *Limits*) to set it; « To complete » marks a step that lacks something. The address keeps the card that is open.

**Start from a template**: **Settings → Automations → Templates** offers nine starts, sorted by purpose (sort and assign, forget nothing, chain several steps). The rule opens already written; open the « To complete » cards, try it, then save. Nothing is created before that.

**Draft**: **Save the draft** keeps your work without applying anything. On an active rule, the published version goes on; **Publish** replaces it, **Discard the draft** goes back to it. A new rule does nothing before **Turn on**.

Rules run **in the order** of the list (arrows); **« stop after this rule »** prevents the next ones. Each rule applied is noted in the **ticket's journal** (« rule *VIP customers* applied: priority urgent, tag VIP »). **Try** shows, on an existing ticket, which conditions (and which groups) are met, and marks on the diagram the steps that would run (« Then » or « Otherwise »), without changing anything. **Simulate on the last 50 tickets** counts, without changing anything, how many would take « Then », « Otherwise » or nothing (without a message or an event: the conditions on the words of the message, the event's tag or the SLA objective are not met in the simulation).

Example of groups: « If **urgent priority** and (**VIP tag** or **Acme organisation**): assign to Lea; **otherwise**: team L1 ».

### Waiting, and going on in parallel

Steps are **cards**: drag a card by its handle to change the order, or to move it from « Then » to « Otherwise » or into a branch. Without a mouse: **Move up**, **Move down** and **Move to**, in the settings of the step.

- **Wait**: a delay (in business or full hours), the **requester's reply**, the **end of the tasks**, the **approval** or the **third party's reply**. Except for a delay, an « at most » duration says when to stop waiting, then whether the rule **goes on** or **stops**.
- **In parallel**: 2 to 5 branches that each go on by themselves. **What follows starts when all of them are done.** A parallel block does not contain another one.

![A rule as a diagram: two branches in parallel, a wait, then a reply; on the right, the open step and the trial](/images/regles-blocs.png)

The rule waits for what it asked for itself: the tasks of its template, its approval, the answer to its e-mail. When it asked for nothing, it waits for those of the ticket. An approval refused or cancelled **stops** the rule; an approval never asked for is never taken as granted.

Example, when an employee arrives: in parallel, *Equipment* (ask for an approval, wait for the approval) and *Access* (task template, wait for the end of the tasks); then the automatic reply « Everything is ready ».

The **Tasks and time** tab of the ticket shows where each rule stands, and **Stop** ends it (permission to reply). A wait is checked every minute. Good to know:

- only one at a time per rule and ticket;
- changing the rule does not change what is already going on; turning it off, deleting it or closing the ticket stops it;
- 20 actions at most per list, branches included.

### Versions and limits

Each save of a rule keeps a **version** (the last 20): **Versions** lists them with the date and the author, **Restore** goes back to one of them (in the journal; the restored version goes through today's checks again, a tag or a team deleted since makes it refused).

**At most N times per ticket** limits how many times a rule acts on the same ticket (empty: no limit). Whatever happens, a rule does not act more than **20 times in one hour** on the same ticket (protection against loops, for example between two tools calling each other). The list shows how many times each rule acted and the last time; its page, on how many tickets. A **failure** is an action that could not be done (deleted team, refused e-mail…): the page says which one and on which ticket; the count starts again at zero at the next save.

### The journal

**Settings → Automations → Journal** (founders) lists each run: the automation, the ticket, the steps done and the result. It starts when version 18.3 is installed.

| Result | What it means |
|---|---|
| **Done** | The steps are done |
| **Skipped** | The rule did nothing, with the reason: the conditions not met, the limit per ticket, the loop protection, a rule already in progress, nothing to change |
| **In progress** | The rule waits for what comes next |
| **Stopped** | The rule stopped on the way, with the reason |
| **Failed** | A step could not be done; **Fix the step** opens it |

Filter by automation, result and period, and export to CSV. The journal keeps the type of the steps, never the text of messages nor addresses. It keeps 30 days, and 7 days for what was skipped. Rules, simple rules by subject, SLA escalations, the closing of resolved tickets, the requester's inactivity, the staff reminder, recurring tickets, monitoring alerts and scheduled reports are listed; the survey and the retention are not.

### An SLA deadline is close

The rule plays when an objective (first response, resolution, next response) enters the **last quarter** of its time, once per deadline; the **SLA objective getting close** condition chooses which ones. For a precise delay (« 1 h before »), use **time passes** with an SLA deadline instead.

### Incoming webhook

A **Call of the incoming webhook** rule gets its own secret address once saved (copy it; **New address** creates another one and the old one stops working). An outside tool (monitoring, CI, form) calls it with `POST` and a JSON body:

```json
{ "ticket": 123, "message": "optional text" }
```

The rule then applies to this ticket if it is open (404 if the ticket or the address is unknown, 409 if it is closed or the rule is turned off); the message is used by the **Words in the message** conditions. The answer says which branch played and what was done. 120 calls per minute at most per space.

### When time passes

A rule can act **some time after** a moment of the ticket: its opening, its last status change, the requester's last message, the staff's last reply, the last activity; or **before / after an SLA deadline** (first response, resolution, next response). The delay counts in **business hours** of the ticket's calendar (its team's, else the space's) or in full hours.

Examples: « 48 business hours after the staff's last reply, if the status is *Waiting*: automatic reply *Could you try it?* »; « 1 h before the resolution deadline: notify the lead ». The check runs every 5 minutes. A rule plays **only once** per ticket and per moment: a new reply or a new status starts the count again. A paused SLA deadline (waiting for the requester) or one already met triggers nothing.

Since v6, **inactivity** and the **escalation** of urgent tickets are rules too, created at the update with the space's delays and text (in the staff language), with the same effect:

| Rule | When | If | Then |
|---|---|---|---|
| **Inactivity: warning** | 48 h after the **last message** (a ticket without any message is never concerned) | not resolved | automatic reply « inactive for 48 h, closed in 14 h » |
| **Inactivity: closing** | 62 h after the last message | not resolved | close |
| **Escalation: alert** | 24 h after the last activity | urgent priority, **assigned**, not resolved | **message in a Discord channel** (the escalation alert channel, else the log channel) |
| **Escalation: closing** | 72 h after the last activity | urgent priority, assigned, not resolved | automatic reply, then close |

Change their delays, texts, conditions, or turn them off like any rule; a ticket already warned or alerted before the update is not warned again. The channel message accepts `{id}`, `{subject}`, `{requester}` and `{assignee}` (a confidential ticket shows neither requester nor subject there). The **Assigned** and **Resolved** conditions (yes / no) and the **last message** starting point also serve your own rules.

Guards: a change made by a rule does not start the rules again (no loop); 50 actions at most per event; 20 runs at most per hour of a rule on a ticket; restricting to a grade also needs the **Manage grades** permission; a rule never lifts a confidential ticket, never changes its team and only notifies staff who can see it.

The former **rules by subject and by keywords** (**Settings → Subjects and priorities**) are now rules of this engine, with the same effect; their simple form stays, and they run before these at the opening. Rules are part of the [configuration export](./integrations#backing-up-the-configuration) (tags, teams, grades and statuses by name; groups, « Otherwise » and limit included; the people chosen are not exported, nor the address of an incoming webhook).

## Recurring tickets

**Settings → Catalogue and forms → Recurring tickets** (founders): tickets opened on their own on a schedule, such as « backup check, every Monday at 9:00 ».

| | |
|---|---|
| **When** | Every day, working days (Monday to Friday), every week (one day), every month (the 1st to the 28th); at a time, in a time zone (daylight saving included) |
| **What** | The ticket's first message, a subject; a **catalogue service** (its template: type, priority, team) or its own type, priority and team |
| **Wait for the previous one** | By default, nothing new opens while the previous ticket of the same recurrence is still open |

The check runs every minute; each due time opens one ticket only. These tickets come from « Recurring ticket · *name* »: nobody is messaged, they follow the rules, the SLA and the notifications like the others, and each opening is in the journal. **Open now** creates one to try it, without moving the next due time. The page of a recurrence shows its **next five openings** before it is even saved.

## Notifications

**Settings → Notifications** (founders): who is told of what, and how. Each notification ties an **event**, **recipients** and **channels**:

| | |
|---|---|
| **Events** | New ticket · requester's message · staff reply · internal note · assignment · status change · closing · SLA objective breached |
| **Recipients** | The assigned person (for an assignment) · the assigned people · the watchers · the ticket's team · the founders · fixed e-mail addresses (an on-call address, a list) |
| **Channels** | Dashboard and browser (live notification and push) · Discord DM · e-mail (the account's verified address, through the instance e-mail) · **SMS** (the person's confirmed number, see below) |

The page shows one event at a time: its line says who is told and how, and ready-made ones are added in one click. The changes are in the history under the page, where an earlier list can be put back.

By default it is what was sent before: watchers are told of messages, notes and closings in the dashboard; the assigned person in the dashboard and by Discord DM. Nobody is told of a ticket they cannot see, nor of their own action; a confidential ticket gives only its number outside the space. « SLA objective breached » goes out once per ticket and objective.

Everyone sets in **Profile → Notifications** (or **Notifications → Settings**) what reaches them, channel by channel, except the notifications **imposed** by the space.

**How it really arrives**: open an event under **What notifies me**. Each way (dashboard, browser, Discord DM, e-mail, SMS) says whether it arrives and, if not, why: you turned it off, the space does not plan it, your address or number is not confirmed, your browser is not turned on, the instance does not have it, or your quiet hours hold it back. A link leads to what repairs it. **Send me a test** goes to you alone, through the ticked ways and on the same conditions as a real notification (ten trials per ten minutes; SMS is not ticked beforehand).

**By SMS**: the owner of the instance sets the gateway in **Instance → Health → SMS** — **Twilio** (Account SID, token, sending number), **OVHcloud** (application keys, SMS account) or an **HTTP gateway** receiving `POST { "to": "+33…", "text": "…" }` as JSON (https, public address); a test SMS checks the setting. Each person then gives their number in international format in **Profile → Notifications → Browser and phone** and confirms it with the code received (10 minutes, 5 tries): only a confirmed number gets SMS. The SMS says the event and the ticket number, never the content of a confidential ticket. A space sends at most 200 SMS a day (adjustable). SMS are billed by the provider.

### The notification centre

What reaches you in the dashboard (mentions, assignments, approvals, reminders, low ratings, followed tickets, rules, tasks, contracts, knowledge base) is **kept 90 days**, read or unread, and is still there after a reload or on another device. The **bell** groups the notifications of one ticket (`+2`), marks them read when you open the ticket from the bell, and offers **Mark all as read** and **See all**. The **Notifications** page gives the history: filter by type, unread only, grouping by ticket, mark as read or unread, clear the read ones. What you read in one tab is read in the others. A notification about a ticket you can no longer see shows only its number.

In **Notifications → Settings** (the same as **Profile → Notifications**), section **Do not disturb and digest**:

- **Do not disturb**: for 1 hour, 4 hours, until tomorrow 8 am or until a date (30 days at most), and **quiet hours** every day (for example 22:00 to 07:00, in your time zone). Meanwhile nothing interrupts you: no pop-up, no browser notification, no Discord DM (requested approvals, reminders and low ratings included), no SMS. Everything stays in the centre, marked with a moon; e-mails follow what you set in your profile.
- **E-mail digest**: every day or every Monday, at the chosen hour, what is still unread, to your account's verified address and in your language. Nothing is sent when everything is read.

### Messages sent

![A message sent: its texts on the left, what the person receives on the right](/images/message-envoye.png)

**Settings → Messages sent** brings together everything Datick writes by itself, to requesters and to the team: when the message leaves, by which way, to whom, what it says today, and whether it is customised. A message that does not leave says why (option off, way not connected). What needs correcting is at the top of the page.

The sheet of a message:

- **Texts**: one per language (6) or, for the welcome and the closing, the same for everybody. The welcome can also have a text for some subjects.
- **Variables**: click « Ticket number » or « Name of the space » to add it where the cursor is. An unknown variable, or a link taken out, is reported before saving.
- **Preview**: what the text gives on Discord, by e-mail and on messaging apps, with sample values.
- **Send me a test**: the text on the screen, even unsaved, on your Discord or to your confirmed address. Nobody else receives it. 10 tests per 10 minutes.
- **Templates**, **Back to the original text** and **Previous versions** (the last 50).

Which text leaves? The first that exists: the one of the subject, the single text, the one in the requester's language, the one of Datick. If somebody changes the same text while you write, nothing is overwritten: the page shows both.

Account e-mails (invitation, password…) and notices to the team can be read here, but their text cannot be changed. The answers written in a rule or a calendar are listed too and open on their own sheet.

## Public statistics

**Settings → Channels and categories → Public statistics**: pick a channel, and the bot posts there a message updated every hour, with the figures of the last 30 days:

- tickets resolved;
- first response (median), and the share of tickets that got it within the time you set (2 h by default);
- resolution time (median);
- average satisfaction and number of ratings.

The message only holds figures, never a name or a ticket subject, and follows the bot's language on the server. The same message is edited each time; **Publish now** updates it at once. A line without data (no rating yet, for example) is not shown.

## Public status page

**Incidents → Status page** (founders and the **Settings** permission) publishes a page at `/statut/<space ID>`, readable without an account and without JavaScript:

- the **components** (« Website », « E-mail »…) and their state — operational, degraded, partial outage, major outage, maintenance —, with a group and a description if you wish;
- their **availability over 90 days**, day by day (a partial or major outage counts as unavailable);
- the **published incidents**: ticking **Publish on the status page** on an incident only shows its title, its message, its state, the affected components, the published updates and, once resolved, the resolution message; the other incidents stay internal;
- an **e-mail subscription**: the person confirms through a link (valid 7 days), then gets an e-mail when a published incident starts, at each published update and when it is resolved, with a link to unsubscribe and another to **choose the services followed**. Without a choice, they get everything. The [instance e-mail](./instance) is needed.

The page shows in the **browser's language** (French, English, Spanish, German, Italian, Portuguese); links at the bottom change it, and the subscription e-mails follow the language chosen. The title and the incidents stay as you wrote them.

The same data exists in JSON: `/api/public/status/<space ID>`. No ticket, requester or note appears there.

The screen first shows **what is waiting for an action** (refused sendings, maintenance about to end, a forgotten state…), then five parts, one open at a time: **Services**, **Maintenance**, **Title and preview**, **Subscribers and sendings**, **History**. The preview shows the real page, even while it is off.

### The state of a service

Choose it in **Services**. Tick **Tell the subscribers by e-mail** if you want to say so: the e-mail and the number of people show before it is sent. Without this box, nobody is told.

A **published incident** can also give a state to the services it affects: when it opens (“Degraded” is proposed), in an update or in its **Announcement** tab. When it is resolved, going back to “Operational” is proposed. The page always shows **the worst**: the state set by hand, the one of the published incidents still open, or “Maintenance” during a window. Resolving one incident therefore changes nothing to what another still holds.

**Availability over 90 days**: a partial or major outage counts as down; “Degraded” and “Maintenance” count as available.

### Announcing maintenance

**Maintenance → Plan maintenance**: a title, a window, the services affected, a text and a reminder (from 1 hour to 7 days before). **See the preview** shows the e-mail, the number of subscribers and the page; **Announce the maintenance** publishes it. A **draft** never gets out.

![The status page: what is to do, then the maintenance in progress and planned](/images/statut-maintenances.png)

- It **starts and ends by itself**, once only, even if Datick restarts. Its services turn to “Maintenance”, then come back.
- While it runs, you can **extend** it, **finish** it early or **cancel** it, with a word for the public.
- Maintenance can be linked to a **change** (from its page: **Announce maintenance**). This link stays internal. If the window of the change moves, the screen tells you: announced maintenance does not move by itself.

A sending refused for a moment is tried again for about 1 h 20. **Subscribers and sendings** says where each one stands and lets you send today's failed ones again.

## Announcing a known problem

**Incidents** (`manage_settings`): for a known outage, an incident has a title, a message and possibly subjects. While it is open, each new ticket concerned gets this message by DM right after the welcome, and a banner reminds the staff. When it is resolved, the members affected can be told. An incident can start from a [template](./tickets#services-together), with the words between brackets to complete, and a **lead** named as soon as it opens.

**The preview.** Opening an incident, sending an update or resolving it always goes through a preview: the exact text members will read, what the status page will show, the e-mail to the subscribers, and how many people will receive it. Nothing is sent before the second button; **Change the text** goes back without losing anything.

The page shows the incidents **in progress** first, with their state, their lead and their last update, then the **resolved** ones as a list (search, sorting, review to write or published). The page of an incident also opens from an affected ticket, for the whole team.

### Following a major incident

While it is open, an incident has a **state**: **investigating**, **cause identified**, **fix being monitored**, then resolved. Its **scope** can combine subjects, **affected organisations** (their sub-organisations included) and catalogue **services**: each chosen criterion narrows the announced tickets, and a ticket must match all of them. The chosen status page **components** are shown with the published incident (« Affected services »).

**Roles**: on its page, who is the **lead**, who handles the **technical** side, the **communication** and the **note-taking**. The person named is told. The roles no longer change once the incident is resolved.

The page of an incident has four tabs, **Updates**, **Tickets affected**, **Announcement** (the message to members and the scope) and **Activity**, and a fifth, **Review**, once resolved:

- **Send an update**, at the top of the page: a text (**Ctrl + Enter** opens the preview), the state that goes with it, and where to send it. **Reply on the open linked tickets** adds a reply to each and sends it to its requesters on their channel (Discord, e-mail, web space), once per person even if they have several tickets. **Publish on the status page** (published incident only) shows it there and tells its subscribers by e-mail.
- **Tickets affected**: those announced when they opened, those linked by hand (searched by number, subject or person, or **Link to an incident in progress** from the ticket view), and **Link the open tickets concerned**, which links the open tickets of the scope at once (500 at most; refused without a scope, which would touch every ticket). A ticket is removed from the incident without being changed.
- **Timeline**, latest first: opening, state changes, roles, edits, tickets linked and removed, actions decided and done afterwards, each update with the number of tickets, requesters and subscribers told, and the resolution, with who did it. **Essentials only** hides the details.

When it is resolved, each open linked ticket notes it in its history. The ticket view shows, under **Incidents**, the incident, its state and its last update; the link opens its page. Sending, linking and removing need the **Settings** permission and are in the log.

### Looking back on a resolved incident

**Incidents → Resolved**, an incident, then **Review → Write the review** (**Settings** permission): what happened, who was affected, the cause, what went well and what was missing. The duration, the time before the first update and before the cause, the tickets and the requesters affected are computed from the timeline. The review can be linked to a [problem](./tickets#problems).

![The review of an incident: figures, cause and actions to follow](/images/revue-incident.png)

- As a **draft**, only the people who can write it see it. **Published**, the whole team reads it; it takes at least the summary and the cause.
- **So that it does not happen again**: actions, each with a person and a due date. That person is told the day before, then every week as long as the action is late.
