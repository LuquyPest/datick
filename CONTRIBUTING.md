# Contribuer

Merci de t'intéresser au projet. Il est sous licence [AGPL-3.0](https://github.com/LuquyPest/datick/blob/main/LICENSE) : tu peux l'installer, le modifier et l'héberger pour d'autres, à condition de publier tes modifications sous la même licence.

## Où poser une question, où signaler

- **Question, idée, aide à l'installation** → [Discussions](https://github.com/LuquyPest/datick/discussions).
- **Bug** → [issue « Bug »](https://github.com/LuquyPest/datick/issues/new/choose), avec la version (page *Patchnotes* du dashboard ou tag de l'image), les étapes et les logs (`docker compose logs bot`), **sans token ni secret**.
- **Faille de sécurité** → jamais en public : voir [Signaler une faille](https://docs.bot.daryu.xyz/guide/signaler-une-faille).

## Lancer le projet en développement

```bash
npm ci && (cd dashboard && npm ci)
cp .env.example .env         # ou scripts/setup.sh ; un token de bot de test suffit
docker compose up -d db redis
DB_HOST=127.0.0.1 npm start   # bot + API sur http://localhost:3000
cd dashboard && npm run dev   # dashboard Vite avec rechargement, proxy vers l'API
```

## Avant d'ouvrir une pull request

Les grandes évolutions sont décrites dans [`conception/`](https://github.com/LuquyPest/datick/tree/main/conception) avant d'être codées : la [v4](https://github.com/LuquyPest/datick/blob/main/conception/v4.md) (Discord devient un canal parmi d'autres) y fixe le découpage en pull requests. Une PR de la v4 suit ce découpage et cite son issue.

```bash
npm run lint                                       # analyse statique (variables et composants non définis…)
npm run test:integration                           # suite d'intégration (MariaDB + Redis + OpenLDAP + Keycloak jetables ; SKIP_KEYCLOAK=1 pour s'en passer ; exemples PowerShell dans l'image Docker, SKIP_PWSH=1 pour s'en passer ; N8N=1 pour exécuter aussi les workflows n8n)
cd dashboard && npm run test:i18n                  # traductions du dashboard (es, de, it, pt) alignées sur en.js
cd dashboard && npm run test:smoke:docker          # pages du dashboard, accessibilité (axe-core), dans le conteneur Playwright
VOLUME=10k npm run test:load                       # charge : 10k, 100k ou 1m tickets, objectifs de tests/load/volumes.json (MariaDB + Redis jetables)
npm run test:restore                               # sauvegarde, perte du serveur, restauration (projet Docker jetable)
```

La CI tourne sur les pull requests seulement : rien ne repart après une fusion ni au changement de version, le même code vient d'être testé. Une nouvelle poussée annule le passage en cours. Elle ne lance que ce que la modification touche : intégration et `npm audit` si le serveur change (avec Keycloak seulement si la connexion change), test de fumée (thème sombre et anglais, sur une seule machine) si le dashboard change, analyse statique si le code change, site si la documentation change, reprise après sinistre si la sauvegarde, la restauration ou les fichiers compose changent (`npm run test:restore`, environ 2 minutes, Docker requis), image Docker si `Dockerfile` ou `docker/` changent (avec son inventaire et la recherche de vulnérabilités, refaits à chaque release). Après avoir fusionné plusieurs PR qui touchent `package-lock.json`, relance la CI à la main sur `main` (*Actions → CI → Run workflow*). L'analyse de sécurité (*Actions → Sécurité* : CodeQL et image publiée) tourne une fois par semaine, pas sur les PR ; lance-la à la main avant une release. Une vulnérabilité acceptée s'écrit dans `.grype.yaml` avec sa raison. Les captures d'écran ne sont gardées qu'en cas d'échec. Les sept passes du test de fumée se lancent à la main (*Actions → CI → Run workflow*) avant une release, comme le test de charge (*Actions → Charge*, volume au choix), qui échoue si un objectif est dépassé ; son rapport reste 90 jours en artefact. Lance la suite en local avant de pousser, et regroupe les petites modifications dans une même PR. La suite envoie aussi des corps malformés à toutes les routes publiques et du staff : aucune ne doit répondre 500. Une PR est fusionnée quand elle passe la CI et qu'elle est relue.

Règles du dépôt :

- **Pas de donnée réelle** : aucun identifiant Discord réel, aucune adresse e-mail, aucun secret dans le code, les tests ni les captures.
- Messages de commit en **français**, style conventionnel (`feat:`, `fix:`, `docs:`, `chore:`…).
- Toute évolution du schéma d'une base de serveur est une **nouvelle migration** à la fin de `utils/tenantMigrations.js` ; on ne modifie jamais une version déjà publiée. Les tables globales évoluent dans `bootstrap.js` (`ADD COLUMN IF NOT EXISTS`).
- Les appels API qui modifient quelque chose exigent l'en-tête `X-Requested-With: XMLHttpRequest`.
- Une fonctionnalité visible s'accompagne d'une entrée dans `dashboard/src/data/patchnotes.js` (source des notes de release et de la page Versions du site), avec sa traduction anglaise (`titleEn` pour la version, `en` pour chaque ligne) et de sa page dans la documentation, en français (`docs/guide/`) et en anglais (`docs/en/`) — aperçu local : `cd docs && npm ci && npm run dev`.
- Textes de l'interface en français dans le code ; la traduction anglaise est dans `dashboard/src/i18n/en.js`, l'espagnole, l'allemande, l'italienne et la portugaise dans `es.js`, `de.js`, `it.js`, `pt.js` à côté (mêmes clés, même ordre : `npm run test:i18n`). Les messages du bot aux membres existent en six langues : français et anglais dans `utils/i18n.js`, les autres dans `utils/locales/` — une nouvelle clé s'ajoute dans toutes (la suite d'intégration le vérifie). Même règle pour les commandes Discord (`utils/locales/commands.js`) et l'espace membre (`dashboard/src/i18n/member.js`). Corriger une traduction : [Aider à traduire](https://docs.bot.daryu.xyz/guide/traduire).

## Publier une version (mainteneurs)

`scripts/release.sh v2.25` : vérifie que les patchnotes connaissent la version, met `package.json` à jour, crée le tag et le pousse. L'action *Release* construit l'image (amd64 + arm64), la publie sur `ghcr.io/luquypest/datick` (et sous l'ancien nom `ghcr.io/luquypest/bot-ticketting` pendant toute la v4) et crée la release GitHub.
