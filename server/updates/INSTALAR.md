# Servidor de actualizaciones de los launchers (VPS)

Con esto, «Publicar actualización» del Launcher Builder sube cada launcher a **tu** servidor en vez de a
GitHub Releases. Un solo servidor sirve a todos tus launchers, cada uno en su carpeta:

```
https://updates.mexicanland.org/<packId>/manifest.json   ← lo lee el launcher del jugador
https://updates.mexicanland.org/<packId>/<sha1>          ← cada archivo, nombrado por su huella
```

> Nada de esto está instalado todavía. Instalarlo, el DNS y el firewall los decides tú (Yahir).

## Qué hace (y qué no)

- `server.mjs` es un programa de Node **sin dependencias** (Node 18 o más nuevo).
- Subir exige el **token** (`Authorization: Bearer …`). Con 20 intentos fallidos en 15 minutos desde una IP, esa IP queda bloqueada un rato (429).
- Cada archivo se guarda **por huella**: el servidor calcula el sha1 de lo que llega y lo rechaza si no coincide con el nombre. Un archivo que ya está no se vuelve a subir.
- El manifiesto solo se acepta si **ya están todos** sus archivos, y se cambia de golpe (el jugador nunca ve uno a medias).
- Rutas: solo acepta ids de launcher como `mi-serie` y huellas de 40 letras/números; nada con `..`, `%`, `\` ni rutas absolutas.
- Tamaño máximo por archivo: 512 MB (`MAX_BLOB_MB`).
- Caché: los archivos por huella se guardan un año en el navegador/CDN (nunca cambian); `manifest.json` va sin caché.
- Escucha solo en `127.0.0.1:8787`. El HTTPS lo pone Caddy (o tu nginx).

## 1. Crear el token

En el VPS (o en tu PC):

```bash
openssl rand -hex 32
```

Guárdalo en tu archivo de APIs. Es el mismo que vas a pegar en el Builder.

## 2. Opción A: con Docker (más fácil)

```bash
sudo mkdir -p /opt/launcher-updates && cd /opt/launcher-updates
# copia aquí: server.mjs, docker-compose.yml, Caddyfile y .env.example
cp .env.example .env && nano .env          # pega el token en UPDATES_TOKEN
mkdir -p data && sudo chown 1000:1000 data
docker compose up -d                       # solo el servidor (si ya tienes Caddy/nginx)
# o, si el VPS no tiene proxy con HTTPS:
docker compose --profile con-caddy up -d   # servidor + Caddy
```

## 2. Opción B: sin Docker (systemd)

```bash
sudo useradd --system --home /opt/launcher-updates updates
sudo mkdir -p /opt/launcher-updates/data && cd /opt/launcher-updates
# copia aquí server.mjs y .env.example
sudo cp .env.example .env && sudo nano .env    # pega el token
sudo chown -R updates:updates /opt/launcher-updates && sudo chmod 600 .env
sudo cp launcher-updates.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now launcher-updates
curl http://127.0.0.1:8787/health              # debe decir: ok
```

## 3. HTTPS

**Caddy** (ya incluido en `Caddyfile`): cambia el dominio si quieres otro y recarga Caddy.

**nginx** (si ya lo usas en el VPS):

```nginx
server {
    server_name updates.mexicanland.org;
    client_max_body_size 520m;
    proxy_request_buffering off;
    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
    }
    # certificado: certbot --nginx -d updates.mexicanland.org
}
```

## 4. DNS y firewall (los decides tú)

- Registro **A** `updates` → IP del VPS (en tu proveedor de DNS).
- Abiertos solo 80 y 443 (el 8787 **no** se abre: solo lo usa el proxy).

## 5. En el Launcher Builder

1. **Ajustes → Conexiones → Mi servidor (VPS)**: URL `https://updates.mexicanland.org` y el token. «Probar conexión» debe decir «Listo».
2. En el paso **Exportar** de cada proyecto, en «Publicar actualización», elige **Mi servidor (VPS)**.
   La dirección del launcher queda sola: `https://updates.mexicanland.org/<packId>/manifest.json`.
3. **Publicar actualización** sube solo lo que cambió (con progreso y reintentos) y deja el `.exe` para jugadores nuevos en tu carpeta de publicaciones.

Los launchers que ya repartiste con la dirección de GitHub siguen leyendo GitHub. Los que se exporten (o publiquen) después de elegir «Mi servidor» ya leen del VPS.

## Mantenimiento

- Respaldo: basta con copiar la carpeta `data/`.
- Los archivos viejos (de versiones anteriores) se quedan; no estorban. Para limpiar, borra la carpeta de un launcher y vuelve a publicarlo.
- Ver lo que pasa: `docker compose logs -f updates` o `journalctl -u launcher-updates -f`.
- Cambiar el token: edítalo en `.env`, reinicia el servicio y pégalo de nuevo en el Builder.
