# Integration examples

Files ready to copy to connect Datick to another tool, both ways: opening tickets through the [public API](./integrations#public-api), and receiving its [webhooks](./integrations#outgoing-webhooks).

| You use | Open a ticket, add a note, list | Receive the webhooks |
|---|---|---|
| **cURL** (bash) | <a href="/examples/datick.sh" download>datick.sh</a> | — |
| **Python** 3.8+ | <a href="/examples/datick.py" download>datick.py</a> | <a href="/examples/webhook.py" download>webhook.py</a> |
| **JavaScript** (Node.js 18+) | <a href="/examples/datick.mjs" download>datick.mjs</a> | <a href="/examples/webhook.mjs" download>webhook.mjs</a> |
| **PowerShell** 5.1 or 7 | <a href="/examples/datick.ps1" download>datick.ps1</a> | — |
| **Zapier** | <a href="/examples/zapier/index.js" download>index.js</a>, <a href="/examples/zapier/package.json" download>package.json</a> | the same app |
| **Make** | <a href="/examples/make-open-ticket.json" download>make-open-ticket.json</a> | <a href="/examples/make-webhook.json" download>make-webhook.json</a> |
| **n8n** | <a href="/examples/n8n-open-ticket.json" download>n8n-open-ticket.json</a> | <a href="/examples/n8n-webhook.json" download>n8n-webhook.json</a> |
| **Power Automate**, Azure Logic Apps | <a href="/examples/power-automate-open-ticket.json" download>power-automate-open-ticket.json</a> | <a href="/examples/power-automate-webhook.json" download>power-automate-webhook.json</a> |

For one given call (changing a priority, reading a contact, recording a computer…), the **API documentation** page of the dashboard gives the example of each route in cURL, Python, JavaScript and PowerShell, with the address of your instance.

::: info What is tested
The scripts, the receivers and the examples of the **API documentation** page are run at every change of the server, against a real Datick. The two n8n workflows were imported and run in n8n 3.6.6. `datick.ps1` is run with PowerShell 7; for Windows PowerShell 5.1, only its compatibility is checked, by analysis. The Power Automate files **have not been run at Microsoft**: their format is validated with the official schema and their HTTP calls are sent to a real Datick. The Zapier app and the Make scenarios **have not been run at Zapier or Make**: the code of the app runs against a real Datick, with a stand-in for Zapier's request tool, and the HTTP calls of the Make scenarios are sent to it.
:::

## Prepare the key

1. **Settings → Extensions and webhooks → Webhooks and API**: turn the API on.
2. **API keys** page: create a key (or a [service account](./integrations#lifetime-rotation-and-service-accounts)) with only the permissions it needs. For the scripts below: `create_tickets`, `reply_tickets` and `read_tickets`.
3. Keep it out of the code: the scripts read it from an environment variable.

::: code-group
```bash [Linux, macOS]
export DATICK_URL=https://tickets.example.com
export DATICK_KEY=tb_…
```
```powershell [PowerShell]
$env:DATICK_URL = 'https://tickets.example.com'
$env:DATICK_KEY = 'tb_…'
```
:::

Never put a key in a web page or a mobile app: anyone could read it. For a form on your website, use the [widget](./integrations#web-widget) or go through your server.

## The scripts

All four have the same commands and need nothing installed (except `jq` for cURL):

```bash
python3 datick.py open client@example.com "Order 1287" "It has not arrived." order-1287
python3 datick.py note 42 "The carrier confirms a delivery tomorrow."
python3 datick.py list
```

`open` prints the number of the ticket, `note` the one of the note, `list` every open ticket, page after page. On an error, the message of Datick is printed and the exit code is not 0.

::: code-group
<<< @/public/examples/datick.sh{bash} [cURL]
<<< @/public/examples/datick.py{python} [Python]
<<< @/public/examples/datick.mjs{js} [JavaScript]
<<< @/public/examples/datick.ps1{powershell} [PowerShell]
:::

### The full clients

To write your own integration, two files to copy into your project, with nothing to install. They have **one method per route** of the API v3, read lists page after page, wait when the API asks for it, never replay a write that could be done twice, and check the signature of the webhooks:

- <a href="/kits/datick-client.mjs" download>datick-client.mjs</a> for JavaScript (Node.js 18+)
- <a href="/kits/datick_client.py" download>datick_client.py</a> for Python 3.8+

::: code-group
```js [JavaScript]
import { Datick } from './datick-client.mjs';

const datick = new Datick('https://tickets.example.com', process.env.DATICK_KEY);
for await (const ticket of datick.all('listTickets', { status: 'open' })) console.log(ticket.id, ticket.subject);
await datick.createProblem({ title: 'VPN outages' });
```
```python [Python]
import os
from datick_client import Datick

datick = Datick("https://tickets.example.com", os.environ["DATICK_KEY"])
for ticket in datick.all("list_tickets", status="open"):
    print(ticket["id"], ticket["subject"])
datick.create_problem(title="VPN outages")
```
:::

They are written from the list of routes and run against a real Datick at every change. They are not published on npm or PyPI.

### Trying again without duplicates

When the network cuts, nobody knows whether the request went through. The scripts follow three rules, to keep if you write your own:

- **Opening a ticket**: send an `Idempotency-Key` header and keep **the same value** at every try. Datick then gives back the ticket already opened, for 24 hours, even when the first request is still running. Use the identifier of your side (`order-1287`, number of the alert…): a script run again tomorrow morning will not open a second ticket.
- **Replying or adding a note**: there is no idempotency key. Do not send again after a cut or a 5xx error, or the message may go out twice.
- **429** (too many requests): nothing was done. Wait for the number of seconds of the `Retry-After` header, then try again. Limit of the writes: 120 per minute and per key.

## Receiving the webhooks

Datick calls your address at each event you chose. A receiver must check the signature on the **raw body**, refuse a call older than 5 minutes, ignore a delivery already handled, and answer in less than 5 seconds. These two files do all of that; what is left is to write the `handle` function.

::: code-group
<<< @/public/examples/webhook.py{python} [Python]
<<< @/public/examples/webhook.mjs{js} [JavaScript]
:::

1. Run the receiver with `DATICK_WEBHOOK_SECRET`, behind your proxy: Datick only calls a **public https** address.
2. **Settings → Extensions and webhooks → Webhooks and API**: turn them on, paste the address and the same secret (16 characters at least), choose the events.
3. **Test the webhook**: the receiver prints `ping`.

When `handle` fails, the receiver answers 500 and Datick [sends the event again later](./integrations#outgoing-webhooks). The event only holds the essentials (number, subject…): read the rest with `GET /api/v3/tickets/:id`.

## Zapier

Datick is not in the public Zapier directory: you install the app on your own account, where it stays private. Node.js 22 or newer is needed.

1. Put `index.js` and `package.json` in an empty folder.
2. In this folder: `npm install`, `npx zapier-platform login`, `npx zapier-platform register "Datick"`, then `npx zapier-platform push`.
3. In Zapier, create a Zap with **Datick** and give the address of your instance and a key with the permissions `read_tickets` and `manage_hooks`, plus those of the actions you use.

| Triggers | Actions |
|---|---|
| Ticket opened, closed, claimed, priority changed | Open a ticket (`create_tickets`), reply or add a note (`reply_tickets`), find or create a contact (`write_contacts`) |

Nothing to set on the webhook side: each Zap subscribes when you turn it on and unsubscribes when you turn it off ([subscriptions through the API](./integrations#subscriptions-through-the-api)). Of a confidential ticket, the Zap only gets the number.

To open a ticket, fill **Unique reference** with the identifier of your order or form entry: a Zap run again does not create a duplicate.

## Make

In Make, create a scenario, then **Import blueprint**. Replace `https://tickets.example.com` and `tb_PASTE_YOUR_KEY` in the **HTTP** module, and create the address of the **Webhooks** module.

**`make-open-ticket.json`**: an address receives `email`, `subject` and `message`, and opens a ticket. The three **JSON** modules protect the quotes and line breaks; keep them if you change the trigger.

**`make-webhook.json`**: receives the events and reads the ticket (permission `read_tickets`). Paste the address of the **Webhooks** module in **Settings → Extensions and webhooks → Webhooks and API**, or subscribe it [through the API](./integrations#subscriptions-through-the-api). The scenario does not check the signature: keep the address secret and only trust the ticket that was read.

## n8n

In n8n, **Workflows → Import from file**, then replace `https://tickets.example.com` with the address of your instance.

**`n8n-open-ticket.json`**: a form opens a ticket. In the **Open the ticket** node, create the **Header Auth** credential: name `Authorization`, value `Bearer tb_…`. Replace the form with any trigger; the tries of the node keep the same idempotency key.

**`n8n-webhook.json`**: receives the webhooks, checks the signature and the time, answers 204 or 401, then reads the ticket and prepares a text. Add your Slack, Teams, Notion… node after it.

1. **Expected signature** node: create the **Crypto** credential and put the secret of the webhook in **Hmac Secret**.
2. **Read the ticket** node: the same **Header Auth** credential (permission `read_tickets`).
3. Publish the workflow, then paste its production address (`…/webhook/datick`) in **Settings → Extensions and webhooks → Webhooks and API**.

The signature node needs a version of n8n whose **Crypto** node uses a credential (version 2 of the node).

## Power Automate

The calls go through the **HTTP** action, which needs a **Premium** licence. Azure Logic Apps takes the files as they are (**Code view**); in Power Automate, create the flow and copy these values.

**Opening a ticket**: your trigger (Forms, e-mail, SharePoint item…), then an **HTTP** action:

| Field | Value |
|---|---|
| **Method** | `POST` |
| **URI** | `https://tickets.example.com/api/v3/tickets` |
| **Headers** | `Authorization`: `Bearer tb_…`<br>`Content-Type`: `application/json`<br>`Idempotency-Key`: the expression `workflow().run.name` |
| **Body** | `{ "requester": { "email": "…" }, "subject": "…", "message": "…" }`, with the dynamic contents of the trigger |

Power Automate tries again by itself after an error; `workflow().run.name` stays the same during the whole run, so there is no duplicate. In the settings of the action, turn **Secure inputs** on: without it, the key can be read in the run history.

**Receiving the webhooks**: **When an HTTP request is received** trigger, open to **Anyone**, then paste its address in **Settings → Extensions and webhooks → Webhooks and API**. Power Automate cannot compute an HMAC signature: the address, with its `sig` parameter, is the secret. So do not trust what is received, and read the ticket with an **HTTP** action:

| Field | Value |
|---|---|
| **Method** | `GET` |
| **URI** | `https://tickets.example.com/api/v3/tickets/` followed by the expression `triggerBody()?['ticketId']` |
| **Headers** | `Authorization`: `Bearer tb_…` |

Put this action in a condition “`ticketId` is not empty”: the test of the webhook (`ping`) has no ticket.

## A problem?

| Answer | Cause |
|---|---|
| **401** | Key missing, badly copied, revoked or expired |
| **403** | Missing permission (the message names it), or API turned off on the space |
| **404** | Ticket unknown, confidential or in the trash |
| **409** | A request with the same `Idempotency-Key` is still running, or the workflow of the space forbids this change of status |
| **429** | Too many requests: wait for `Retry-After` seconds |
| The webhook gets **401** from your receiver | Different secret, body changed before the check (proxy, JSON parsing), or clock of the server more than 5 minutes off |
