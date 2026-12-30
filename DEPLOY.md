# Despliegue de CHANKAS

El juego de CHANKAS es un sitio estático (HTML, CSS y JS sin build) que se empaqueta en una
imagen Docker con nginx sin privilegios; los perfiles y la clasificación usan una API Node.js con
MongoDB opcional. Este documento explica cómo probarla en local y
cómo publicarla con Traefik (la producción actual), Fly.io, Render o Railway, un VPS con Caddy, o
itch.io.

## Qué se publica (y qué no)

`scripts/build-dist.cjs` copia **solo** lo que el juego carga en tiempo de ejecución, y falla si
la lista no coincide con las etiquetas `<script>`/`<link>` de `index.html`:

| Se publica | No se publica |
|---|---|
| `index.html`, `style.css`, `ui.js`, `game.js` | `data.txt` (notas de diseño), `docs/`, `tests/` |
| `art/sprites.js`, `art/background.js`, `art/peru-data.js`, `art/map.js` | `art/preview-*.html` (herramientas de desarrollo; no las enlaza el juego) |
| `404.html` (solo en la imagen Docker) | `.git`, `node_modules`, `dist/`, capturas `*.png`, `scratch/` |

El `.dockerignore` es una lista blanca: `data.txt` y `docs/` ni siquiera entran al contexto de
build. Cada JS/CSS se publica con el hash de su contenido en el nombre (`game.<hash>.js`,
`style.<hash>.css`) y la copia de `index.html` apunta a esos nombres: se cachean un año como
inmutables y cada versión nueva usa URLs nuevas (sin mezclas durante despliegues graduales).

Las fuentes (Jersey 10, Pixelify Sans, Atkinson Hyperlegible) se cargan desde **Google Fonts**
(`fonts.googleapis.com` / `fonts.gstatic.com`). Ver «Privacidad» al final.

## Requisitos

- Docker (Docker Desktop o Docker Engine con BuildKit, que es el predeterminado).
- Node.js LTS/npm para los atajos `npm run ...`, las pruebas fuera de Docker y el ZIP de
  itch.io. Con solo Docker, usa los comandos `docker` equivalentes de abajo.

## Probar en local

```sh
# Imagen (el build ejecuta `npm test`; si alguna prueba falla, el build falla)
npm run docker:build    # o, sin Node: docker build -t chankas:latest .
npm run docker:run      # o, sin Node:
docker run --rm --name chankas -p 127.0.0.1:8080:8080 --read-only --tmpfs /tmp \
  --cap-drop ALL --security-opt no-new-privileges:true chankas:latest
# abre http://localhost:8080
```

Con Docker Compose (sistema de archivos de solo lectura, `cap_drop: ALL`,
`no-new-privileges`, healthcheck y `restart: unless-stopped`):

```sh
docker compose -f docker-compose.online.yml up -d --build     # sitio, API y MongoDB
docker compose -f docker-compose.online.yml ps                # debe salir "healthy"
curl -i http://localhost:8080/healthz
curl -sI http://localhost:8080/            # cabeceras de seguridad
docker compose -f docker-compose.online.yml down
```

`docker-compose.yml` a secas es el de **producción**: no publica ningún puerto en el host y
necesita la red externa de Traefik (ver «Producción con Traefik»). Para probar en local usa siempre
`docker-compose.online.yml`, que escucha solo en `127.0.0.1:8080` (`WEB_PORT` cambia el puerto).

Sin Docker: `npm run dev` (servidor Python en :5173) o `npm run build:dist` para ver en
`dist/web/` exactamente lo que se publicará.

## Qué hace el servidor (nginx)

- Imagen `nginxinc/nginx-unprivileged` (usuario 101, puerto **8080**), versión y digest fijados.
  Configuración y archivos del sitio son de root: el proceso nginx no puede modificarlos.
- `GET /healthz` → `200 ok` (para healthchecks). Rutas inexistentes → `404.html` simple
  (no hay rutas de cliente). Solo `GET`/`HEAD`; otros métodos → 405. `server_tokens off`.
- gzip para HTML/CSS/JS/SVG (brotli no viene en la imagen; si la plataforma o Caddy comprimen
  con brotli/zstd, mejor).
- Caché: `/` e `index.html` → `no-cache` (se revalida con ETag); JS/CSS con hash en el nombre →
  `public, max-age=31536000, immutable`; 404 y `/healthz` → `no-store`.
