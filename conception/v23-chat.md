# v23.2 — Le chat du site

Le widget a déjà un chat en direct (v7). Le visiteur le perd dès qu'il change de page, et l'équipe n'a aucun endroit où voir qui attend.

## 1. Constats (code de la v22.5)

| Constat | Vérifié | Où |
|---|---|---|
| La conversation ne vit que dans une variable de la page : rechargée, elle est perdue | Oui | `web/routes/widget.js` |
| Aucun fichier pendant le chat, alors que le formulaire en accepte trois | Oui | idem |
| Pas d'horaires : le chat dépend seulement de la disponibilité de l'équipe. Sans personne, le formulaire s'affiche sans dire pourquoi | Oui, en partie : le formulaire prenait déjà le relais | `utils/liveChat.js` |
| Aucune liste des chats : ils sont mêlés aux tickets, sans dire qui est là ni depuis quand | Oui | — |
| Trouvé en plus : une réponse envoyée pendant que le visiteur semblait présent, mais jamais affichée, ne partait pas par e-mail | Oui | `utils/webRequesters.js` |
| Trouvé en plus : la clé de conversation faisait partie des adresses appelées | Oui | `web/routes/widget.js` |
| Trouvé en plus : le bouton du site et les textes ne se changent que dans le code collé | Oui | `components/WidgetSettings.jsx` |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Zendesk | La conversation continue de page en page ; un widget hors horaires passe au formulaire |
| Freshservice / Freshchat | Une liste des conversations, celles qui attendent d'abord ; horaires et message d'absence réglables |
| Jira SM | Le widget se règle avec son aperçu à côté |
| GLPI | Pas de chat intégré : rien à reprendre |

## 3. Ce qui est construit

1. **Conversation retrouvée** après un rechargement et de page en page, jusqu'à « Terminer » ou une durée réglable (1 h, 8 h, 1 jour, 3 jours ; 7 jours au plus au total).
2. **Fichiers** pendant le chat, avec la fonction du formulaire (type réel, taille, antivirus, quota).
3. **« En train d'écrire »** dans les deux sens et **« lu »** pour l'équipe.
4. **Horaires** d'un calendrier existant, **message d'absence**, prochaine ouverture. Si tout le monde part pendant la saisie, le même message part par le formulaire.
5. **Page « Chats du site »** : qui attend et depuis quand, en cours, parti, terminé ; prendre, puis répondre dans le ticket ouvert à côté. Compte dans le menu.
6. **Notification « Chat du site »**, réglable comme les autres. Par défaut : les personnes disponibles, sur le dashboard.
7. **Réglages** : bouton (texte, couleur, côté), titre, accueil, chat, avec un aperçu de la vraie page. Deux personnes à la fois : la seconde choisit.
8. **Réponses jamais affichées** : un seul e-mail les regroupe quand le visiteur est parti.
9. **Serveur** : migration 235 (colonnes ajoutées à `guild_config` et `chat_sessions`, une règle de notification). La 236 n'est pas utilisée.

## 4. Choix

- La clé de conversation reste dans la page Datick du cadre : gardée par le navigateur pour l'adresse de Datick, envoyée dans un en-tête. Le site ne reçoit que « un chat continue » et le nombre de réponses non lues.
- Les navigateurs séparent ce stockage site par site : la conversation se retrouve sur le même site, pas sur un autre.
- Stockage refusé par le navigateur : le chat marche comme avant, et le visiteur lit que la suite arrivera par e-mail.
- Ordinateur partagé : une case limite la conversation à l'onglet. « Terminer » oublie toujours, après confirmation.
- « Lu » n'est dit qu'à l'équipe, et seulement pour ce qui a été affiché, fenêtre ouverte et onglet visible. Le visiteur ne sait pas qui a lu son message : personne ne s'y engage.
- « En train d'écrire » ne dit pas qui écrit, et une note interne ne se voit jamais.
- L'équipe répond dans le ticket. Une seconde zone de réponse dans la liste ferait deux façons de faire la même chose.
- Un texte personnalisé n'est pas traduit : il s'affiche tel quel. Laissé vide, il reste celui de Datick dans la langue du visiteur.
- Une option écrite dans le code collé passe avant les réglages : les sites en place ne changent pas d'eux-mêmes.
- Requêtes du visiteur : toutes les 3 s pendant l'échange, 6 s ensuite, 15 s fenêtre fermée, puis de plus en plus espacées si le serveur ne répond pas.
- Un ticket confidentiel ne montre pas son dernier message dans la liste.
