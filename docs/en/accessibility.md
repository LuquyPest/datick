# Accessibility

Datick aims at **WCAG 2.2 level AA** for the staff dashboard, the member space and the public pages (knowledge base, satisfaction survey, approval, status page). Messages sent in Discord show in the Discord app: their accessibility depends on Discord.

This page says what is checked, how, and what is still to be checked.

## How it is checked

| Check | How | When |
|---|---|---|
| Automatic WCAG 2.0, 2.1 and 2.2 rules (A and AA) | [axe-core](https://github.com/dequelabs/axe-core) on the 174 pages and states of the smoke test, in dark and light themes, in the Pro and Classic interfaces, in English and on a phone-sized screen (390 px). A serious or critical issue fails the test | Dark theme and English on every change (continuous integration); all six variants before each release |
| Keyboard | Scripted test: « Skip to content » link as the first stop; on the first 30 stops of 7 pages (over 200 elements), a visible focus ring on an element no other element hides; a modal window keeps the focus, closes with Escape and gives the focus back to the button that opened it | On every change |
| Without dragging | Scripted test: a Planning task changes day with a button; the panel widths are chosen in the profile | On every change |
| Single-key shortcuts | Scripted test: once turned off in the profile, « ? » no longer opens the help | On every change |
| Phone-sized screen (390 px) | The smoke test fails when a page overflows horizontally | Before each release |
| Screen readers, zoom, voice control | Checked by a person, see the list below | **Not done yet** |

Automatic tests find only part of the issues. They cannot tell whether an accessible name is clear, whether the reading order makes sense or whether an announcement comes at the right time.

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
- **Reduced motion**: animations stop when the system asks for less motion.

## Checking by a person

These points need a person and are not done yet. If you check them, open an issue on GitHub with what you found: browser, screen reader, page and steps.

1. **NVDA with Firefox** and **VoiceOver with Safari**: sign in, find a ticket, reply to it, change its status, assign it. Changes (message sent, error, new ticket) must be announced.
2. **400 % zoom** (320 px wide): no horizontal scrolling outside tables. **Text only enlarged to 200 %**: nothing is cut or overlaps.
3. **Text spacing** (line height 1.5, paragraph spacing 2, letter spacing 0.12, word spacing 0.16): nothing is cut.
4. **Forced colours** (Windows high contrast): buttons, fields and the focus stay visible.
5. **Voice control** (Voice Access, Voice Control): every button can be activated by its visible name.
6. **TalkBack** and **VoiceOver on iOS** in the member space: open a ticket and reply.
7. **Analytics charts**: check that a table or a text gives the same figures.

## Reporting a problem

An accessibility problem is handled as a bug: open an issue on the [GitHub repository](https://github.com/LuquyPest/datick/issues) with the page, what you were doing and with which tools.
