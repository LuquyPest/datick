# Tickets

## Member side

1. The member sends a **direct message** to the bot. If they already have open tickets, the bot asks which one the message is for, or whether to open a new one (beyond 24 tickets, “See more” shows the others). The answer names the ticket that received the message.
2. If they are on several servers using the bot, they pick the server.
3. If the **automatic FAQ** recognises their question, the bot offers up to three answers; « Open a ticket anyway » stays possible.
4. The bot asks for the **subject** (buttons, or free text), then the **custom fields** and the **form**, if any. Without an answer within 10 minutes, the ticket opens without a subject. These conversations are kept in Redis: a restart loses nothing.
5. The ticket is created: a private channel (or thread), named after the subject. The member's next messages are relayed there.
6. Staff replies arrive by DM, with the server and the ticket number as a header, and the buttons **Close my ticket**, **Reply** (which writes to that very ticket, without the menu) and **My tickets** ([the list and the record](./commands#for-members)).
7. When it closes: a 1 to 5 star **rating**, an optional comment, and a **Reopen my ticket** button for a few days (7 by default). A low rating alerts the founders and chief support, and waits in [Satisfaction](#satisfaction-survey) until someone handles it.

The member can also open a ticket from a button **panel** posted in a channel, or from the web [member space](./member-space). A member blacklisted on a server cannot open a ticket there.

::: info Confidential request
When picking the subject, the member can ask for a **confidential** ticket (reporting a staff member, harassment…). Only the **founders** see it, everywhere: list, ticket view, search, statistics, notifications, Discord channel closed to the staff before the first message. Each view is written to the log.
:::

**Language**: the bot's messages follow the server setting (**Settings → Name, language and messages → Bot language**) — English, French, Spanish, German, Italian, Portuguese, or **automatic**: the member's Discord language if it is one of these, English otherwise. Custom texts (welcome, closing, FAQ) and staff replies stay as written.

### Categories and sub-categories

Subjects are arranged in **categories** and **sub-categories** (**Settings → Subjects and priorities → Ticket subjects**): « Billing », then « Billing › Refund », « Billing › Plan change »… Two levels, up to 60 subjects; the subjects already there are categories. On Discord, the member picks the category, then the sub-category (or « other request » in the category); the member space and the widget list them with their path.

A sub-category **inherits** what is set on its category: subject rules, custom fields, intake form, procedures, suggested templates, incidents, team. What is set on the sub-category applies to it only. Each subject can have a **deadline**: it replaces that of each status that has one (a status without a deadline stays without), the sub-category taking its category's when it has none of its own.

## Staff side

- **Reply** from the ticket view in the dashboard (with a file up to 8 MB, or a pasted screenshot), with `/reply`, or anonymously with `/areply` (shown as « Support »). A message typed directly in the Discord channel stays an internal note, never sent to the member.
- **Contact a member** yourself: **New ticket** button on the Tickets page, `/contact`, or right-click a message → *Apps* → *Create a ticket*.
- **Ticket format**: one channel per ticket, with overflow categories beyond 50 channels and private threads beyond 500; or channels only; or private threads only; or **no channel**: tickets live only in the dashboard (the staff replies there, members carry on by DM or in the member space, the transcript comes from the history) — handy for a small server or a staff that only works on the web.
- **Temporary voice channel** (**Voice** button or `/vocal`), reserved to the member and the staff who can see the ticket, deleted when it closes.
- **Close** from the channel or the dashboard: the transcript is generated automatically.
- **Transcripts** (menu, with `view_transcripts`): the conversations kept, to search, sort, filter by author, period or ticket, and export as CSV.

### All my spaces

**All my spaces** (Support menu) gathers the **open tickets of every space** where you are staff, urgent ones first, 50 per space, with « Only those assigned to me ». Each space is read with **the rights you have there**: its grades, confidential tickets, roles by tag, its IP allowlist and its mandatory two-factor authentication; a space you cannot open is listed with the reason. A click opens the ticket in its space.

## The ticket view

![The ticket view: conversation, reply, information on the right](/images/ticket.png)

- **At the top**: the breadcrumb (« Tickets › #12 »), the state, priority, type, time left, and the actions: **Reply**, **Add a note**, **Close the ticket** (or **Reopen**), pin, follow, requester history, voice channel, PDF.
- **The title**, then who opened the ticket, when and through which channel (Discord, e-mail or web).
- **Three tabs**: *Conversation* (each message in its own card: by default the requester on a tinted background, staff replies on a plain one, internal notes in orange; see [message colours](#message-colours)), *Tasks and time* (time spent, checklists, tasks, cost, approvals) and *Links* (linked tickets, problems, major incidents, changes, assets, Jira, GitHub or GitLab issues). The open tab is in the address (`?onglet=liens`): a link leads straight to the right tab.
- **On the right**, a summary always on top (state, status, SLA time, requester, assignees, opening date), then five groups that fold: *State* (status, SLA objectives, resolution, snoozing, satisfaction), *Requester* (information, contact card, organisation, participants, copies, CRM), *Properties* (priority, team, assignment, tags, fields, skills, visibility), *Help* (AI summary, suggested articles, similar tickets, extensions) and *More actions* (reminders, merging, splitting, secrets, signature, spam, trash, transcript). A folded group stays folded on that browser; an empty group is not shown.

The view fits the screen: only the conversation scrolls, the reply box stays visible. On a phone, the reply box is folded into a **Reply** / **Internal note** bar to leave the room to the conversation; **Collapse** folds it while it is empty (on every screen).

| | |
|---|---|
| **Real time** | New messages without reloading; colleagues looking at the ticket or typing a reply shown live; confirmation if someone replied while you were typing, checked by the server too (even when a live update was missed); **no overwriting**: if a colleague (or a rule) changed the priority, status, team, type or title while you were looking, your change is refused, the page updates and says who changed it |
| **Replies** | *Reply* or *Internal note* mode, anonymous or signed, preview of the Discord rendering, drafts kept when you change page and found again on your other devices (removed when sent, forgotten after 30 days), **tabs** of the open tickets above the ticket view (12 at most, followed from one device to another), edit or withdraw a reply already sent; screenshot, screen video or voice message recorded from the browser and attached to the reply |
| **Templates and macros** | Ready replies with variables (`{{username}}`, `{{ticket_id}}`, custom fields…), suggested by subject; for you, for the server's staff, or — owner of the instance — for **all your servers** at once; a macro also applies actions (assign yourself, priority, tag, status, close) ; a template can be **kept for one organisation** (« Only for tickets of … » box when saving): it comes first on its tickets and does not show on those of other organisations |
| **Organisation** | Assignment to several people, priority, status, tags, title (the Discord channel follows), participants, linked tickets, merging two tickets of the same member, [splitting](#splitting-a-ticket) a ticket in two |
| **Follow-up** | Follow a ticket without being in charge, personal reminders (« Remind me »), `@name`, `@grade` or `@team` mentions in notes ([mentions](#mentions)), pinned notes |
| **Help** | Similar tickets already solved with their answer, per-subject checklists, the requester's [contact card](#contacts) (labels, history, staff thread) |
| **Requester context** | In the *Requester* group, on the right: their contact and **recent tickets** (subject, status, date), whichever channel they wrote from. A click shows the last messages in place; **Open side by side** keeps both tickets. Only the tickets you are allowed to see are there |
| **Suggested articles** | The knowledge base articles whose words match the subject and first message (a word search; also [by meaning](./ai-help#search-by-meaning) if a founder has allowed it); **Insert** puts the link (public article) or the text in the reply |
| **Time** | Per-ticket timer and time added by hand, per-status time limit (SLA) with time left and an « Overdue » alert |

### Several tickets at once

![Two tickets side by side, with the tab bar above](/images/tickets-cote-a-cote.png)

The **tab bar** above the ticket is always shown, even with a single ticket. Its **+** searches for a ticket (number, subject or requester) and opens it.

To work on **two, three or four tickets side by side**, drag a tab onto the ticket (the drop area shows up), or use **Open side by side** (when hovering a tab, or in the search of the +). With four windows, a ticket dropped on one of them replaces it. Each window has **Show alone** and **Close the window**; closing a tab also closes its window. The layout is in the address (`/tickets/12?avec=8,15`): a link or a bookmark gives it back. Keyboard shortcuts (`r`, `n`…) act on the window you are in. On a small screen, only the first window is shown.

**Tabs** tell the state of their ticket: a red dot when the SLA is exceeded, orange when it soon will be, pink when the ticket is urgent; a **New** badge when a message came since your last visit. On hover (or when the tab has the keyboard focus), a **preview** shows the state, priority, requester and last message; for a confidential ticket, the text of the message is not shown. Escape closes the preview. All this updates every minute.

**Layouts** (grid icon on the right of the bar) keep a set of windows under a name, for example « Morning: #12, #8 », and open it again in one click. 10 at most; they follow your account from one device to another.

### Handling tickets one after the other

In the **ticket list** (any view, with its filters and its sort) and in **My queue**, **Handle one by one** opens the first ticket, then moves on to the next ones of that same list, 200 at most.

- A bar above the ticket says where the list comes from and how far you are (“3 of 12”), with **Previous**, **Skip** and **Leave**.
- Once the reply is sent or the ticket closed, the next one opens by itself. Untick **Next automatically** to stay on the ticket: **Next** then replaces **Skip**. An internal note does not move on.
- A ticket a **colleague already has open** is skipped, and the bar says which one and by whom.
- Opening another ticket or page **pauses** it; **Resume at ticket** goes back. It is kept if you reload the page, in this browser tab only.
- At the end, the number of tickets handled and skipped is shown: you can **go through the skipped ones** or **go back to the list**, with the same view.

### Replying faster

- In the conversation, a line marks each **new day** (« Today », « Yesterday »…) and a **New messages** line sits above the messages that came since your last visit (not your own).
- **Next ticket** (at the top of the ticket, or the `.` key; `,` for the previous one) opens the next open ticket of the list; while [working through a list](#handling-tickets-one-after-the-other), both keys follow that list.
- **Send and close**, next to **Send**, sends the reply, then closes the ticket. The reply box grows with the text; **Ctrl+Enter** sends.
- **Undo sending**: the reply waits **5 seconds** before leaving; **Undo sending** puts it back in the box, **Send now** does not wait. The time is chosen in **Profile → Display** (none, 5, 10, 20 or 30 seconds). Leaving the ticket sends it at once; internal notes leave without waiting.
- **Density** (My profile → Display → Ticket view density): *Compact* reduces the room around messages and properties, handy with several tickets side by side.
- **What is expected** shows under the title: the requester is waiting for your reply, or you are waiting for theirs. If nobody took the ticket, **Take** is right next to it.
- **Later**, next to **Send**, keeps the written reply for a day and a time. The messages planned on the ticket stay in sight above the reply box, where they can be edited or cancelled.
- The **History** tab tells what happened, day by day: who, when, and the value before and after. Four filters: conversation, changes, people, automations. A reserved field, or a ticket you cannot see, is not named there.

### Reply templates and macros

**Content → Reply templates** (**Reply** permission) gathers the ready-made replies. A **macro** is a template that also moves the ticket forward: status, priority, tag, assignment, closing.

- **Start from an example**: taking charge, asking for details, reminder, solution, closing. Nothing is created before you save.
- **Trial on a ticket**, on the right: the text as the requester will receive it, variables filled in, and for each action whether it will be done, is already so, or why it is refused. The trial sends and changes nothing.
- **For whom**: you alone, the whole staff, or all spaces (owner of the instance). Only the person who wrote a template, or a founder, changes it; the others can **duplicate** it.
- On the ticket, **Templates** inserts the text. For a macro, a box says what its actions will do on sending; its cross sends the text alone.

### Message colours

In **My profile → Display → Message colours**, everyone picks the colour of the requester's messages, staff replies and internal notes. The space can **enforce** its own for the whole team (**Settings → General → Message colours**): they then replace everyone's.

### Mentions

In an **internal note**, `@name` (or `<@Discord ID>`) notifies a staff member, `@Grade name` every holder of that grade, and `@Team name` every member of that team (Team page → Teams). Grade and team names are written with their spaces, ignoring case; typing `@` then the first letters, the note area suggests people, grades and teams. When a grade name starts a team name (« Support » and « Support N2 »), the longest name wins. Only the people who **see the ticket** are notified, each once even if targeted several times (direct mention, then grade, then team): a dashboard notification, a browser notification and a Discord DM (can be turned off in the profile), in each person's language when the bot language is « automatic ». An address like `contact@support.com` is not a mention.

### Several people on one ticket

Two staff members can work on a ticket at the same time without overwriting each other:

- **Priority, status, team, type, title**: if someone else changed it since the ticket was displayed, the change is refused with that person's name, and the ticket view refreshes. Two different fields changed at the same moment are both kept.
- **Tags, skills, visibility, escalation**: same rule. If the list of tags changed since it was displayed, your addition or removal is refused and the ticket shows the current list; two escalations at the same moment climb one level only. An API call that does not give the expected value (`expected`) behaves as before.
- **Custom fields**: if one of the fields you save changed in the meantime, its current value is shown and you choose whether to replace it.
- **Reply**: if the requester or a colleague wrote while you were typing, the view shows their message and asks "Send anyway?". Two replies sent in the same second to the same message do not both go out: the second one gets that question.
- **Close, reopen, merge**: only one action counts when two people do it at the same moment (one transcript, one message to the requester, one survey, one closing in the statistics). Two crossed merges (#1 into #2 while #2 goes into #1) never close both tickets.
- **Approvals**: an answer and a cancellation at the same moment, only one of them; a reminder counted once.

### Writing to a third party

The **Third parties** tab of a ticket is for writing by e-mail to somebody outside the request: a supplier, a carrier, another department. **The requester sees nothing of these exchanges**: neither the messages, nor the files, nor the address.

1. **Write to a third party**: address, subject, message, and files from the ticket if needed (10 at most, 15 MB). Only this message leaves; the ticket's conversation is not attached.
2. The answer comes back in that thread, with its attachments. The tab shows how many answers are unread; whoever wrote and the people assigned to the ticket are told.
3. **Mark as finished** puts the conversation away. A new answer reopens it.

![The Third parties tab: an exchange with a supplier](/images/tiers.png)

- The space needs a [mailbox](./integrations#tickets-by-e-mail), and writing takes the **Reply** permission. Seeing the ticket is enough to read.
- **Several recipients**: ten people at most per conversation. They get the same e-mail and see each other's addresses. The list can change with each message; a person taken out can no longer write in the thread.
- An answer enters the thread only if it comes from **an address you wrote to**, with the thread's mark. Otherwise it goes the usual way of a received e-mail.
- **By a rule**: the action [E-mail to a third party](./automations#automatic-rules) starts the conversation on its own, for instance when a tag is added.
- The requester's address and those in copy of the ticket are refused. A confidential ticket has no conversation with a third party.
- A refused or undelivered e-mail is shown in the thread, with the reason.
- The conversations follow the ticket when it is merged, and disappear when it is anonymised or deleted. What was exchanged with a person is part of the export and the erasure of their [personal data](#retention-archives-and-personal-data).

### Custom fields

![A field: its choices, and what the team and the requester see](/images/champ.png)

**Settings → Custom fields** (permission to manage the settings): the information added to tickets, 20 fields at most. The bot or the member space asks for them when a ticket opens, the team keeps them up to date on the ticket.

| Type | |
|---|---|
| **Text** | 200 characters at most |
| **Number** | Refused if it is not one |
| **Date** | Picked in a calendar; on Discord, `31/01/2027` or `2027-01-31` |
| **List** | One choice among 2 to 50; on Discord, its number or its name |
| **Multiple-choice list** | Several choices; a choice cannot contain a comma |
| **Checkbox** | Yes or no |

- The **order** is set with the mouse (the handle) or the arrows, and applies to the ticket page and to the questions asked.
- Changing the type or removing a choice does not touch tickets: an old value stays there, marked « no longer exists ».
- In the ticket list, the filter offers the choices of a list instead of a text to type; so do the [rules](./automations#automatic-rules).

### Procedures

**Procedures** (permission to manage the settings): steps to tick on a ticket, for every ticket or for one subject. Each procedure has its page, with the list as the team will see it; its steps can be put in another order without losing the boxes already ticked.

### Restricted fields and attachments

By default, all the staff who see a ticket see its custom fields and attachments, as before. Two settings restrict them:

- **A custom field** (its page in **Settings → Custom fields**, **Who sees it, who changes it** part): **who sees it** and **who can change it** (among those who see it), either **all staff**, **some grades** or **founders only**. « Some grades » follows the grade hierarchy, like ticket visibility: the chosen grades and those above them. Founders see and change everything. For those who do not see it, the field appears nowhere: ticket page, list of fields, list filter, `field:` search operator (a hidden field neither finds nor excludes any ticket), contact card, reply template variables (they stay empty, in the dashboard as with `/template` on Discord), opening message posted in the ticket channel, workflow message (« restricted field »). Changing a field without the right is refused (403), nothing is written. A field can only be given an access you have yourself; a hidden field cannot be set by someone who does not see it. The member still answers the fields when opening: they are the one giving the information.
- **A kept attachment** (files of e-mails and of the member space): the button next to the file, under its message (permission to reply), chooses **who can open it**: **staff and requester** (default), **staff only**, **some grades** or **founders only**. The check is done by the server, on download as on preview; for the others, the file is only marked « Restricted attachment », without name or size (the name stays in the text of the message). Once restricted, the requester no longer sees it in their space. Each change is in the log (« Attachment access changed »); splitting a ticket keeps the restriction on the copy. Files sent by the staff go through Discord and are not concerned.

**API**: a key sees what staff without a grade sees (fields open to all staff, « staff and requester » or « staff only » attachments). The key permission **Restricted fields and attachments** (`read_restricted`) gives it full access; without it, writing a restricted field through API v3 answers 403.

### Secrets: passwords, keys, cards

A password written in a ticket stays there for years, with its copies. Datick recognises **passwords** and **PIN codes** announced by a word (« password: … », in the six languages), the **keys and tokens** of common services, **private keys** and **card numbers**.

**Settings → Sign-in and security → Secrets in the messages**:

| Setting | What happens |
|---|---|
| **Warn the team** (default) | The message is flagged in the ticket view, with a **Hide** button. When the staff writes a secret in the dashboard, a window opens before it is sent: **one-time link** for a reply, **mask** for a note, edit, or send as it is |
| **Mask on arrival** | In addition, the secret is taken out of the message and the subject on arrival, before the channel, the notifications and the rules. It is replaced with `[🔒 ••••••]` |
| **Do nothing** | Neither flagged nor masked. Sharing through a link stays available |

A masked secret is kept **encrypted**, aside. The people who can reply to the ticket read it with **Show**, for 60 seconds; each reading is written to the log. It is erased **30 days after the ticket is closed**.

The **Secrets** panel of the ticket view (**Reply** permission) makes two kinds of links, valid for 1 hour, 24 hours, 3 days or 7 days:

- **Share a secret**: the link opens **only once**, then the value is erased. Nobody in the team can read it again, not even its author. If the requester says the link was already opened and it was not them, change the secret. If the network cuts while opening it, the page that opened it can ask for it again for two minutes; no other can.
- **Ask for a secret**: the requester writes the value on a separate page, only once. The ticket gets a « 🔒 » message with the name of what you asked for, without the value.

Opening the page is not enough: a click is needed. The preview of a messaging app or a spam filter therefore does not use the link up.

::: warning What masking cannot do
- A message typed by a person on Discord, a DM and an e-mail already received keep their original text. So do the transcripts already saved. Have the secret changed.
- Custom fields, forms and the e-mail quarantine are not analysed.
- The question before sending only exists in the dashboard, for replies, notes, templates and follow-ups. With `/reply`, API v3, a scheduled message or a rule, the secret is sent; it is flagged afterwards in the ticket view.
- A colleague who sees a link in the reply can open it before the requester. The opening is written to the log, with the IP address.
- Detection is not perfect: a password made of lower-case letters only, or of fewer than 6 characters, is not recognised.
:::

## Splitting a ticket

When a requester asks several things in the same ticket, **Split** (*More actions* group on the right of the ticket view, **Close** and **Reply** permissions) makes a second ticket out of it: tick the messages about it, give it a subject, confirm.

- The new ticket is opened **for the same requester**, as if they had opened it themselves: Discord channel or thread (or a ticket without Discord for a request that came by e-mail, the member space or the widget), type, organisation, « at opening » rules, team and SLA. The participants of the original ticket are kept.
- The ticked messages are **copied** into it with their author and date, and so are their kept attachments. They **stay** in the original ticket: its history loses nothing.
- Both tickets are **linked** (*related to*), each gets a « ✂️ » line and the split is in the log of both. The requester is told on their channel, in their language.
- A closed or confidential ticket cannot be split; 50 messages at most at a time; automatic lines (merge, closing…) are not copied. Blocked in the demo.

On Discord, **`/decouper`** in the ticket's channel does the same with the **requester's last messages** (1 by default, 20 at most).

The other way round, **Merge** in the action bar of the ticket list (several open tickets ticked, **of the same requester**) merges them all into the most recent one, like `/merge` one by one.

## Linked tickets

In **Linked tickets** on the ticket view (**Reply** permission), a ticket is linked to another ticket of the space with a **relation**: *related to*, *duplicate of*, *blocks*, *blocked by*, *parent of*, *child of*. The link shows on both sides, the right way round (« duplicate of #12 » on one side, « has duplicate #31 » on the other); a pair has one relation, a new one replaces the old one. A still open ticket that blocks another one is shown in red.

- **Parent and children**: a ticket has one parent at most, with no loop. The parent shows how many of its children are closed. With **Settings → Closing and satisfaction → Resolution and closing → Close the child tickets still open when their parent ticket is closed**, closing the parent (by any means: dashboard, Discord, rule, API, inactivity) closes its children, then theirs.
- **Open duplicates**: when the requester has another **open** ticket (less than 60 days old, under any identity of their contact card) with the **same subject**, or at least two distinctive words in common, the ticket view shows **Possible duplicate**: **Merge** into the other one (same identity only), **Mark as duplicate**, or **Not a duplicate** (the banner goes away, in the log). On the [member space](./member-space), the person sees their open tickets about the same thing before opening a new one, with a link to answer there.
- Only the tickets one sees are shown; each link and removal is in the log of both tickets. The [API v3](./integrations#public-api) reads the links of a ticket and creates them.

## Types: incident or request

In **Settings → Subjects and priorities → Types of tickets**, a space can tell **incidents** (something no longer works) from **requests** (someone asks for something: an access, equipment, information), and rename them (« Outage », « Order »…).

- **At the opening**, the type comes from the **subject** (set per subject; a sub-category takes its category's when it has none), otherwise it is a request. The [API v3](./integrations#public-api) can give it.
- The staff **changes it from the ticket view** (reply permission), in the log. The list **filters by type**, and [Analytics → Reports](./team#reports) groups **by type**.
- Turned off, only requests exist and no screen shows the type. An existing space keeps it off until it is turned on; a new space has it on.

## Resolution and closing

In **Settings → Closing and satisfaction → Resolution and closing**, a space **resolves before closing**:

1. The staff clicks **Resolve** (ticket view → Actions, close permission) and writes the **solution**. It goes to the requester on their channel; the ticket stays open, marked **Solved, waiting for the requester**, and its deadline (SLA) stops, as do the inactivity reminders.
2. The requester **confirms**: **It's solved** button in DM, banner of the [member space](./member-space), or a **single-use link** received by e-mail (it shows only the solution). The ticket closes as usual: transcript, rating request.
3. If they **write anything** (DM, reply to the e-mail, message on the web, **Not yet** button), the ticket **goes on**, with their message.
4. **Without an answer**, the ticket closes on its own after the set delay (7 days by default, 0 = never).

The staff can **cancel the resolution**. Every step is in the log. An existing space closes as before until it turns it on; a new space has it on. The [API v3](./integrations#public-api) can also propose a solution (`POST /tickets/:id/resolve`).

## Priority: urgency × impact

In **Settings → Subjects and priorities → Priority: urgency × impact**, the priority is **computed**: the **urgency** (for the requester) and the **impact** (how many people, how serious), each from *Very low* to *Very high*, give through an adjustable **matrix** one of **6 levels**: Very low, Low, Medium, High, Very high, Major. On the ticket view, set urgency and impact, or **force** a level (*Major* is picked this way).

The **3 priorities** of before (low, normal, urgent) stay and follow the level: Very low and Low = low, Medium = normal, High and above = urgent. What uses them does not change (`/priority` on Discord, macros, subject rules, API v1 and v2, queue order); set the old way, they move the level (low → Low, normal → Medium, urgent → High) unless it is already in the right band. The [API v3](./integrations#public-api) accepts `urgency`, `impact` and `priority_level`. Off on an existing space until turned on; on for a new space.

## Opening hours

**Settings → SLA and hours → Hours**: the support's **calendars**. Without a calendar, the support is open all the time (as before).

| Setting | |
|---|---|
| **Hours** | Per day of the week, up to 4 ranges (« 9:00 – 12:00, 14:00 – 18:00 »); a day without a range is closed |
| **Time zone** | The hours' time zone (`Europe/Paris`, `America/Montreal`…), daylight saving included |
| **Closed days** | The **public holidays** of a country (France, Belgium, Switzerland, Luxembourg, Canada, United States, United Kingdom, Germany), computed for this year and the next, Easter and Ascension included; **closing periods** (from … to …); each can be edited or removed |
| **Outside the hours** | A ticket opened while closed gets « the support is closed, we will answer as soon as we reopen, *Monday 9:00* », in the requester's language (or your own message) |

The space picks its calendar; a **team** can have its own (**Team → Teams → Hours of the team**), which applies to its tickets. The page shows live whether the support is open and when it reopens. Deadlines in business hours rely on these calendars.

## SLA objectives

**Settings → SLA and hours → Objectives**: three deadlines per ticket, counted in business hours of its team's calendar (else the space's) or in full hours.

| Objective | |
|---|---|
| **First response** | Until the staff's first reply |
| **Next response** (optional) | At each new message from the requester, until the staff's reply |
| **Resolution** | Until closing (or the proposed solution); **paused** while the ticket waits for the requester (« Waiting » status) |

An objective applies to the tickets that meet **all** its criteria: priorities, types, subjects (a category covers its sub-categories), channels (Discord, e-mail, web); an empty criterion takes them all. When several fit, the **most precise** wins, then the first in the list (arrows for the order). Changing the priority, subject, type, team or a calendar recomputes the deadlines of open tickets.

The ticket view shows both deadlines (on time, due soon, breached, met, missed, paused); the list flags a breached objective and the **SLA breached** filter finds it; reports by subject, team or type give the **rate of met objectives** (and the CSV export). The time limit of each status (**Settings → Automations → Statuses and workflow**) stays separate.

### Escalation

Each objective has up to 6 **escalation levels**, at a share of its deadline (50 % = halfway, 100 % = the deadline, 150 % = overdue by half). A level reached takes one or more actions:

| Action | |
|---|---|
| **Notify** | Notification (dashboard and browser) to the assigned people, else the team, else the founders; only those who can see the ticket |
| **Raise the priority** | Low → normal → urgent |
| **Hand to a team** | The ticket changes team (never a confidential ticket); a team that assigns gives it to one of its members |
| **Watcher** | Adds staff members to the ticket's followers |
| **Escalation channel** | An alert in the Discord escalation channel (without the subject of a confidential ticket) |

The check runs every 5 minutes; each level plays **only once** per ticket (for the next response, once per wait of the requester), and it is noted in its journal. A paused resolution does not escalate. Teams also have their **internal time limit** (OLA), with its own levels: see [Team](./team#teams-and-their-queues).

## Statuses

An open ticket is in a **status**: **Open**, **Waiting** or **In progress** by default. **Settings → Automations → Statuses and workflow** brings them together: click a status to open its details, with its time limit, its **escalation** and its **transitions**. A founder adds others of the space's own (« Waiting on supplier », « To approve »…), up to 20:

| Setting | |
|---|---|
| **Name and colour** | Shown everywhere: ticket view, Kanban (one column per status), list and filters, queue, journal, analytics |
| **For the requester** | The built-in status they see instead (Open, Waiting or In progress): in the member space, `/mestickets` and the status-change DM. The internal name is never shown to them |
| **Discord category** | The ticket's channel moves there (as for the built-in statuses); without a category, only threads and tickets without a channel can enter it |
| **Deadline (SLA)** | Maximum time in this status before « Overdue », 0 = none; counted in the analytics and the monthly report |

The status changes from the ticket view, in bulk from the list, through a macro, or on Discord with `/moveticket` (the space's statuses are offered). The order is set with the arrows of its details. **Deleting** a status puts its tickets back in its built-in status, without moving their channel. Every change is in the journal.

**The escalation of a status**: its details list the « when time passes » rules aimed at this status. **Add an escalation** opens one already written (this status, its time limit): choose whom to notify or what to change, then turn it on.

A status is saved **at once**; transitions go through the draft described below. The « Settings » permission lets you set the transitions; the statuses stay with the founders.

### Workflow

On the same page, a founder (or the « Settings » permission) chooses **which paths** a ticket takes from one status to another. Off (the default), every change is allowed. On, a ticket only goes from one status to another through a declared **transition**: **from** a status (or **Any status**) **to** another, with any of:

| Condition | |
|---|---|
| **Permission required** | The grade permission needed (« Take charge », « Close »…); founders hold them all |
| **Someone assigned** | The ticket must have at least one assignee |
| **Fields to fill in** | These custom fields must have a value; a checkbox must be ticked |

![Statuses and workflow: the list, the diagram, and the details of the chosen status beside them](/images/workflow.png)

The **diagram** above the list shows the statuses and transitions: click a status to open its details, then another to add a transition; click an arrow, or a line of the list, to set it in the panel beside.

**Scope**: a transition can be kept for some tickets (types, subjects, catalogue services, teams, organisations). A subject also covers its sub-subjects, an organisation its sub-organisations. Nothing ticked: it holds for every ticket. When several transitions fit a ticket, the most specific one is followed (from the exact status rather than « Any status », then the one with the most scope conditions). You can have one path for incidents and another for requests.

**Draft, publishing, versions**: **Save the draft** keeps your changes on the server without applying them (you find them again on another device); **Publish** applies them and creates a **version**. The last 50 versions are listed: **Load into the draft** takes you back to one of them after a look (a version naming a team or status deleted since is refused, with the reason).

**Simulate on a ticket** (found by its number, subject or requester): the editor's transitions (even unpublished) applied to a real ticket, as yourself, a grade or the API, without changing anything. For each status: allowed (and through which transition) or refused (and why).

It is checked from the ticket view (refused statuses are greyed out, the reason shows on hover), the bulk action (refused tickets are reported), macros, `/moveticket` and API v3. Automatic rules, snoozing and approvals are **never** held back. A workflow cannot be turned on without a transition leaving **Open**; the page points out the statuses no transition reaches. Every change is in the audit log.

### Snoozing until a date

From the ticket view, **Snooze** (Tomorrow 9 am, In 3 days, In 1 week or a precise date, one year at most): the ticket goes to the **Waiting** status (the resolution objective pauses, as for any waiting status) and leaves **My queue**. At the chosen date, or as soon as the requester writes (Discord, e-mail, member area), it **wakes up**: it goes back to the status it had, and its assignees get a reminder (bell, push notification). **Wake up** does it at once. A ticket already in a waiting status stays there. The snooze and the wake-up are in the ticket's journal.

### Pinning, marking as spam

**Pin** (ticket view header) puts the ticket on top of **your** ticket list, in the **Pinned** strip; it is personal, 50 tickets at most. **Mark as spam** (permission to close) closes the ticket **without a message or survey** to the requester, left out of the closing statistics, with the reason « spam » in the journal; a founder can **also block the requester** (blacklist: Discord, e-mail and member space), never a staff member. **Not spam** removes the mark: the ticket stays closed and a block is lifted from the blacklist.

### Trash

**Move to trash** (view of a **closed** ticket, permission to close) removes it from everywhere: lists, search, reports, member space and API. The **Trash** button of the ticket list shows the ones you can still see, with the date they will be anonymised: **Restore** puts them back. After **30 days**, a ticket in the trash is anonymised the way retention does it (requester, subject, messages, attachments); the row stays for the statistics already computed. A founder can **Delete permanently** a ticket at once. Each action is in the audit log.

## Approvals

A ticket can ask for **a person's approval** before it moves on (a refund, an exceptional access…): **ticket view → Approval → Ask for an approval** (reply permission).

| | |
|---|---|
| **Who approves** | A **staff** member (told in the dashboard, by push notification and DM, and answers from the ticket view), or **someone by e-mail** (a manager outside the team: they get a link, valid 14 days and single-use, showing only the request, never the conversation) |
| **What is asked** | Free text, and optionally the **status** the ticket moves to once approved |
| **Answer** | **Grant** (the ticket moves to the chosen status) or **Refuse** (it stays where it is), with an optional comment. One answer only; the person who asked is told |
| **Reminder** | **Remind** by hand, once an hour at most; automatic reminder after 24 h without an answer, three times at most (by e-mail, with a new link: the old one stops working) |

One pending approval per ticket; the person who asked, or a founder, can **cancel** it. Every step is a note in the ticket and a line of its journal. A **confidential** ticket is approved only by a founder, never by e-mail. Approval by e-mail uses the [e-mail of the instance](./instance#e-mail-of-the-instance), up to 10 sends (requests and reminders) per hour per person, 30 per space.

### Electronic signature

On a **change**, a **release** or a **ticket** (a delivery), **Signatures → Ask for a signature** (**Reply** permission) sends a person, by e-mail, a link valid for 14 days. The **document is frozen** when sent: its text (description and plans of the change, changes and rollback of the release, last reply of the ticket, plus the details added) and its **SHA-256 fingerprint**. The person reads it, types their name and ticks « I approve » — or refuses, saying why. Kept: the name typed, the time, the IP address, the browser and the fingerprint; a signature never changes again. A **PDF certificate** can be downloaded for each signed document; on a ticket, a note says so. It is a **simple** electronic signature in the sense of the eIDAS regulation, not a qualified one. The instance e-mail is needed (Instance → Health).

## Clients at a glance

**Clients → Overview** says how many contacts, organisations and open tickets there are, and above all **what waits for someone**, one subject open at a time:

- **Duplicate contacts**: same e-mail address, or same full name. The two cards compare side by side: **Keep this card** merges the other into it, **These are two people** takes the pair off the list (it stays at the bottom, and can come back).
- **Organisations without an account manager**, or entrusted to someone who left the team: the choice is made on the spot.
- **Contracts** to renew or almost used up, according to their alerts.
- **Contacts of a same company, without an organisation**: create the organisation with their domain, or give that domain to an existing one.
- **Organisations whose tickets nobody sees**, and **empty** organisations.

Below, what was done recently, and by whom. The organisations and the history need the **Settings** permission; without it, one only sees the duplicates among the contacts of the tickets one may read.

## Contacts

**Contacts** (Clients menu): one card per person, whatever the channel. Each card gathers their **identities**: their Discord account, their address for [tickets by e-mail](./integrations#tickets-by-e-mail), later the web portal. Cards are created on their own from the tickets, nothing to type in.

- **The list**: name, e-mail, organisation, open tickets, all tickets and last activity. It can be searched, sorted by column and filtered (organisation, channel, with or without an open ticket). Tick several contacts to change their organisation at once; **CSV** (founders and the **Settings** permission) exports what is shown.
- **The card**: a click on a value changes it (name, e-mail, organisation, notes). Its tabs show the **overview** (average rating, time spent, last fields filled in, identities), the **tickets**, the **team discussion**, the **equipment**, the **objects** and the **activity** (who changed what, and when). The labels (*VIP*, *to watch*…) are on the right.
- **Block** a Discord contact, or unblock them, at the top of their card (founders).
- **Client space**, on the card: how this person signs in, where they land, how many tickets they find, whether they see those of their organisation, and why. The answer comes from the rules of the client space itself.
- **A possible duplicate** is announced at the top of the card, with the comparison.
- **Merging**: when `@username` on Discord and `marie@example.com` are the same person, look for the other contact from the card then merge. The identities, the discussion and the labels join the card that is kept; the tickets do not move.
- **Detaching** an identity, to undo a merge by mistake: it gets a card of its own again. The primary identity (the one the card was created for) stays.
- **Confidentiality**: a card shows each person only the tickets they may see, figures included; a ticket restricted to a grade or confidential does not show for the others.
- **Rights**: reading needs `view_tickets`; editing, merging and detaching need `reply_ticket`. Every merge and every detach is written to the log.
- **Erasing a member's data** (GDPR) also removes their identity from their card, and the card if it has no other one.

## Tags

**Settings → Tags** shows the number of tickets of each tag, open ones included, and the date of the latest. A tag's page also says what uses it: rules, macros, teams, e-mail addresses, access groups.

**Merging**: two tags say the same thing? Open the one that must go and choose the **tag to keep**. The page says how many tickets are affected and what follows with them, then asks for confirmation. The merge is logged and can't be undone. Two tags that don't open to the same [access groups](./team) are not merged: tickets would change readers.

![A tag, what uses it, and the merge announced with its number of tickets](/images/tag.png)

## Blocking a person

**Settings → Blacklist** (founders), or **Block** on a contact card. Search the person by name, e-mail address or Discord ID: their latest tickets show before you decide. Tick the ways of writing to block (Discord, e-mail, messaging apps), with a reason and a duration if needed. An address that never wrote can be blocked too. Their open tickets stay open.

## Retention, archives and personal data

Everything is in **Settings → Personal data** (founders, v23.5), in four parts: **Requests**, **Data of a person**, **Retention** and **Processing register**. The old addresses lead there. Datick helps you keep track and forget nothing; it does not give legal advice.

### People's requests

When someone asks to see, correct or erase their data, note it in **Requests**: by hand (**New request**), from a ticket (**Track a request about their data**) or from a person's card. Six kinds: access, rectification, erasure, objection, restriction, portability.

![People's requests: their kind, their due date and who handles them](/images/donnees-personnelles.png)

- **Due date**: one month after the request is received. It can be extended **once**, by one or two months, with a reason, and only before it has passed. Founders are told before the due date (7 days, can be set), then once if it is overdue.
- **The page of a request** follows three steps: verify the identity, do what is asked, answer and finish. It keeps the person in charge (a founder), how, when and what was answered, a proof and the history. Finishing with an answer needs a verified identity and work noted; a refusal needs its reason.
- **Export** and **erase** are the same as in **Data of a person**. Before erasing, the window shows what would go, identity by identity; the identifier must be copied. If the data changed since the preview, nothing is erased. **Nothing is ever erased by itself.**
- **Datick writes nothing to the person**: answer them the way you choose, then note it. One exception: a request made from the customer space can be answered on the same page.
- **What the register keeps**: after an erasure, the request loses the name and every text at once; the dates, the kind and figures remain. The others lose them 36 months after they end (can be set, 0: never). A backup already made keeps the data until it is replaced.

**Alerts and customer space**, below the list, sets the alert and lets customers make their request [from their space](./member-space#my-data) (off at first).

### Retention

**Retention** gathers every duration. Those of the space are set there: closed tickets, attachments (also in the e-mail settings), people's requests. Each says what it would remove today before you save. Those of the instance (logs, sign-ins, transcripts) are read-only: the owner of the instance sets them in the [configuration](./configuration).

For closed tickets:

- **Tickets closed for more than N months** (1 to 240): **kept** (default), **anonymised** or **deleted**, every night. Anonymising removes the requester, the subject, the content of the messages, the transcripts, the attachments, the copies, the custom fields, the rating comment and the survey answers (its links are closed); the dates, status, type, team, assignees, times and costs stay, so the statistics keep their meaning. Deleting erases the ticket and everything attached to it. The setting shows how many tickets are concerned today, and as soon as you change a duration, how many would be and which are the oldest, before you save (v20.4); **Apply now** handles them right away, by batches (after a confirmation). Every night, retention handles what is due, up to 5,000 tickets; each run is written to the log.
- **Archive the tickets closed for more than M months** (0: never): they leave the default ticket list, but a **search** always finds them, and the **Archives** filter (« With the archives », « Archives only ») shows them.

### The data of a person

**Data of a person** (founders) finds a person by **name**, **e-mail address**, **phone** or **Discord ID**, with all their identities (e-mail, web, messaging apps, and Discord through their contact card). The JSON **export** covers every identity of the contact card; **erasure** is done identity by identity; for a requester by e-mail or on the web, it also removes their address from the address book, the copies on other people's tickets and the quarantine.

### The record of processing activities

**Settings → Personal data → Processing register** (founders) generates the article 30 record for the space, from its real settings: the processing (tickets, contacts and organisations, staff accounts, inventory and status page when used), the data of each, the channels used, the **recipients** (Discord, e-mail mailbox, SMS gateway, CRM, Jira/GitHub/GitLab, Slack/Teams, webhooks, extensions, according to what is connected), the **retention periods** (the tickets' retention rule and the instance's log retention) and the security measures. The founder fills in the controller, the address, the officer and the contact, adds notes, then downloads it as **PDF** or **Markdown**. It describes what the tool does: to be reviewed with the rest of the organisation's processing.

The record is read on the page (v23.5): what is **missing**, each processing activity, what **changed since the last download** (activity, recipient or duration), and who filled it in or downloaded it. If someone else filled it in meanwhile, what you typed stays and nothing is overwritten unless you save again.

## Tasks

On the ticket view, **Tasks** splits a ticket's work into steps: a title, a description, a **person** (told in the dashboard) or a team, a **planned duration**, a **planned date**, a state (**to do**, **done**, **not needed**), and **visible to the requester** or not (**Reply** permission to change them). The progress (« 2/3 ») does not count the tasks not needed.

A task can have **sub-tasks** (button next to it; one level): it is **done** only once each of them is done or not needed, a sub-task reopened reopens it, and setting it **not needed** does so for its sub-tasks still to do. Deleting a task deletes its sub-tasks.

The **time spent** goes to a task: the stopwatch of a task, or time added by hand choosing it; it also counts for the ticket. Deleting a task leaves its time on the ticket.

**Task templates** (**Settings → Catalogue and forms → Task templates**; « new employee » = 6 tasks) are applied from the ticket view or by an [automatic rule](./automations#automatic-rules) (**Task template** action); each task can have a « D+n » due date. In the [member space](./member-space), the requester sees the visible tasks and their state, never who handles them. Each addition, state and deletion is in the ticket's journal.

**One after the other** (v23.4). A click on the title of a task opens its details. **Waits for the end of** blocks it until another task of the ticket is done (or not needed): it cannot be finished before, and Datick refuses two tasks that would wait for each other. When the task it waits for ends, the next one becomes to do and its person is told, only once. Its due date can be counted **from that end** (« due 2 days after »).

A template also keeps the person, the team and the order of each task. Before it is applied, the **preview** shows what will be added, with the dates and the people, and points out a person who is no longer in the team or cannot see the ticket. Templates created before are applied as before.

### All the tasks

**Tasks** menu: the tasks of the open tickets you can see, in six views with their number: **Mine**, **My team**, **Overdue**, **Blocked**, **Without anyone**, **All**. The view, the search and the filters (person, team, due date, state) are in the address: it can be bookmarked and shared. From the list, you finish, take, give or change the due date of a task; tick several rows to do it on all of them (**Reply** permission).

![All the tasks, one of them waiting for another to end](/images/taches.png)

### Planning

![The week's planning: tasks, deadlines and absences](/images/planning.png)

**Planning** menu: the **day**, the **week** or the **month** of a person or a team, with the hours: the **planned tasks**, the **resolution deadline** of assigned tickets (in red), the **absences**. You see your own planning and your teams' (a founder sees everyone), always through what you are allowed to see. **Dragging a task** onto another day or hour reschedules it; clicking it lets you type its date, and its arrows move it by a day. The view, the date and the person chosen are in the page's address. On a phone, the week is shown as a list.

**Skills and languages**: choosing a skill or a language, in the same list, shows the week of all the staff who have that skill or speak that language, with a **coverage** line: how many of them are there each day (an absence removes them); a day at zero is red. Founders also see their tasks and deadlines there; the others, the coverage and the slots. The coverage also shows for a team.

**Shared plannings** (**Planning → Shared plannings**): a founder creates a shared planning (« On call », « L1 desk »…) and chooses its members, people and teams. Its members put **slots** in it: title, start and end, the person (or « unfilled »), the skill asked for, **every week** until a date or not. Everyone finds their slots, in purple, in their own planning and their iCal feed; the shared planning also shows its members' coverage.

Every shared planning has its **page**: what comes, the repetitions, the typical weeks, the history, and on the right its members and settings.

![The page of a shared planning: what to sort out, then the next slots](/images/planning-commun.png)

**To sort out**, at the top of the planning, looks at the next 14 days in the shared plannings you can see:

| What is reported | Rule |
|---|---|
| Unfilled | Nobody is on the slot |
| Person gone | The person is no longer a member of the planning |
| Person absent | An absence covers part of the slot (its reason is not shown) |
| Two slots at once | The same person has two overlapping slots |
| Missing skill | The person does not have the skill asked for |
| Hours with nobody | An hour to cover without any slot, 15 minutes at least |
| Too many hours | From Monday to Sunday, more hours than the planning's limit |

A line opens on the people available, the least busy first: one click gives them the slot. The **hours to cover** (those of the space, or a calendar) and the **hours per week** are set on the page, by a founder.

**By person** shows one line per person, with their hours of the week. A slot is dragged to another time or another person, or opened with a click.

A **repeated slot** is changed **this time only**, **this time and the next ones**, or as a whole; it can also be skipped once. The **Repetitions** tab of the page lists these exceptions and restores them.

A **typical week** is written once, by hand or from a week already done, then applied over a period of six months at most. The preview shows every slot before it is written, with what does not hold; a slot already there is not doubled. The **History** lets you take everything back at once, except the slots changed since.

A person is **told** when someone else gives them, moves or takes back a slot; they choose how in **Profile → Notifications**, « Planning slot » line. If two people change the same slot, the second one sees what it became and nothing is overwritten.

**In my calendar (iCal)** gives a secret link to add to Google Calendar, Outlook or Calendar: your planned tasks, your tickets' deadlines and your absences (30 days back, 90 ahead). The link is kept hashed; creating a new one, or removing it, cuts the old one.

### Writing, going fast

Without leaving the keyboard, in a reply as in a note: type **`::`** to pick a **template or macro**, **`??`** for a **knowledge base article**. Keep typing to filter, **↑** / **↓** choose, **Enter** inserts in place of what you typed, **Escape** closes. The rest of your text does not move. A public article is inserted as a link, any other as text; in a reply, only articles the requester can read are offered.

The reply and note area is a **visual editor**: bold, lists, links and quotes show while you write. **Switch to Markdown** (on the right of the bar, or **Profile → Display**) goes back to the plain text box with its formatting bar (**Ctrl+B**, **Ctrl+I**, **Ctrl+K**, **Ctrl+E**). Either way the text kept is Markdown, which Discord, e-mails and the member space show safely. **?** opens the list of **shortcuts**: on the ticket view, **r** reply, **n** note, **a** assign it to me, **s** change the status, **.** and **,** next or previous open ticket; in the list, **j**/**k** and **Enter**. Everywhere in the dashboard, **g** then a letter changes page: **d** dashboard, **q** my queue, **t** tickets, **b** team inbox, **p** planning, **k** knowledge base, **c** contacts, **a** analytics, **s** settings. These single-key shortcuts can be turned off in **Profile → Display** (see [Accessibility](./accessibility)).

In the list, **Columns** chooses what shows (type, team, organisation, last message…), kept for each person. A **saved view** can be **shared with a team** you belong to, **with a role** you have, or **with the whole staff** (« Settings » permission): the others see it read only, each with their own rights on the tickets. The pin of a view (yours or a shared one) puts it in the **sidebar**, 10 at most. Each view shows its **number of tickets**, recounted a few seconds after each change. When the search has several operators, **At least one condition** replaces the « and » with an « or » between them (`tag:VIP priority:urgent`: the VIP or urgent tickets); a saved view keeps that choice.

### Costs

**Costs** menu (founders and a grade's **See and manage costs** permission): what support costs internally. It is not an invoicing tool: no selling price, margin or invoice.

| | |
|---|---|
| **Time** | The time spent on a ticket (stopwatch and time added by hand), at the hourly rate of the **person**, else of the ticket's **team**, else of the **space** |
| **Fixed amount** | A fixed amount per ticket opened |
| **Costs** | Costs added to a ticket from its view (travel, a part…), in the ticket's journal |

- **The report** groups by **organisation**, **ticket**, **person** or **team** over a free period, compared with the one before (time counts on its date, costs on theirs, the fixed amount on the opening day). A line opens its tickets, a ticket opens its detail. It exports to **CSV** and only counts the tickets the person can see.
- **The cost of a ticket** (link on its view) shows, for each person, the time logged, the three possible rates and the one used, then the fixed amount and the costs.
- **Time without a rate** counts as zero: the report points it out, with the people concerned.
- **The rates** have their own page. Founders change them, the others read them. A trial recomputes the last 30 days, and one ticket of your choice, without saving anything. A changed rate also applies to time already spent; the previous changes keep who changed what and let you take old rates back.

## Services, together

**Services → Overview**: incidents, problems, changes, the board and releases in one place. Everyone only sees there what their permissions and the modules turned on already show them elsewhere.

- **Right now**: open incidents, changes and releases in progress, a blocked period.
- **What awaits an action**: an incident without news or without a lead, a review to write, a problem without a cause, a change to approve, a window that has passed or overlaps another, an opinion or a decision of the board, a blocked release, with the reason. Urgent lines come first; **For me** only keeps what awaits you. Each line opens the record where the action is done.
- **The next 7 days**: changes, meetings and blocked periods.
- **Set the alert delays** (**Settings** permission): after how many minutes an incident is “without news” (60 by default), after how many days a problem is “without a cause” (7 by default).

**The next action.** On each record, under the steps, Datick says what to do now, why, and gives the button. For a release, it says what blocks it before you click.

**Templates.** Each creation form offers starting points: *major incident*, *outage at a provider*, *root cause analysis*, *standard change*, *urgent fix*, *new version*… They are all gathered in the **Templates** tab. Nothing is created before you confirm. On a record, **Make it a template** (**Settings** permission) keeps it as a start for the whole space: its texts, tasks and points, never the people, the dates or the tickets.

**Linked records.** Beside each record: the incident, the problem behind it, the change that fixes it, the release that carries it, even when linked step by step. **Create a problem**, **Prepare a change** and **Create a release** open a form that is already linked. An incident can also be linked to an existing problem or change (the one that caused it, or that fixes it), even once resolved. A problem created from an incident takes over its tickets.

**The history.** The **Activity** tab of a record says, day by day, who did what; **With the linked records** adds the others. The **History** tab of the overview gathers the whole space. Tickets and their requesters are not in it.

## Problems

![The page of a problem](/images/probleme.png)

**Problems** menu (off by default; a founder turns it on in **Settings → Optional features → Modules**, where changes and assets are turned off too): a **problem** is the common cause of several tickets, ITIL-style but lighter. It has a title, a description, **symptoms**, a **cause**, a **workaround**, a status (**open**, **known error**, **resolved**, **closed**), a person handling it and tasks.

The page is a list (search, filters, sorting, columns, CSV export, status or person of several problems at once). The page of a problem has tabs: **Analysis**, **Tickets**, **Tasks**, **Activity**.

Tickets are linked to it from the problem, **by searching** for a number, a subject or a person, or from their view (**Reply** permission), which can also **create a problem from this ticket**, only those you can see; the cross of a ticket unlinks it. On the view of a linked ticket, the workaround is **offered**: **Insert into the reply** puts it into the reply area. **Resolve** records its solution and can **propose it on all its open tickets** at once (like a ticket's [resolution](#resolution-and-closing), the requester confirms). Each creation, link and resolution is in the journal.

## Changes

![A change: plans, risks and approvals](/images/changements.png)

**Changes** menu (off by default; a founder turns it on): a planned modification (an update, a migration). It has a **reason**, a description, the impact, a **deployment plan**, a **rollback plan**, **risks** and a risk level, a **window** (it shows in the [planning](#planning) of whoever leads it), tasks, and the tickets and problems it deals with.

The page first shows the changes waiting for **your approval**, then all the others, in two ways:

- **List**: search, filters (status, risk, person, window, approval), sorting, columns, CSV export; the person or the risk of several changes at once.
- **Calendar**: the month or the week, with the [blocked periods](#blocked-periods). Two changes planned **at the same time** are pointed out, here, in the list and on their page. It is a warning: nothing is refused because of it.

On the page of a change, the flow shows as steps above the tabs **Preparation**, **Approvals**, **Tasks**, **Tickets and problems** (linked **by searching**) and **Activity**. Each value is edited in place, one at a time.

**Risk level**: **Assess in 5 questions** (who may be affected, planned interruption, rollback, trials, how used to it the team is) suggests a level: low, medium or high. It can still be changed by hand.

It follows a flow: **draft** → **waiting for approval** → **approved** (all approvals) or **refused** (at the first refusal, with its reason) → **in progress** → **done** or **failed**; **cancelled** at any time. **Approvals** are given by the chosen staff members, each for themself, in the dashboard; it only starts once approved, and its plans, its risks and the questions are frozen once it is (going back to draft resets the approvals). Everything is in the journal.

### Blocked periods

In **Changes → Calendar**, **Blocked periods** (founders and the **Settings** permission) sets dates when nothing goes to production: sales, year-end closing, holidays. They also show in the [planning](#planning).

- A change **planned in a blocked period** is refused, unless its **exception** is explained. The reason shows on its view, for those who approve it, and stays in the log. Moving the window out of the period clears it.
- A period added afterwards counts too: asking for approval is refused until the exception is explained.
- **During** the period, starting a change or deploying a release needs the exception of each change to be explained.

### Change advisory board

![A board meeting: agenda, votes and decision](/images/comite.png)

**Change advisory board** menu (with the changes): the board (CAB) examines the changes in meetings. The page starts with what is waiting for **your opinion**: a member gives it without opening the meeting. The meetings are listed below; the page of each has three tabs: **Agenda**, **Minutes**, **Activity**.

- **Members**: chosen among the staff by the founders (and the **Settings** permission).
- **Meetings**: planned by a member or a founder, with an **agenda** of changes (not started, done or cancelled), then marked **held** (the agenda is then frozen) or cancelled, with **minutes**.
- **Opinions**: each member gives theirs on each change — **for**, **against** or **reserve**, with a comment —, until the decision.
- **Board decision**: **approved** (the change becomes *approved*, ready for a release), **refused** (*refused*) or **postponed** (it stays as it is). It no longer changes afterwards.

A change's view shows the board's decisions and the count of opinions. A meeting that took decisions cannot be deleted; each decision is in the log.

### Releases

![A release: changes, time slot and steps](/images/mises-en-production.png)

**Releases** menu (with the changes, **Reply** permission to write): a release groups **changes** and takes them to production together, stage by stage: **preparation → test → deployment → verification → done**. The list shows the stage, the window and the ticked points of each; its page has four tabs: **Checklist**, **Changes** (added by searching), **Plan and review**, **Activity**.

- Each stage has its **checklist** (« backup checked », « user acceptance »): the next stage only comes once the stage's points are ticked (who and when are noted).
- **Deployment** needs all its changes **approved**; they then go *in progress*. **Finish** makes them *done*; **roll back** (during deployment or verification) makes them *failed*. Before deployment, it can be **cancelled**.
- A **rollback plan**, a window, a person, and a **review**, required to finish or roll back.
- A change is in one ongoing release at a time; its view shows which. Each stage is in the log.

## Inventory

![An inventory element: fields, relations and history](/images/parc.png)

**Inventory** menu: the space's inventory (CMDB) — computers, servers, software, licences, services… Off until a founder turns it on; it is turned off in **Settings → Optional features**.

| | |
|---|---|
| **Types** | Defined by the space (**Inventory → Types**, founders and the **Settings** permission), each with its fields: text, number, date or a choice in a list, and **who should have it**: a person or an organisation, always a person (a laptop), or nobody in particular (a server). A type still in use cannot be deleted |
| **Elements** | A type, a name, a **status** (in use, in stock, in maintenance, retired), a serial number, a location, an owner (organisation and/or contact card), the fields of its type and notes (**Reply** permission) |
| **Relations** | *Depends on*, *installed on*, *part of*, seen from both sides (« hosts », « includes »); no loop of *installed on* or *part of* |
| **Activity** | Each creation, change and relation, with who and when, and the value before. For a free text field or a note, only its name is written |

**To get started**, an empty inventory offers two steps: tick **ready types** (laptop, monitor, printer, server, licence…), with their fields, then fill it in: a file, an automatic source, or one element at a time. The ready types stay in **Inventory → Types**; once added, they are edited like any other.

At the top of the page: **Elements**, **To handle**, **Loans**, **Licences and contracts**, **Consumables**, **Sources**, **Types** and **Import, export**.

**The list** is searched by name, number, serial number, location, person or organisation. It is sorted by column and filtered by type, status, organisation (sub-organisations included) and end date, or on the elements without an owner. **Columns** picks what is shown, **CSV** exports those rows. Tick several elements (500 at most) to **hand them over to** someone, **take them back**, **send them for repair**, **retire** them, change their status, location, organisation or warranty, or print their labels; those refused are named, with the reason.

**The record** opens for reading: a click on a value changes it, and nothing else. The overview answers at a glance: who has it and since when, its end dates, its open tickets, its links and its latest events. Its tabs: overview, tickets, relations, loans, warranty and contracts, activity. The **Relations** tab draws a map: on the left what needs the element, on the right what it needs, two levels deep; a click opens the neighbour.

**Handing over and taking back**: **Hand over**, at the top of the record, asks to whom (by name or e-mail address), then *a loan, to give back* with a date, or *for good*: the person becomes its owner and the element goes *in use*. **Take back** does the reverse in one click: the loan ends, or the owner is removed, and the element goes back *in stock*. The previous owner stays in the activity.

**Send for repair** asks what is broken and, if you like, who repairs it, the expected return date, a case number and the ticket. The element goes *in maintenance*, and the person who has it keeps it. **Back from repair** records the outcome, the cost and what was done: the element goes back *in use* with that person, otherwise *in stock*. Past repairs are in the **Warranty and contracts** tab.

**Retire**, under **Other actions**, asks why (sold, recycled, lost…) and when. Before you confirm, the page says what will change: owner removed, bookings cancelled, licences freed, elements still linked. The record and its history stay; **Put back in the inventory** undoes it. An element on loan must be returned first.

Deleting an organisation or a contact card leaves its elements, without an owner.

- **Linked to tickets, problems and changes**: **Inventory elements** on their view (**Reply** permission); an element's view shows what concerns it. Each link is in the ticket's log.
- **The requester picks** one of their elements (those of their contact card) when opening a ticket on the [member space](./member-space) (« About »).
- **Impact of a change**: on its view, the elements touched, those that depend on them (following *depends on*, *installed on*, *part of* backwards, six levels at most) and their open tickets.
- **[CSV import and export](#importing-a-file)**, with a preview before writing.
- **Automatic inventory**: by [Microsoft Intune or the GLPI agent](#inventory-sources), or by any other tool with the [API v3](./integrations#public-api) (`PUT /assets`, by serial number).

### What needs action

**Inventory → To handle** gathers what needs someone; a banner sums it up above the list. Each line is settled on the spot.

| Subject | When | On the spot |
|---|---|---|
| **Overdue loans**, **loans to hand over** | The return date has passed; the day of a booking has come | **Returned**, **Hand over** |
| **Repairs taking too long** | The expected return has passed, or in maintenance for more than 14 days with no date | **Back from repair** |
| **Licences**, **warranties**, **support** ending | Within 30 days, or already ended | New date |
| **Too many seats used** | More seats assigned than the licence has | |
| **Contracts to review** | They are ending, or almost used up | |
| **Low stock** | The threshold of the consumable is reached | Add to stock |
| **Without an owner** | In use, without the person or organisation its type asks for | Hand over to someone |
| **No longer seen** | No source has seen it for 30 days | **Retire** |
| **Same serial number** | Two elements carry the same number | |
| **Failing sources** | The last reading failed (**Settings** permission) | |

**Set aside** hides a line for 30 days, or as long as nothing changes: it comes back as soon as its value changes (another date, one more seat). The set-aside view shows who did it, and lets you report it again. The whole team sees the page; acting needs the **Reply** permission.

### Importing a file

**Inventory → Import, export** (**Reply** permission), in three steps:

1. **The file**: a CSV, 5,000 rows and 4 MB at most. **Download a template** gives a file with the right columns.
2. **The columns**: Datick recognises the usual names; change what is wrong, or choose **Do not import**. A type of the file that does not exist here is matched with one of yours. You also choose what to do with an unknown contact or organisation: refuse the row, or import the element without this information.
3. **The preview**: row by row, what will be created, what will change (before and after), what is already up to date, and what is refused, with the reason. Nothing is written before **Import**.

- An element with the same serial number, else the same type and name, is updated. An empty cell changes nothing.
- Columns: `type`, `nom` (name), `statut` (status), `numero_de_serie` (serial number), `lieu` (location), `organisation`, `contact` (e-mail address), the fields of the types by their name, `notes`, `garantie_jusquau` (end of warranty), `support_jusquau` (end of support), `licence_jusquau` (licence expiry), `sieges` (seats), `cout` (cost), `se_prete` (can be lent, yes or no). The export has the same ones: edit it, then import it again.
- Dates `31/12/2027` (day first) or `2027-12-31`; numbers `1 234,50` or `1234.50`.
- **Past imports** keeps the last 50: **See the elements** opens them in the list, **Undo** deletes those the import created and nobody touched since. The elements it changed keep their values.

### Inventory sources

**Inventory → Sources** (founders and the **Settings** permission): the inventory fills itself and stays up to date. Datick **only reads**: it controls nothing on the computers and installs nothing on them.

![The sources of the inventory: Intune and the GLPI agent, with what was read on a computer](/images/parc-sources.png)

- A device is recognised by its **serial number**; unknown, it is created with the type chosen for the source. A number the maker never filled (“To be filled by O.E.M.”) is ignored. If two elements carry the same number, the device is left aside and the source says so.
- **What the team wrote stays**: only an empty serial number and an empty contact are filled (the contact by the user's e-mail address). What the source says is shown apart, in **Automatic reading**: model, system, memory, disk, last user, compliance.
- **Not seen by the sources for 30 days** filters the list on the devices that disappeared.
- To take a device out of the inventory, set it to **Retired**: deleted, it would come back at the next reading.

- **Devices and readings** shows the devices the source has seen and its last 30 Intune readings, successful or not.

**Microsoft Intune** (**Preview** reads the first devices without writing anything, and says which would be created, recognised or left aside), read every six hours or with **Read now**:

1. In Entra ID, **App registrations → New registration**. Note the **application ID** and the **directory ID**.
2. **API permissions → Microsoft Graph → Application permissions**: add `DeviceManagementManagedDevices.Read.All`, then **Grant admin consent**.
3. **Certificates & secrets → New client secret**: copy its value.
4. In Datick, **Add a source → Microsoft Intune**. The secret is encrypted and is not shown again.

**GLPI agent** (Windows, macOS, Linux): add a **GLPI agent** source, copy its address and put it in the configuration of the agent:

```ini
server = https://ticket.example.com/api/inventory/…
tasks = inventory
```

The agent sends its inventory at its next contact, then every day. Datick only accepts the inventory of computers and asks the agent to turn off its other tasks (deployment, network discovery…). The address holds a secret: **New address** replaces it if it leaked. It takes a GLPI agent, which speaks JSON; FusionInventory, in XML, is refused.

### Consumables

**Inventory → Consumables** follows what is counted rather than named: toner, cables, mice. **Take out** and **Add to the stock** keep the quantity, the reason, the person and the ticket (**Reply** permission). The stock never goes below zero, even if two people take the last one at the same time.

![The consumables: quantity, threshold and moves](/images/consommables.png)

With **Alert from**, the founders are told when the threshold is reached (dashboard, and e-mail if the [e-mail of the instance](./instance) is set), once until the next refill.

### Equipment loans

![An element on loan: person, dates and return](/images/prets.png)

Tick **Can be lent** on an element's view (a laptop, a projector): **Lend or book**, in the **Loans** tab, gives it to a person, a contact or a team member, from one date to another (**Reply** permission).

- **Book**, **hand over**, then **returned**: the element goes *in use* when it leaves and *in stock* when it comes back, or *in maintenance* if it needs repair. The condition on return can be noted.
- Two loans of the same element **never cover the same day**, and an element that has not come back stays taken. The return date can change as long as nobody else has booked it.
- **Loans**, at the top of the inventory, shows the loans **in progress**, **late** and **past**, and what is **free over a period**.
- **Reminders**: the person gets an e-mail the day before the return, then at once and every week when it is late (if the [instance e-mail](./instance) is set). A late loan also warns whoever lent it, in the dashboard.

### QR code labels

**Label** on the record of an element, or **Labels** above the list (200 at most, following the search and the filters); for a few elements only, tick them then **Print the labels**. Each label carries a QR code, and the name, type and serial number of the element. Once scanned:

- **the staff**, signed in to this space, land on the record of the element;
- **everyone else** sees **Report a problem**: they sign in to the [member space](./member-space), and the ticket they open is linked to the element, even when it is not theirs. Before the sign-in, the page says nothing about the element. Without a member space, it invites them to contact the support.

The code of an element never changes: a label already in place stays valid. The printed address is the one of the dashboard: if it changes, the labels must be printed again.

### Licences and warranties

Each element can have an **end of warranty**, an **end of vendor support** and a **cost**. An element with a **number of seats** is a **licence**: it also has an **expiry date**, and **seats are assigned** to it (a contact or a team member, found by name or address, or another element, a computer for instance). The view shows the seats used and free, in red when there are more than the licence has; each assignment is in the history.

**Inventory → Licences and contracts** gathers all the licences (seats used, expiry, cost, and the cost of free seats under **Columns**) and leads to the [contracts](#contracts) of all the organisations, which have their own page under **Customers** since v23.4.

The **End dates → Expiring soon** filter shows what ends within 30 days (or has already ended) and the exceeded licences. Every morning, a job warns the founders (dashboard notification, and e-mail when the instance e-mail is set) **30 days then 7 days** before a warranty, a support or a licence ends, once per date.

## Custom objects

**Objects** follows what is neither a ticket nor a device: orders, contracts, vehicles, housing… For computers and software, use [the inventory](#inventory).

**1. Define a type** — **Settings → Custom objects** (**Settings** permission): a name, an icon, and its fields. A field is a text, a long text, a number, a date, a checkbox, a choice, a link or **another object** (an order names its vehicle, for example). The record is drawn on the right while you write. **Ready types** adds several at once: vehicle, premises, badge, subscription, door key. A type can be kept to some grades: for the others its objects do not exist, neither in the list, nor in the search, nor on a ticket. A type that still has objects cannot be deleted.

**2. Create the objects** — the **Objects** page appears in the menu as soon as a type exists. Each object has a name, the fields of its type and, if you like, a contact and an organisation. Each type has its list, whose columns are its fields: it can be searched, sorted, filtered (choices and checkboxes included) and exported; tick several objects to change their contact or organisation. On the record, a click on a value changes it; its tabs show its tickets, the objects that name it and its activity (who changed what, before and after). Writing needs the **Reply** permission.

**3. Link them to tickets** — on a ticket, **Links** tab, **Objects** first offers those of the requester or of their organisation. **Create an object for this ticket** writes a new one, in the requester's name and already linked.

![Objects to handle: dates near or past, required fields left empty](/images/objets-a-traiter.png)

**4. See what waits** — **To handle**, at the top of the list, gathers the dates that are near or past and the required fields left empty. A date appears there only if its field is **To watch**: you choose how many days before. The new date or the missing value is written on the spot.

- **CSV**: *Export* and *Import*, one type at a time, 5,000 lines at most. You choose what each column is, then the preview says line by line what will be created, changed or refused; nothing is written before. An import cannot be undone in one step. The columns `nom` (name), `contact` (e-mail address), `organisation` and those named after a field are recognised. An object with the same name (or the same `id`) is updated; an empty cell changes nothing. Refused lines are listed with their reason.
- **API v3**: [`/api/v3/objects`](./integrations#public-api) to feed them from a shop or a management tool.
- Types follow the export of the configuration and the [test space](./integrations#test-space); objects do not.
- Limits: 30 types, 40 fields per type, 50 objects per ticket. Objects are not shown to requesters in their space, and automation rules do not read them.

## Satisfaction survey

When a ticket is closed, the requester gets the **satisfaction survey** (**Satisfaction → Survey** in the menu; **Settings → Closing and satisfaction** leads there):

| | |
|---|---|
| **When** | At the closing (as before), or 1 h, 4 h, 1 day, 3 days, 1 week after |
| **Which one** | Datick's own: a single-use link to a page (`/enquete`) with the rating out of 5, a comment and up to **5 questions** (rating out of 5, yes / no, text, **NPS** from 0 to 10, **CES** from 1 to 7), which works for a Discord, e-mail or web requester; on Discord, the rating buttons stay. Or **a link to your tool** (the ticket number is added to the link) |

The link works once and expires after 30 days; the page only shows the ticket's subject and the questions. **Analytics → Reports** gives the **response rate** and the answers to the questions over the chosen period. The **NPS** (« would you recommend…? », one question per survey) gives the share of **promoters** (9 or 10), of **detractors** (0 to 6) and the **score** (promoters minus detractors, from −100 to 100); the **CES** (« it was easy to… », from 1 to 7) gives the average effort. Their standard wording is offered when the type is picked.

### The « Satisfaction » page

![The Satisfaction page: low ratings with nobody on them, then the figures of the period](/images/satisfaction.png)

In the menu, **Tracking → Satisfaction** (v22.2) gathers what is asked, what is answered and what is done about it:

- **Overview**: the low ratings nobody has taken, then the response rate, the average rating, the comments and the answers to the questions over the period, compared with the period before. Each count of ratings opens the answers behind it. A member who cannot see tickets only gets the figures, as in Analytics.
- **Answers**: every rating of the tickets you can see, received on Discord or through the page. The search and the filters (rating, comment, period, staff member, organisation, team) stay in the address. The CSV export is for founders and the **Audit log** permission.
- **Low ratings**: those at or below the low rating threshold. Each one is **to handle**, **assigned** to someone (told in their notification centre), **client contacted again** or **handled**. Its page keeps a follow-up note for the team and a history, and lets you write to the client: the message leaves through their channel and stays in the ticket. The permission to reply is needed. Several ratings can be assigned or marked as handled at once.
- **Survey** (founders and the **Bot settings** permission): the moment and the tool, the questions, four ready-made templates, and every version saved with its author and its answers. The preview shows the message and the page, on a computer and on a phone. **Try it on myself** sends you the survey as it is written, even before it is saved: the trial lasts one hour and counts in no figure.

**Changing a question does not change the answers received.** A client answers the questions sent with their link, and each answer keeps the wording of its question. In the figures, a question no longer asked is still shown apart.

If someone else saves the survey or the follow-up of a rating while you are writing, nothing is overwritten: you see their version and you choose. The follow-up note is erased with the comment when a ticket is anonymised.

## Organisations

![The page of an organisation: tabs and properties](/images/organisations.png)

**Organisations** menu: the client companies, departments or sites of your contacts (writing: founders and the **Settings** permission; the staff sees the names and the tickets).

The page is a **list**: search, filters, columns of your choice, sorting, CSV export, and several rows changed at once (team, manager). Each organisation has its own **page**: click a value to change it, and its tabs show its open tickets, contacts, contracts, portal and activity (who changed what, and when).

| | |
|---|---|
| **Overview** | What waits (account manager, contract, late tickets), the figures of the last 90 days, the current contract, the key people, the latest exchanges |
| **Attachment** | By the organisation's e-mail address **domains** (`acme.com`: every `@acme.com` contact joins it); **by hand** from the contact's card (the domain no longer moves them; « By the domain » goes back to automatic); or by **import** (`name;domains`, one line per organisation). Public mailboxes (gmail.com, outlook.com…) are refused as domains |
| **Sub-organisations** | One level (« Acme » → « Acme Lyon »): what targets an organisation covers its sub-organisations |
| **Hours** | A calendar of its own (its contract), which comes before the team's and the space's for business-hour deadlines |
| **SLA** | An objective with the **organisation** criterion (Settings → SLA and hours → Objectives) |
| **Team, manager** | Its tickets go to its team (if neither the subject nor a tag names one); its account manager can be notified (« the organisation's manager » recipient of notifications) |
| **Fields and notes** | Contract, phone… (20 free fields) and internal notes |
| **Contacts** | The tab attaches a contact and names the client-side **manager** and the **delegated administrator** |
| **Client space** | Who sees the organisation's tickets in the [member space](./member-space#the-tickets-of-one-s-organisation): nobody, its managers or all its members |
| **Monthly report** | A month's report (tickets opened and closed, first response, resolution, satisfaction, subjects, contract; sub-organisations included) downloads as a PDF from its card; ticked, it goes **on the 1st of each month by e-mail** to its manager (verified address of their account), computed with what they see |

### Contracts

On an organisation's page, the **Contracts** tab: a **block of hours**, a **number of tickets** or **unlimited** support, with a start date and, if needed, an end date.

| | |
|---|---|
| **Consumption** | Computed: the time spent on the tickets of the organisation and its sub-organisations during the contract, or the tickets opened during the contract; a bar shows the balance |
| **Contract SLA objective** | The organisation's tickets opened during the contract get this objective, and keep it even after the contract ends (an objective chosen by a rule comes first); see [Setting up an SLA](./setting-up-sla#contract-objectives) |
| **Hours of the SLA objective** | Optional, with an objective: the calendar its deadlines are counted on (else the organisation's, the team's or the space's) |
| **Alerts** | At the consumption threshold (80 % by default) and N days before the end (30 by default): a notification to the founders and the account manager, once each, in the log |
| **Renewal** | A contract **renewed at the end** is followed, the day after it ends, by a contract of the same length and the same block |

The contract in force is the one started most recently (the organisation's, else its parent's). The ticket view shows its balance under the organisation; the [member space](./member-space) shows it to the people who see the organisation's tickets (name, block, balance, end date; never the notes).

**All the contracts** (v23.4): **Customers → Contracts** menu, for every organisation at once. The views say what waits: **Current**, **Upcoming**, **Ending soon** (according to the contract's alert, with nothing planned after it), **Almost used up** (past its alert threshold), **Exceeded**, **Ended**, **All**.

The **page** of a contract shows what is left, its use month by month, the tickets that make it up (the ones you cannot see are only counted) and, if the block should run out before the end, the estimated date. Its history says who changed what, with the value before.

![The page of a contract: what is left and the hours spent per month](/images/contrat.png)

**Renew** prepares the next contract: same terms, dates that follow. The preview shows what will be created, a gap between the two contracts or a contract already set on those dates; nothing exists before you confirm, and a contract is renewed only once. The staff can read the contracts; creating, changing and renewing them stays with the founders and the **Settings** permission.

A ticket keeps its requester's organisation at the opening: it shows on the ticket view, filters the list (**Filter → Organisation**), is a condition of [automatic rules](./automations#automatic-rules). Moving a contact moves their open tickets.

## The ticket list

- **Views**: Open, **To answer**, My tickets, Unassigned, Urgent and Overdue; the others (Followed, Waiting, In progress, Closed, All) are in **More views**. Your own saved views come next.
- **Your views**: the “…” menu of a view renames it, opens it by default, pins it, shares it or deletes it. If you change the filters of an open view, **Update** keeps them in that view.
- **What is expected**: under the subject, each ticket says whether the requester is waiting for your reply, and since when, or whether you are waiting for theirs. The **Reply** filter (expected from us, expected from the requester) uses the same rule. An internal note does not count as a reply; a ticket on hold until a date waits for nobody.
- **Preview**: the button at the end of the subject (or the **p** key) opens the ticket beside the list, without leaving it; **j** and **k** move to the next or previous one. On a screen narrower than 1,280 px, it opens on top.
- **Filters**: those in use show as chips next to the search (“Status Open”, “Priority Urgent”), those of a view included; a click changes the value, the cross removes the filter. The others are behind **Filter**.
- **Without opening the ticket**: the status and the priority change from the row (**Reply** permission). With the priority matrix, the priority is computed: it does not change here.
- **Search** in subjects with combinable operators: `tag:VIP`, `from:name`, `before:2026-10-01`, `after:2026-10-01`, `status:waiting`, `priority:urgent`, `status:closed`, `assignee:me`, `subject:"password"`, `org:Acme` (with its sub-organisations; `org:none`), `team:N2` (`team:none`), `sla:breached`, `type:incident` or `type:request`, `field:"Country=France"` (custom field, value contained) (the French forms work too). **OR**: several values separated by commas (`tag:VIP,Gold`, `priority:urgent,normal`). **NOT**: a `-` before an operator or a word (`-tag:VIP`, `-team:N2`, `refund -card`). Switch to **Messages** to search the whole text of the conversations.
- **Typing mistakes**: when nothing matches, the search runs again with the closest known words and says so ("Nothing for “pritner”. Results for “printer”."). Only words from tickets you can see are used.
- **Sort**: a click on a column title sorts, a second one reverses, a third one removes the sort; **Shift + click** adds a column, three at most. **Width**: drag the right edge of a title (or use the arrow keys once on it); a double click restores the original widths. Both follow your account.
- **Search** (**Search** in the menu): one field for everything you may read, by type with the number of results — **tickets** (number `#42`, subject, requester, start of the value of a custom field), **messages**, **contacts**, **articles**, **organisations**, **inventory** (name, serial number, location) and **objects**. Words are searched in any order. A type you cannot read does not appear, not even as zero; a ticket, an article or a field that is restricted is neither shown nor counted.
  - **Filters** of the tickets and messages: status, period, team, priority, and who wrote the message.
  - **Address**: the search, the type, the filters and the page are in it. You can send it; your colleague sees the results with their own rights. The browser's **Back** button returns to the search.
  - **Keyboard**: **↓** and **↑** go from the field to the results, **Enter** opens.
  - **Last searches**: the last ten, which only you see, cleared one by one or all at once. They are forgotten after 90 days.
  - Beyond 1,000 results, the count stops at “1000+”. Words found in almost every message of a large space ask for a more precise word.
- **Palette** (`⌘K` / `Ctrl+K`): the pages, and the same results without the messages. **Search everywhere, messages included** opens the Search page.
- **Actions on several tickets**: tick them (or press **x**), then choose: assign to a person or a team, status, hold until a date, priority, tags, template, merge, close or reopen — each according to your permissions. **Nothing is done right away**: a window first shows the tickets that will change, those left aside and why.
- **A template sent to several**: the window shows the text each requester will receive, variables filled in, and what the actions of the macro will do. A field you are not allowed to see stays empty.
- **Split view** (Profile → Display): the list on the left, the ticket on the right, on a screen at least 1,280 px wide. The bar between them is dragged with the mouse or a finger, or moved with the keyboard (arrows; Home and End for the minimum and maximum; Enter or a double click for the default width). The right panel of the ticket view resizes the same way.
- **Dates and times** (Profile → Display): the time zone (the device's by default), the date order (the language's, day / month / year, month / day / year or year-month-day) and a 24- or 12-hour clock. A date without a time (a contract's end, a chart's day) stays the same day in every time zone. The member space keeps the requester's device language and time zone.
- **Synced preferences**: these settings, the theme, the interface, the split view, the open menu sections and the panel widths follow the account from one device to another.
- **My queue**: your tickets in three groups — a deadline missed or near, those waiting for a reply, then the rest —, from most to least urgent in each, with the preview beside (**p**); **Kanban**: tickets in columns ([details](#kanban)).
- **Team inbox**: the open tickets of one or more teams (yours; a founder picks among all) in four columns — not taken, mine, waiting, late on the SLA — with the ticket shown on the right. From the keyboard: **h**/**l** changes column, **j**/**k** ticket, **Enter** shows it, **a** assigns it to you, **o** opens the full view.

![The Search page: results by type](/images/recherche.png)

## Kanban

![The Kanban board, with a limit exceeded](/images/kanban.png)

![The Kanban cut into rows, one per person](/images/kanban-lignes.png)

- **Group by**: status, person, team or priority. The choice is kept on the device.
- **Rows**: cuts the columns into rows, by person, team, priority or organisation. Each row folds. Dragging a card to another row changes the person, the team or the priority, and the status at the same time if the column changes too. The organisation comes from the requester: it is not changed this way. The first 30 rows are shown, 300 at most.
- **Cards**: choose what they show (subject, people, deadline, team, organisation, tags, last message, how long the ticket has been in the column). For a priority, that time is not known.
- **Folded columns**: the button at the top of a column reduces it to its name and its total.
- Outside the grouping by status, or with rows, only open tickets are shown.
- **Move a ticket**: drag its card to another column, or use its **Move** button (keyboard, phone), which offers the columns, then the rows. Depending on the grouping, the ticket changes status, person, team or priority, with the same permissions as in the ticket view.
- **Workflow**: a forbidden status stays visible in the menu, with the reason of the refusal.
- **Close**: dropping a ticket on **Closed** asks for a confirmation.
- **By person**: a ticket assigned to several people is in the column of each. People without a ticket are hidden; a link shows them.
- **Filters and views**: the same as in the list. They stay in the address with the rows, the cards and what is folded: you can send it to a colleague. A view saved from the Kanban board also keeps how it is shown.
- **Two people at once**: if someone changed the ticket in the meantime, your move is refused and the board is brought up to date.
- **Limit per column** (**Settings** permission): a number of tickets not to exceed. Beyond it, the column says so; nothing is blocked. The limit counts every ticket of the column, even those your filters hide.

## Scheduled messages

![Scheduled messages, day by day](/images/messages-programmes.png)

**Scheduled** menu: replies written now, sent to the requester later.

- **Schedule**: find the ticket by its number, subject or requester, write the message, choose the date and time.
- **To send**: the messages to come, day by day. You can edit or cancel yours until they leave. Variables (`{{username}}`…) are filled in at that moment.
- **Past**: the messages sent, and those that did not leave because the ticket was closed.
