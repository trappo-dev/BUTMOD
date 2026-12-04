# BUTMOD

A comprehensive moderation platform for Roblox ER:LC communities, featuring a real-time web dashboard, Discord bot integration, and desktop overlay tool (**BUTMOD Vision**).

> **License & Attribution (GNU AGPL v3.0)**
>
> BUTMOD is a modified derivative work based on [Project Overwatch (POW)](https://github.com/atriasfty/p-ow) by the Atria Team.
> Modified and rebranded to **BUTMOD** on 2026-12-01.
>
> In accordance with the **GNU Affero General Public License v3.0** ([LICENSE](./LICENSE)), this entire project remains licensed under **AGPL-3.0**, and any network deployment must provide users with access to the corresponding source code.

---

## 🏗️ Architecture

This monorepo contains three main components sharing a PostgreSQL database:

```
BUTMOD/
├── dashboard/    # Next.js web dashboard, REST API, SSE stream & Yjs sync server
├── bot/          # Discord.js bot & PRC (ER:LC) log syncer
├── vision/       # Electron desktop overlay (BUTMOD Vision)
└── observability/# Optional Prometheus + Grafana + Loki + Alertmanager stack
```

### Dashboard (`/dashboard`)
- **Stack**: Next.js 16, React 19, Tailwind CSS, Prisma (PostgreSQL)
- **Auth**: Native Discord OAuth2 + Signed HTTP-only JWT (`butmod_session`) with optional manual Roblox username linking (no Clerk or Roblox OAuth required)
- **Features**:
  - Real-time mod panel with live player search, map & calls (SSE)
  - Punishment logging and history (Warn, Kick, Ban, Ban BOLO)
  - Staff shifts, quotas, milestones, and LOA management
  - Custom recruitment forms with collaborative live editing
  - Server management, automations, raid detection & API keys
  - Optional Rotector integration for advisory safety flags

### Bot (`/bot`)
- **Stack**: Discord.js v14, TypeScript, Prisma
- **Features**:
  - Slash commands (`/server`, `/quota`, `/loa`, `/staffrequest`, etc.)
  - Automatic log syncing with the dashboard via PRC API (`api.erlc.gg`)
  - Role sync & automated outbound Discord queue

### Vision (`/vision`)
- **Stack**: Electron, React, Vite, Tesseract.js
- **Features**:
  - Always-on-top overlay for in-game moderation
  - OCR-based player identification (Tesseract / Mistral)
  - Quick punishment actions (Warn, Kick, Ban, BOLO)
  - System tray support with customizable hotkeys

---

## 📖 Setup & Configuration Guide

- Complete Italian setup, deployment, and manual-steps guide: [**GUIDA_CONFIGURAZIONE.md**](./GUIDA_CONFIGURAZIONE.md)
- Technical reference & documentation: [`Documentation/`](./Documentation/README.md)

## ⚖️ License

Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. See [LICENSE](./LICENSE) for the full license text.
