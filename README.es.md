# Launcher Builder

**Crea tu propio launcher de Minecraft (un `.exe` con tu nombre, tu logo y tus mods) sin programar.** Y para otros juegos: busca mods, ponlos en tu juego y comparte un `.exe` chico para que tus amigos queden igual que tú.

**Idioma:** [English](README.md) · **Español**

> Las capturas muestran la app en español; la app también está en inglés y en otros 6 idiomas.

![Inicio](docs/img/inicio.png)

## ¿Qué es?

Launcher Builder es una app de Windows para dueños de servidores, creadores de modpacks y grupos de amigos:

- **Minecraft (Java):** armas un modpack y lo exportas como **tu propio launcher `.exe`**, con nombre, logo, fondo, música y un menú que tú diseñas. El jugador lo abre, inicia sesión con Microsoft y juega. Cuando publicas una versión nueva, el launcher se actualiza solo.
- **Otros juegos:** buscas mods en sus páginas, los bajas, los pones en el juego con un clic y creas un **`.exe` para compartir** con tus amigos.

## Juegos que soporta

| Juego | Qué hace | Fuentes de mods |
|---|---|---|
| **Minecraft (Java)** | Launcher `.exe` completo | Modrinth, CurseForge |
| **Minecraft Bedrock** | Bajar y abrir addons (.mcpack / .mcaddon) | CurseForge |
| ARK: Survival Ascended, 7 Days to Die, Rust, Hogwarts Legacy, Skyrim, Fallout 4 | Mods + `.exe` para compartir | Nexus Mods |
| R.E.P.O., TCG Card Shop Simulator, Valheim, Schedule I (BepInEx / MelonLoader) | Mods + `.exe` para compartir (el cargador se pone solo) | Thunderstore, Nexus Mods |
| Terraria (tModLoader), Stardew Valley, RimWorld, Factorio, Project Zomboid, Cities: Skylines, Palworld, Satisfactory, The Sims 4, Garry's Mod, Space Engineers, Starbound, Don't Starve Together, Helldivers 2, Hytale | Mods + `.exe` para compartir | CurseForge, Nexus Mods, Steam Workshop o Thunderstore (según el juego) |

Puedes agregar más juegos desde **Más juegos → Agregar juego**.

![Más juegos](docs/img/mas-juegos.png)

## Funciones

### Explorar mods y modpacks
Busca en Modrinth, CurseForge, Nexus Mods y Thunderstore. Solo ves lo compatible con tu proyecto, y las dependencias que faltan se agregan solas.

| Minecraft | Otros juegos |
|---|---|
| ![Explorar Minecraft](docs/img/explorar-minecraft.png) | ![Explorar otros juegos](docs/img/explorar-otros-juegos.png) |

### Editor del launcher (Minecraft) en 12 pasos
Datos y marca, estilo, diseño del menú (arrastras botones, textos e imágenes), software (Vanilla, Forge, NeoForge o Fabric), versión, mods, resource packs y shaders, configs de mods, configuración del juego, RAM, funciones del launcher y exportar.

| Datos y marca | Diseño del menú |
|---|---|
| ![Datos y marca](docs/img/editor-datos-y-marca.png) | ![Diseño del menú](docs/img/editor-diseno-menu.png) |

| Software (loader) | Mods |
|---|---|
| ![Software](docs/img/editor-software.png) | ![Mods](docs/img/editor-mods.png) |

| RAM según la PC | Exportar |
|---|---|
| ![RAM](docs/img/editor-ram.png) | ![Exportar](docs/img/exportar.png) |

Lo que recibe el jugador: un launcher con tu marca.

![Launcher del jugador](docs/img/launcher-jugador.png)

### Modpacks
- **Importar:** `.mrpack` (Modrinth) y `.zip` de CurseForge.
- **Exportar:** tu launcher `.exe`, `.mrpack` (Prism Launcher, Modrinth App, ATLauncher, MultiMC) o `.zip` de CurseForge.
- **Actualizaciones:** publicas una versión nueva en tu servidor o en GitHub y los launchers instalados se actualizan solos. El servidor de actualizaciones está en [`server/updates`](server/updates/INSTALAR.md).

