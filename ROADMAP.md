# Prioritized backlog and acceptance criteria

Ember packages the Electron/React desktop app for Windows and macOS. It includes SQLite and encrypted credentials, catalogs and installers, managed Java, process controls, crash recovery, transactional mod changes, file and world management, and scheduled backups to a Google Drive for desktop folder. See [test results](TEST_RESULTS.md) for platform and runtime coverage.

## Remaining release work

1. Expand the successful real-account Drive for desktop sync test to streaming/mirrored folders, offline or paused sync, account changes and unavailable destinations. The initial 1,499-byte ZIP has independent remote MD5/SHA-256 confirmation. Keep ordinary local-copy status distinct from cloud completion. No Google Cloud credentials are required for the normal flow.
2. Complete the remaining pack runtime matrix and longer gameplay/soak sessions. Retain failures and distinguish downloaded, metadata-checked and runtime-verified instances. Expand real live-backup restore drills, particularly Folia and mod/plugin databases with consistency warnings.
3. Resolve publisher-specific pack requirements using supported releases/artifacts: Create: Astral's missing Vinery, Better MC's supplemental hybrid-loader content and ATM10's duplicate/incompatible declarations. Preserve blocks until a verified solution exists.
4. Add Windows publisher signing and Apple Developer ID signing and notarization. Extend the clean Windows installation check to upgrades and uninstallation. Verify macOS first launch from a browser download, live server hosting on Intel, and Drive and CurseForge integration on both Mac architectures. Keep provider keys out of releases.

New Minecraft instances require explicit EULA acceptance before launch. Runtime testing and successful installation remain separate evidence.

## Next functional work

- Client override editing, CurseForge manifest export and combined provider search.
- Broader compatible-version solving, optional-dependency suggestions, safe in-place pack upgrades and targeted repair actions.
- Calendar-based restart schedules, managed cache cleanup and additional Java controls. Start-on-open and crash recovery are already implemented.
- TPS/MSPT/player instrumentation and additional ecosystems/platforms with separate runtime evidence.

Feature requests and bug reports are welcome in [GitHub Issues](https://github.com/schekuri4/ember-minecraft-server-manager/issues). Implemented behavior, test evidence and release certification remain separate.
