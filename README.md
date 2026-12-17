# Ember — Minecraft Server Manager

Ember is a desktop app for **Windows and macOS** that manages Minecraft Java Edition servers, modpacks, mods and plugins. Share a server through playit.gg without port forwarding, browse Modrinth and CurseForge, manage Java and schedule live backups to Google Drive.

**[Download for Windows and macOS](https://github.com/schekuri4/ember-minecraft-server-manager/releases/latest)** · [Release notes](CHANGELOG.md) · [Report an issue](https://github.com/schekuri4/ember-minecraft-server-manager/issues)

![Ember Minecraft Server Manager home screen with server controls and Modrinth modpack discovery](docs/screenshots/home.png)

## Download and get started

Choose **Ember 0.4.0** for your computer. On a Mac, open **Apple menu → About This Mac** and check the chip or processor.

| Computer | Recommended download | Alternative |
| --- | --- | --- |
| Windows x64 | [Setup (.exe)](https://github.com/schekuri4/ember-minecraft-server-manager/releases/download/v0.4.0/Ember-Setup-0.4.0-x64.exe) | [Portable (.exe)](https://github.com/schekuri4/ember-minecraft-server-manager/releases/download/v0.4.0/Ember-Portable-0.4.0-x64.exe) |
| Mac with Apple silicon (M-series) | [Apple silicon (.dmg)](https://github.com/schekuri4/ember-minecraft-server-manager/releases/download/v0.4.0/Ember-0.4.0-mac-arm64.dmg) | [Apple silicon (.zip)](https://github.com/schekuri4/ember-minecraft-server-manager/releases/download/v0.4.0/Ember-0.4.0-mac-arm64.zip) |
| Mac with an Intel processor | [Intel (.dmg)](https://github.com/schekuri4/ember-minecraft-server-manager/releases/download/v0.4.0/Ember-0.4.0-mac-x64.dmg) | [Intel (.zip)](https://github.com/schekuri4/ember-minecraft-server-manager/releases/download/v0.4.0/Ember-0.4.0-mac-x64.zip) |

**Windows** users can run Setup or launch Portable directly. The executables are unsigned, so Windows may show an unknown-publisher warning.

**Mac** users can open the DMG and drag Ember into Applications, or unzip the archive and move Ember there. The Mac app uses an ad hoc signature and has no Apple notarization. macOS may block the first launch. Review [Apple’s guidance](https://support.apple.com/en-us/102445) and the [release checksums](https://github.com/schekuri4/ember-minecraft-server-manager/releases/download/v0.4.0/SHA256SUMS.txt) before proceeding. On Apple silicon, packs using managed Java 8 or 16 may need Rosetta 2.

See the [platform test results](TEST_RESULTS.md) and [previous Windows modpack runs](docs/MODPACK_TESTS_0.3.4.md) for the scope of testing.

1. Open Ember and choose **Create server** or **Discover Modpacks**.
2. Select the software or pack, Minecraft version and release. Ember downloads the required files and manages Java without changing your system Java or PATH.
3. Review any installation notes. Read and accept the [Minecraft EULA](https://www.minecraft.net/en-us/eula), then start the server. A Velocity proxy never receives Minecraft EULA acceptance.

Servers bind to `127.0.0.1` by default. LAN access requires deliberately changing the bind setting and configuring your firewall. Ember does not open router ports or change firewall rules.

### Accept the EULA once

Ember asks for each server by default. To make a single choice for future servers, open **Settings → Minecraft EULA**, read the agreement, check the box and choose **Accept for new servers**. Ember saves your choice on this computer. You still decide when to start each server.

Choose **Ask each time** to turn it off. The preference applies to new Minecraft servers, modpack installs and duplicates created while it is enabled. It leaves existing servers, imports and restores alone.

### Retry a failed modpack

On a failed server, choose **Retry installation**. If the original files are intact, Ember checks them again in place. For example, RLCraft 2.9.3 already includes Spartan Weaponry. Ember can now recognize it inside the original installation. Start the server to verify it reaches the console and answers a Minecraft status request.

For an unplayed Forge or NeoForge pack with duplicate IDs, Ember checks the other mods’ requirements, exact checksums from the pack manifest, and whether duplicate JARs contain identical bytes. On eligible Modrinth packs, it can also set aside files the publisher identifies as client-only after checking their project, release, checksum and remaining server dependencies. On a fresh Forge install, Ember can also set aside a single bundled Fabric file that explicitly excludes the selected game version, if the remaining mods pass compatibility checks. Ember also checks for exact builds that crashed on dedicated servers. Review **Downloads → installation notes** for each change. Ember preserves each file with a `.disabled` suffix.

If the evidence is inconclusive, Ember leaves the conflict visible. It also keeps existing worlds and previously accepted or played servers out of this automatic repair.

## Features

- **Server software:** Vanilla, Paper, Purpur, Folia, Fabric, Forge, NeoForge, Quilt and Velocity, plus supported custom JAR and local imports.
- **Modpack and mod discovery:** Modrinth and CurseForge search, artwork, version/loader filters, releases, bookmarks and official server packs. Provider download restrictions remain enforced.
- **Server management:** start/stop/restart, console and logs, measured CPU/memory/status, files, settings, worlds, duplication, opt-in start-on-open and bounded crash recovery.
- **Mod and plugin changes:** actual JAR metadata/dependency checks, staged changes, pre-change backups and rollback. Supported Modrinth references can be exported as MRPACK files.
- **Backups while playing:** local snapshots and Google Drive for desktop integration, automatic schedules, restore and retained-backup recovery.
- **Desktop workspace:** dark/light themes, progress and diagnostics, persistent local data and encrypted catalog credentials.

## Find modpacks by an included mod

1. In **Discover Modpacks**, select **Filter by mod**, pick a mod from the current catalog, then choose **Includes** or **Excludes**.
2. Choose **Check packs** to inspect a batch. **Search more** checks the next batch. Each batch can download up to 12 pack archives of up to 32 MiB each. Results are saved locally, so changing the selected mod can use packs already checked.
3. To keep checking automatically, enable **Settings → Connected catalogs → Refresh the modpack index in the background** and save changes. This is off by default. When enabled, Ember checks popular and recently updated packs at startup and 15 minutes after each pass. This can use significant bandwidth.

Results cover the default client contents of one current release per pack, preferring a stable release. Ember marks that release **Checked** and selects it when you open a match. Other releases can have different mods. **Excludes** omits packs with unverified contents. A missing result may mean Ember has yet to check that pack.

On a mod's **About** tab, **Popular modpacks with this mod** shows up to three indexed matches, ordered by downloads.

## Share a Minecraft server without port forwarding

1. Go to **Settings → playit.gg → Set up playit.gg**. Ember downloads and verifies the [official agent for your platform](https://github.com/playit-cloud/playit-agent/releases/tag/v2.1.0). Sign in on playit.gg and approve Ember in your browser. You can also start setup from the server creation form.
2. In **Reusable tunnels**, choose **Reserve up to 4**. Ember counts existing ports first. A [free playit.gg account](https://playit.gg/support/playit-premium/) has four ports across the account. Each Minecraft Java tunnel uses one. You can also reserve just one on demand with **Automatic** at startup.
3. Click **Start** on a server. Pick **Private**, **Automatic** or a specific available tunnel, then check the **Local port**. A port from 1024 through 65535 can be saved here. The public address and any public port come from playit.gg. Keep online authentication enabled and the bind address set to `127.0.0.1` for sharing.
4. Keep Ember open. When **Tunnel ready** appears, use **Copy IP** on the server card or **Copy public address** in Overview. Give the full address to players for **Multiplayer → Add Server** in Minecraft Java Edition. If automatic copying fails, copy the selected text with Ctrl+C on Windows or Command+C on macOS.

On macOS, players joining through playit.gg may all appear as `127.0.0.1` in server logs. Use the player allowlist for private games. IP bans can affect everyone on the tunnel.

![Choosing an available tunnel and local port in the Start server dialog, using example addresses](docs/screenshots/tunnel-picker.png)

![playit.gg setup and automatic sharing preferences in Ember](docs/screenshots/playit-setup.png)

**Public access allows other people to attempt to join.** Enable the Minecraft whitelist if you want only invited players to join. Ember shares the Minecraft Java TCP connection. It leaves RCON, query ports, web panels and extra UDP ports for voice chat or Bedrock outside the tunnel.

**Reusing an address.** Stopping the server or turning off sharing closes its connections. Once free, that address can serve a different game. Deleting a server keeps its tunnel in the pool. Anyone who knows a reused address can try to join the next game. Enable the Minecraft whitelist to restrict access.

**Automatic selection.** Ember prefers the last tunnel when available. A busy tunnel stays with the current game. Choose **Private** to turn off playit.gg sharing for that server. The **Automatically share new servers** setting preselects sharing for new servers and catalog packs. Duplicates, local imports and restored servers stay private by default.

**Existing addresses.** Ember recovers its own reservations from the linked agent. For a separate, compatible Minecraft Java tunnel on that agent, choose **Use in Ember** to add it to automatic selection. Removing an imported tunnel from Ember keeps it on playit.gg.

**Giving up an address.** In **Settings → playit.gg**, choose **Release** on an unused Ember tunnel and confirm. This permanently gives up that address. **Disconnect playit.gg** stops Ember’s agent, clears sharing preferences and removes its encrypted key from this computer. Manage remaining reservations in your [playit.gg account](https://playit.gg/account/tunnels).

The playit.gg agent connects as soon as you approve Ember and reconnects whenever Ember opens. Look for **Agent online** in Settings, even when all Minecraft servers are stopped. The agent stays connected while Ember is open. Each game still needs its own sharing switch and a successful start before it can accept players.

If the browser says **Agent is offline** after approving 0.2.0, close the old app and open the latest version. Ember will reuse the saved approval. If approval is still pending, choose **Reopen browser**. If sharing fails, check email verification and available agent and tunnel slots on playit.gg, then choose **Retry connection**. Ember uses a dedicated agent. Leave existing standalone agents and their secrets separate.

## Delete or recover a server

1. Open **My Servers** and click **Delete** at the bottom left of a [server card](docs/screenshots/delete-server.png). You can also open the server and click **Delete server** in its header.
2. If prompted, stop the server or cancel its pending restart. Wait for saving to finish.
3. Type the exact server name in the [confirmation dialog](docs/screenshots/delete-confirmation.png) and choose **Delete server**. Ember makes and verifies a final local backup when server files are present. If that backup fails, deletion stops.

Earlier backups and Drive copies remain available. To recover a deleted server, open **Backups**, select the removed server in the filter, and restore a local snapshot. Ember reserves a free port and turns off automatic startup. Minecraft servers require EULA acceptance again before launch.

## Connect CurseForge

Modrinth works without an API key. CurseForge requires your own authorized key.

1. If you need a key, check eligibility and follow the third-party application link in [CurseForge’s Getting Started guide](https://docs.curseforge.com/rest-api/).
2. Once approved, paste your key into **Settings → Connected catalogs → CurseForge API key**.
3. Choose **Save changes** and check for **Key configured**. Ember encrypts the key locally. No key is bundled with the source or downloads. Keep it out of screenshots and bug reports.

Some provider files prohibit automated downloads or lack an authorized server release. Ember reports those restrictions instead of bypassing them.

## Google Drive backups

1. Install and sign in to the official [Google Drive for desktop app](https://support.google.com/drive/answer/10838124?hl=en).
2. In **Settings > Google Drive**, use **Choose folder** to select a folder that Drive already syncs. Windows also supports **Connect Drive folder** for a single detected location. Folder syncing on macOS still needs a live test.
3. Set the automatic backup interval and save. It defaults to **60 minutes**, accepts **5–43,200 minutes**, and includes every server while Ember is open.

Ember keeps the **latest five verified Drive copies per server** in `Ember Backups/<server ID>/`. A new copy has to pass verification before an older one can be removed. Ember leaves unrelated files, modified ZIPs and older copies without a verifiable Ember record alone. If cleanup fails, the app shows a warning and retries after the next copy. Local backup retention is independent.

When both timers are due together, Ember can use a single local backup for the Drive copy. If the destination is temporarily unavailable, Ember keeps the local ZIP and checks its integrity before retrying. Keep enough free space for the staged files and the finished ZIP. Verification reads the ZIP directly.

Google Drive for desktop handles synchronization. **Copied / sync pending** confirms the local handoff. Check Google's app for upload status. Choose a folder that Google Drive already syncs. No Google Cloud project, API key or OAuth JSON is needed.

**Disconnect** only unlinks Ember's destination; it does not sign you out of Google or delete backup files. An actual Drive sync has been independently verified with matching remote checksums; see [test evidence](TEST_RESULTS.md) for its scope.

## Backup and compatibility limits

Live backups keep players connected. Where supported, Ember coordinates world saving, copies files into staging and restores automatic saving before compression or transfer. Folia, custom servers and proxies use a per-file fallback with consistency notes. Active mod/plugin databases and player files may continue changing, so a live backup is not a guarantee that every file represents the same instant. Restoring or changing installed mods/configuration requires a stopped server.

Software and pack runtime checks cover specific recorded releases, not every mod combination. A successful installation is separate from runtime verification. Known pack conflicts, unsupported metadata and restricted downloads can prevent installation or launch; see [known issues](KNOWN_ISSUES.md). Mods, plugins and Java installers execute third-party code. Use sources you trust.

## Build from source

Use **Node.js 24+** on Windows or macOS. Packaged releases do not require Node.js.

```sh
git clone https://github.com/schekuri4/ember-minecraft-server-manager.git
cd ember-minecraft-server-manager
npm ci
npm run dev
```

Run `npm run typecheck`, `npm test`, `npm run build` and `npm run test:e2e` for validation. Use `npm run package` on Windows for Setup and Portable or `npm run package:mac` on macOS for DMG and ZIP. The [Desktop packages workflow](.github/workflows/desktop-packages.yml) builds each target on its own runner. Development test profiles stay under `.local/`. Set `EMBER_DATA_DIR` to select a separate application profile.

See the [architecture](ARCHITECTURE.md), [roadmap](ROADMAP.md) and [test results](TEST_RESULTS.md). Report bugs through [GitHub Issues](https://github.com/schekuri4/ember-minecraft-server-manager/issues) with the Ember version, server software/pack release and relevant error text. Remove credentials and personal information from attached logs.

## License

Original Ember code is licensed under [MIT](LICENSE). Maven-derived compatibility code retains its [Apache 2.0 license and notices](docs/third-party/maven/README.txt). Downloaded server software, mods, plugins and artwork retain their respective licenses.

Ember is not an official Minecraft product and is not associated with Mojang or Microsoft.
