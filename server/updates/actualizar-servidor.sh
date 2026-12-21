#!/usr/bin/env bash
# Copia server.mjs y nuevo-token.mjs de esta carpeta al VPS y reinicia el servicio (instalación de
# INSTALADO-2026-11-13.md: /opt/launcher-updates/ + servicio systemd «launcher-updates»). Deja copia del anterior.
#
#   bash actualizar-servidor.sh usuario@ip-del-vps        (p. ej. root@203.0.113.10)
#
# Para regresar al anterior (en el VPS):
#   sudo cp /opt/launcher-updates/server.mjs.antes-<fecha> /opt/launcher-updates/server.mjs && sudo systemctl restart launcher-updates
#
# Tokens por pack (0.2.22, opcional): después de subirlo, en el VPS:
#   sudo -u updates node /opt/launcher-updates/nuevo-token.mjs <packId>
# El token de siempre (UPDATES_TOKEN del .env) sigue valiendo para los packs que no tengan uno propio.
set -euo pipefail

DEST="${1:-}"
if [ -z "$DEST" ]; then echo "Uso: bash $0 usuario@ip-del-vps" >&2; exit 1; fi
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/server.mjs"; TOK="$HERE/nuevo-token.mjs"
[ -f "$SRC" ] && [ -f "$TOK" ] || { echo "No encuentro server.mjs o nuevo-token.mjs en $HERE" >&2; exit 1; }
if command -v node >/dev/null; then node --check "$SRC"; node --check "$TOK"; fi   # no subir un archivo con errores

STAMP="$(date +%Y%m%d-%H%M%S)"
TMP="/tmp/launcher-updates-$STAMP"
echo "→ Subiendo server.mjs y nuevo-token.mjs a $DEST"
ssh "$DEST" "mkdir -p '$TMP'"
scp "$SRC" "$TOK" "$DEST:$TMP/"

echo "→ Instalando y reiniciando el servicio"
ssh -t "$DEST" "set -e
  sudo cp /opt/launcher-updates/server.mjs /opt/launcher-updates/server.mjs.antes-$STAMP
  sudo install -m 644 -o root -g root '$TMP/server.mjs' /opt/launcher-updates/server.mjs
  sudo install -m 644 -o root -g root '$TMP/nuevo-token.mjs' /opt/launcher-updates/nuevo-token.mjs
  # tokens.json: solo lo leen y escriben el servicio y nuevo-token.mjs (usuario updates).
  if [ ! -e /opt/launcher-updates/tokens.json ]; then echo '{}' | sudo install -m 600 -o updates -g updates /dev/stdin /opt/launcher-updates/tokens.json; fi
  rm -rf '$TMP'
  sudo systemctl restart launcher-updates
  sleep 2
  systemctl is-active launcher-updates
  sha1sum /opt/launcher-updates/server.mjs"

echo "→ Comprobando desde internet"
curl -fsS https://updates.mexicanland.org/health && echo
# Sin token debe dar 401 (la ruta existe y pide token).
code="$(curl -s -o /dev/null -w '%{http_code}' -X PUT https://updates.mexicanland.org/_api/prueba/news -d '{}')"
echo "PUT /_api/prueba/news sin token → $code (esperado 401)"
echo "sha1 local: $(sha1sum "$SRC" | cut -d' ' -f1)"
