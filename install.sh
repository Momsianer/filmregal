#!/usr/bin/env bash
# Filmregal auf Proxmox einrichten oder aktualisieren.
# Auf dem Proxmox Host als root starten:
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/Momsianer/filmregal/main/install.sh)"
# Legt einen eigenen kleinen LXC Container "filmregal" an. Andere Container bleiben unberührt.
# Freiwillige Vorgaben, zum Beispiel: BRIDGE=vmbr1 STORAGE=local-zfs CTID=150 vor den Befehl setzen
set -Eeuo pipefail
QUELLE=${QUELLE:-https://github.com/Momsianer/filmregal/archive/refs/heads/main.tar.gz}
NAME=filmregal; PORT=8080; BRIDGE=${BRIDGE:-vmbr0}; TSTORE=${TSTORE:-local}
sag(){ printf '\n\033[1;33m%s\033[0m\n' "$*"; }
ende(){ printf '\n\033[1;31mAbbruch: %s\033[0m\n' "$*" >&2; exit 1; }
trap 'ende "Fehler in Zeile $LINENO. Schick mir die Ausgabe darüber."' ERR
[ "$(id -u)" = 0 ] || ende "Bitte als root starten."
command -v pct >/dev/null || ende "Das hier ist kein Proxmox Host."
ALT=$(pct list | awk -v n="$NAME" 'NR>1 && $NF==n {print $1}')
[ "$(printf '%s' "$ALT" | wc -w)" -le 1 ] || ende "Es gibt mehrere Container namens $NAME."
if [ -n "$ALT" ]; then
  CTID=$ALT; sag "Container $CTID gefunden. Die App wird aktualisiert, deine Daten bleiben erhalten."
  pct status "$CTID" | grep -q running || pct start "$CTID"
else
  CTID=${CTID:-$(pvesh get /cluster/nextid | tr -d '"')}
  ip link show "$BRIDGE" >/dev/null 2>&1 || ende "Die Netzwerkbrücke $BRIDGE gibt es nicht. Starte mit BRIDGE=name davor."
  STORAGE=${STORAGE:-$(pvesm status --content rootdir | awk 'NR>1 && $3=="active" {print $1; exit}')}
  [ -n "$STORAGE" ] || ende "Kein Speicher für Container gefunden."
  sag "Debian Vorlage wird gesucht"
  pveam update >/dev/null || true
  VORL=$(pveam available --section system | awk '$2 ~ /^debian-(12|13)-standard_.*amd64/ {print $2}' | sort -V | tail -n 1)
  [ -n "$VORL" ] || ende "Keine Debian Vorlage gefunden."
  pveam list "$TSTORE" | grep -qF "$VORL" || pveam download "$TSTORE" "$VORL"
  sag "Container $CTID wird auf $STORAGE angelegt"
  pct create "$CTID" "$TSTORE:vztmpl/$VORL" --hostname "$NAME" --unprivileged 1 --features nesting=1 \
    --cores 1 --memory 512 --swap 256 --rootfs "$STORAGE:4" \
    --net0 "name=eth0,bridge=$BRIDGE,ip=dhcp" --onboot 1
  pct start "$CTID"
fi

sag "Warte auf Internet im Container"
for i in $(seq 1 45); do
  if pct exec "$CTID" -- getent hosts deb.debian.org >/dev/null 2>&1; then break; fi
  [ "$i" -lt 45 ] || ende "Der Container hat kein Internet. Prüfe Netzwerk und DNS."
  sleep 2
done

sag "App wird von GitHub geladen"
pct exec "$CTID" -- env QUELLE="$QUELLE" bash -c '
set -e
export DEBIAN_FRONTEND=noninteractive LC_ALL=C
if ! command -v node >/dev/null || ! command -v curl >/dev/null; then
  apt-get update -q
  apt-get install -y -q --no-install-recommends nodejs curl ca-certificates
fi
T=$(mktemp -d); trap "rm -rf $T" EXIT
curl -fsSL --retry 3 -o "$T/a.tgz" "$QUELLE"
tar -xzf "$T/a.tgz" -C "$T" --strip-components=1 --no-same-owner
bash "$T/system/filmregal-update"
' || ende "Die Einrichtung hat nicht geklappt. Schick mir die Ausgabe darüber."
IP=$(pct exec "$CTID" -- hostname -I | tr ' ' '\n' | grep -m1 -E '^[0-9.]+$' || true)
sag "Fertig. Öffne auf dem iPhone in Safari:  http://${IP:-IP des Containers}:$PORT"
sag "Update später auf dem Proxmox Host:  pct exec $CTID -- filmregal-update"
