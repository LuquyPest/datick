# Haute disponibilité

Datick tourne d'habitude dans **un** conteneur `bot`. Pour qu'une panne de ce conteneur (ou de sa machine) ne coupe pas le support, on peut en lancer **plusieurs** sur la même base et le même Redis : c'est une haute disponibilité **active-passive**, le fonctionnement par défaut. Depuis la v13, on peut aussi les faire **travailler tous en même temps** ([plus bas](#tous-les-conteneurs-au-travail)).

## Comment ça marche

- Un seul conteneur est **actif** : celui qui tient le **verrou** `leader:main` dans Redis (20 secondes, renouvelé toutes les 5 secondes). Il se connecte à Discord, migre les bases, lance les tâches planifiées et sert le dashboard.
- Les autres sont **en attente** : leur serveur web répond à `/api/health` (vivant, pour Docker), mais `/api/health/ready` répond **503**. Le proxy n'envoie donc le trafic qu'à l'actif.
- Si l'actif s'arrête, il **rend le verrou** : un conteneur en attente le prend en quelques secondes. S'il tombe sans le rendre (panne de machine), le verrou expire et un autre le prend en **une vingtaine de secondes**.
- Un conteneur actif dont le verrou a été pris par un autre **s'arrête**, et Docker le relance, en attente. S'il perd seulement Redis, il ne s'en aperçoit qu'au retour de Redis : jusque-là, un autre conteneur qui joint encore Redis peut devenir actif en même temps que lui. Avec `HA_MODE=active` ([plus bas](#tous-les-conteneurs-au-travail)), il s'arrête de lui-même avant.
- Les **sessions**, les limites, les événements temps réel et les files de tâches sont déjà dans Redis : personne n'est déconnecté au changement d'actif (le dashboard se reconnecte tout seul). Depuis la v12, il reçoit à la reconnexion les événements manqués pendant la coupure (gardés 15 minutes, 500 par espace) ; au-delà, la page recharge ses données d'elle-même.

## Mettre en place

Avec Caddy (`docker-compose.caddy.yml`), ajoute `docker-compose.ha.yml`, qui crée un second conteneur `bot-standby` et un Caddyfile qui envoie le trafic au conteneur prêt :

```bash
# .env
COMPOSE_FILE=docker-compose.yml:docker-compose.caddy.yml:docker-compose.ha.yml
```

```bash
docker compose up -d
docker compose exec bot wget -qO- http://localhost:3000/api/health          # "role":"leader" ou "standby"
```

Avec un autre proxy (Traefik, Nginx, HAProxy, un répartiteur cloud), déclare les conteneurs en **amont** et utilise `/api/health/ready` comme **contrôle de santé** : seul l'actif répond 200.

Pour que la machine elle-même ne soit plus un point unique de panne, les conteneurs vont sur **plusieurs machines**, avec :

- une base **MariaDB répliquée** (Galera, ou primaire / réplique avec bascule) ;
- un **Redis haute disponibilité** (Redis Sentinel, ou un Redis géré) ;
- le dossier des **pièces jointes** (`/app/data`) sur un stockage partagé (NFS, volume répliqué).

## Tous les conteneurs au travail {#tous-les-conteneurs-au-travail}

Avec `HA_MODE=active`, plus aucun conteneur n'attend :

| | Par défaut | `HA_MODE=active` |
|---|---|---|
| Dashboard, API, espace membre | le conteneur actif | **tous** |
| Connexion à Discord | le conteneur actif | **tous** |
| Migrations, événements Discord, tâches planifiées | le conteneur actif | **un seul, le meneur** |
| Si ce conteneur s'arrête | un autre se connecte à Discord, migre, puis sert | un autre devient meneur, déjà connecté ; le dashboard ne s'interrompt pas sur les conteneurs restants |

Pour l'activer, ajoute la variable au `.env` de l'installation ci-dessus, puis relance :

```bash
# .env
HA_MODE=active
```

```bash
docker compose up -d
docker compose exec bot wget -qO- http://localhost:3000/api/health/ready          # {"ready":true,"role":"leader"}
docker compose exec bot-standby wget -qO- http://localhost:3000/api/health/ready  # {"ready":true,"role":"standby"}
```

Tous les conteneurs doivent avoir la **même valeur** de `HA_MODE`, les mêmes secrets et le même dossier de pièces jointes (`/app/data`).

- **Trafic** : `/api/health/ready` répond 200 sur chaque conteneur dont les bases sont à sa version, qui est relié à Redis et qui s'est connecté à Discord. Le Caddyfile fourni envoie chaque requête au moins occupé d'entre eux ; il n'y a pas besoin de sessions « collantes ».
- **Événements Discord** : Discord les envoie à tous. Seul le meneur les traite ; les autres gardent les derniers en mémoire. À un changement de meneur, le nouveau traite ceux qui ne l'ont pas été, une seule fois chacun. Un clic sur un bouton resté sans réponse plus de 2,5 secondes n'est pas rejoué : Discord l'a déjà affiché en échec, il suffit de recliquer.
- **Réglages** : un changement enregistré sur un conteneur vaut aussitôt sur les autres.
- **Meneur coupé de Redis** : il s'arrête de lui-même avant la fin de son verrou, donc avant qu'un autre puisse mener.
- **Mise à jour** : mets à jour **tous** les conteneurs (`docker compose pull && docker compose up -d`). Un conteneur plus récent demande la place du meneur, migre les bases, puis reçoit du trafic. Le bouton « Mettre à jour » du dashboard ne recrée que `bot` : relance ensuite `docker compose up -d` pour l'autre.

Ce que ce mode ne change pas :

- un événement **en cours de traitement** au moment où le meneur est tué net (panne, `kill -9`) n'est pas repris : le refaire pourrait créer un ticket en double. Un arrêt normal (`docker stop`) laisse finir ce qui est commencé ;
- une **tâche planifiée** interrompue de la même façon est relancée par le meneur suivant, environ 30 secondes plus tard ;
- chaque conteneur ouvre ses propres connexions à MariaDB (`DB_POOL_SIZE`, `DB_TENANT_POOL_SIZE`) : vérifie que `max_connections` suffit pour tous.

## À savoir

- Par défaut, la bascule prend jusqu'à une vingtaine de secondes ; pendant ce temps, le dashboard affiche « reconnexion ».
- `HA_LOCK_TTL_MS` change la durée du verrou (20 000 par défaut ; plus court = bascule plus rapide, mais plus sensible à un Redis lent).
- Un conteneur seul fonctionne comme avant : il prend le verrou au démarrage.
