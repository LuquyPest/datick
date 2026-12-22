# Exemples d'intégration

Des fichiers prêts à copier pour relier Datick à un autre outil, dans les deux sens : ouvrir des tickets par l'[API publique](./integrations#api-publique), et recevoir ses [webhooks](./integrations#webhooks-sortants).

| Tu utilises | Ouvrir un ticket, noter, lister | Recevoir les webhooks |
|---|---|---|
| **cURL** (bash) | <a href="/examples/datick.sh" download>datick.sh</a> | — |
| **Python** 3.8+ | <a href="/examples/datick.py" download>datick.py</a> | <a href="/examples/webhook.py" download>webhook.py</a> |
| **JavaScript** (Node.js 18+) | <a href="/examples/datick.mjs" download>datick.mjs</a> | <a href="/examples/webhook.mjs" download>webhook.mjs</a> |
| **PowerShell** 5.1 ou 7 | <a href="/examples/datick.ps1" download>datick.ps1</a> | — |
| **Zapier** | <a href="/examples/zapier/index.js" download>index.js</a>, <a href="/examples/zapier/package.json" download>package.json</a> | la même application |
| **Make** | <a href="/examples/make-open-ticket.json" download>make-open-ticket.json</a> | <a href="/examples/make-webhook.json" download>make-webhook.json</a> |
| **n8n** | <a href="/examples/n8n-open-ticket.json" download>n8n-open-ticket.json</a> | <a href="/examples/n8n-webhook.json" download>n8n-webhook.json</a> |
| **Power Automate**, Azure Logic Apps | <a href="/examples/power-automate-open-ticket.json" download>power-automate-open-ticket.json</a> | <a href="/examples/power-automate-webhook.json" download>power-automate-webhook.json</a> |

Pour un appel précis (changer une priorité, lire une fiche contact, inventorier un poste…), la page **Documentation API** du dashboard donne l'exemple de chaque route en cURL, Python, JavaScript et PowerShell, avec l'adresse de ton instance.

::: info Ce qui est testé
Les scripts, les récepteurs et les exemples de la page **Documentation API** sont exécutés à chaque modification du serveur, contre un vrai Datick. Les deux workflows n8n ont été importés et exécutés dans n8n 3.6.6. `datick.ps1` est exécuté sous PowerShell 7 ; pour Windows PowerShell 5.1, seule sa compatibilité est vérifiée, par analyse. Les fichiers Power Automate **n'ont pas été exécutés chez Microsoft** : leur format est validé avec le schéma officiel et leurs appels HTTP sont envoyés à un vrai Datick. L'application Zapier et les scénarios Make **n'ont pas été exécutés chez Zapier ni chez Make** : le code de l'application tourne contre un vrai Datick, avec une imitation de l'outil de requêtes de Zapier, et les appels HTTP des scénarios Make lui sont envoyés.
:::

## Préparer la clé

