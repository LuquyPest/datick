# Performances mesurées

Datick est mesuré sur trois volumes : **10 000**, **100 000** et **1 000 000 de tickets** dans un même espace. Chaque volume a ses objectifs : le test de charge échoue s'il en dépasse un. Cette page donne les chiffres mesurés, la façon de les reproduire et ce qu'ils veulent dire pour une installation.

## Ce qui est mesuré

Le test (`tests/load/loadtest.js`) lance le vrai serveur web contre une base MariaDB et un Redis jetables, jamais ceux de la production, avec un faux client Discord :

1. **Données** : le nombre de tickets du volume, avec leurs messages, réparti sur 6 mois (10 000), 1 an (100 000) ou 2 ans (1 000 000). Les tickets anciens sont fermés ; il reste quelques milliers de tickets ouverts, comme dans un vrai espace. 8 équipes, 80 % des tickets attribués, des premières réponses et des fermetures datées. Le texte suit la loi de Zipf sur 5 000 mots : quelques mots sont dans la plupart des messages, les autres sont rares.
2. **Création** : 300 tickets ouverts en parallèle.
3. **Temps réel** : 200 connexions SSE ouvertes, puis le temps qu'un événement met à toutes les atteindre.
4. **Dashboard** : 50 personnes **sans aucune pause** pendant 30 s sur la liste, la fiche, les messages, la recherche (un mot peu courant), « Ma file » et les notes internes. C'est bien plus que 50 agents réels, qui lisent et écrivent entre deux clics : ce chiffre mesure ce que le serveur peut débiter.
5. **Rapports** : chaque lecture lourde 5 fois, l'une après l'autre : compteurs des vues, liste filtrée, recherche (mot rare et mots très courants), chiffres et activité du dashboard, analytiques, rapports par équipe, constructeur, mode NOC, export CSV de tous les tickets.

## Résultats

Mesurés le 11 décembre 2026 sur une machine de 4 cœurs et 11 Go de mémoire, avec Node 22 et MariaDB 11 **avec sa configuration par défaut** (tampon InnoDB de 128 Mo, base en mémoire `tmpfs`), 5 connexions par espace (`database.tenantConnectionLimit`, la valeur de `config.example.json`). Le générateur de charge, le serveur et la base tournent sur la même machine. Les durées des lectures lourdes sont des médianes sur 5 passages. D'un passage à l'autre, le débit du dashboard varie d'environ 20 % (106 puis 132 requêtes par seconde à 100 000 tickets).

| | 10 000 tickets | 100 000 tickets | 1 000 000 de tickets |
|---|---|---|---|
| Création de tickets | 143 / s | 151 / s | 152 / s |
| Événement temps réel reçu par 200 connexions (95e centile) | 20 ms | 16 ms | 18 ms |
| Dashboard, 50 personnes sans pause : requêtes par seconde | 113 | 132 | 61 |
| Dashboard : 95e centile | 1,0 s | 0,73 s | 1,6 s |
| Recherche d'un mot rare | 6 ms | 9 ms | 63 ms |
| Recherche de mots très courants | 0,16 s | 1,4 s | arrêtée à 5 s, « précise ta recherche » |
| Rapport par équipe sur 30 jours | 50 ms | 0,16 s | 0,74 s |
| Rapport par équipe sur 365 jours | 0,15 s | 0,87 s | 0,89 s |
| Constructeur (équipe × priorité, 90 jours, comparaison) | 78 ms | 0,32 s | 0,65 s |
| Chiffres du dashboard | 14 ms | 81 ms | 0,63 s |
| Compteurs des vues de la page Tickets | 56 ms | 0,11 s | 0,86 s |
| Mode NOC | 16 ms | 22 ms | 62 ms |
| Export CSV de tous les tickets | 46 ms | 0,42 s | 4,3 s |
| Mémoire du serveur (pic) | 309 Mo | 408 Mo | 569 Mo |

À 10 000 et 100 000 tickets, le serveur Node occupe un cœur entier : c'est lui qui limite le débit, pas la base. À 1 000 000, ce sont les lectures de la base.

La **page Recherche** (v21.1), mesurée à part le 24 décembre 2026 sur la même machine à 100 000 tickets, avec les droits d'un membre du support : tous les types sauf les messages en 0,25 s au plus en médiane, les messages contenant le mot le plus courant en 1,8 s. Les deux se lisent séparément : le reste n'attend pas les messages.

## Objectifs

Les objectifs sont dans `tests/load/volumes.json`. Ils laissent au moins deux fois de marge sur la valeur mesurée, parce que les machines de l'intégration continue sont plus lentes et plus variables :

