# Launcher Builder

**Create your own Minecraft launcher (an `.exe` with your name, your logo and your mods) without coding.** For other games: find mods, put them in your game and share a small `.exe` so your friends get exactly the same setup.

**Language:** **English** · [Español](README.es.md)

> The screenshots show the app in Spanish; the app is also available in English and 6 other languages.

![Home](docs/img/inicio.png)

## What is it?

Launcher Builder is a Windows desktop app (Electron + React + TypeScript) for server owners, modpack creators and groups of friends:

- **Minecraft (Java):** you build a modpack and export it as **your own launcher `.exe`**, with your name, logo, background, music and a main menu you design. Players open it, sign in with Microsoft and play. When you publish a new version, the launcher updates itself.
- **Other games:** search mods on their sites, download them, install them into the game with one click and create a **share `.exe`** for your friends.

## Supported games

| Game | What it does | Mod sources |
|---|---|---|
| **Minecraft (Java)** | Full launcher `.exe` | Modrinth, CurseForge |
| **Minecraft Bedrock** | Download and open add-ons (.mcpack / .mcaddon) | CurseForge |
| ARK: Survival Ascended, 7 Days to Die, Rust, Hogwarts Legacy, Skyrim, Fallout 4 | Mods + share `.exe` | Nexus Mods |
| R.E.P.O., TCG Card Shop Simulator, Valheim, Schedule I (BepInEx / MelonLoader) | Mods + share `.exe` (the mod loader is installed automatically) | Thunderstore, Nexus Mods |
| Terraria (tModLoader), Stardew Valley, RimWorld, Factorio, Project Zomboid, Cities: Skylines, Palworld, Satisfactory, The Sims 4, Garry's Mod, Space Engineers, Starbound, Don't Starve Together, Helldivers 2, Hytale | Mods + share `.exe` | CurseForge, Nexus Mods, Steam Workshop or Thunderstore (depending on the game) |

You can add more games from **More games → Add game**.

![More games](docs/img/mas-juegos.png)

## Features

### Browse mods and modpacks
Search Modrinth, CurseForge, Nexus Mods and Thunderstore. You only see what is compatible with your project, and missing dependencies are added automatically.

| Minecraft | Other games |
|---|---|
| ![Browse Minecraft](docs/img/explorar-minecraft.png) | ![Browse other games](docs/img/explorar-otros-juegos.png) |

### 12-step launcher editor (Minecraft)
Name and branding, style, menu design (drag buttons, text and images), software (Vanilla, Forge, NeoForge or Fabric), version, mods, resource packs and shaders, mod configs, game settings, RAM, launcher features and export.

| Name and branding | Menu design |
|---|---|
| ![Name and branding](docs/img/editor-datos-y-marca.png) | ![Menu design](docs/img/editor-diseno-menu.png) |

| Software (mod loader) | Mods |
|---|---|
| ![Software](docs/img/editor-software.png) | ![Mods](docs/img/editor-mods.png) |

| RAM based on the PC | Export |
|---|---|
| ![RAM](docs/img/editor-ram.png) | ![Export](docs/img/exportar.png) |

What your players get: a launcher with your brand.

![Player launcher](docs/img/launcher-jugador.png)

### Modpacks
- **Import:** `.mrpack` (Modrinth) and CurseForge `.zip`.
- **Export:** your launcher `.exe`, `.mrpack` (Prism Launcher, Modrinth App, ATLauncher, MultiMC) or CurseForge `.zip`.
- **Updates:** publish a new version to your own server or to GitHub and installed launchers update themselves. The update server lives in [`server/updates`](server/updates/INSTALAR.md) (instructions in Spanish).

### Share `.exe` for mods (other games)
Creates a small installer with **your mods and your configs, never the game**. Your friend opens it, clicks "Install mods" and their game matches yours. "Remove mods" restores the game as it was. The `.exe` does not download or run anything from the internet, validates every path and does not need administrator rights.

| Game mods | Create the share `.exe` |
|---|---|
| ![Game mods](docs/img/juego-mods.png) | ![Share](docs/img/compartir-exe.png) |

> Windows may show "Windows protected your PC" because the `.exe` is not signed yet: "More info" → "Run anyway".

### Mexicanland Launcher integration
If you have Mexicanland Launcher (based on Prism Launcher), Launcher Builder detects it:
- In **My projects** you see its instances and can **import them as a project** (the original instance is never modified).
- In **Export**, "**Open in Mexicanland Launcher**" builds an `.mrpack` and opens it there to play.
- Mexicanland Launcher can send an instance to Launcher Builder through the `launcherbuilder://importar-instancia` link. Launcher Builder always asks before importing and only accepts instance folders that belong to that launcher.

| Instances in My projects | Open in Mexicanland Launcher |
|---|---|
| ![My projects](docs/img/mis-proyectos-mexicanland.png) | ![Export to Mexicanland](docs/img/exportar-mexicanland.png) |

