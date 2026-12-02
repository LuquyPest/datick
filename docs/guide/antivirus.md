# Antivirus des pièces jointes

Depuis la v9, Datick peut faire analyser par **ClamAV** chaque fichier qu'il garde : pièces jointes des e-mails, fichiers envoyés depuis l'espace membre ou le widget, images de la base de connaissances. Depuis la v11, aussi les fichiers **envoyés par le staff** (dashboard, API) — refusés avant tout envoi s'ils sont infectés — et ceux qu'un demandeur envoie **sur Discord**, téléchargés et analysés avant d'être relayés dans le ticket (un fichier infecté n'est pas relayé : « 📎 nom (bloqué : virus détecté) »). Un fichier infecté n'est jamais conservé. L'antivirus est **facultatif** : sans lui, tout fonctionne comme avant.

## Installer

Ajoute la variante ClamAV à `COMPOSE_FILE` dans `.env`, puis relance :

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.caddy.yml:docker-compose.clamav.yml
docker compose up -d
```

Le service `clamav` (image officielle `clamav/clamav`) télécharge ses signatures au premier démarrage, ce qui prend quelques minutes, puis les met à jour seul. Il demande environ **1 Go de mémoire**. Il n'est joignable que depuis le réseau Docker, jamais depuis l'extérieur.

Tu as déjà un `clamd` ailleurs ? Indique-le dans `.env` au lieu d'ajouter la variante :

| Variable | Rôle |
|---|---|
| `CLAMAV_HOST` | Adresse de `clamd` (sans elle, l'antivirus est éteint) |
| `CLAMAV_PORT` | Port TCP de `clamd`, `3310` par défaut |
| `CLAMAV_FAIL_CLOSED` | `1` : refuser un fichier quand `clamd` ne répond pas. Par défaut, il est gardé |

## Ce qui se passe

- Un fichier **infecté** n'est pas gardé. Le message du ticket est quand même transmis, avec la ligne « 📎 facture.pdf (non conservée : virus détecté) ». Le journal d'audit de l'espace garde le nom du fichier et celui de la signature (*Pièce jointe refusée par l'antivirus*).
- Une image infectée de la base de connaissances est refusée à l'envoi.
- Si `clamd` ne répond pas (redémarrage, mise à jour des signatures), le fichier est **gardé** et l'incident est journalisé, pour que la messagerie ne s'arrête pas. Avec `CLAMAV_FAIL_CLOSED=1`, il est refusé à la place (« non conservée : analyse antivirus impossible »).
- Le verdict du fournisseur d'e-mail (`X-Virus-Status`) reste lu, comme avant.

## Vérifier

Dans **Instance → Santé**, la carte **Antivirus** montre si `clamd` répond, sa version et celle des signatures, et le nombre de fichiers analysés, infectés et en erreur. **Tester** envoie le fichier de test standard EICAR, inoffensif, qui doit être détecté.

Pour Prometheus, la métrique `ticketbot_antivirus_files_total{result="scanned|infected|error"}` compte les analyses.
