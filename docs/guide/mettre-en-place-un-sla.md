# Mettre en place un SLA

Un SLA, ici, ce sont des **délais tenus ou non** sur chaque ticket : prise en charge (première réponse), prochaine réponse et résolution. Ce guide les met en place pas à pas ; le détail de chaque réglage est dans [Tickets → Les objectifs de délai](./tickets#les-objectifs-de-delai-sla).

Tout se règle dans **Réglages → SLA et horaires**, en six onglets : vue d'ensemble, objectifs, modèles, horaires, essai, historique. Pour partir vite, ouvre **Modèles** : trois tableaux de délais, cinq objectifs et quatre horaires déjà écrits. Rien n'est créé avant l'enregistrement.

## 1. Les heures ouvrées

**Réglages → SLA et horaires → Horaires** : jours et heures d'ouverture, fuseau horaire, jours fériés. Les délais se comptent dans ces heures : 8 h ouvrées ouvertes le vendredi à 17 h tombent le lundi après-midi. Une équipe qui travaille à d'autres heures a ses propres horaires (**Équipe → Équipes**).

La page d'un calendrier montre à côté le mois qu'il donne, dit s'il est ouvert et où il sert, et répond à **Quand tombe un délai ?** : écris un délai et un début, elle donne le jour et l'heure d'échéance, avant même d'enregistrer.

## 2. Les objectifs

**Réglages → SLA et horaires → Objectifs**. Un exemple courant :

| Objectif | Critères | Prise en charge | Résolution |
|---|---|---|---|
| Urgent | Priorité urgente | 1 h | 8 h |
| Incident | Type incident | 4 h | 3 jours |
| Standard | aucun (tous les autres) | 1 jour | 5 jours |

Le tableau **Délais par priorité** donne les trois délais de chaque priorité, enregistrés d'un coup ; une ligne vide suit « Toutes les autres ». Les objectifs qui dépendent d'un type, d'un canal, d'un sujet ou d'une organisation sont dessous, dans **Objectifs à critères**. Chacun s'ouvre sur sa page : les tickets concernés, les délais, les heures comptées et l'escalade, une partie à la fois.

**Prochaine réponse** (facultative) : une fois la première réponse donnée, chaque fois que le demandeur écrit et attend, le staff a ce délai pour lui répondre. Il se compte depuis son plus ancien message sans réponse (un second message ne repousse pas l'échéance) et s'arrête à la réponse du staff. C'est aussi l'objectif de **fréquence de communication** : un demandeur qui relance n'attend jamais plus que ce délai.

Un ticket prend l'objectif **le plus précis** qui lui correspond (le plus de critères remplis, puis l'ordre de la liste). La résolution s'arrête tant que le ticket attend le demandeur. Pour un client à part, une [règle](./automatismes) peut choisir l'objectif : « si l'organisation est *Client Or*, alors objectif SLA *Contrat or* ».

### Essayer avant d'enregistrer

Sur la page d'un objectif, **Essayer sur un ticket** prend l'objectif tel qu'il est écrit, enregistré ou non. Choisis un vrai ticket, ou décris-en un (priorité, type, canal, sujet, organisation, équipe, date d'ouverture) : Datick donne l'objectif choisi et la raison, chaque échéance, le moment de chaque escalade, et ce qui écarte les autres objectifs. Rien n'est modifié. L'onglet **Essai** fait de même avec les objectifs enregistrés.

### Les objectifs des contrats

Plus simple qu'une règle : un [contrat](./tickets#les-contrats) d'organisation peut désigner son **objectif SLA** et, au besoin, les **horaires** sur lesquels ses délais se comptent (un support 24 h/24 par exemple). L'objectif d'un ticket se choisit dans cet ordre :

1. l'objectif imposé par une **règle** (tant qu'il existe et reste actif) ;
2. l'objectif du **contrat** en vigueur **le jour de l'ouverture du ticket** : celui de l'organisation du ticket, sinon de sa parente ; entre plusieurs, le plus récemment commencé parmi ceux qui ont un objectif actif ;
3. sinon l'objectif **le plus précis** selon les critères.

Les dates du contrat sont incluses (début et fin). Un ticket ouvert avant le début d'un contrat, ou après sa fin, suit le choix habituel. **Quand un contrat se termine**, les tickets ouverts pendant le contrat **gardent** son objectif et ses horaires jusqu'à leur fermeture : ce qui a été promis à l'ouverture est tenu, et les échéances ne bougent pas. Créer, modifier ou supprimer un contrat recalcule les tickets ouverts de l'organisation (sous-organisations comprises) ; un contrat **renouvelé** donne son objectif aux tickets ouverts depuis la fin du précédent.

La fiche ticket (**Objectifs SLA**) dit quel objectif s'applique et quel contrat l'a fourni, si ses horaires comptent les délais, et si le contrat est terminé depuis.

## 3. L'escalade

Dans chaque objectif, ajoute des **niveaux d'escalade** : à 75 % du délai, prévenir l'équipe ; à 100 %, monter la priorité et ajouter un responsable comme observateur ; à 150 %, passer le ticket à une autre équipe. Chaque niveau suit la prise en charge, la **prochaine réponse** ou la résolution ; pour la prochaine réponse, il reprend à chaque nouveau message du demandeur. Un niveau dont le délai n'est pas réglé ne joue jamais : la page le signale.

Le **délai interne** d'une équipe (OLA) se règle au même endroit, sous **Délais internes des équipes** : le temps dont elle dispose une fois que le ticket lui arrive, avec ses propres niveaux d'escalade.

## 4. Suivre

- **Vue d'ensemble** : les tickets bientôt dépassés et dépassés, la part tenue sur 30 jours, pour chaque objectif, équipe et statut. **À régler** signale ce qui manque : des tickets sans objectif, un calendrier sans jour férié à venir, un objectif jamais choisi, des dépassements dont personne n'est prévenu.
- **Historique** : chaque dépassement et chaque escalade de l'espace, avec le retard, filtré par objectif, équipe ou période, exporté en CSV. Coche des dépassements pour les justifier ensemble.
- La fiche ticket montre les échéances et leur état ; la liste filtre **SLA dépassé**.
- **Historique SLA** (fiche ticket → Objectifs SLA) : chaque pause et reprise (avec le temps passé en attente), chaque dépassement daté à son échéance, chaque prochaine réponse donnée à temps.
- **Exception justifiée** : un dépassement qui ne dépend pas de l'équipe (panne d'un fournisseur, demandeur injoignable) se marque **Justifier** dans l'historique, avec un motif. Il faut la permission « Paramètres » ; la justification va au journal et peut être retirée.
- **Analytiques → Vue SLA → Conformité SLA** : sur la période choisie (et par objectif, équipe ou contrat), les objectifs tenus, dépassés et justifiés. Conformité = tenus ÷ (tenus + dépassés − justifiés) : un dépassement justifié ne compte pas contre l'équipe. Le tableau **Par contrat** ventile les tickets selon le contrat qui a fourni leur objectif (« Sans contrat » pour les autres) ; le délai interne d'équipe (OLA) n'y est pas compté.
- **Tableaux** : un widget « Objectifs SLA tenus » par équipe ou organisation.
- **Analytiques → Rapports** : taux tenu par sujet, équipe, organisation, sur la période de ton choix, en XLSX ou PDF, et programmé chaque semaine par e-mail.
- Le [rapport public](./espace-membre) peut afficher la part des tickets traités dans les délais.