### `.exe` para compartir mods (otros juegos)
Crea un instalador chico con **tus mods y tus configs, nunca el juego**. Tu amigo lo abre, pulsa «Instalar mods» y su juego queda igual que el tuyo. «Quitar mods» deja el juego como estaba. El `.exe` no descarga ni ejecuta nada de internet, valida las rutas y no pide permisos de administrador.

| Mods del juego | Crear `.exe` para compartir |
|---|---|
| ![Mods del juego](docs/img/juego-mods.png) | ![Compartir](docs/img/compartir-exe.png) |

> Windows puede avisar «Windows protegió tu PC» porque el `.exe` todavía no está firmado: «Más información» → «Ejecutar de todas formas».

### Conexión con Mexicanland Launcher
Si tienes Mexicanland Launcher (basado en Prism Launcher), el Builder lo detecta:
- En **Mis proyectos** ves sus instancias y puedes **importarlas como proyecto** (la instancia original no se toca).
- En **Exportar**, «**Abrir en Mexicanland Launcher**» crea un `.mrpack` y lo abre ahí para jugarlo.
- Mexicanland Launcher puede mandar una instancia al Builder con el enlace `launcherbuilder://importar-instancia`. El Builder siempre pregunta antes de importar y solo acepta carpetas de instancias del propio launcher.

| Instancias en Mis proyectos | Abrir en Mexicanland Launcher |
|---|---|
| ![Mis proyectos](docs/img/mis-proyectos-mexicanland.png) | ![Exportar a Mexicanland](docs/img/exportar-mexicanland.png) |

### Y además
- 8 idiomas: español, inglés, portugués (Brasil), francés, alemán, italiano, ruso y chino.
- Tutorial guiado la primera vez.
- Modo PC básica: detecta gráficos débiles y usa ajustes bajos.
- Comunidad opcional para compartir launchers (requiere tu propio Supabase).
- App de Android complementaria en `apps/mobile`.

## Instalar (usuarios)

1. Descarga `LauncherBuilder-<versión>-Setup.exe` de la sección **Releases**.
2. Ábrelo y sigue el instalador (no necesita administrador).
3. Para buscar en CurseForge o Nexus Mods, pon tus claves en **Ajustes → Conexiones** (ver abajo). Modrinth y Thunderstore funcionan sin clave.

Requisitos: Windows 10 u 11 de 64 bits. Para jugar Minecraft, la app baja Java sola.

## Compilar (desarrolladores)

Requisitos: **Windows**, **Node.js 20 o más nuevo**, npm y .NET Framework 4 (viene con Windows; se usa para compilar el `.exe` para compartir).

```powershell
git clone https://github.com/dupeosserver-bit/Launcher-Builder.git
cd Launcher-Builder
npm install
npm test                                  # pruebas (vitest)
npm -w apps/builder run dev               # abrir el Builder en modo desarrollo
npm -w apps/launcher run dist             # plantilla del launcher (launcher-template.exe)
npm -w apps/builder run dist              # instalador: apps/builder/dist/LauncherBuilder-Setup.exe
```

### Estructura

