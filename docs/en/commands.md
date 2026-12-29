# Discord commands

Commands are for the staff, on an active server. They follow the same rules as the dashboard: the account must be *support* or *founder*, a *support* needs the grade permission shown, and in the channel of a restricted ticket, only those who can see it can act. Founders have every right.

Discord shows the descriptions, options and choices of the commands **in the language of each person's Discord app**: English, French, Spanish, German, Italian or Portuguese (English for any other language). Command names stay the same everywhere (`/reply`, `/claim`…)

The **replies of the bot to the staff** (commands, buttons, `/setup`) and its messages in ticket and log channels follow **Settings → Name, language and messages → Bot language for the staff**: French (default), English, Spanish, German, Italian, Portuguese, or **automatic** — each person's Discord language for what only they see, the server's for what everyone sees. It is independent of the language of the messages to members. Detailed error messages coming from the dashboard (move, merge…) stay in French.

## Setting up the server: `/setup`

For **founders** (and the owner of the instance), visible to members who have *Manage Server*. A three-step wizard, in a message only you can see:

1. **Staff roles**: support roles and, optionally, chief support;
2. **Categories**: one per status (*Open*, *Waiting*, *In progress*), existing ones or **created by the bot**, hidden from everyone but the staff;
3. **Panel**: a message with an « Open a ticket » button in the chosen channel, or nothing.

The settings go through the same checks as the dashboard and show up in **Settings → Change history** (source « /setup wizard »). The rest — subjects, messages, grades, FAQ — is set in the dashboard.

## In a ticket

| Command | Permission | Effect |
|---|---|---|
| `/reply` | `reply_ticket` | Replies to the member under your name (text and/or file) |
| `/areply` | `reply_ticket` | Replies anonymously, shown as « Support » |
| `/template` | `reply_ticket` | Sends a reply template (autocomplete, the subject's templates first); applies its actions if it is a macro |
| `/note` | `reply_ticket` | Adds an internal note, never sent to the member |
| `/claim` · `/unclaim` | `claim_ticket` | Adds yourself to the assignees, or removes yourself |
| `/priority` | `reply_ticket` | Low, Normal or Urgent |
| `/moveticket` | `reply_ticket` | Changes the status: Open, Waiting, In progress (the channel changes category) |
| `/rename` | `reply_ticket` | Changes the title — the channel always carries the same name |
| `/adduser` · `/removeuser` | `manage_participants` | Adds or removes a participant, told by DM |
| `/vocal` | `reply_ticket` | Opens (or closes) the ticket's temporary voice channel |
| `/merge` | `close_ticket` + `reply_ticket` | Merges the ticket into another open ticket of the same member |
| `/decouper` | `close_ticket` + `reply_ticket` | Makes a new ticket of the same member with their last messages (`sujet`, `messages`: 1 to 20), like **Split** on the dashboard |

Channel buttons: **Transcript** needs `view_transcripts`, **Close** needs `close_ticket`.

### The ticket's card and its buttons

The opening message, pinned in the channel or thread, carries a card: status, priority, people and team, running time limit. It follows the ticket wherever it changes (Discord, dashboard, rule, API): changes close together are grouped into a single update, a few seconds later.

Under the card, the same actions as in the dashboard, with the same grades, the same workflow and the same required fields:

| Button | What it does | Permission |
|---|---|---|
| **Take / Leave** | Take the ticket, or give it back | `claim_ticket` |
| **Reply with a template** | Pick a template, see the text as it will leave and the actions that follow, edit it, send it | `reply_ticket` |
| **Status** | The statuses the workflow allows; those it does not, with the reason | `reply_ticket` |
| **Priority** | The priority, or its level when the urgency × impact matrix is on | `reply_ticket` |
| **Assign** | A person who can see the ticket, or a team | `claim_ticket` |
| **Wait until** | Tomorrow, in 3 days, in a week, or a date | `reply_ticket` |
| **Note** | An internal note the requester never sees | `reply_ticket` |
| **More** | What was taken off the bar, propose a solution, hand over to the next level, change the title, open a voice channel, open in the dashboard | depends on the action |

Choices and answers are seen only by the person acting, in their language. One choice is open at a time, for 15 minutes. If somebody else changed the ticket meanwhile, nothing is overwritten: the bot says so and offers the choice again. The card shows no custom field, note or message.

The buttons are chosen in **Settings → Channels and categories → Ticket buttons**: *All*, *The essentials* or *As before* (Close and Transcript only), then button by button, with a preview. Tickets opened before v23 keep their two buttons, which still work.

![The ticket's buttons: three ready choices, then one by one, with their preview](/images/boutons-ticket.png)

## Elsewhere on the server

| Command | Permission | Effect |
|---|---|---|
| `/contact` | `create_ticket` | Opens a ticket to contact a member (message, optional subject) |
| Right-click a message → *Apps* → **Créer un ticket** | `create_ticket` | Turns a message from a public channel into a ticket with its author |
| `/reopen` | `close_ticket` | Reopens a member's last closed ticket |
| `/oldtickets` | `view_tickets` | Paged history of a member's tickets |
| `/gettranscript` | `view_transcripts` | Temporary link (10 minutes) to a transcript |
| `/blacklist` | chief support or founder | Add, remove, list the members blocked on this server |
| `/staffstats` | chief support or founder | Detailed statistics per staff member |

::: tip Hiding the right-click
Discord shows « Créer un ticket » to everyone. To reserve it to the staff: Server Settings → *Integrations* → your bot → *Créer un ticket* → allowed roles.
:::

## For members

| Command | Effect |
|---|---|
| `/mestickets` (in DM with the bot) | Their tickets on every server, and the record of each — also through the **My tickets** button of the DMs |

The list shows **open** tickets, then those **closed in the last 30 days**, eight per page. **Choosing a ticket** opens its record: where it stands, the last five messages, and what the person can do now.

| On the record | Who, when |
|---|---|
| **Reply or attach a file** (a window, five files at most) | The requester and the participants, ticket open |
| **It's solved** / **Not yet** | The same people, when a solution is proposed |
| **Close my ticket** | The requester |
| **Reopen my ticket** | The requester, within the time set after closing |
| **Rate** from 1 to 5 stars | The requester, when the survey was sent and awaits an answer |
| **View on the web** | When the member space is open |

The record never shows an internal note, a restricted field or the name behind an anonymous reply. Each click reads the ticket again: an old button says why it no longer does anything. A blocked member can read their tickets but not write in them.
