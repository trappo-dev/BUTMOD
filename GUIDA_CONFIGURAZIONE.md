# Guida alla Configurazione e Deploy di BUTMOD

**BUTMOD** è una piattaforma completa di moderazione per server **Roblox ER:LC (Emergency Response: Liberty County)**, derivata da [Project Overwatch (POW)](https://github.com/atriasfty/p-ow) e rilasciata sotto licenza **GNU Affero General Public License v3.0 (AGPL-3.0)**.

---

## 1. Cosa è già stato fatto e cosa devi fare tu manualmente

### ✅ Cosa è già pronto nel codice
- Tutto il codice, i titoli, i metadati PWA, il bot Discord, gli endpoint API, l'app desktop **BUTMOD Vision** e lo stack di osservabilità (`observability/`) sono stati rinominati in **BUTMOD**.
- La licenza originale (`LICENSE`, **GNU AGPL v3.0**) è stata mantenuta integralmente e sono stati aggiunti i relativi avvisi di derivazione/modifica, oltre alla pagina `/legal` e al link al codice sorgente nel footer (richiesto dalla Sezione 13 della AGPL-3.0).
- I vecchi riferimenti hardcoded ai domini di Atria (`atriasafety.org`, `ciankelly.xyz`), al Client ID Discord originale e al `SUPER_ADMIN_ID` di fallback originale sono stati rimossi/parametrizzati tramite variabili d'ambiente.
- Sono stati creati i template `.env.example` nella root, in `dashboard/.env.example`, `bot/.env.example` e `vision/.env.example`, oltre a icone base BUTMOD (`dashboard/public/logo.png`, `favicon.*`, `vision/build/icon.*`).

### 🛠️ Tutto quello che NON posso fare io (devi farlo tu manualmente)
1. **Installare ed eseguire PostgreSQL (14+)** e creare il database (es. `butmod_prod`).
2. **Creare l'Applicazione & Bot su [Discord Developer Portal](https://discord.com/developers/applications)**:
   - Attivare gli Intent necessari per il bot, copiare Bot Token (`DISCORD_BOT_TOKEN` / `DISCORD_TOKEN`) e Client ID (`CLIENT_ID` / `NEXT_PUBLIC_DISCORD_CLIENT_ID`).
   - Copiare **Client Secret** (`DISCORD_CLIENT_SECRET`) dalla sezione **OAuth2** e aggiungere il Redirect URI `<TUO_URL>/api/auth/discord/callback` (es. `http://localhost:3000/api/auth/discord/callback` in locale).
   - Impostare il tuo **Discord User ID** in `SUPER_ADMIN_ID` e `NEXT_PUBLIC_SUPER_ADMIN_ID` (non serve alcun account Clerk o Roblox OAuth).
3. **Ottenere la chiave API PRC (Server-Key)** dalle impostazioni del tuo server privato **ER:LC** in-game.
4. **Generare i segreti crittografici** per `.env` (`AUTH_SECRET`, `INTERNAL_SYNC_SECRET`, `SYNC_WS_SECRET`, `VISION_JWT_SECRET`, `PROMETHEUS_METRICS_SECRET`).
5. **Installare le dipendenze `npm`**, applicare le migrazioni Prisma e fare il deploy su un tuo **server/VPS** (con dominio + HTTPS/SSL tramite Nginx, Caddy o Cloudflare Tunnel). *(Nota: `git` non era installato in questo ambiente Windows e la rete sandbox non installa pacchetti automaticamente senza la tua approvazione locale).*
6. **Pubblicare il codice sorgente modificato (obbligo AGPL-3.0)** su un repository pubblico (es. GitHub) e impostare `NEXT_PUBLIC_SOURCE_URL` con l'URL del tuo repository se rendi BUTMOD accessibile in rete agli utenti.
7. **Compilare e distribuire BUTMOD Vision (`/vision`)** puntando `VITE_API_BASE_URL` e `BUTMOD_APP_URL` al tuo dominio reale (ed eventualmente firmare l'eseguibile `.exe`/`.dmg`).
8. *(Opzionale)* Sostituire le icone generate (`dashboard/public/logo.png`, `vision/build/icon.ico`, ecc.) con un tuo logo grafico personalizzato.

---

## 2. Architettura della Piattaforma

| Cartella / Processo | Tecnologia | Porta predefinita (prod) | Funzione |
|---|---|---|---|
| `dashboard/` | Next.js 16 + Prisma + Discord OAuth2 (`jose`) | `3000` (dev) / `41729` (PM2 prod) | Pannello web, Mod Panel SSE, REST API, PWA |
| `dashboard/src/sync-server.js` | Node.js + `ws` + `yjs` | `41730` | Server WebSocket separato per editing collaborativo dei moduli |
| `bot/` | Discord.js v14 + Prisma | `41734` (health/metrics) | Sync log da PRC (`api.erlc.gg`), comandi slash, role sync, coda DM |
| `vision/` | Electron + React + Vite + Tesseract.js | App desktop | Overlay in-game con OCR e azioni rapide |
| `observability/` *(opzionale)* | Prometheus, Grafana, Loki, Alertmanager | `3300` (Grafana) | Metriche, log centralizzati e alert su Discord |

> **Importante:** `dashboard/` e `bot/` condividono **lo stesso database PostgreSQL**, ma hanno due file `prisma/schema.prisma` separati che devono restare sincronizzati.

---

## 3. Prerequisiti

- **Node.js 20+** e **npm**
- **PostgreSQL 14+**
- **Git** (consigliato per deploy e aggiornamenti)
- **PM2** (`npm install -g pm2`) per produzione su Linux VPS
- **OpenSSL** (per generare i segreti casuali, oppure PowerShell su Windows)
- Account su **Discord Developer Portal** e server **ER:LC** con chiave **PRC API**

---

## 4. Configurazione dei Servizi Esterni (Passo-Passo)

### 4.1 Database PostgreSQL
Crea un utente e un database dedicato (esempio Linux/psql):
```sql
CREATE USER butmod WITH PASSWORD 'UNA_PASSWORD_SICURA';
CREATE DATABASE butmod_prod OWNER butmod;
```
La tua connection string sarà:
```env
DATABASE_URL="postgresql://butmod:UNA_PASSWORD_SICURA@localhost:5432/butmod_prod"
```

### 4.2 Autenticazione Nativa Discord OAuth2 (senza Clerk e senza Roblox OAuth)
BUTMOD usa **autenticazione nativa Discord OAuth2** con cookie di sessione HTTP-only firmati (`butmod_session`) e tabella `User` locale su PostgreSQL. **Non serve Clerk e non serve Roblox OAuth.**

1. Nel **Discord Developer Portal**, apri la tua applicazione → **OAuth2 → General**:
   - Copia **Client ID** e impostalo in:
     - `CLIENT_ID` (in `bot/.env`)
     - `NEXT_PUBLIC_DISCORD_CLIENT_ID` (in `dashboard/.env`)
   - Clicca **Reset Secret**, copia **Client Secret** e impostalo in:
     - `DISCORD_CLIENT_SECRET` (in `dashboard/.env`)
2. Sempre in **OAuth2 → Redirects**, aggiungi l'URL di callback della tua istanza:
   - Sviluppo locale: `http://localhost:3000/api/auth/discord/callback`
   - Produzione: `https://mod.tuodominio.com/api/auth/discord/callback` *(deve combaciare con `NEXT_PUBLIC_APP_URL` + `/api/auth/discord/callback`)*
3. Chi desidera collegare il proprio account Roblox (opzionale, utile per comandi `:log` / Mod Call) può inserire il proprio username Roblox manualmente dalle impostazioni (`/dashboard` → ingranaggio **Settings**) senza password né OAuth Roblox.
4. Per diventare **Superadmin**, copia il tuo **Discord User ID** (in Discord: *Impostazioni → Avanzate → Modalità sviluppatore*, poi click destro sul tuo profilo → *Copia ID utente*) e impostalo in:
   - `SUPER_ADMIN_ID="IL_TUO_DISCORD_ID"`
   - `NEXT_PUBLIC_SUPER_ADMIN_ID="IL_TUO_DISCORD_ID"`

### 4.3 Bot Discord
1. Nella stessa applicazione su [discord.com/developers/applications](https://discord.com/developers/applications), vai su **Bot**:
   - Clicca **Reset Token** e salva il token in `DISCORD_TOKEN` e `DISCORD_BOT_TOKEN`.
   - Attiva **Privileged Gateway Intents**:
     - **Server Members Intent** (obbligatorio per sincronizzazione ruoli e auto-join)
     - **Message Content Intent** (consigliato)
     - **Presence Intent** (opzionale)
2. Invita il bot nel tuo server Discord con i permessi **Administrator** (oppure **Manage Roles**, **Send Messages**, **Embed Links**, **Read Message History**) e gli scope `bot` + `applications.commands`.

### 4.4 Chiave API PRC (ER:LC)
1. Avvia il tuo server privato su **ER:LC**.
2. Apri le impostazioni del server in gioco → **API / Server Key**.
3. Copia la chiave: ti servirà dentro la Dashboard web quando creerai il server (`/dashboard/create`), **non** nei file `.env`.

### 4.5 Chiavi Opzionali
- **Mistral AI (`MISTRAL_API_KEY`)**: usata da BUTMOD Vision per il riconoscimento OCR avanzato e dagli insights AI sui giocatori (`/api/admin/player/[robloxId]/insights`). Ottenibile su [console.mistral.ai](https://console.mistral.ai).
- **Rotector (`ROTECTOR_API_KEY`)**: opzionale; senza chiave funziona comunque con i rate limit pubblici (la feature `ROTECTOR_INTEGRATION` è disattivata di default in `feature-flags.ts` finché non la abiliti dal pannello Superadmin/DB).
- **PostHog (`NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`)**: opzionale, per analytics ed error tracking.
- **Webhook di Alerting (`ALERT_DISCORD_WEBHOOK_URL`, `INFRA_ALERT_DISCORD_WEBHOOK_URL`)**: URL di webhook Discord dove inviare notifiche di errore o crash dei servizi.
- **Link personalizzati**:
  - `NEXT_PUBLIC_SOURCE_URL`: URL al tuo repository Git pubblico (obbligatorio se distribuisci/esponi l'app su internet per conformità **AGPL-3.0 Sezione 13**).
  - `NEXT_PUBLIC_DISCORD_URL`: invito Discord della tua community (se lasciato vuoto, il pulsante Discord in landing viene nascosto).
  - `NEXT_PUBLIC_DOCS_URL`: URL alla tua documentazione esterna (default `/legal`).
  - `NEXT_PUBLIC_GITBOOK_URL`: se configurato, carica il widget GitBook; se vuoto non carica script esterni.

---

## 5. Generazione dei Segreti e Configurazione `.env`

Genera 5 stringhe casuali sicure (per `AUTH_SECRET`, `INTERNAL_SYNC_SECRET`, `SYNC_WS_SECRET`, `VISION_JWT_SECRET` e `PROMETHEUS_METRICS_SECRET`):

**Su Linux / macOS:**
```bash
openssl rand -base64 32
```

**Su Windows (PowerShell):**
```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]])
```

Copia i template e compilali:
- `dashboard/.env.example` → `dashboard/.env` e `dashboard/.env.local`
- `bot/.env.example` → `bot/.env`
- `vision/.env.example` → `vision/.env` (se usi/compili Vision)

Assicurati che questi valori siano **identici** tra `dashboard/.env` e `bot/.env`:
- `DATABASE_URL`
- `INTERNAL_SYNC_SECRET`
- `DISCORD_BOT_TOKEN` (uguale a `DISCORD_TOKEN`)
- `PROMETHEUS_METRICS_SECRET`

E che `SYNC_WS_SECRET` e `NEXT_PUBLIC_SYNC_WS_SECRET` abbiano lo stesso valore in `dashboard/.env`.

---

## 6. Installazione e Avvio (Locale / Sviluppo)

### Passo 1 — Installa le dipendenze
```bash
npm install
cd dashboard && npm install
cd ../bot && npm install
```

### Passo 2 — Prepara il Database Prisma
```bash
cd dashboard
npx prisma migrate deploy
npx prisma generate

cd ../bot
npx prisma generate
```
*(Se il database è completamente vuoto e `migrate deploy` segnala eventuali differenze o preferisci partire allineato su dev locale, verifica prima lo stato con `npx prisma migrate status`).*

### Passo 3 — Registra i Comandi Slash su Discord
```bash
cd bot
npm run deploy
```

### Passo 4 — Avvia Dashboard, Sync Server e Bot
Apri tre terminali (oppure usa `npm run dev` dalla root per dashboard + bot e uno per il sync server):
```bash
# Terminale 1 - Dashboard
cd dashboard && npm run dev

# Terminale 2 - Sync Server (Yjs WebSocket)
cd dashboard && node src/sync-server.js

# Terminale 3 - Bot Discord
cd bot && npm run start
```
Apri `http://localhost:3000`.

---

## 7. Deploy in Produzione su VPS Linux (PM2 + Reverse Proxy)

Il progetto include `ecosystem.config.js` e `deploy.sh`:

1. **Prepara la VPS (Ubuntu/Debian):**
   - Installa Node.js 20+, PostgreSQL 14+, Nginx (o Caddy), Git e PM2 (`npm install -g pm2`).
   - Imposta le variabili del repository e URL prima di usare `deploy.sh`, ad esempio:
     ```bash
     export BUTMOD_REPO_URL="https://github.com/TUO_UTENTE/butmod.git"
     export BUTMOD_PROD_URL="https://mod.tuodominio.com"
     ```
   - Esegui `./deploy.sh prod`: clonerà il repository, chiederà le chiavi la prima volta salvandole in `shared/prod.env`, eseguirà `prisma migrate deploy`, compilerà `dashboard`, avvierà i tre processi PM2 (`butmod-dashboard-prod`, `butmod-bot-prod`, `butmod-sync-prod`) e verificherà gli healthcheck (`/api/health`, `:41730/health`, `:41734/health`).

2. **Configura Reverse Proxy HTTPS (esempio Nginx):**
   - `https://mod.tuodominio.com` → `http://127.0.0.1:41729` (Dashboard Next.js — abilita il supporto SSE disabilitando il buffering su `/api/sse/`)
   - `wss://mod.tuodominio.com/sync` (oppure sottodominio dedicato `NEXT_PUBLIC_SYNC_URL`) → `http://127.0.0.1:41730` con upgrade WebSocket (`Upgrade` e `Connection "upgrade"`).

---

## 8. Configurazione di BUTMOD Vision (App Desktop Electron)

1. Copia `vision/.env.example` in `vision/.env` e imposta l'URL del tuo dashboard:
   ```env
   VITE_API_BASE_URL="https://mod.tuodominio.com"
   BUTMOD_APP_URL="https://mod.tuodominio.com"
   ```
2. Installa e compila:
   ```bash
   cd vision
   npm install
   npm run build:win   # per Windows (.exe)
   # oppure npm run build:mac per macOS (.dmg)
   ```
3. I pacchetti compilati saranno generati in `vision/release/`.
4. Ricorda che l'utente che usa Vision deve avere il piano `butmod-pro-user` oppure appartenere a un server con piano `butmod-max` (assegnabili gratuitamente dal pannello Superadmin).

---

## 9. Primo Utilizzo, Superadmin e Piani (`butmod-pro` / `butmod-max`)

In una installazione self-hosted **non c'è alcun sistema di pagamento obbligatorio**:
1. Accedi con Discord usando l'account corrispondente al tuo `SUPER_ADMIN_ID`.
2. Vai su **`/admin/super`** (o `/admin/subscriptions`).
3. Crea il tuo primo server da **`/dashboard/create`** inserendo la **PRC API Key** del server ER:LC e selezionando il server Discord in cui hai già invitato il bot.
4. Dal pannello Superadmin puoi assegnare al tuo server il piano **`butmod-max`** (e al tuo utente **`butmod-pro-user`**, usando il tuo User ID o Discord User ID) per sbloccare tutte le funzionalità: Raid Detection, Auto-Actions, Data Exports, Vision Access e White-Label Bot.

---

## 10. Stack di Osservabilità Opzionale (`observability/`)

Se desideri monitoraggio completo con **Prometheus + Grafana + Loki + Alertmanager**:
1. Copia `observability/` in un percorso stabile **fuori** dalla cartella `releases/` di `deploy.sh` (es. `/opt/butmod-observability`):
   ```bash
   cp -r observability /opt/butmod-observability
   cd /opt/butmod-observability
   cp .env.example .env
   ```
2. Imposta `GF_SECURITY_ADMIN_PASSWORD` in `.env` e inserisci il valore di `PROMETHEUS_METRICS_SECRET` nei file token in `prometheus/secrets/` (`dashboard_prod.token`, `bot_prod.token`, `sync_prod.token`).
3. Esegui `sudo ./setup.sh` e accedi a Grafana su `http://127.0.0.1:3300` tramite tunnel SSH o Cloudflare Tunnel.

---

## 11. Conformità Licenza GNU AGPL v3.0

Per rimanere in regola con la licenza **GNU AGPL v3.0** (`LICENSE`):
- Non rimuovere o modificare il file `LICENSE`.
- Mantieni gli avvisi di copyright originali e le note di modifica.
- Se ospiti BUTMOD su un server accessibile agli utenti della tua community, imposta `NEXT_PUBLIC_SOURCE_URL` sul link al codice sorgente completo (inclusa ogni tua eventuale modifica futura).
