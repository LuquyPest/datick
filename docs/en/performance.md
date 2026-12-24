# Measured performance

Datick is measured at three sizes: **10,000**, **100,000** and **1,000,000 tickets** in a single space. Each size has its own objectives, and the load test fails if one is missed. This page gives the measured figures, how to reproduce them and what they mean for an installation.

## What is measured

The test (`tests/load/loadtest.js`) runs the real web server against a throwaway MariaDB and Redis, never the production ones, with a fake Discord client:

1. **Data**: the size's number of tickets with their messages, spread over 6 months (10,000), 1 year (100,000) or 2 years (1,000,000). Old tickets are closed; a few thousand stay open, as in a real space. 8 teams, 80% of tickets assigned, dated first responses and closures. The text follows Zipf's law over 5,000 words: a few words appear in most messages, the others are rare.
2. **Creation**: 300 tickets opened in parallel.
3. **Real time**: 200 SSE connections open, then the time one event takes to reach all of them.
4. **Dashboard**: 50 people **without any pause** for 30 s on the list, the ticket page, messages, search (an uncommon word), "My queue" and internal notes. That is far more than 50 real agents, who read and type between clicks: this figure measures how much the server can serve.
5. **Reports**: each heavy read 5 times, one after the other: view counters, filtered list, search (a rare word and very common words), dashboard figures and activity, analytics, team reports, report builder, NOC mode, CSV export of every ticket.

## Results

Measured on 11 December 2026 on a machine with 4 cores and 11 GB of memory, with Node 22 and MariaDB 11 **with its default settings** (128 MB InnoDB buffer, database in memory on `tmpfs`), 5 connections per space (`database.tenantConnectionLimit`, the value in `config.example.json`). The load generator, the server and the database run on the same machine. Heavy read times are medians over 5 runs. Dashboard throughput varies by about 20% from one run to the next (106, then 132 requests per second at 100,000 tickets).

| | 10,000 tickets | 100,000 tickets | 1,000,000 tickets |
|---|---|---|---|
| Ticket creation | 143 / s | 151 / s | 152 / s |
| Real-time event reaching 200 connections (95th percentile) | 20 ms | 16 ms | 18 ms |
| Dashboard, 50 people without pause: requests per second | 113 | 132 | 61 |
| Dashboard: 95th percentile | 1.0 s | 0.73 s | 1.6 s |
| Searching a rare word | 6 ms | 9 ms | 63 ms |
| Searching very common words | 0.16 s | 1.4 s | stopped at 5 s, "be more specific" |
| Team report over 30 days | 50 ms | 0.16 s | 0.74 s |
| Team report over 365 days | 0.15 s | 0.87 s | 0.89 s |
| Report builder (team × priority, 90 days, comparison) | 78 ms | 0.32 s | 0.65 s |
| Dashboard figures | 14 ms | 81 ms | 0.63 s |
| Tickets page view counters | 56 ms | 0.11 s | 0.86 s |
| NOC mode | 16 ms | 22 ms | 62 ms |
| CSV export of every ticket | 46 ms | 0.42 s | 4.3 s |
| Server memory (peak) | 309 MB | 408 MB | 569 MB |

At 10,000 and 100,000 tickets, the Node server uses a whole core: it limits throughput, not the database. At 1,000,000, database reads do.

The **Search page** (v21.1), measured apart on 24 December 2026 on the same machine with 100,000 tickets, with the rights of a support member: every type but the messages in 0.25 s at most (median), the messages holding the most common word in 1.8 s. The two are read separately: the rest does not wait for the messages.

## Objectives

The objectives live in `tests/load/volumes.json`. They leave at least twice the measured value as margin, because CI machines are slower and less steady:

| Objective | 10,000 | 100,000 | 1,000,000 |
|---|---|---|---|
| Dashboard: requests per second, at least | 50 | 50 | 30 |
| Dashboard: 95th percentile, at most | 2.5 s | 2.5 s | 3.5 s |
| Creation, at least | 40 / s | 40 / s | 40 / s |
| Slowest heavy read, at most (stopped search excluded) | 0.8 s | 3.5 s | 10 s |
| Server memory, at most | 700 MB | 900 MB | 1,200 MB |
| All sizes | no creation or report error, under 0.5% errors, real-time event under 100 ms for at least 99% of connections, event loop lag under 100 ms | | |

On GitHub, the test is started by hand (Actions tab → **Charge**, any size), before a release or after a change to queries.

## What these measurements changed

The first run at 1,000,000 tickets showed problems that 5,000 tickets did not. Figures at 1,000,000 tickets, same data before and after:

| | Before | After |
|---|---|---|
| Ticket creation | 3 / s | 152 / s |
| Dashboard, 50 people without pause | 10 requests / s, 95th percentile 9.8 s | 61 requests / s, 95th percentile 1.6 s |
| Searching a rare word | 1.9 s | 63 ms |
| Searching very common words | over 30 s, connections blocked | stopped at 5 s with a message |

The causes:

- **On every new ticket**, the requester's contact record was created by rereading **every** ticket in the space. Only the ticket's requester is handled now.
- **"My queue"** could read every message in the space to find each ticket's latest message (tens of millions of rows read on every display). An index by ticket, origin and date finds it directly.
- **Search** read every ticket to compare its subject (`LIKE '%…%'`). Subject and username now have a full-text index: a word matches by its beginning, as in messages. A search running longer than 5 s is stopped and asks for a more specific word, so it no longer holds other people's connections.
- **Reports and statistics** read the whole table to filter by date. Opening, first response and closing dates now have indexes.
- **CSV export** of every ticket loaded the whole table in memory; it is now written in batches of 5,000.

## For an installation

- **Up to 100,000 tickets**, the default settings are enough.
- **Beyond that**, give MariaDB a buffer the size of the database: `innodb_buffer_pool_size`, for example 2 GB for a million tickets with their messages. The figures above use 128 MB and an in-memory database. On disk, a buffer that is too small costs reads.
- **A very busy space** (dozens of agents at once) benefits from raising `database.tenantConnectionLimit` (or `DB_TENANT_POOL_SIZE`) to 10 or 20: with 50 people without pause, requests wait their turn for those 5 connections.
- **Migration 130** adds the v12 indexes. On a space with a million tickets, the subject full-text index rebuilds the table once: allow a few minutes during the update, before the bot comes back.
- **A search** for words found in a large share of messages stops after 5 s. Adding a word, a status or an author makes it fast.

## Reproducing

```bash
VOLUME=10k npm run test:load              # or 100k, 1m
VOLUME=1m DB_TMPFS=5g npm run test:load   # database in memory (machine short on disk)
```

The script starts and then removes its own MariaDB and Redis containers. The full report is written to `tests/load/last-report-<volume>.json`. Any variable given by hand (`TICKETS`, `CONCURRENCY`, `MAX_P95_MS`…) overrides the size's value. On the machine above, a run takes 45 s for 10,000 tickets, 75 s for 100,000 and under 4 min for 1,000,000 (2 min of which is seeding), not counting Docker image downloads. With `DB_TMPFS`, the database must fit in the given size: allow several GB for a million tickets.
