# Team and permissions

## Accounts

| Role | Access |
|---|---|
| **New** | Waiting page, no access, until a grade is given to them |
| **Support** | The dashboard, limited to the **permissions of their grades** — without a grade, no rights |
| **Founder** | Everything, on their server: settings, team, blacklist, transcripts, API keys… |

The **founder** of a server is the person who invited the bot (failing that, the owner of the server); they can name others. The **owner of the instance** is a founder on every server.

**Access through a Discord role**: members who have a *support* or *chief support* role chosen in **Settings → Sign-in and security** get an account when they sign in, with the associated grade. They lose it with the Discord role (checked at sign-in then every 5 minutes). Accounts managed by hand in **Team** are never touched by this sync.

At sign-in, a staff member with access to only one server lands straight on its dashboard.

## The overview

**Settings → Team → Overview** says what is waiting for someone, one subject open at a time, and lets you deal with it there:

- people **waiting to get in**, and those in the team **without any grade**, so without any right;
- pending or unanswered **invitations**, to **send again** (new link, valid for 7 days) or revoke;
- accounts **without two-factor authentication**, and those the space's requirement already blocks (founders);
- **access by tag** groups and **teams** where someone is missing (founders);
- people without a team, and accounts that have not come for **90 days**;
- the **absences** of the next 14 days, with how many open tickets each person keeps in their name.

The **Absences** tab plans them. The **History** tab says who changed what in the rights: roles, grades, permissions added or removed, groups, invitations, teams. It needs the `view_audit` permission, like the log it comes from.

## The list and a person's record

**Settings → Team → People** lists the staff, with a search and filters. It is open to founders and to the `manage_users` permission. A click opens the person's **record**:

- their **grades** and **role**; a grade given or removed is **shown** first: what the person will be able to do or no longer do, and how many open tickets they will see. Nothing changes before **Apply**; making someone a **Founder** asks for a confirmation, since they will have every right;
- **What this person sees**: their rights in short, then one by one with the grade that gives them. **Can they see this ticket?** answers for a given ticket, and says why: missing right, grade, reserved tag or confidential ticket;
- their absences, the history of their rights and, for founders, their activity.

