# High availability

Datick usually runs in **one** `bot` container. So that a failure of this container (or of its machine) does not cut the support off, you can run **several** on the same database and the same Redis: an **active–passive** high availability, the default. Since v13 they can also **all work at the same time** ([below](#all-containers-at-work)).

## How it works

- Only one container is **active**: the one holding the **lock** `leader:main` in Redis (20 seconds, renewed every 5 seconds). It connects to Discord, migrates the databases, runs the scheduled jobs and serves the dashboard.
- The others are **standing by**: their web server answers `/api/health` (alive, for Docker), but `/api/health/ready` answers **503**. The proxy therefore only sends traffic to the active one.
- When the active one stops, it **releases the lock**: a standby takes it within seconds. If it goes down without releasing it (machine failure), the lock expires and another one takes it in **about twenty seconds**.
- An active container whose lock was taken by another one **stops**, and Docker restarts it, as a standby. When it only loses Redis, it notices once Redis is back: until then, another container that still reaches Redis can become active at the same time. With `HA_MODE=active` ([below](#all-containers-at-work)), it stops by itself before that.
- **Sessions**, limits, real-time events and job queues already live in Redis: nobody is signed out when the active container changes (the dashboard reconnects by itself). Since v12, on reconnection it gets the events missed during the outage (kept 15 minutes, 500 per space); beyond that, the page reloads its data by itself.

## Setting it up

With Caddy (`docker-compose.caddy.yml`), add `docker-compose.ha.yml`, which creates a second `bot-standby` container and a Caddyfile sending the traffic to the ready container:

```bash
# .env
COMPOSE_FILE=docker-compose.yml:docker-compose.caddy.yml:docker-compose.ha.yml
```

```bash
docker compose up -d
docker compose exec bot wget -qO- http://localhost:3000/api/health          # "role":"leader" or "standby"
```

With another proxy (Traefik, Nginx, HAProxy, a cloud load balancer), declare the containers as **upstreams** and use `/api/health/ready` as the **health check**: only the active one answers 200.

So that the machine itself is no longer a single point of failure, the containers go on **several machines**, with:

- a **replicated MariaDB** (Galera, or primary / replica with failover);
- a **highly available Redis** (Redis Sentinel, or a managed Redis);
- the **attachments** folder (`/app/data`) on shared storage (NFS, replicated volume).

## All containers at work {#all-containers-at-work}

With `HA_MODE=active`, no container waits any more:

| | Default | `HA_MODE=active` |
|---|---|---|
| Dashboard, API, member space | the active container | **all** |
| Connection to Discord | the active container | **all** |
| Migrations, Discord events, scheduled jobs | the active container | **only one, the leader** |
| If that container stops | another one connects to Discord, migrates, then serves | another one becomes the leader, already connected; the dashboard is not interrupted on the remaining containers |

To turn it on, add the variable to the `.env` of the setup above, then restart:

```bash
# .env
HA_MODE=active
```

```bash
docker compose up -d
docker compose exec bot wget -qO- http://localhost:3000/api/health/ready          # {"ready":true,"role":"leader"}
docker compose exec bot-standby wget -qO- http://localhost:3000/api/health/ready  # {"ready":true,"role":"standby"}
```

All containers must have the **same value** of `HA_MODE`, the same secrets and the same attachments folder (`/app/data`).

- **Traffic**: `/api/health/ready` answers 200 on every container whose databases are at its version, that reaches Redis and has connected to Discord. The Caddyfile provided sends each request to the least busy of them; no sticky sessions are needed.
- **Discord events**: Discord sends them to all. Only the leader handles them; the others keep the latest ones in memory. When the leader changes, the new one handles those that were not, once each. A click on a button left without an answer for more than 2.5 seconds is not replayed: Discord has already shown it as failed, clicking again is enough.
- **Settings**: a change saved on one container applies at once on the others.
- **Leader cut off from Redis**: it stops by itself before its lock ends, so before another one can lead.
- **Updating**: update **all** the containers (`docker compose pull && docker compose up -d`). A newer container asks for the leader's place, migrates the databases, then gets traffic. The dashboard's « Update » button only recreates `bot`: run `docker compose up -d` afterwards for the other one.

What this mode does not change:

- an event **being handled** at the moment the leader is killed outright (failure, `kill -9`) is not taken up again: redoing it could open a duplicate ticket. A normal stop (`docker stop`) lets what has started finish;
- a **scheduled job** interrupted the same way is run again by the next leader, about 30 seconds later;
- each container opens its own connections to MariaDB (`DB_POOL_SIZE`, `DB_TENANT_POOL_SIZE`): check that `max_connections` is enough for all of them.

## Good to know

- By default, failover takes up to about twenty seconds; meanwhile the dashboard shows « reconnecting ».
- `HA_LOCK_TTL_MS` changes the lock duration (20,000 by default; shorter = faster failover, but more sensitive to a slow Redis).
- A single container works as before: it takes the lock on start.
