# Accessibilité

Datick vise le niveau **AA des WCAG 2.2** pour le dashboard du staff, l'espace membre et les pages publiques (base de connaissances, enquête de satisfaction, validation, page d'état). Les messages envoyés dans Discord s'affichent dans l'application Discord : leur accessibilité dépend de Discord.

Cette page dit ce qui est vérifié, comment, et ce qui reste à vérifier.

## Comment c'est vérifié

| Vérification | Comment | Quand |
|---|---|---|
| Règles automatiques WCAG 2.0, 2.1 et 2.2 (A et AA) | [axe-core](https://github.com/dequelabs/axe-core) sur les 174 pages et états du test de fumée, en thème sombre et clair, dans les interfaces Pro et Classique, en anglais et sur un écran de téléphone (390 px). Un défaut grave ou critique fait échouer le test | Thème sombre et anglais à chaque modification (intégration continue) ; les six variantes avant chaque version |
| Clavier | Test scripté : lien « Aller au contenu » en premier arrêt ; sur les 30 premiers arrêts de 7 pages (plus de 200 éléments), un contour de focus visible sur un élément qu'aucun autre ne cache ; une fenêtre modale garde le focus, se ferme avec Échap et rend le focus au bouton qui l'a ouverte | À chaque modification |
| Sans glisser | Test scripté : une tâche du Planning change de jour par un bouton ; la largeur des panneaux se choisit dans le profil | À chaque modification |
| Raccourcis à une touche | Test scripté : une fois coupés dans le profil, « ? » n'ouvre plus l'aide | À chaque modification |
| Écran de téléphone (390 px) | Le test de fumée échoue si une page déborde en largeur | Avant chaque version |
| Lecteurs d'écran, zoom, commande vocale | Vérification par une personne, voir la liste plus bas | **Pas encore faite** |

Les tests automatiques ne trouvent qu'une partie des défauts. Ils ne disent pas si un nom accessible est clair, si l'ordre de lecture a du sens ou si une annonce arrive au bon moment.

## Les critères ajoutés par les WCAG 2.2

| Critère | Niveau | Dans Datick |
|---|---|---|
| 2.4.11 Focus non masqué | AA | L'élément qui a le focus n'est jamais entièrement caché par un en-tête collant, un panneau ou une bannière (vérifié par le test clavier) |
| 2.5.7 Mouvements de glissement | AA | Tout ce qui se fait en glissant se fait aussi d'un clic : boutons « jour précédent / jour suivant » sur les tâches du Planning, « Monter », « Descendre » et « Déplacer vers » dans l'arborescence de la base de connaissances, largeur des panneaux dans Profil → Affichage |
| 2.5.8 Taille des cibles (minimum) | AA | Chaque bouton ou lien fait au moins 24 × 24 px, ou a assez d'espace autour de lui (règle `target-size` d'axe-core) |
| 3.2.6 Aide cohérente | A | L'aide des raccourcis (« ? ») et la palette de commandes (Ctrl+K) sont au même endroit sur toutes les pages ; dans l'espace membre, l'onglet Aide reste dans l'en-tête |
| 3.3.7 Saisie redondante | A | Une réponse en cours de rédaction est gardée quand on quitte le ticket et retrouvée en y revenant (vérifié par le test de fumée) |
| 3.3.8 Authentification accessible (minimum) | AA | Pas de test cognitif ni de captcha ; le gestionnaire de mots de passe remplit les champs (`autocomplete`), le collage est permis ; connexion possible par clé d'accès (passkey) ; le code de la double authentification se remplit depuis le téléphone (`one-time-code`) |

Les critères 2.4.12, 2.4.13 et 3.3.9 sont du niveau AAA : ils ne sont pas visés.

## Ce qui aide au quotidien

- **Aller au contenu** : le premier Tab de chaque page affiche ce lien, qui saute le menu.
- **Focus** : tout élément atteint au clavier a le même contour, dans les deux thèmes et les deux interfaces (Pro et Classique).
- **Fenêtres modales** : le focus y entre à l'ouverture, Tab et Maj+Tab restent dedans, Échap ferme, et le focus revient au bouton d'origine.
- **Raccourcis à une touche** (j, k, r, n, a, ?, « g » puis une lettre) : ils se coupent dans **Profil → Affichage**, par exemple si vous utilisez la commande vocale. Ctrl+K, les flèches, Entrée et Échap restent.
- **Panneaux** : la barre entre deux panneaux se déplace à la souris, au doigt ou avec les flèches. La largeur se choisit aussi dans **Profil → Affichage**.
- **Mouvement réduit** : les animations s'arrêtent quand le système demande moins de mouvement.

## La vérification par une personne

Ces points demandent une personne et ne sont pas encore faits. Si vous les faites, ouvrez un ticket sur GitHub avec ce que vous avez trouvé : navigateur, lecteur d'écran, page et étapes.

1. **NVDA avec Firefox** et **VoiceOver avec Safari** : se connecter, trouver un ticket, y répondre, changer son statut, l'attribuer. Les changements (message envoyé, erreur, nouveau ticket) doivent être annoncés.
2. **Zoom à 400 %** (soit 320 px de large) : pas de défilement horizontal en dehors des tableaux. **Texte seul agrandi à 200 %** : rien ne se coupe ni ne se superpose.
3. **Espacement du texte** (interligne 1,5, espacement des paragraphes 2, des lettres 0,12, des mots 0,16) : rien ne se coupe.
4. **Couleurs forcées** (contraste élevé de Windows) : les boutons, les champs et le focus restent visibles.
5. **Commande vocale** (Voice Access, Contrôle vocal) : chaque bouton s'active par son nom visible.
6. **TalkBack** et **VoiceOver sur iOS** dans l'espace membre : ouvrir un ticket et répondre.
7. **Graphiques des Analytiques** : vérifier qu'un tableau ou un texte donne les mêmes chiffres.

## Signaler un problème

Un problème d'accessibilité est traité comme un bogue : ouvrez un ticket sur le [dépôt GitHub](https://github.com/LuquyPest/datick/issues) en précisant la page, ce que vous faisiez et avec quels outils.
