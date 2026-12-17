---
title: AI help
---

# AI help

Off by default. When it is turned on, the team can ask an AI to **summarise** a ticket, **suggest** a reply, **correct** or **translate** a text. The AI never acts on its own: it writes a text, a person reads it and sends it.

## Turning it on

Two people have to say yes.

1. The **owner of the instance** chooses a provider in **Instance → Health → AI help**, then clicks **Test the connection**.
2. A **founder** allows it for their space in **Settings → Tickets → AI help**. They can add writing instructions, for example « Be formal ».

| Provider | To fill in |
|---|---|
| **Claude (Anthropic)** | API key. Default model: `claude-opus-5-5` |
| **OpenAI-compatible service** | Address (`https://api.mistral.ai/v1`, `https://api.openai.com/v1`…), model, key if the service asks for one |

The key is encrypted and never shown again. If you change the service or the address, it has to be entered again.

Requests are billed by the provider. Each space is limited to 200 requests a day by default, adjustable, and each person to one request at a time.

### Keeping the data at home

A local model, with Ollama for example, avoids sending the messages to a third party. Choose **OpenAI-compatible service**, the address `http://ollama:11434/v1` and the name of the model. As the address is on your network, set `AI_ALLOW_PRIVATE_HOSTS=true` in `.env`, then run `docker compose up -d` again. The bot must be able to reach this service from its Docker network.

## Using it

The **Reply** permission is needed.

- **AI → Suggest a reply**: a draft in the requester's language, from the conversation and the public articles of the knowledge base. Internal notes are not used.
- **AI → Correct my text**: spelling, clarity, tone. **Back to my text** undoes it.
- **AI → Translate for the requester**: your text, in the language of their messages.
- **Summary by the AI** (right column): what is asked, what was done, what remains. Internal notes are read; only you see the summary, and you can put it in a note.

The AI can be wrong. Always read again, especially figures, dates and promises.

## What is sent to the provider

| Sent | Never sent |
|---|---|
| Subject and messages of the ticket | **Confidential** tickets |
| Internal notes, for the summary only | [Recognised secrets](./tickets#secrets-passwords-keys-cards), e-mail addresses, phone numbers |
| Public articles of the knowledge base | Name and identifier of the requester, attachments, custom fields, contact card |

::: warning Good to know
- The cleaning removes what it recognises. A postal address or another person's name, written in a message, goes with the rest.
- The text you have corrected or translated goes as you wrote it. If it contains a recognised secret, the request is refused.
- A very long ticket is not read in full: the most recent messages come first, and the summary says how many are missing.
- The provider appears in the [record of processing activities](./tickets#the-record-of-processing-activities). Check its contract and tell your users.
:::

The log keeps who asked what, on which ticket, to which service and with how many tokens. It keeps no text.