![A person's record: what they see and where their rights come from](/images/equipe-personne.png)

## Inviting someone

The **Invite** button of the **Team** page sends an invitation by e-mail, with the role (*Support* or *Founder*) and, for support, a grade, since without a grade they have no rights. The person gets a link valid for **7 days**, usable **once**:
- without an account, they create one (name and password), the address being confirmed by the link;
- with an account that already uses this address, they sign in first, then come back to the invitation;
- already signed in, that account joins the team.

The invitation leaves through the [instance e-mail](./instance), which must be set up. The list shows pending, accepted, revoked and expired invitations; **Revoke** cancels a link not used yet, and inviting the same address again replaces the pending invitation. Only a founder invites a founder; a member with the `manage_users` permission invites to the support role, with a grade whose permissions they already hold. An invited member is managed by hand: the Discord role sync never removes them.

## Grades

A grade is a set of permissions. Every action of the dashboard and of the Discord commands is checked on the server side.

| Permission | Allows |
|---|---|
| `view_tickets` | Seeing tickets, notes, history, search, notifications |
| `reply_ticket` | Replying, noting, scheduling, renaming, changing the priority, status or subject, tags |
| `claim_ticket` | Taking or releasing a ticket, assigning it, handing it to a team, escalating it |
| `close_ticket` | Closing or reopening a ticket |
| `manage_participants` | Adding or removing participants |
| `create_ticket` | Opening a ticket for a member |
| `view_transcripts` | Reading transcripts |
| `manage_users` | Giving grades (not to oneself, nor a grade more powerful than one's own), inviting to the support role |
| `manage_grades` | Creating and editing grades, restricting who can see a ticket |
| `manage_settings` | Tags, FAQ (all staff can read it), fields, checklists, incidents, server health |
| `manage_rules` | Writing the [automatic rules](./automations#automatic-rules) |
| `approve_kb` | Accepting or refusing an article before it is published |
| `manage_costs` | Seeing and changing costs, rates and budgets |
| `view_audit` | Reading the log and the figures of the whole team |

### Creating or changing a grade

![A grade: its rights by domain](/images/grade.png)

**Settings → Grades** opens the list, then each grade has its page. Rights are sorted by domain (tickets, knowledge base, follow-up and costs, administration), each with a sentence saying what it opens.

- **Start from a template**: *Read only*, *Support*, *Senior* or *Team manager*. Nothing is created until it is saved. Without any grade, the list offers to create at once those you tick; no one receives them automatically.
- **Copy** an existing grade, or **compare** all the grades side by side.
- **Before saving**, the page says **who gains and who loses what**. A right a person keeps through another grade is not counted as lost.

An update never changes anyone's rights.

A grade can have a **parent**: members of the parent also see what the child grades see. A ticket **restricted to a grade** is only visible to that grade, its parents and the founders — on Discord too, where its channel is closed to the others.

## Reserve tickets for part of the team

**Access by tag** (founders, *Settings → Team and security*): groups of staff members, tied to one or more **tags**. A ticket carrying one of these tags is only visible to the members of the group and to the founders, everywhere: list, ticket view, search, statistics, notifications, Discord commands, ticket channel. Useful for an Accounting, Moderation or Partnerships team…

The list says how each group stands: without a tag it limits nothing, without anyone only the founders see its tickets. Each group has its page: its tags and people on the left; on the right, before saving, **who will see more tickets and who will see fewer**.

## Teams and their queues

**Team → Teams** (founders) groups the staff into teams (« Billing », « Tech »…), up to 30:

| Setting | |
|---|---|
| **Members** | The space's staff who are part of it (a person can be in several teams) |
| **Subjects and tags** | A new ticket of one of these subjects, or carrying one of these tags (set by [subject rules](./tickets) or by an [e-mail address](./integrations#tickets-by-e-mail)), goes to the team |
| **Assignment** | *None*: the ticket waits in the team's queue. *In turn*: each member in turn. *By load*: to the member with the fewest open tickets |
| **Cap** | Open tickets per person at most; beyond it, the next one is chosen (0 = no cap) |
| **Internal time limit (OLA)** | Set in **Settings → SLA and hours → Objectives**, with a link from the team. The time the team gives itself for a ticket, counted **from when it came to the team**, in business hours of its hours, paused while waiting for the requester; with its escalation levels (for example « at 100 %, hand to the Level 2 team ») |

Automatic assignment skips members who are **away** or **on holiday**, those who **cannot see** the ticket (grade, roles tied to tags) and those at the cap; if nobody is available, the ticket stays in the team's queue. **Confidential** tickets are never routed. The assignment is noted in the ticket's journal and the person is told as for a manual assignment.

### Support levels and escalation

A team can have a **level** (1, 2, 3…: *Level* in its settings). On an open ticket, **Escalate to level N** (assign permission) hands it to the team of the **next level** — the lowest one above its team's; a ticket without a team, or whose team has no level, goes to the lowest level. A **reason** is asked for: it is written as an internal note and in the log. The assignees let go of the ticket (unless **Keep the assignees**), and the new team assigns it as it usually does. A [rule](./automations#automatic-rules) can escalate too (**Escalate to the next level** action). A confidential ticket never changes team.

In **Analytics → Reports**, the **Escalated** column counts, by team, the tickets it sent up and their share; for the other groupings, the tickets escalated at least once. It is in the exports.

### Skills and languages

![Skills of the space and of the staff](/images/competences.png)

**Team → Skills**: the founders create the skills of the space (« Network », « Accounting »…) and say who has which; everyone gives the **languages** they answer in. A ticket **asks for** skills: those of its **subject** (set further down on the same page; a category covers its sub-categories), those a [rule](./automations#automatic-rules) adds (**Skill asked for** action, to put before the **Team** action) and those added on the ticket view (**Reply** permission).

A team that assigns by itself first picks among the members who have **all** the skills asked for, then among them those who **speak the requester's language** (that of their messages, when the bot answers everyone in their own language). If nobody fits, the whole team stays possible, as before. Skills and subjects are part of the [configuration export](./integrations#backing-up-the-configuration); who has which skill stays specific to the space.

Each member finds the tickets of their teams in **My queue → My teams**. The ticket view shows its team and lets you change it (assign permission): giving the ticket to a team that assigns hands it right away to one of its members if nobody has it. The ticket list filters by team or « No team ». Deleting a team leaves its tickets, without a team.

## Two-factor authentication

![Profile, Security: ways to sign in, two-factor authentication and sessions](/images/profil-securite.png)

- Everyone can turn on **2FA** (TOTP app) in their **Profile**, with 10 backup codes, and add **passkeys** there (v11): fingerprint, face, device PIN or security key, to sign in without a password or instead of the code.
- **Profile → Overview → Security of my account** says what is missing and leads there: no two-factor authentication, recovery codes running out, only one way to sign in, sessions unused for 30 days, sign-ins stopped at the code. It is advice, seen by the person alone. **Profile → Security** holds the ways to sign in, two-factor authentication, passkeys and sessions.
- A founder can **enforce** it for founders or for all the staff (**Settings → Sign-in and security**).
- **Sign-out after inactivity**, adjustable (15 minutes to 8 hours).
- **Offline reading** (v15.0), not allowed by default: once allowed here, everyone turns it on in their Profile, device by device. Without a network, the dashboard then shows the text of the last 30 tickets they opened ([what is kept](./security#offline-reading)).
- A sign-in from a **new device** sends a DM to the account holder.

## Day-to-day organisation

- **To do now**, at the top of the home page: your tickets late or soon to be, the replies waiting for you, the unassigned tickets of your teams, the approvals asked of you (tickets, changes, board, articles), your overdue tasks, your reminders, and for a support member the tickets without a new message for 4 h. Each line leads to the right place; an empty group is not shown.
- **Planned for today**: what the day still holds, hour by hour (tasks, reminders, deadlines of your tickets, scheduled messages, changes you lead, board meetings, planning slots), and who is away in your teams. When nothing is left, the next thing planned within seven days.
- **What moved**: what the others did over the last three days on the tickets you have or follow (message received, reply, note, priority, team…), without the text of the messages. **Latest tickets** shows the latest tickets of the space instead.
- **Figures of the space**, at the bottom of the home page: four always in sight, the others by subject (times and satisfaction, activity, priorities, arrival hours, team), one open at a time and kept in the address.
- **Availability** (available, busy, away) under one's name in the menu, **holiday mode** and **planned absences** (Profile for oneself, Team for others).
- **My activity**: all of one's figures on one page (tickets closed and taken, replies, first reply, ratings, time spent, place in the month), over 7, 30 or 90 days, this month, last month or since the beginning, compared with the period before and with the team. Below: the trend over 12 weeks, the last 8 weeks day by day, the ratings received and the last tickets. The **goal of the month** is that of the space (50 tickets handled) or your own, which only you see. The former “My stats” page leads to it.
- **Team → Statistics** (founders): everyone's figures for the current month or the last one, compared with the month before.
- **Analytics**: volume, response times, satisfaction, period comparison, reopenings, time spent, [reports](#reports), [report builder](#the-report-builder), [NOC mode](#noc-mode), exports, and weekly and monthly reports. The page opens on a [gallery](#the-report-gallery); the reports are in four groups (**Activity**, **Deadlines and quality**, **Team**, **Reports**). The **period** is chosen once, at the top (today, this week, this month, 7, 30 or 90 days, 12 months, custom dates of a year at most): it applies to all of them, except the forecast and the current state of open tickets, and stays in the page's address.

![My activity: one's own figures, week by week](/images/activite.png)

## Writing to the whole team

**Newsletter** menu (founders, space linked to Discord): a Discord private message to the whole team present. People on holiday are not told, and an account without Discord cannot receive it: the page names them before the sending.

![The page of a message: who received it, who missed it and why](/images/newsletter.png)

- **Write a message**: the text on the left, the message as it will arrive on the right. **Send me a test** writes to you alone.
- **Now** asks for a confirmation, with the number of people. **Later** schedules it; you can change or cancel it until it leaves, and the list of recipients is made at that moment.
- **The page of a message** says who received it, who missed it and why. **Retry the failures** writes only to those who did not receive it. **Stop the sending** leaves the message to those who already have it.
- If Datick restarts during a sending, the rest leaves by itself and nobody receives the message twice. Whoever Datick was writing to at that moment is marked **Uncertain** and is not written to again.

One sending a minute at most, 2000 characters title included.

## Dashboards

**Boards** menu: it opens on the last board looked at on this device. **All boards** lists them, with who sees them and what is wrong (a block aimed at a deleted team, for instance); **Wall screens** sets the screens of the [NOC mode](#noc-mode).

### Composing a board

![A board being composed, with the real figures](/images/tableau-modifier.png)

**New board** offers six boards ready to use: **My day**, **Following a team**, **Following a client**, **Urgent matters**, **Support quality**, **Outages and requests**; you can also start from nothing. The board shows at once with your real figures, and nothing exists before you save it.

| Block | What it shows |
|---|---|
| **A number** | Open tickets, open and unassigned, my open tickets, waiting for the requester, SLA objectives breached, tickets created or closed over the period |
| **Curve** | Tickets created and closed, day by day |
| **List** | Open tickets, urgent first |
| **SLA objectives met** | The share of times met, for first response and resolution |
| **Satisfaction** | The average, the share of 4 or 5, the distribution |
| **First contact resolution** | See [the calculation methods](#calculation-methods) |

- **Move**: by the handle with the mouse, by the two arrows of the block with a finger, or with the arrow keys when the handle is focused.
- **Set a block**: click its title. You choose what it shows, its title, its width, its period and which tickets it covers (team, organisation and its sub-organisations, priority, type, subject).
- **For every block**: one team, one organisation or one period given to the whole board at once.
- **Previous versions**: every save keeps the version before (the last 20); taking one back puts it in the editor, to be saved.

Under a number, **See tickets** shows the ones behind it.

### Sharing

A board is **for you**, **shared with a team** you belong to, or (founders) **with all the staff**; the editor says who will see it. Only its author changes it; the others can make a copy of their own. Figures are always computed for **whoever looks**: a ticket someone may not see is neither counted nor listed for them.

## Reports

![Reports: volume, times, satisfaction by team](/images/rapports.png)

### The report gallery

**Analytics** first shows every report, each with the question it answers, and a search. You open one at a time; **All reports** goes back to the gallery. It also holds:

- **Needs attention**: the scheduled sendings that did not leave, with the reason;
- **Saved reports**: the tables of the report builder kept under a name, yours and those shared with the staff;
- **Ready-made tables**: the load by team, times by priority, a year month after month, each organisation, the busiest days, the channels, the subjects that drag on.

The **Weekly report** and the **Monthly report** (founders and the **Audit log** permission) can be read here before they leave in their channel; the monthly one also downloads as a PDF, for the month chosen.

### Reports by group

**Analytics → Reports → Reports by group** groups the tickets opened over the period chosen at the top of the page:

| Group | |
|---|---|
| **By team** | The [teams](#teams-and-their-queues), plus « No team » |
| **By category** | The subject's category: a sub-category (« Billing › Refund ») counts in its category |
| **By subject** | The full subject, sub-category included |
| **By channel** | Discord, e-mail, or web (member space and widget) |
| **By type** | Incidents and requests, if the space uses [types](./tickets#types-incident-or-request) |
| **By organisation** | The requesters' [organisations](./tickets#organisations), plus « No organisation » |
| **By person** | The first assigned person, plus « Unassigned » |
| **By priority** | Low, normal, urgent |

For each group: tickets opened, closed, still open, median and **90th percentile** first response time, median and 90th percentile time to close, average rating (and number of ratings), time spent, escalated, and **first contact resolution**: the share of the closed tickets that were closed with **a single answer** of the staff (internal notes do not count) and never reopened, among the closed tickets that got at least one answer. The same table downloads as **CSV**, **XLSX** (Excel, LibreOffice, Numbers workbook) or **PDF**. It can also [leave by itself by e-mail](#scheduled-reports). The figures only count the tickets the person may see: a confidential ticket or one restricted to a grade stays out for the others; tickets merged into another are counted once.
- **Public statistics**: a message refreshed every hour in a channel of your choice — see [Automations](./automations#public-statistics).
- **Log**: every action, with its author and its source (dashboard, Discord, automation, API), filterable and exportable.

### The report builder

**Analytics → Builder** puts together your own table:

- **Rows**: a grouping, those of the reports plus **State** (open, closed), **Month**, **Week** and **Day of the week** (opening date).
- **Columns**: the chosen **measures** side by side, or a **second grouping** for a **cross table** (for instance team × priority), with one measure. Beyond 20 columns, the smallest ones are gathered in « Others ».
- **Measures**: tickets opened, closed, still open, first response and resolution (**median** and **90th percentile**), average rating, response and resolution **on time** against the SLA, time spent.
- **Compare with the previous period**: each figure shows its value over the period of the same length just before, and the change (green when it improves, red otherwise). Grouped by month, week or day, only the **Total** row is compared.

The choice is in the page's address: **Copy link** shares it. **Save this table** keeps it under a name in the gallery, for you only or, for founders and the **Audit log** permission, shared with the staff. Only the choices are kept: everyone sees the figures of the tickets they may see. The table exports as **CSV**, **XLSX** or **PDF**. Like the other reports, it only counts the tickets you may see.

### Scheduled reports

**Analytics → Scheduled reports** (founders and the **Audit log** permission) holds what leaves by itself by e-mail. A sending is written on its own page, in three parts:

- **Content**: all the figures by group, a table of the report builder, or the monthly report as a PDF; the period covered and the format (**XLSX**, **PDF**, **CSV**);
- **Sending**: every week on the day chosen, or every month from the 1st to the 28th, at the time and in the time zone chosen;
- **Recipients**: 20 addresses at most. Founders write to any, the others to their own confirmed address.

On the right, the e-mail and its attachment as they would leave now, and the next three dates. **Send me a test** sends it to your own address; **Send now** sends it to its recipients without changing the next date. A sending is **paused** from the list. The figures are those its **author** may see; the monthly report counts every ticket, and stops leaving if its author loses that right.

**Sending history** keeps a year: when, to whom, and the result. If an address is refused, the others still get the report, and the reason is written. Founders also see the weekly and monthly reports posted in Discord and those of the organisations. The file sent is not stored.

### The tickets behind a figure

A figure with a dotted underline opens: it shows the tickets it counts, most recent first (200 at most). This works in the reports, the report builder, the comparison between periods, the reopenings and **Show the figures** under the charts. A rate of SLA deadlines met opens the tickets that **missed** theirs. The list only shows the tickets you may see.

To work on this data in another tool: [Power BI, Excel and Metabase](./integrations#power-bi-excel-and-metabase).

### Workload forecast

**Analytics → Forecast** tells how many tickets to expect over **2 or 4 weeks**, for the whole space or one team:

- the **expected total** and its range, compared with the days before;
- the tickets **still open at the end**, at the current closing pace;
- the **time to plan**, if time spent is recorded on at least 10 closed tickets;
- the **busiest day**, and the days when people are away.

![The workload forecast](/images/prevision.png)

The calculation is simple: the average of each day of the week over the last 12 weeks, where the most recent count more. The range holds 8 days out of 10. The page also says how far off the method was over the last four weeks. An unusual event (outage, launch, sales) cannot be guessed. It needs **28 days** of tickets; before that, no figure is shown. The table exports as **CSV**, and only counts the tickets you may see.

### NOC mode

**Analytics → NOC mode** opens a screen without the menu, readable from a distance, for a wall screen: open tickets and those with nobody assigned, **without a first response** (and how long the oldest has waited), **SLA objective missed** and less than an hour from the deadline, urgent priorities, tickets opened and closed **today** with today's median and 90th percentile first response, **major incidents** in progress, load **per team** and the tickets waiting the longest. It refreshes every 30 seconds and a few seconds after a ticket changes. **Full screen** (or the **F** key) fills the screen; **Esc** leaves it.

**Setting a screen**: **Boards → Wall screens** (or the button in NOC mode). The preview shows the screen with the figures of the moment.

![A wall screen: its settings and its preview](/images/ecran-mural.png)

| Setting | What it does |
|---|---|
| **Views** | Up to 8, shown one after the other: the figures of the moment, for the whole support or one team, with the chosen blocks in the order you want, or one of your boards |
| **Levels** | From which number a figure turns orange, then red, with a sign |
| **Display** | The text size, how long each view stays, and hiding ticket subjects if visitors walk past |
| **Name and sharing** | For you, a team, or (founders) all the staff |

Each screen has its address (`/noc?ecran=…`), to open on the wall computer; a change made from a desk gets there by itself within five minutes. The arrow keys go from one view to the next, and the rotation can be stopped on the current view. With no screen chosen, `/noc` shows the display described above. A screen shows what **the account signed in on it** can see: use an account without access to confidential tickets.

### Calculation methods

| Figure | Calculation |
|---|---|
| Tickets counted | Those **opened** during the period, without tickets merged into another or those the person may not see |
| First response | From opening to the staff's first reply to the requester; internal notes do not count; only tickets that got a reply are included |
| Resolution | From opening to closing, for closed tickets; in hours, to one decimal place |
| Median | The middle value; with an even number of values, the average of the two middle ones |
| 90th percentile | **Nearest-rank** method: the smallest value such that at least 90% of the tickets took this long or less (out of 10 tickets, the 9th fastest) |
| On time | Share of tickets whose [SLA policy](./setting-up-sla) objective was met, among those that had this objective and reached it |
| Average rating | Average of the ratings (1 to 5) left on the group's tickets |
| Time spent | Sum of the time logged on the group's tickets |
| Totals | Computed again on all the tickets concerned: the median of the total is neither the sum nor the average of the medians |
| Previous period | The period of the same length just before the chosen one |
| NOC mode, « today » | Since midnight, server time; « at risk »: response or resolution deadline within the hour, paused tickets excluded |

These methods are also listed under the reports, in **Calculation methods**.