### Also
- 8 languages: Spanish, English, Portuguese (Brazil), French, German, Italian, Russian and Chinese.
- Guided tour on first launch.
- Low-end PC mode: detects weak graphics and uses low settings.
- Optional Community to share launchers (requires your own Supabase).
- Companion Android app in `apps/mobile`.

## Install (users)

1. Download `LauncherBuilder-<version>-Setup.exe` from the **Releases** section.
2. Open it and follow the installer (no administrator rights needed).
3. To search CurseForge or Nexus Mods, add your API keys in **Settings → Connections** (see below). Modrinth and Thunderstore work without a key.

Requirements: 64-bit Windows 10 or 11. For Minecraft, the app downloads Java by itself.

## Build from source (developers)

Requirements: **Windows**, **Node.js 20 or newer**, npm and .NET Framework 4 (included with Windows; used to compile the share `.exe`).

```powershell
git clone https://github.com/dupeosserver-bit/Launcher-Builder.git
cd Launcher-Builder
npm install
npm test                                  # tests (vitest)
npm -w apps/builder run dev               # run Launcher Builder in development mode
npm -w apps/launcher run dist             # launcher template (launcher-template.exe)
npm -w apps/builder run dist              # installer: apps/builder/dist/LauncherBuilder-Setup.exe
```

### Project layout

| Folder | What it is |
|---|---|
| `apps/builder` | The Launcher Builder app (Electron + React) |
| `apps/launcher` | The launcher generated for players (`.exe` template) |
| `apps/share-stub` | The small installer that shares mods (C#, compiled with Windows' `csc`) |
| `apps/mobile` | Companion Android app (Capacitor) |
| `packages/core` | Shared logic: modpacks, mods, versions, updates |
| `packages/ui` | Components and visual theme |
| `server/updates` | Optional server to publish updates for your launchers |
| `supabase` | Optional cloud: migrations and functions (accounts, community, CurseForge search) |

The source code comments are in Spanish.

## Your own API keys

This repository **does not include any API keys**. Everyone uses their own:

| Service | What for | Where to get it |
|---|---|---|
| CurseForge | Search and download CurseForge mods/modpacks | [console.curseforge.com](https://console.curseforge.com/) |
| Nexus Mods | Mods for Nexus games | [Your account → API](https://www.nexusmods.com/users/myaccount?tab=api) |
| Steam Web API | Search mods on Steam Workshop | [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey) |
| Microsoft (Azure) | Player sign-in in your launcher | [Register an app in Azure](https://learn.microsoft.com/entra/identity-platform/quickstart-register-app) |
| Supabase | Optional cloud (accounts, community) | [supabase.com](https://supabase.com/) |

**Two ways to set them:**

1. **In the app (recommended):** **Settings → Connections**. They are stored encrypted by Windows and are never included in the `.exe` files you export.
2. **For development:** copy `.env.example` to `.env` and fill in the values. `.env` is in `.gitignore`: **never commit it**.

For the cloud (Supabase), the CurseForge key is stored as a secret of the `curseforge-search` function (`supabase secrets set CURSEFORGE_API_KEY=...`), never in the client.

## Security

- API keys are stored encrypted (Windows DPAPI) and are not included in exported launchers.
- The share `.exe` does not download or run programs, validates every path and does not ask for administrator rights.
- `launcherbuilder://` links always ask for confirmation and only accept valid instance folders.

If you find a security issue, open an issue without sensitive details or contact the author privately.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

*(Pending: the project has applied / will apply to SignPath Foundation. Until then, release binaries are unsigned.)*

- Only binaries built from this repository by GitHub Actions ([`.github/workflows/build.yml`](.github/workflows/build.yml)) are signed: the Launcher Builder installer and the share `.exe` template. Third-party dependencies are not signed by this project.
- Every signing request is approved manually.

**Team roles**

| Role | Members |
|---|---|
| Committers and reviewers | [@dupeosserver-bit](https://github.com/dupeosserver-bit) |
| Approvers | [@dupeosserver-bit](https://github.com/dupeosserver-bit) |

All members use two-factor authentication on GitHub and SignPath.

**Privacy policy**

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. There is no telemetry or analytics. Network access only happens for actions the user starts: searching and downloading mods and game files (Modrinth, CurseForge, Nexus Mods, Thunderstore, Steam Workshop, Mojang, Fabric, Forge, NeoForge), signing in with Microsoft, translating public mod descriptions with Google Translate when the user clicks "Translate", publishing launcher updates to a server the user configures, and the optional Community/accounts features on a Supabase project the user configures. API keys are stored locally, encrypted with Windows DPAPI.

## License

[MIT](LICENSE): you may use, copy, modify and distribute the code (including in closed-source projects) as long as you keep the copyright notice.

Minecraft is a trademark of Mojang/Microsoft. This project is not affiliated with Mojang, Microsoft, CurseForge, Modrinth, Nexus Mods, Thunderstore or Valve. Generated launchers require a purchased Minecraft account, and the share `.exe` never includes the game.
