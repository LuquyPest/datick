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

## Search by meaning

A separate setting, also off by default. It helps find an article of the **knowledge base** when the question does not use the same words: “I can't get in any more” finds “Reset your credentials”. It adds to the word search and is used in three places:

- the **suggested articles** in a ticket;
- **Search for an article**, on the knowledge base page;
- the choice of the public articles read by **Suggest a reply**.

To turn it on:

1. The **owner of the instance** sets a service in **Instance → Health → Search by meaning**. It takes an OpenAI-compatible service and an “embeddings” model, which compares the meaning of texts: `mistral-embed` at Mistral, `text-embedding-3-small` at OpenAI, `bge-m3` with Ollama. Claude does not offer any. The service is tried before it is saved.
2. A **founder** allows it in **Settings → Tickets → Search by meaning**.

The articles are prepared within ten minutes, then followed: a changed article is done again, a deleted one is forgotten. **Update now** saves the wait.

| Sent to the service | Never sent |
|---|---|
| Published articles | Articles kept to a **team** or to **grades**, drafts, translations |
| What the staff searches in the knowledge base | **Confidential** or anonymised tickets |
| Subject and first message of a ticket opened by the staff | Recognised secrets, e-mail addresses, phone numbers, name of the requester |

Articles kept for the members, an organisation or the staff are therefore sent. Reading rights stay the same: nobody sees an article they could not read before.

If the service does not answer, or if the daily limit is reached (1000 requests per space, adjustable), the word search goes on alone. Visitors, the member area and the bot only use the word search.

## What the writing help sends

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