- Cabeceras en todas las respuestas (también en 404):
  - `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data:; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors <FRAME_ANCESTORS>`
    (sin `'unsafe-inline'`; `data:` solo para las grecas SVG del CSS).
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
    `Permissions-Policy` (cámara, micrófono, geolocalización, sensores, pagos… desactivados),
    `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`.
  - No se envía `X-Frame-Options`: `frame-ancestors` lo sustituye y es configurable.
  - **HSTS** no se envía desde el contenedor porque TLS termina en la plataforma/proxy. Actívalo
    allí: en Caddy ya está en `deploy/Caddyfile`; en Cloudflare u otro CDN, en su panel. Fly.io y
    Render ya redirigen HTTP→HTTPS (`force_https`).

### FRAME_ANCESTORS (incrustar en un iframe)

Por defecto `FRAME_ANCESTORS="'self'"`: nadie más puede incrustar el juego en un `<iframe>`
(protección contra clickjacking). Si quieres incrustar **tu versión alojada** en otra web
(un blog, una página de itch.io con iframe propio, etc.), añade ese origen:

```sh
docker run ... -e FRAME_ANCESTORS="'self' https://midominio.com https://*.itch.io https://*.itch.zone" chankas:latest
```

Solo se admiten fuentes CSP simples (`'self'`, `'none'`, esquemas y hosts con `*`); cualquier
otro carácter hace que el contenedor no arranque. Si subes el ZIP a itch.io (más abajo) **no**
hace falta: itch sirve los archivos desde su propio dominio y con sus propias cabeceras.

## Producción con Traefik

`docker-compose.yml` levanta el sitio, la API y MongoDB. Solo el sitio se une a la red externa
`traefik-public`, donde Traefik lo alcanza en `http://chankas:8080`; la API y MongoDB quedan en la
red interna y nada se publica en el host. El compose no lleva etiquetas de Traefik: el router del
dominio, HTTPS y el servicio se definen en la configuración del propio Traefik.

```sh
docker network create traefik-public   # solo si Traefik aún no la creó
docker compose up -d --build
docker compose ps                      # los tres servicios "healthy"
docker exec traefik wget -qO- http://chankas:8080/healthz
```

**IP real del jugador.** La API limita por IP, así que nginx la recupera de `X-Forwarded-For` y la
pasa como `X-Real-IP`. Solo confía en conexiones de redes privadas (`10/8`, `172.16/12`,
`192.168/16`) y solo en el último valor de la cabecera, el que escribe Traefik. Si pones un CDN
delante (Cloudflare, etc.), ese último valor será la IP del CDN y muchos jugadores compartirán
cupo: habrá que declarar sus rangos en Traefik (`forwardedHeaders.trustedIPs`) y también en
`deploy/nginx/templates/default.conf.template`, allí con `real_ip_recursive on`.

## Fly.io (solo el juego, sin API)

`fly.toml` ya está incluido (`internal_port = 8080`, healthcheck `/healthz`, HTTPS forzado,
máquinas que se apagan sin tráfico). Cambia `app` por un nombre libre y, si quieres, la región.

```sh
brew install flyctl                 # o: curl -L https://fly.io/install.sh | sh
fly auth login
fly launch --copy-config --no-deploy --name chankas-<tu-nombre>   # usa el fly.toml existente
fly deploy                          # construye la imagen (con npm test) y la publica
fly status && fly checks list
fly open                            # https://chankas-<tu-nombre>.fly.dev
# opcional
# FRAME_ANCESTORS: edita [env] en fly.toml y vuelve a ejecutar `fly deploy`
fly certs add juego.midominio.com   # dominio propio (sigue las instrucciones DNS)
```

## Render (Docker)

1. Sube el repositorio a GitHub/GitLab.
2. Render → **New → Web Service** → elige el repo → **Language: Docker** (detecta el
   `Dockerfile`).
3. **Instance type**: Free o Starter. **Health Check Path**: `/healthz`.
4. **Environment**: `PORT=8080` (Render enruta a ese puerto) y, si hace falta,
   `FRAME_ANCESTORS`.
5. **Create Web Service**. Cada push a la rama elegida redepliega. URL: `https://<servicio>.onrender.com`.

### Alternativa: Railway (Docker)