| Objectif | 10 000 | 100 000 | 1 000 000 |
|---|---|---|---|
| Dashboard : requêtes par seconde, au moins | 50 | 50 | 30 |
| Dashboard : 95e centile, au plus | 2,5 s | 2,5 s | 3,5 s |
| Création, au moins | 40 / s | 40 / s | 40 / s |
| Lecture lourde la plus lente, au plus (hors recherche arrêtée) | 0,8 s | 3,5 s | 10 s |
| Mémoire du serveur, au plus | 700 Mo | 900 Mo | 1 200 Mo |
| Pour tous | aucune erreur de création ni de rapport, moins de 0,5 % d'erreurs, événement temps réel en moins de 100 ms pour au moins 99 % des connexions, boucle d'événements en retard de moins de 100 ms | | |

Sur GitHub, le test se lance à la main (onglet Actions → **Charge**, volume au choix), avant une release ou après une modification des requêtes.

## Ce que ces mesures ont changé

Le premier passage à 1 000 000 de tickets a montré des défauts que 5 000 tickets ne montraient pas. Chiffres à 1 000 000 de tickets, mêmes données avant et après :

| | Avant | Après |
|---|---|---|
| Création de tickets | 3 / s | 152 / s |
| Dashboard, 50 personnes sans pause | 10 requêtes / s, 95e centile 9,8 s | 61 requêtes / s, 95e centile 1,6 s |
| Recherche d'un mot rare | 1,9 s | 63 ms |
| Recherche de mots très courants | plus de 30 s, connexions bloquées | arrêtée à 5 s avec un message |

Les causes :

- **À chaque nouveau ticket**, la fiche contact du demandeur était créée en relisant **tous** les tickets de l'espace. Seul le demandeur du ticket est maintenant traité.
- **« Ma file »** pouvait lire tous les messages de l'espace pour trouver le dernier message de chaque ticket (des dizaines de millions de lignes lues à chaque affichage). Un index par ticket, origine et date le trouve directement.
- **La recherche** lisait tous les tickets pour comparer leur sujet (`LIKE '%…%'`). Le sujet et le pseudo ont maintenant leur index plein texte : un mot se cherche par son début, comme dans les messages. Une recherche qui dure plus de 5 s est arrêtée et demande un mot plus précis : elle ne bloque plus les connexions des autres.
- **Les rapports et statistiques** lisaient toute la table pour filtrer par date. Les dates d'ouverture, de première réponse et de fermeture ont maintenant leur index.
- **L'export CSV** de tous les tickets chargeait la table entière en mémoire ; il s'écrit maintenant par paquets de 5 000.

## Pour une installation

- **Jusqu'à 100 000 tickets**, la configuration par défaut suffit.
- **Au-delà**, donnez à MariaDB un tampon à la taille de la base : `innodb_buffer_pool_size`, par exemple 2 Go pour un million de tickets avec leurs messages. Les mesures ci-dessus sont faites avec 128 Mo et une base en mémoire. Sur disque, un tampon trop petit se paie en lectures.
- **Un espace très actif** (des dizaines d'agents en même temps) gagne à monter `database.tenantConnectionLimit` (ou `DB_TENANT_POOL_SIZE`) à 10 ou 20 : à 50 personnes sans pause, les requêtes attendent leur tour sur ces 5 connexions.
- **La migration 130** ajoute les index de la v12. Sur un espace d'un million de tickets, l'index plein texte du sujet reconstruit la table une fois : comptez quelques minutes pendant la mise à jour, avant que le bot ne reparte.
- **Une recherche** de mots présents dans une grande partie des messages s'arrête au bout de 5 s. Ajouter un mot, un statut ou un auteur la rend rapide.

## Reproduire

```bash
VOLUME=10k npm run test:load              # ou 100k, 1m
VOLUME=1m DB_TMPFS=5g npm run test:load   # la base en mémoire (machine qui manque de disque)
```

Le script démarre puis supprime ses propres conteneurs MariaDB et Redis. Le rapport complet s'écrit dans `tests/load/last-report-<volume>.json`. Toute variable donnée à la main (`TICKETS`, `CONCURRENCY`, `MAX_P95_MS`…) remplace celle du volume. Sur la machine ci-dessus, un passage dure 45 s pour 10 000 tickets, 75 s pour 100 000 et moins de 4 min pour 1 000 000 (dont 2 min de remplissage), sans compter le téléchargement des images Docker. Avec `DB_TMPFS`, la base doit tenir dans la taille donnée : prévoyez plusieurs Go pour un million de tickets.
