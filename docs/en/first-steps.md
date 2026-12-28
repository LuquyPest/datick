# First steps

The bot has just joined your server and you are signed in to the dashboard as a **founder**. A few settings, and members can open their first tickets.

::: tip Quickest: `/setup` on Discord
The `/setup` command sets the staff roles, the categories (the bot can create them) and a panel in three clicks. Each setting is detailed below.
:::

## Where the settings are

Since v10, every setting is in **Settings** (left menu, or `g` then `s`): a sidebar by category (*My account*, *Space*, *Tickets*, *Discord*, *Team and access*, *Integrations*, *Data*, and *Instance* for the owner), one page per subject, and a **search** (« sla », « 2fa », « s3 »…) that leads straight to the right page. The palette (`⌘K` or `Ctrl+K`) finds every settings page too. The former addresses (`/settings`, `/equipe`, `/profile`…) lead to their new page.

Since v11: **Settings → Getting started** shows what is set and what is left (Discord, subjects, e-mail, client space, team, handling times, knowledge base, backup, security) from the real state of the space, with the reason for each step; **Not for us** leaves aside one that does not concern you, and it goes back in the list in one click (v20.4); under each page, **History of this page** lists its last changes (who, when, before, after) with « back to the state before » limited to its settings, and **Export this page** / **Import** carry its settings alone (an import fills the page, nothing is saved before *Save* in the review); a changed and unsaved page is marked with a dot, and leaving it asks for confirmation.

### Changing a setting

The settings pages are laid out in **parts**: one opens at a time, and the line of the others says where they stand. The address keeps the open part, so you can send it to a colleague. At the top, **what deserves a look**: a channel deleted on Discord, a notification going to a tool that is not connected, a warning set after the closing. The home of the Settings gathers them.

**Review and save** shows each change, before and after. **Cancel** takes one line out without touching the others. Only these lines are saved.

If somebody changed the same thing meanwhile, nothing is saved: the page shows your value and the current one, with the name of the person, and you choose. Two people changing two different settings do not get in each other's way.

## 1. Access roles and categories

**Settings → Sign-in and security**:

- **Support roles** and **chief support roles**: Discord members with these roles get a dashboard account when they sign in, with the matching grade (*Support* or *Chef support*, created automatically). If they lose the role, their access is removed.

**Settings → Channels and categories**:

- **Status categories**: one Discord category per status (*Open*, *Waiting*, *In progress*). Changing the status of a ticket moves its channel.
- **Ticket format on Discord**: one channel per ticket (default, with private threads beyond 500 channels), channels only, or private threads only.

::: warning Bot permissions
The bot needs **Manage Channels** and **Manage Roles** to create private channels and set their access. **Server health** (Configuration menu) checks all its permissions and reports what is missing.
:::

## 2. Ticket subjects

**Settings → Subjects and priorities → Ticket subjects**: the list offered to the member as buttons (« Payment », « Account », « Report »…). For each subject, **automatic rules** can add a tag, set a priority or restrict the ticket to a grade. A rule fires on the subject or on keywords of the first message.

## 3. Messages and language

In **Settings → Name, language and messages**:
- **Messages**: the welcome and closing messages, which open in **Settings → Messages sent** with all the others (see [Automations](./automations#messages-sent));
- **Bot language**: language of the messages to members — English, French, Spanish, German, Italian, Portuguese, or automatic (their Discord language);
- **Bot appearance on this server**: nickname and picture of the bot, on this server only.

## 4. The team

- **Team**: the dashboard accounts, their grades, holiday mode and planned absences.
- **Grades**: create custom grades (Helper, Moderator…) and pick their permissions. See [Team and permissions](./team).

## 5. Going further

| Page | For |
|---|---|
| **FAQ** | Answer frequent questions before a ticket is even opened |
| **Fields** | Ask for an order number, an in-game name… when a ticket opens |
| **Forms** | A step-by-step questionnaire before the ticket is created |
| **Panels** | Post a message with buttons or a list in a channel to open a ticket without going through DMs |
| **Tags** and **Access by tag** | Sort tickets, and reserve some tags to part of the team |
| **Settings → Channels and categories** | Keep track of openings, closings and escalations in channels; public statistics |
| **Settings → Sign-in and security** | Enforce 2FA, sign out after inactivity, see the backup key (owner) |

## 6. Test

Send a direct message to the bot from an account that is not staff: the ticket must show up in **Tickets** and in the *Open* category of your server. Reply from the ticket view: the reply arrives by DM.