| Carpeta | Qué es |
|---|---|
| `apps/builder` | La app Launcher Builder (Electron + React) |
| `apps/launcher` | El launcher que se genera para los jugadores (plantilla `.exe`) |
| `apps/share-stub` | El instalador chico para compartir mods (C#, se compila con `csc` de Windows) |
| `apps/mobile` | App de Android complementaria (Capacitor) |
| `packages/core` | Lógica compartida: modpacks, mods, versiones, actualizaciones |
| `packages/ui` | Componentes y tema visual |
| `server/updates` | Servidor opcional para publicar actualizaciones de tus launchers |
| `supabase` | Nube opcional: migraciones y funciones (cuentas, comunidad, búsqueda de CurseForge) |

## Tus propias claves de API

Este repositorio **no trae ninguna clave**. Cada quien usa las suyas:

| Servicio | Para qué | Dónde se consigue |
|---|---|---|
| CurseForge | Buscar y bajar mods/modpacks de CurseForge | [console.curseforge.com](https://console.curseforge.com/) |
| Nexus Mods | Mods de juegos de Nexus | [Tu cuenta → API](https://www.nexusmods.com/users/myaccount?tab=api) |
| Steam Web API | Buscar mods en Steam Workshop | [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey) |
| Microsoft (Azure) | Inicio de sesión de los jugadores en tu launcher | [Registrar una app en Azure](https://learn.microsoft.com/entra/identity-platform/quickstart-register-app) |
| Supabase | Nube opcional (cuentas, comunidad) | [supabase.com](https://supabase.com/) |

**Dos formas de ponerlas:**

1. **En la app (recomendado):** **Ajustes → Conexiones**. Se guardan cifradas con Windows y nunca van dentro de los `.exe` que exportas.
2. **En desarrollo:** copia `.env.example` como `.env` y llena los valores. `.env` está en `.gitignore`: **nunca lo subas**.

Para la nube (Supabase), la clave de CurseForge va como secreto de la función `curseforge-search` (`supabase secrets set CURSEFORGE_API_KEY=...`), nunca en el cliente.

## Seguridad

- Las claves se guardan cifradas (Windows DPAPI) y no se incluyen en los launchers exportados.
- El `.exe` para compartir no descarga ni ejecuta programas, valida cada ruta y no pide administrador.
- Los enlaces `launcherbuilder://` siempre piden confirmación y solo aceptan carpetas de instancias válidas.

Si encuentras un problema de seguridad, abre un *issue* sin detalles sensibles o escribe al autor en privado.

## Política de firma de código (Code signing policy)

Firma de código gratis por [SignPath.io](https://about.signpath.io/), certificado de [SignPath Foundation](https://signpath.org/).

*(Pendiente: el proyecto pedirá / pidió la firma a SignPath Foundation. Mientras tanto, los binarios de las versiones no están firmados.)*

- Solo se firman los binarios que GitHub Actions compila desde este repositorio ([`.github/workflows/build.yml`](.github/workflows/build.yml)): el instalador de Launcher Builder y la plantilla del `.exe` para compartir. Las dependencias de terceros no las firma este proyecto.
- Cada solicitud de firma se aprueba a mano.

**Roles del equipo**

| Rol | Miembros |
|---|---|
| Autores y revisores | [@dupeosserver-bit](https://github.com/dupeosserver-bit) |
| Aprobadores | [@dupeosserver-bit](https://github.com/dupeosserver-bit) |

Todos los miembros usan verificación en dos pasos en GitHub y en SignPath.

**Política de privacidad**

Este programa no transfiere información a otros sistemas en red a menos que lo pida expresamente el usuario o quien lo instala o lo usa. No hay telemetría ni analíticas. Solo se conecta a internet por acciones que inicia el usuario: buscar y bajar mods y archivos del juego (Modrinth, CurseForge, Nexus Mods, Thunderstore, Steam Workshop, Mojang, Fabric, Forge, NeoForge), iniciar sesión con Microsoft, traducir descripciones públicas de mods con Google Translate cuando el usuario pulsa «Traducir», publicar actualizaciones de launchers en un servidor que el usuario configura, y la Comunidad y las cuentas opcionales en un proyecto de Supabase que el usuario configura. Las claves de API se guardan en la PC, cifradas con Windows DPAPI.

## Licencia

[MIT](LICENSE): puedes usar, copiar, cambiar y distribuir el código (también en proyectos cerrados), siempre que conserves el aviso de copyright.

Minecraft es una marca de Mojang/Microsoft. Este proyecto no está afiliado con Mojang, Microsoft, CurseForge, Modrinth, Nexus Mods, Thunderstore ni Valve. Los launchers generados exigen una cuenta de Minecraft comprada, y el `.exe` para compartir nunca incluye el juego.