1. **Réglages → Extensions et webhooks → Webhooks et API** : active l'API.
2. Page **Clés API** : crée une clé (ou un [compte de service](./integrations#duree-de-vie-rotation-et-comptes-de-service)) avec seulement les permissions utiles. Pour les scripts ci-dessous : `create_tickets`, `reply_tickets` et `read_tickets`.
3. Garde-la hors du code : les scripts la lisent dans une variable d'environnement.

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

Ne mets jamais une clé dans une page web ou une application mobile : n'importe qui pourrait la lire. Pour un formulaire sur ton site, utilise le [widget](./integrations#widget-web) ou passe par ton serveur.

## Les scripts

Les quatre ont les mêmes commandes et n'ont rien à installer (sauf `jq` pour cURL) :

```bash
python3 datick.py open client@example.com "Commande 1287" "Elle n'est pas arrivée." commande-1287
python3 datick.py note 42 "Le transporteur confirme une livraison demain."
python3 datick.py list
```

`open` affiche le numéro du ticket, `note` celui de la note, `list` tous les tickets ouverts, page après page. En cas d'erreur, le message de Datick s'affiche et le code de sortie n'est pas 0.

::: code-group
<<< @/public/examples/datick.sh{bash} [cURL]
<<< @/public/examples/datick.py{python} [Python]
<<< @/public/examples/datick.mjs{js} [JavaScript]
<<< @/public/examples/datick.ps1{powershell} [PowerShell]
:::

### Les clients complets

Pour écrire ta propre intégration, deux fichiers à copier dans ton projet, sans rien à installer. Ils ont **une méthode par route** de l'API v3, relisent les listes page après page, attendent quand l'API le demande, ne rejouent jamais une écriture qui pourrait être faite deux fois, et vérifient la signature des webhooks :

- <a href="/kits/datick-client.mjs" download>datick-client.mjs</a> pour JavaScript (Node.js 18+)
- <a href="/kits/datick_client.py" download>datick_client.py</a> pour Python 3.8+

::: code-group
```js [JavaScript]
import { Datick } from './datick-client.mjs';

const datick = new Datick('https://tickets.example.com', process.env.DATICK_KEY);
for await (const ticket of datick.all('listTickets', { status: 'open' })) console.log(ticket.id, ticket.subject);
await datick.createProblem({ title: 'Coupures du VPN' });
```
```python [Python]
import os
from datick_client import Datick

datick = Datick("https://tickets.example.com", os.environ["DATICK_KEY"])
for ticket in datick.all("list_tickets", status="open"):
    print(ticket["id"], ticket["subject"])
datick.create_problem(title="Coupures du VPN")
```
:::

Ils sont écrits à partir de la liste des routes et exécutés contre un vrai Datick à chaque modification. Ils ne sont pas publiés sur npm ni sur PyPI.

### Réessayer sans doublon

Quand le réseau coupe, personne ne sait si la demande est passée. Les scripts suivent trois règles, à garder si tu écris le tien :

- **Ouvrir un ticket** : envoie un en-tête `Idempotency-Key` et garde **la même valeur** à chaque essai. Datick renvoie alors le ticket déjà ouvert, pendant 24 heures, même si la première demande est encore en cours. Prends l'identifiant de ton côté (`commande-1287`, numéro d'alerte…) : un script relancé demain matin n'ouvrira pas un second ticket.
- **Répondre ou noter** : il n'y a pas de clé d'idempotence. N'envoie pas de nouveau après une coupure ou une erreur 5xx, sinon le message peut partir deux fois.
- **429** (trop de requêtes) : la demande n'a rien fait. Attends le nombre de secondes de l'en-tête `Retry-After`, puis recommence. Limite des écritures : 120 par minute et par clé.

## Recevoir les webhooks

Datick appelle ton adresse à chaque événement choisi. Un récepteur doit vérifier la signature sur le **corps brut**, refuser un appel de plus de 5 minutes, ignorer une livraison déjà traitée, et répondre en moins de 5 secondes. Ces deux fichiers font tout cela ; il reste à écrire la fonction `handle`.

::: code-group
<<< @/public/examples/webhook.py{python} [Python]
<<< @/public/examples/webhook.mjs{js} [JavaScript]
:::

1. Lance le récepteur avec `DATICK_WEBHOOK_SECRET`, derrière ton proxy : Datick n'appelle qu'une adresse **https publique**.
2. **Réglages → Extensions et webhooks → Webhooks et API** : active-les, colle l'adresse et le même secret (16 caractères au moins), choisis les événements.
3. **Tester le webhook** : le récepteur affiche `ping`.

Si `handle` échoue, le récepteur répond 500 et Datick [renvoie l'événement plus tard](./integrations#webhooks-sortants). L'événement ne contient que l'essentiel (numéro, sujet…) : lis le reste avec `GET /api/v3/tickets/:id`.

## Zapier

Datick n'est pas dans le catalogue public de Zapier : tu installes l'application sur ton propre compte, où elle reste privée. Il faut Node.js 22 ou plus récent.

1. Mets `index.js` et `package.json` dans un dossier vide.
2. Dans ce dossier : `npm install`, `npx zapier-platform login`, `npx zapier-platform register "Datick"`, puis `npx zapier-platform push`.
3. Dans Zapier, crée un Zap avec **Datick** et donne l'adresse de ton instance et une clé avec les permissions `read_tickets` et `manage_hooks`, plus celles des actions utilisées.

| Déclencheurs | Actions |
|---|---|
| Ticket ouvert, fermé, pris en charge, priorité changée | Ouvrir un ticket (`create_tickets`), répondre ou ajouter une note (`reply_tickets`), trouver ou créer un contact (`write_contacts`) |

Rien à régler côté webhooks : chaque Zap s'abonne quand tu l'allumes et se désabonne quand tu l'éteins ([abonnements par l'API](./integrations#abonnements-par-l-api)). D'un ticket confidentiel, le Zap ne reçoit que le numéro.

Pour ouvrir un ticket, remplis **Unique reference** avec l'identifiant de ta commande ou de ton formulaire : un Zap relancé ne crée pas de doublon.

## Make

Dans Make, crée un scénario, puis **Import blueprint**. Remplace `https://tickets.example.com` et `tb_PASTE_YOUR_KEY` dans le module **HTTP**, et crée l'adresse du module **Webhooks**.

**`make-open-ticket.json`** : une adresse reçoit `email`, `subject` et `message`, et ouvre un ticket. Les trois modules **JSON** protègent les guillemets et les retours à la ligne ; garde-les si tu changes le déclencheur.

**`make-webhook.json`** : reçoit les événements et relit le ticket (permission `read_tickets`). Colle l'adresse du module **Webhooks** dans **Réglages → Extensions et webhooks → Webhooks et API**, ou abonne-la [par l'API](./integrations#abonnements-par-l-api). Le scénario ne vérifie pas la signature : garde l'adresse secrète et ne te fie qu'au ticket relu.

## n8n

Dans n8n, **Workflows → Import from file**, puis remplace `https://tickets.example.com` par l'adresse de ton instance.

**`n8n-open-ticket.json`** : un formulaire ouvre un ticket. Dans le nœud **Open the ticket**, crée l'identifiant **Header Auth** : nom `Authorization`, valeur `Bearer tb_…`. Remplace le formulaire par n'importe quel déclencheur ; les essais du nœud gardent la même clé d'idempotence.

**`n8n-webhook.json`** : reçoit les webhooks, vérifie la signature et l'heure, répond 204 ou 401, puis relit le ticket et prépare un texte. Ajoute à la suite ton nœud Slack, Teams, Notion…

1. Nœud **Expected signature** : crée l'identifiant **Crypto** et mets le secret du webhook dans **Hmac Secret**.
2. Nœud **Read the ticket** : le même identifiant **Header Auth** (permission `read_tickets`).
3. Publie le workflow, puis colle son adresse de production (`…/webhook/datick`) dans **Réglages → Extensions et webhooks → Webhooks et API**.

Le nœud de signature demande une version de n8n où le nœud **Crypto** utilise un identifiant (version 2 du nœud).

## Power Automate

Les appels passent par l'action **HTTP**, réservée aux licences **Premium**. Azure Logic Apps accepte les fichiers tels quels (**Code view**) ; dans Power Automate, crée le flux et recopie ces valeurs.

**Ouvrir un ticket** : ton déclencheur (formulaire Forms, e-mail, élément SharePoint…), puis une action **HTTP** :

| Champ | Valeur |
|---|---|
| **Method** | `POST` |
| **URI** | `https://tickets.example.com/api/v3/tickets` |
| **Headers** | `Authorization` : `Bearer tb_…`<br>`Content-Type` : `application/json`<br>`Idempotency-Key` : l'expression `workflow().run.name` |
| **Body** | `{ "requester": { "email": "…" }, "subject": "…", "message": "…" }`, avec les contenus dynamiques du déclencheur |

Power Automate réessaie seul après une erreur ; `workflow().run.name` reste le même pendant toute l'exécution, donc pas de doublon. Dans les paramètres de l'action, active **Secure inputs** : sans cela, la clé se lit dans l'historique des exécutions.

**Recevoir les webhooks** : déclencheur **When an HTTP request is received**, ouvert à **Anyone**, puis colle son adresse dans **Réglages → Extensions et webhooks → Webhooks et API**. Power Automate ne sait pas calculer une signature HMAC : c'est l'adresse, avec son paramètre `sig`, qui sert de secret. Ne te fie donc pas au contenu reçu, et relis le ticket par une action **HTTP** :

| Champ | Valeur |
|---|---|
| **Method** | `GET` |
| **URI** | `https://tickets.example.com/api/v3/tickets/` suivi de l'expression `triggerBody()?['ticketId']` |
| **Headers** | `Authorization` : `Bearer tb_…` |

Place cette action dans une condition « `ticketId` n'est pas vide » : l'essai du webhook (`ping`) n'a pas de ticket.

## Un problème ?

| Réponse | Cause |
|---|---|
| **401** | Clé absente, mal copiée, révoquée ou expirée |
| **403** | Permission manquante (le message la nomme), API désactivée sur l'espace, ou clé limitée à d'autres adresses IP |
| **404** | Ticket inconnu, confidentiel ou dans la corbeille |
| **409** | Une demande avec la même `Idempotency-Key` est encore en cours, ou le workflow de l'espace interdit ce changement de statut |
| **429** | Trop de requêtes : attends `Retry-After` secondes |
| Le webhook reçoit **401** de ton récepteur | Secret différent, corps modifié avant la vérification (proxy, lecture JSON), ou horloge du serveur décalée de plus de 5 minutes |