```sh
npm i -g @railway/cli
railway login
railway init                        # crea el proyecto
railway up                          # sube el código; Railway usa el Dockerfile
railway variables --set "PORT=8080" # Railway enruta al puerto de PORT
railway domain                      # genera https://<algo>.up.railway.app
```

En el panel del servicio, pon **Healthcheck Path** = `/healthz`.

## VPS con Caddy (HTTPS automático)

En un servidor Debian/Ubuntu con un dominio apuntando (registro A/AAAA) a su IP:

```sh
# 1. Docker y Caddy
curl -fsSL https://get.docker.com | sh
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy

# 2. El juego (escucha solo en 127.0.0.1:8080, ver docker-compose.online.yml)
git clone <url-de-tu-repo> chankas && cd chankas
echo 'COOKIE_SECURE=true' >> .env      # la cookie de sesión solo viaja por HTTPS
sudo docker compose -f docker-compose.online.yml up -d --build
curl -fsS http://127.0.0.1:8080/healthz

# 3. Caddy delante: edita el dominio en deploy/Caddyfile y actívalo
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy         # obtiene el certificado de Let's Encrypt automáticamente

# 4. Cortafuegos: solo SSH, HTTP y HTTPS
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
```

`deploy/Caddyfile` añade HSTS (`Strict-Transport-Security`) y compresión zstd/gzip. Para
actualizar: `git pull && sudo docker compose -f docker-compose.online.yml up -d --build`.

## itch.io (HTML5, sin servidor)

```sh
npm run package:itch                # crea dist/chankas-itch.zip (requiere `zip`)
```

El ZIP contiene `index.html` en la raíz y solo los archivos de runtime. En itch.io:
**Create new project → Kind of project: HTML** → sube el ZIP → marca **This file will be
played in the browser** → tamaño del iframe recomendado **1280 × 900** (la página incluye
HUD, mapa y controles alrededor del canvas) y activa **Mobile friendly**/**Fullscreen button**
si quieres. Las cabeceras de nginx no aplican en itch (usa las suyas), así que
`FRAME_ANCESTORS` no es necesario en este caso.

## Integración continua

`.github/workflows/ci.yml` ejecuta en cada push/PR: `npm test`, `build:dist`, `docker build`
(que vuelve a ejecutar las pruebas) y un smoke test del contenedor (healthz, CSP, nosniff y que
`data.txt`/`docs/` den 404). Además ejecuta la prueba de integración de la API contra un MongoDB
temporal de la misma versión que el compose, y falla si esa prueba se omite.

**Un push a `main` despliega a producción**: si todo lo anterior pasa, el job `deploy` corre en el
runner propio del servidor, actualiza `/opt/n8n/chankas` a `origin/main` con `git reset --hard`,
ejecuta `docker compose up -d --build` y comprueba el dominio público. Los PR y las demás ramas
solo se prueban. El workflow no usa secretos de GitHub; la configuración propia (p. ej.
`MONGODB_URI`) va en el `.env` del servidor.

## Privacidad (Google Fonts)

Al cargar las fuentes desde Google, el navegador de cada jugador contacta con servidores de
Google (que ven su IP). En la UE esto puede requerir mención en la política de privacidad o
consentimiento (RGPD). Alternativa futura: descargar los `.woff2` (licencia OFL), servirlos
desde el propio sitio con `@font-face` en `style.css`, quitar los `<link>` a Google y reducir
la CSP a `style-src 'self'; font-src 'self'`.


## Perfiles y clasificación con MongoDB

La versión online agrega una API Node.js. Ejecuta `docker compose -f docker-compose.online.yml up --build -d` para sitio, API y MongoDB local; configura una instancia propia con `MONGODB_URI` y `MONGODB_DB` en `.env`. nginx envía `/api/` al host definido en `API_UPSTREAM` y permite conexiones del mismo origen mediante CSP. Usa `COOKIE_SECURE=true` detrás de HTTPS. `docker-compose.yml` levanta los mismos servicios detrás de Traefik. La imagen del sitio por sí sola y el zip de itch.io conservan el modo local cuando no hay API.

La guía de reglas, identidad invitada, persistencia y verificación está en [docs/COMPETENCIA.md](docs/COMPETENCIA.md). MongoDB no expone un puerto al host en ningún compose; para pruebas con una instancia externa define `TEST_MONGODB_URI`.
