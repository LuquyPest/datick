# Attachment antivirus

Since v9, Datick can have **ClamAV** scan every file it keeps: e-mail attachments, files sent from the member space or the widget, knowledge base images. Since v11, also the files **sent by the staff** (dashboard, API) — refused before anything is sent when infected — and the ones a requester sends **on Discord**, downloaded and scanned before being relayed into the ticket (an infected file is not relayed: « 📎 name (bloqué : virus détecté) »). An infected file is never kept. The antivirus is **optional**: without it, everything works as before.

## Installing

Add the ClamAV variant to `COMPOSE_FILE` in `.env`, then restart:

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.caddy.yml:docker-compose.clamav.yml
docker compose up -d
```

The `clamav` service (official `clamav/clamav` image) downloads its signatures at the first start, which takes a few minutes, then keeps them up to date by itself. It needs about **1 GB of memory**. It is only reachable from the Docker network, never from outside.

You already have a `clamd` elsewhere? Set it in `.env` instead of adding the variant:

| Variable | Purpose |
|---|---|
| `CLAMAV_HOST` | Address of `clamd` (without it, the antivirus is off) |
| `CLAMAV_PORT` | TCP port of `clamd`, `3310` by default |
| `CLAMAV_FAIL_CLOSED` | `1`: refuse a file when `clamd` does not answer. By default it is kept |

## What happens

- An **infected** file is not kept. The ticket message still goes through, with the line « 📎 invoice.pdf (non conservée : virus détecté) ». The space's audit log keeps the name of the file and of the signature (*Attachment refused by the antivirus*).
- An infected knowledge base image is refused when it is uploaded.
- If `clamd` does not answer (restart, signature update), the file is **kept** and the incident is logged, so that the mailbox does not stop. With `CLAMAV_FAIL_CLOSED=1`, it is refused instead (« non conservée : analyse antivirus impossible »).
- The e-mail provider's verdict (`X-Virus-Status`) is still read, as before.

## Checking

In **Instance → Health**, the **Antivirus** card shows whether `clamd` answers, its version and that of the signatures, and the number of files scanned, infected and in error. **Test** sends the standard EICAR test file, harmless, which must be detected.

For Prometheus, the `ticketbot_antivirus_files_total{result="scanned|infected|error"}` metric counts the scans.
