# Member space

The dashboard calls it the **client space**: the web page where everyone finds their tickets.

Members sign in on **`/espace`** of your domain — with Discord, or **without a Discord account** through a link received by e-mail — and find all their tickets, open and closed, on each of your servers — including those where they were added as participants. The space comes in **six languages** — English, French, Spanish, German, Italian, Portuguese: the browser's language (English for any other), changeable at the bottom of the page. Error messages and the downloaded conversation follow the same language.

- **Waiting for you**: at the very top, and only when there is something — reply to support, confirm a solution, give an agreement asked by e-mail at the sign-in address (the same answer as through the link received, once only).
- **Search**: a single search finds the **services** of the catalogue and the help **articles**, on the list of tickets, the Help tab, the opening of a ticket and the home page. It only shows what the person can already see.
- **Where your request stands**: simple steps at the top of each ticket — received, being handled, waiting for you, resolved. A custom status follows the built-in status it behaves like; its name stays within the team. When support is waiting for something other than the requester's reply, the step says « On hold » and that there is nothing to do.
- **What is new**: each ticket of the list says its latest news (« Support replied on… »), with **New reply** until it has been read on this device. From six tickets on, a field searches them; finished tickets fold.
- **Follow**: a status written for them (« waiting for your answer », « being handled »…), the conversation with the staff, the rating they gave, a download of the exchange.
- **Reply** from the web, exactly as by DM (same limits, same channel on the staff side).
- **Files**: when opening a ticket or answering, the member attaches up to 5 files, with the same rules as the [e-mail attachments](./integrations#tickets-by-e-mail) (size, total space, refused types, retention, copy in the Discord channel). The ticket's files can be downloaded again from its page. The member can also **record** from their browser a **screenshot**, a **video of their screen** (90 seconds at most) or a **voice message** (3 minutes at most): the recording joins the files and goes the same way; nothing leaves the browser before it is sent.
- **Open a ticket**: server, subject, the subject's fields and form, with FAQ entries that look like the request suggested while typing.
- **Help**: each server's FAQ, searchable, with a link to its [public knowledge base](#public-knowledge-base) if it is online. Under each article, members say whether it **helped**, and if not what is missing: the team reads the feedback, never their name.
- **Direct link**: a « View on the web » button under each DM tied to a ticket.

## The home page

Without any setting, a client arrives on the list of their tickets. In **Settings → Client space → Clients' home page** (founders and the “Settings” permission), you compose the page they see instead. The blocks are set on the left; the preview on the right shows the result on a computer or a phone.

![The home page as a client sees it: banner, search, requests, tickets and articles](/images/accueil-clients.png)

![Setting up the page: the blocks on the left, the preview on the right](/images/accueil-clients-reglages.png)

| Block | What it shows |
|---|---|
| **Banner** | A title, a text, a colour or a background picture, a button |
| **Search** | A box that searches the requests and the help articles |
| **Requests** | The services of the [catalogue](#the-service-catalogue): all of them, or those you choose |
| **Their tickets** | The client's latest tickets, with their status |
| **Help articles** | Those of the whole base, or of one category |
| **State of the services** | The components and incidents of the status page, if it is online |
| **Text** | An announcement, instructions, opening hours |
| **Links** | Tiles to a page of the member space, a given request or an `https://` site |

- **Moving**: drag a block, or use its arrows. A block can take half the width; on a phone, everything goes into one column.
- **Online**: until the box is ticked, the page is a draft that clients do not see. Once online, the member space gains a **Home** tab.
- **Per organisation**: choose it under **For whom**. Its members see its page, else that of its parent organisation, else that of all clients.
- **What a client sees stays within their rights**: a service or an article kept for another organisation does not appear, even when chosen in the page.
- **Limits**: 20 blocks, 3 pictures per page, 12 links per block. Text is shown as is, without HTML, in the language you write it in.

The page of all clients is part of the [configuration export](./integrations#backing-up-the-configuration) and of the test space; those of the organisations are not.

## The knowledge base, on the team side

The **FAQ** menu opens the knowledge base. The whole staff reads it (each person, the articles visible to them); the **Settings** permission is needed to write.

- **Articles**: the list, with the categories on the left on a wide screen. Status, category, visibility, author, update, views, review date; more columns, filters, sorting and CSV export as in the other lists. The search goes through the server: best results first. Tick several articles to change their status, category, visibility or owner, mark them as reviewed, export or delete them.
- Above the list, **To look at** says what waits for someone, one card per subject: it leads to the right page.
- **To handle**: the articles **to fix** (a link readers cannot open, a missing image, a deleted team or organisation, an owner who left, a late translation), to validate, to review, **rated not very useful** (fewer than one favourable opinion out of two, from three opinions on), the drafts to publish, the articles expired or refused.
- **Readers**: the reads in 30 days, the feedback and the [searches without results](#what-readers-say-and-look-for).
- **Templates**: eight article outlines already written (step-by-step procedure, problem, question, service, known problem, rule, getting started, internal procedure). Nothing is created before you save.
- **Tree** (categories, order, writing in a category) and **Settings** (FAQ in DM, public page, validation, test message).

![The knowledge base: categories on the left, articles on the right](/images/connaissances.png)

An article first opens **for reading**, as readers see it, with its properties on the right and its tabs: **Versions**, **Feedback**, **Translations**, **Activity**.

### Writing an article

**Edit** or **New article** opens a whole page. Type **/** at the start of a line (or **Insert**) to add a heading, a list, an image, a table, a **Good to know**, **Tip**, **Warning** or **Important** block, a quote, code or a divider. **Visual**, **Markdown** and **Preview** show the same text. `Ctrl + S` saves.

On the right, **Properties** or **As readers see it** (the article laid out while you write), then **Before publishing**: title already taken, forgotten part of a template, image without a description, link readers cannot open, missing category or keywords. This is advice: nothing stops you from publishing.

**Save the draft**, on a published article, keeps your work for the team: readers still see the published text. Someone else can continue it; if two people work on it at once, the second one is told and overwrites nothing. **Publish** puts it online (or sends it to be validated), with an optional note: **What changes**.

What you write is **kept in this browser** until it is saved (30 days at most, wiped when you sign out): you find it again when you reopen the article, with a warning if the article changed in the meantime.

In Markdown, a block is written `> [!NOTE]`, `> [!TIP]`, `> [!WARNING]` or `> [!CAUTION]`, followed by its lines starting with `>`; a table, with `|` bars. In a Discord DM, a table becomes plain lines and a block keeps its name.

### Comparing two versions

The **Versions** tab lists the last 50: when, by whom, and the note given when publishing. A version opens on what it changed; **Read in full** shows it as it was, **Go back to this version** puts it back (the current text stays in the list). Versions from before v19.3 do not name their author. **Compare two versions** puts two of them **side by side**: what was removed is struck through and preceded by **−**, what was added is underlined and preceded by **+**, on top of the colour. A change to validate reads the same way, with **Validate** and **Refuse**.

![Two versions side by side: removals on the left, additions on the right](/images/connaissances-versions.png)

### What readers say and look for

The **Readers** tab gathers what comes from the public page and from the member space.

- **Feedback**: each comment is marked as **handled**, by someone with the **Settings** permission or by the owner of the article.
- **Searches without results**: for each one, **Write the article**, **An article already exists…** (the words searched join its keywords) or **Put aside**. If an article answers it now, it is offered. A handled search comes back to the list if it fails again.

A search that finds nothing in the text also tries the articles' **keywords**, without ever showing them. A read counts once per reader, article and hour; the space keeps one number per day, no name and no address. When a staff member opens the member space with their dashboard account, their reads and searches do not count.

## Public knowledge base

The server's FAQ (menu **FAQ**) is made of **articles**: a question, an answer (up to 5,000 characters), keywords for the automatic FAQ in DM, an optional **category** (« Account », « Orders »…) and a **visibility**:

| Visible to | Where the article shows |
|---|---|
| **Signed-in members** (default) | The **Help** tab of the member space, suggestions while opening a ticket, automatic FAQ in DM |
| **Everyone** | Also: the public page **`/aide/<server>`**, readable **without signing in**, and the suggestions of the [web widget](./integrations#web-widget) |

The public page is **offline** until a **founder** puts it online (**FAQ → Settings → Public knowledge base**). Online, it lists the active « Everyone » articles, grouped by category and searchable, each with its own address to share; the **Help** tab of the member space links to it, and the answers offered in DM add a « Read the article » link. Each article counts its reads (one per visitor and hour).

FAQ entries from before v4.2 are kept as they were, for signed-in members: nothing becomes public unless someone picks it. An article turned off, or set back to « signed-in members », leaves the public page at once. The page shows neither keywords, nor author, nor counters; an unknown server or one whose page is offline gets the same « not found » answer. Articles and their visibility are part of the [configuration export](./integrations#backing-up-the-configuration).

## Without Discord: sign-in link by e-mail

As soon as the **instance e-mail** is set up (Instance → Santé), the sign-in page offers « Get a sign-in link »: the person types their address and receives a link **valid for 15 minutes, single use**. No password, no account to create.

- **Where they can open a ticket**: in the spaces **open to everyone by e-mail** (Settings → Client space → Access and appearance → « Open to everyone by e-mail »). A space created without Discord is open from the start; a Discord server is not until a founder ticks it.
- **Staff answers** reach them through the instance e-mail, with a link to the conversation; they answer from the page (replies to the e-mail are not read).
- **Browser notifications**: the bell at the top of the member space (instance with VAPID keys) shows a notification on each staff reply, without its content, that opens the conversation. Also works for a Discord account.
- **Their tickets sent by e-mail** to the support mailbox from the same address show up too: the link proves they read that mailbox.
- On the staff side, they get a **contact card** with a « Web » identity and their address; it can be merged with their Discord account (see [Contacts](./tickets#contacts)).

Anti-abuse limits: 3 links per address per quarter of an hour (beyond that, the answer is the same but nothing is sent), attempts limited per IP address, 3 openings per minute and per person, the server's daily limit, 60 new tickets per hour and per space from e-mail sign-ins, and the blacklist (under any of their identities).

### A managed knowledge base

Each article has a **state** (draft or published: a draft is visible to the staff only), a **visibility** (everyone, signed-in members, an **organisation**, the **staff only**, a staff **team**, **some staff grades**), a **review** date and an **expiry** date (expired, it disappears for readers). See [Writing an article](#writing-an-article).

Each change of the text keeps the **previous version** ([Versions](#comparing-two-versions) tab). An article can be the **translation** of another in one of the 6 languages: readers see the one in their language, and the others are offered. At the bottom of a public article, **Did this article help you?** (yes, or no with what is missing); the **Readers** tab shows the **feedback**, the most useful articles, what is **to review**, and the public base's **searches without results** (what is missing). From a solved or closed ticket, **Create an article from this ticket** makes it a draft for the staff (see below).

**Images**: **/image**, **Insert → Image** or a paste uploads an image (PNG, JPEG, GIF or WebP, 5 MB at most, 30 per article) and inserts it where the cursor is, as `![text](/api/kb/…/images/…)`. A new article is first saved as a draft to receive it. **Image description**, above the text, says what it shows to those who do not see it. It follows the article's visibility: everyone for a published public article, signed-in members for a members-only article, otherwise the staff only. It is shown in e-mails and public pages; in Discord DMs it becomes a link. Images from elsewhere (`![…](https://…)`) are never shown, so nobody tracks the readers. Deleting the article deletes its images.

### Owner, review and validation

**Some staff grades**: one more visibility, for the chosen grades and the ones above them (the same hierarchy as the ticket visibility). The other staff members see the article neither on the FAQ page, nor in the global search, nor in the suggested articles; founders see everything.

Each article has an **owner** (by default whoever writes it; a staff member) and can have a **review rhythm** (every 7 to 730 days). On the **review** date, its owner (the founders if it has none) gets a notification, once per date. **Mark as reviewed** (the owner, or the **Settings** permission) sets the next review from the rhythm.

**Validation before publication** (**FAQ → Settings**, a founders' setting, off by default): when it is on, someone without the **Validate articles** permission (Grades page; founders always have it) no longer publishes directly. A new article goes **in review**; a change to a published article **waits** and the online text does not change until it is validated. Validators are notified and find everything under **FAQ → To handle**: **Validate** publishes or applies the change (the previous version is kept), **Refuse** asks for a reason and sends the article back to its author (a draft, or the change dropped). Validating and refusing are in the log.

**From a ticket** that is solved or closed (ticket view → **Knowledge base**, **Settings** permission): **Create an article from this ticket** opens a draft for the staff only with the subject and the resolution, or else the last three staff replies (never the requester's messages). The draft keeps the link to the ticket; read it again and remove what is personal before publishing it. A confidential ticket does not become an article.

### Markdown

**Export as Markdown** downloads a `.zip` with one `.md` file per readable article; each article also has its own download button. The file starts with a header (`title`, `category`, `visibility`, the organisation, team or grades by their **name**, `keywords`, `lang`, `status`, `review`, `expires`), then the text in Markdown.

**Import (.md, .zip)** takes these files back, or those of another tool (without a header, the first `#` heading becomes the title), 50 files and 500 articles at most. Each file creates an article and never replaces an existing one: a title already there is skipped, and the report says so. An organisation, team or grade not found here makes the article visible to the **staff only**, never wider than intended. With the validation on, the articles imported by someone who does not validate go in review.

### The tree

**FAQ → Tree** sorts the knowledge base into **categories on three levels** (« Delivery › Parcel tracking »). With the **Settings** permission, you create, rename and delete a category (its articles and sub-categories go up one level), and set the order by **drag and drop**: a category or an article dropped onto a category goes inside, dropped onto an item is placed before it; the arrows and « Move to » do the same from the keyboard. The public page, the member space's Help tab and the suggestions follow that order. The category typed in an article's editor (an existing path, or a new name) joins the tree; the categories from before v8 become its root categories.

### Search engines

The pages of the public base (`/aide/<space>` and each article) are sent **ready-made by the server**: title, description, canonical address, languages (`hreflang`), structured data (FAQ, article) and the content itself. They read **without JavaScript** and search engines index them; the dashboard then takes over the page as before. The **sitemap** is at `/aide/<space>/sitemap.xml`. Only what is public and published shows there; a draft, a restricted article or an offline page answer « not found ».

## The service catalogue

**Settings → Catalogue and forms** (founders): what requesters can ask for, by category (« Hardware », « Access »…), each **service** with its icon and description. In the member space, **New ticket** starts with this catalogue; **Something else** keeps the free form of before.

The first page is an **overview** (v19.2). It starts with what waits for someone: a service to fix (deleted team, SLA objective turned off, person who left…), requests nobody picked up, approvals to give, a draft to publish. Then comes the list of services with their requests over 30 days, those in progress and to pick up, and the average time; the rating and the announced delay can be added with **Columns**. The numbers follow the right to see tickets. **Seen by the requester** shows the catalogue as a client sees it, with or without an organisation; **Change the order** arranges the services of each category. The **Requests received** tab lists each request with its service, requester and state.

### Creating a service

**New service** opens **templates** already written: employee arriving or leaving, equipment, access, software, breakdown, password, question. Nothing is created before you save. The page of a service reads as a journey, with one part open at a time:

| Part | What is set there |
|---|---|
| **What they see in the catalogue** | Name, icon, description, category |
| **Who can request it** | Everyone or some organisations, and the address of the form |
| **What they are asked** | The form. An answer can also be **copied to a custom field** of the ticket |
| **The approval before starting** | Nobody, the organisation's manager, or someone from the team |
| **The ticket opened** | Subject, type, priority, team, and the other tickets of the same request |
| **The tasks to do** | A [task template](./tickets), added at the opening, or once the approval is given |
| **The delay** | The delay told to the requester in working days (an indication, it triggers nothing), and the SLA objective followed by the team |

Beside it, the **preview** shows what the client reads. **Try** says what the team would receive with the answers given: ticket, approval, tasks, other tickets. Nothing is opened or sent.

**Save the draft** keeps the work without changing anything for requesters; **Publish** puts it in place. The **Versions** tab keeps the last 20 publications, says what changed from one to the next and can **restore** one. **Remove from the catalogue** hides the service without deleting it.

### The form

| | |
|---|---|
| **Form** | Up to 60 fields, required or not, each with a help text and, depending on its type, a starting value. A free message can be asked for as well, or not |
| **The ticket becomes** | A subject (else the service name), a type, a priority, a team: applied at the opening, before the staff sees it |

**Kinds of fields**: short or long text, number, date, e-mail address, phone, checkbox, list, buttons (one choice), boxes (several choices), a **device** of the client (linked to the ticket), a **colleague** of their organisation (they see the names, never the addresses), a **file** (3 fields at most, with the rules of the [attachments](./integrations#tickets-by-e-mail)). There is also **New step**, which opens a new screen with the progress, and **Explanatory text**.

**Conditions**: a field or a step **shows only if** earlier answers allow it, up to 5 conditions, all of them or at least one (“is”, “is not”, “contains”, “is greater than”, “is filled in”…). A hidden step hides its fields; what is hidden is neither asked nor kept. The preview on the right of the service's page shows the form as the client sees it and lets you try it without saving.

A very long form exceeds what Discord shows in one message: the rest is read in the dashboard.

### Several tickets for one request

**Other tickets opened by the same request**: up to 5, besides the main ticket. For example, “New employee”: a ticket for the hardware, one for the accounts, one for the badge.

- Each has its **subject**, type, priority, team and, if needed, an **instruction for the team**: an internal note the client does not see.
- **Open on a condition**: the ticket opens only if the answers call for it, with the same conditions as the fields.
- All of them receive the whole request and are [child tickets](./tickets) of the first. Attached files stay on the first one.
- The client gets a single confirmation, sees all their tickets in their space, and the whole counts as one request in the daily limit.
- A ticket that could not be opened is reported by an internal note on the first one.

This is not possible when an approval is asked for: it covers one ticket only.

### An address for each form

**Address of the form**: a link to put in an e-mail, an intranet or a QR code, which opens this form directly (`/formulaire/<space>/new-employee`).

![A form open to everyone, at its address](/images/formulaire-public.png)

| | |
|---|---|
| **The client signs in first** | The link goes through the member space sign-in, then opens the form. A form reserved to organisations stays so |
| **Open to everyone, without signing in** | Anyone who has the link fills in the form by giving their e-mail address. The confirmation and the answers are sent to that address |

Without signing in, Datick does not know who is writing. Forms reserved to organisations and the manager's approval are therefore not possible. **Device** and **colleague** fields are typed by hand (v14.9): nothing from the inventory or the contacts is shown. The protections are those of the web form: at most 5 requests per hour for an IP address, 3 for an e-mail address, 60 for the space, and the daily ticket limit. The [instance's e-mail](./instance) must be set up, otherwise the page stays closed. It is also closed in a test space and in the demo.

**Suggested answers**: when the knowledge base is public, the form suggests up to three public articles while the person writes.

**Follow the request without signing in** (v14.9, to tick under "Open to everyone"): the ticket's e-mails then carry a personal link. It opens this ticket only, to read, answer and attach a file, even when the member space is off. The link is sent by e-mail only, to the address given. It stops:

- 30 days after the ticket is closed;
- as soon as the team clicks **Follow-up link → Replace** in the ticket: the old one is cut, a new one is sent by e-mail;
- as soon as the box is unticked;
- when the organisation of this address requires its own sign-in.

![The request opened by its personal link, without an account](/images/suivi-lien.png)

Anyone who has this link can read the ticket: tell your clients not to pass it on.

**Fill in an answer beforehand**: add `?field=value` to the address (`…/new-employee?department=Accounts`). The form editor shows an example with the name of the first field. What is already written stays in the tab when the page is reloaded, except the files.

### For whom, and with whose approval

The announced delay and the approval needed are written before the form. On their request, the client reads that an approval is awaited, without seeing who it is asked from.

A service can be **reserved to organisations** (« Reserved to these organisations » boxes): only their contacts see it in the catalogue and can open it; a parent organisation's services count for its sub-organisations. No box ticked: everyone sees it.

**Organisation manager's approval first**: the request opened from this service goes to **Waiting**, and the manager on the client side (contact ticked « manager » on their card, with an e-mail address; the parent organisation's otherwise) gets an [approval](./tickets#approvals) by e-mail. Approved, the request goes back to **Open** for the support; refused, it is closed with their comment. With no manager to reach, the request goes on with a note in the ticket.

**Someone from the team** (v19.2): the same, with a member of the staff who answers from the ticket. In both cases, the tasks of the service are added only once the approval is given. If the team cancels the approval request, the work starts without it.

The answers arrive in the ticket's first message, under the service name. The server checks each answer (required field, list, date, number); a service removed from the catalogue no longer opens. The **opening forms** of before were carried over as services; they are still used on Discord.

## The tickets of one's organisation

An [organisation](./tickets#organisations) chooses who, among its contacts, sees **its tickets** in the member space: **nobody** (by default: everyone sees only their own), **its managers** (the contacts ticked « Client-side manager » on their card, by a founder or the **Settings** permission), or **all its members**. A parent organisation also shows the tickets of its sub-organisations.

These tickets show under **My organisation's tickets**, with the name of the person who opened them. They can be read, not written: no reply, no confirming a solution, no files nor transcript; only the person who opened the ticket replies. A **confidential** ticket, or one restricted to a grade, never shows there.

### My organisation

The same people have a **My organisation** tab, one organisation at a time:

- **At a glance**: tickets in progress, resolved over 90 days, average time, the current contract with what is left of it, latest tickets;
- **Tickets**: all of them, with their true state and latest news, to filter (in progress or finished, by person) and to search;
- **Contracts**: current, upcoming and ended, with their consumption;
- **Inventory**: the elements the organisation owns (name, type, state, serial number, location), read only;
- **Contacts**, for the delegated administrator.

Nothing internal is shown: no notes, no costs, no inventory fields, no confidential ticket.

### The delegated administrator

A founder, or the **Settings** permission, ticks **Delegated administrator** on the card of a contact attached to an organisation. In **My organisation**, that person then has a **Contacts** tab, for their organisation and its sub-organisations:

- **add a colleague** by their e-mail address (and name), told by e-mail if they wish. Their open tickets join the organisation. An address already attached to another organisation is refused: the support moves it;
- **name a manager**, when the organisation shows its tickets to its managers;
- **remove** someone who left: they leave the organisation, and their address no longer brings them back.

They can neither change their own access, nor touch another administrator, nor change the organisation's settings. A colleague added this way, and the administrator themselves, can sign in to the member space by e-mail even when the space does not open e-mail sign-in to everyone. Each addition, removal or manager is written in the space's journal (**Journal** page), with the source **Member space**. An administrator who does not read the organisation's tickets sees only this tab.

## My data

Off at first. A founder turns it on in **Settings → Personal data → Requests → Alerts and customer space** (v23.5); the **My data** tab appears a few minutes later.

The customer chooses what to ask for (see, correct, erase, object, restrict, get their data), adds details, then follows the request: date sent, date the answer is expected, extension and its reason, answer. One request of each kind at a time. They see neither the team's notes, nor the proof, nor the requests noted by the team. Nothing is exported or erased without a founder.

## What is shown, and what never is

Only what the member received or sent by DM. **Never** internal notes, messages typed by the staff in the Discord channel, or the name behind an anonymous reply.

Signing in with Discord only asks for the identity (scope `identify`); signing in by e-mail only keeps a fingerprint of the link, never the link itself. Neither gives access to the dashboard. Each request checks that the member owns or takes part in the ticket, and is still a member of the server (or, signed in by e-mail, that the space is open to everyone).

## The pages opened by a link

![The pages clients see, shown with an example](/images/pages-clients.png)

Approval, signature, proposed solution, follow-up, survey, secret, guest access, invitation, public form and forgotten password share one layout:

- the **name, logo and colour** of the space, or those of the recipient's organisation. The text of the buttons stays readable whatever the colour;
- the visitor's **language**, which they can change at the foot of the page;
- three sentences: **what is asked**, **what it does**, **what happens next**.

Before a final gesture, the page asks for confirmation, and going back keeps what is written. If the network cuts, nothing is lost: trying again sends the same answer, which counts only once.

A link that no longer works says why when it is known (**expired**, **already used**, **cancelled**, **replaced** by a newer one) and what to do. An unknown link always gets the same answer, which does not say whether a ticket exists. The reason is kept for 90 days, as fingerprints, without the answer or the ticket.

**Settings → Client space → Pages clients see** (permission **Bot settings**) shows each of these pages, in every situation, on a computer and on a phone. The buttons respond, but nothing is sent and no link is created.

## In the server's colours

**Settings → Client space** gathers everything, in three tabs.

- **Overview**: open or closed, how one signs in, what is missing (home page still a draft, e-mail link that would not leave, managers to name…) and what each organisation has of its own.
- **Access and appearance** (founders): open or close the space, open it to all by e-mail, then its look. Beside it, the preview shows the page **as the client sees it**, on a computer or a phone, before saving.
- **Clients' home page**: [the blocks of the page](#the-home-page).

The look is set one subject at a time:

- **Name and logo**: the name replaces the server's in the client space, the public knowledge base and the web form. The **tab icon** (reduced to 64 px, 50 KB at most) replaces the Datick icon when a page shows only this space.
- **Colour**: the text of the buttons switches to black or white depending on contrast.
- **Welcome message**.
- **Links**: 5 at most, each with a label and an `https://` address, shown at the foot of the pages.
- **Terms of use** and **privacy policy**: an `https://` address, or the text itself, which unfolds at the foot of the pages. They also appear under the button that opens a ticket and under the web form.

Only `https://` addresses are accepted, and no HTML is interpreted: what is typed is shown as is.

### An organisation's portal

**Organisations → an organisation → Client space** (founders and the **Settings** permission): the same set (name, logo, icon, colour, welcome, links, terms, privacy) for the members attached to this organisation. A field left empty keeps the space's value; a sub-organisation takes what its parent set, except what it sets itself. The preview beside takes all this into account. The public knowledge base and the web form, open to anyone without signing in, always keep the space's portal. Members see the change at most 5 minutes after it is saved.
