# Setting up an SLA

An SLA, here, means **deadlines met or not** on each ticket: first response, next response and resolution. This guide sets them up step by step; the detail of each setting is in [Tickets → SLA objectives](./tickets#sla-objectives).

Everything is set in **Settings → SLA and hours**, in six tabs: overview, objectives, templates, hours, try-out, history. To start quickly, open **Templates**: three tables of time limits, five objectives and four sets of hours already written. Nothing is created before you save.

## 1. Business hours

**Settings → SLA and hours → Hours**: opening days and hours, time zone, public holidays. Deadlines count in these hours: 8 business hours opened on Friday at 5 pm fall on Monday afternoon. A team working other hours has its own (**Team → Teams**).

The page of a calendar shows beside it the month it gives, says whether it is open and where it is used, and answers **When does a time limit end?**: write a time limit and a start, it gives the day and time of the deadline, even before saving.

## 2. The objectives

**Settings → SLA and hours → Objectives**. A common example:

| Objective | Criteria | First response | Resolution |
|---|---|---|---|
| Urgent | Urgent priority | 1 h | 8 h |
| Incident | Incident type | 4 h | 3 days |
| Standard | none (all the others) | 1 day | 5 days |

The **Time limits by priority** table gives the three times of each priority, saved in one go; an empty line follows « All the others ». The objectives that depend on a type, a channel, a subject or an organisation are below, in **Objectives with criteria**. Each one opens on its own page: the tickets concerned, the time limits, the hours counted and the escalation, one part at a time.

**Next response** (optional): once the first response is given, each time the requester writes and waits, the staff has this long to answer. It counts from their oldest unanswered message (a second message does not push the deadline back) and stops at the staff's reply. It is also the **communication frequency** objective: a requester who follows up never waits longer than this.

A ticket takes the **most precise** objective that fits it (most criteria met, then the order of the list). Resolution stops while the ticket waits for the requester. For a special customer, a [rule](./automations) can choose the objective: « if the organisation is *Gold Customer*, then SLA objective *Gold contract* ».

### Try before saving

On the page of an objective, **Try on a ticket** takes the objective as written, saved or not. Choose a real ticket, or describe one (priority, type, channel, subject, organisation, team, opening date): Datick gives the objective chosen and the reason, each deadline, the moment of each escalation, and what rules out the other objectives. Nothing is changed. The **Try-out** tab does the same with the saved objectives.

### Contract objectives

Simpler than a rule: an organisation's [contract](./tickets#contracts) can name its **SLA objective** and, if needed, the **hours** its deadlines are counted on (24/7 support, for instance). A ticket's objective is chosen in this order:

1. the objective set by a **rule** (as long as it exists and stays active);
2. the objective of the **contract** in force **on the day the ticket was opened**: the ticket's organisation's, else its parent's; among several, the most recently started of those with an active objective;
3. else the **most precise** objective by its criteria.

The contract's dates are included (start and end). A ticket opened before a contract starts, or after it ends, follows the usual choice. **When a contract ends**, the tickets opened during it **keep** its objective and its hours until they are closed: what was promised at the opening is kept, and the deadlines do not move. Creating, editing or deleting a contract recalculates the organisation's open tickets (sub-organisations included); a **renewed** contract gives its objective to the tickets opened since the previous one ended.

The ticket view (**SLA objectives**) says which objective applies and which contract gave it, whether its hours count the deadlines, and whether the contract has ended since.

## 3. Escalation

In each objective, add **escalation levels**: at 75 % of the deadline, notify the team; at 100 %, raise the priority and add a manager as a watcher; at 150 %, hand the ticket to another team. Each level follows the first response, the **next response** or the resolution; for the next response, it starts again with each new message from the requester. A level whose time limit is not set never plays: the page says so.

The **internal time limit** of a team (OLA) is set in the same place, under **Internal time limits of the teams**: how long it has once the ticket reaches it, with escalation levels of its own.

## 4. Follow up

- **Overview**: the tickets about to be overdue and those overdue, the share met over 30 days, for each objective, team and status. **To be set** points out what is missing: tickets without an objective, a calendar with no public holiday ahead, an objective never chosen, breaches nobody is told about.
- **History**: every breach and every escalation of the space, with how late it was, filtered by objective, team or period, exported as CSV. Tick breaches to justify them together.
- The ticket view shows the deadlines and their state; the list filters **SLA breached**.
- **SLA history** (ticket view → SLA objectives): each pause and resumption (with the time spent waiting), each breach dated at its deadline, each next response given in time.
- **Justified exception**: a breach the team could not help (a supplier outage, a requester out of reach) is marked **Justify** in the history, with a reason. It takes the « Settings » permission; the justification goes to the journal and can be removed.
- **Analytics → SLA view → SLA compliance**: over the chosen period (and per objective, team or contract), the objectives met, breached and justified. Compliance = met ÷ (met + breached − justified): a justified breach does not count against the team. The **By contract** table splits the tickets by the contract that gave their objective (« No contract » for the others); the team's internal time limit (OLA) is not counted there.
- **Boards**: an « SLA objectives met » widget per team or organisation.
- **Analytics → Reports**: rate met per subject, team, organisation, over the period of your choice, in XLSX or PDF, and scheduled every week by e-mail.
- The [public report](./member-space) can show the share of tickets handled on time.
