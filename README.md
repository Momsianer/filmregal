# Filmregal

App zum Ordnen von Filmen, Serien, Animes und Manga, für den eigenen Proxmox Server.

## Installieren

Auf dem Proxmox Host als root:

```
bash -c "$(curl -fsSL https://raw.githubusercontent.com/Momsianer/filmregal/main/install.sh)"
```

Das legt einen kleinen LXC Container namens `filmregal` an und zeigt am Ende die Adresse der App.

## Aktualisieren

Auf dem Proxmox Host, `CTID` ist die Nummer des Containers:

```
pct exec CTID -- filmregal-update
```

Der Befehl zum Installieren geht auch, er erkennt den vorhandenen Container.

Titel, Cover und TMDB Schlüssel liegen getrennt von der App in `/var/lib/filmregal` und bleiben bei jedem Update erhalten. Vor jedem Update wird der Stand als `vor_update.json` kopiert. Startet eine neue Version nicht richtig, kommt die alte automatisch zurück.

## Wichtig

Die App hat kein Passwort. Nur im Heimnetz oder über VPN nutzen und den Port nicht ins Internet freigeben.

## Aufbau

* `app/server.js`: Server, braucht nur Node ab Version 18
* `app/public`: Oberfläche
* `app/VERSION`: Versionsnummer, wird in der App unter Statistik angezeigt
* `system`: Dienst und Update Befehl
* `install.sh`: Einrichtung auf dem Proxmox Host

Daten und Bilder kommen von TMDB, AniList und TVmaze. This product uses the TMDB API but is not endorsed or certified by TMDB.
