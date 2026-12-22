# Accessibility

Datick aims at **WCAG 2.2 level AA** for the staff dashboard, the member space and the public pages (knowledge base, satisfaction survey, approval, status page). Messages sent in Discord show in the Discord app: their accessibility depends on Discord.

This page says what is checked, how, and what is still to be checked.

## How it is checked

| Check | How | When |
|---|---|---|
| Automatic WCAG 2.0, 2.1 and 2.2 rules (A and AA) | [axe-core](https://github.com/dequelabs/axe-core) on the 224 pages of the smoke test and on 27 open windows, menus and forms, in dark and light themes, in the Pro and Classic interfaces; the pages alone on a phone-sized screen (390 px). A serious or critical issue fails the test. The public pages written by the server (status page, widget, labels, downloaded conversation) are included, with sample data | Dark theme on every change (continuous integration); the other variants before each release |
| Visible text in the accessible name (2.5.3) | axe-core `label-content-name-mismatch` rule, on the same pages and states | As above |
| 400 % zoom (1.4.10) | At 320 px wide: no page scrolls sideways, except tables, code and the rows meant to (tabs, Kanban); no text is cut | 10 main pages on every change; every page before each release |
| Text enlarged to 200 % (1.4.4) and text spacing (1.4.12) | The text alone is doubled (1280 px window), then spaced (line height 1.5, paragraphs 2, letters 0.12, words 0.16, at 320 and 1280 px): no text is cut or leaves its button. Texts shortened on purpose with « … » do not count | As above |
| Forced colours | In Chromium's emulation: fields, buttons and switches have an edge, meters show their value | As above |
| Status messages (4.1.3) | Scripted test: reply sent, item saved, error, new ticket and incoming call land in an announced area; the error takes priority | On every change |
| Charts | Every chart has its figures next to it (« Show the figures »). For bar charts with a single series, the test compares the bars drawn with the table | On every change |
| Keyboard | Scripted test: « Skip to content » link as the first stop; on the first 30 stops of 7 pages (over 200 elements), a visible focus ring on an element no other element hides; a modal window keeps the focus, closes with Escape and gives the focus back to the button that opened it | On every change |
| Without dragging | Scripted test: a Planning task changes day with a button; the panel widths are chosen in the profile | On every change |
| Single-key shortcuts | Scripted test: once turned off in the profile, « ? » no longer opens the help | On every change |
| Phone-sized screen (390 px) | The smoke test fails when a page overflows horizontally | Before each release |
| Screen readers, voice control, contrast themes on a real Windows | Checked by a person, see the list below | **Not done yet** |

Automatic tests find only part of the issues. They cannot tell whether an accessible name is clear, whether the reading order makes sense or whether an announcement comes at the right time. Nor do they see two texts overlapping without being cut, and they try a single browser, Chromium. A window or tab the test does not open is not checked; those it opens are not tried at 320 px, with larger text or in forced colours, except the call card.

## The criteria added by WCAG 2.2

| Criterion | Level | In Datick |
|---|---|---|
| 2.4.11 Focus Not Obscured | AA | The focused element is never fully hidden by a sticky header, a panel or a banner (checked by the keyboard test) |
| 2.5.7 Dragging Movements | AA | Everything done by dragging can also be done with a click: « previous day / next day » buttons on Planning tasks, « Move up », « Move down » and « Move to » in the knowledge base tree, panel widths in Profile → Display |
| 2.5.8 Target Size (Minimum) | AA | Every button or link is at least 24 × 24 px, or has enough room around it (axe-core `target-size` rule) |
| 3.2.6 Consistent Help | A | The shortcuts help (« ? ») and the command palette (Ctrl+K) are in the same place on every page; in the member space, the Help tab stays in the header |
| 3.3.7 Redundant Entry | A | A reply being written is kept when leaving the ticket and found again on coming back (checked by the smoke test) |
| 3.3.8 Accessible Authentication (Minimum) | AA | No cognitive test or captcha; password managers fill the fields (`autocomplete`), pasting is allowed; sign-in with a passkey; the two-factor code fills in from the phone (`one-time-code`) |

Criteria 2.4.12, 2.4.13 and 3.3.9 are level AAA: they are not targeted.

## What helps day to day

- **Skip to content**: the first Tab of every page shows this link, which skips the menu.
- **Focus**: every element reached with the keyboard has the same ring, in both themes and both interfaces (Pro and Classic).
- **Modal windows**: the focus goes in when they open, Tab and Shift+Tab stay inside, Escape closes, and the focus goes back to the button that opened them.
- **Single-key shortcuts** (j, k, r, n, a, ?, « g » then a letter): they can be turned off in **Profile → Display**, for example if you use voice control. Ctrl+K, the arrows, Enter and Escape stay.
- **Panels**: the bar between two panels moves with the mouse, a finger or the arrow keys. The width can also be chosen in **Profile → Display**.
- **Charts**: « Show the figures », under every chart, opens a table with the same values.
- **Forced colours**: with a Windows contrast theme, buttons, fields, switches and the chosen item keep an edge or the colours of the theme.
- **Reduced motion**: animations stop when the system asks for less motion.

## Checking by a person

These points need a person and are not done yet. If you check them, open an issue on GitHub with what you found: browser, screen reader, page and steps.

1. **NVDA with Firefox** and **VoiceOver with Safari**: sign in, find a ticket, reply to it, change its status, assign it. The test knows the announcements are in place; whether they are spoken, at the right time and only once, is still to be heard.
2. **Voice control** (Voice Access, Voice Control): activate the buttons by their visible name. The test compares the names; it is still to be done by voice.
3. **TalkBack** and **VoiceOver on iOS** in the member space: open a ticket and reply.
4. **A contrast theme on a real Windows**, with Edge and Firefox: the test only sees Chromium's emulation.
5. **Zoom and larger text in Firefox and Safari**, with a look at texts that might overlap.
6. **The table of a chart with a screen reader**: the column title and the value are read together.

## Reporting a problem

An accessibility problem is handled as a bug: open an issue on the [GitHub repository](https://github.com/LuquyPest/datick/issues) with the page, what you were doing and with which tools.
