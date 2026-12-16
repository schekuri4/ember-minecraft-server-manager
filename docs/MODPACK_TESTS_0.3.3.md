# Modpack results for Ember 0.3.3

On December 16, 2026, **104 of 112 distinct releases** completed the live check on Windows x64 during development of 0.3.3. The passing group includes 73 Modrinth and 31 CurseForge releases across 18 Minecraft versions. It covers 77 Fabric, 20 Forge, 6 NeoForge and 1 Quilt packs.

## How to read the results

The run included the original 101-project list, ten previously difficult releases and All the Mods 10 8.7. Each installation used a fresh local directory, a separate loopback port, the real provider release and a shared verified download cache. Ember used managed Java. The test operator had explicitly accepted the Minecraft EULA for these isolated servers.

A pass required the startup marker, a successful Minecraft status response in Ember, an independent status check with player count and protocol, a response to the list command, a saved world, exit code 0 and a released port. The mod count is the number of enabled server or universal metadata entries. The same mod can appear across many packs.

Results include fixes and fresh retries made during the run. 8 projects passed after an earlier failed attempt. The status and voice chat fixes were checked again against the affected Create and SMP releases. The initial sweep used immediate follow-up checks. The two shutdown retests allowed 45 seconds after startup before requesting status again. These checks do not cover joining with a modded client, extended gameplay or every release of each project.

## Releases still needing attention

| Pack | Source | Project ID | Release ID | Minecraft | Loader | First failure or remaining limitation |
| --- | --- | --- | --- | --- | --- | --- |
| VanillaSquad | Modrinth | 5hl1btyZ | 16km6rN6 | 1.21.4 | fabric | FancyMenu failed on a client class during server initialization. |
| Farming Experience | Modrinth | pbF84hgG | tpx01rnE | 1.21.1 | neoforge | Fog tried to load a client key binding on a dedicated server. |
| Vis Viva - Server Optimization | Modrinth | ELAmzHXR | ISDsXOY5 | 1.21.5 | fabric | The manifest declares multiple mod loaders. |
| Create Live 2 | CurseForge | 444594 | 3426012 | 1.16.5 | forge | The bundled Forge 36.2.0 launcher failed with the managed Java 8 update. |
| Nitroserver | Modrinth | jCZSEYJ6 | PHEXHCSI | 1.21 | fabric | ThreadTweak requires a different Minecraft version. |
| Extra Origins SMP | CurseForge | 475693 | 3812207 | 1.18.2 | fabric | Aether requested a restart during first-world setup. Starting the same saved world again passed the live checks. The first launch is counted as a failure. |
| Optimize My Server! | Modrinth | pus1bmbX | 8OARKUvV | 1.21.11 | fabric | A TT20 mixin failed to apply during startup. |
| Randomize Optimized | Modrinth | QXY9esbV | 39A4HeLp | 1.21.11 | fabric | Answered commands and saved chunks but the process did not exit cleanly in time. |

## Releases that passed

| Pack | Source | Project ID | Release ID | Minecraft | Loader | Loader version | Java | Mods | Protocol | Run |
| --- | --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| [Fabric] Simple Origins | CurseForge | 445969 | 3752291 | 1.18.2 | fabric | 0.13.3 | 17 | 12 | 758 | First |
| All the Mods 10 - ATM10 | CurseForge | 925200 | 10130060 | 1.21.1 | neoforge | 21.1.268 | 21 | 470 | 767 | First |
| All the Mods 10 Lite | CurseForge | 1298400 | 8632969 | 1.21.1 | neoforge | 21.1.247 | 21 | 198 | 767 | First |
| Auto-TerraFirmaCraft Classic | CurseForge | 813246 | 6115143 | 1.18.2 | forge | 40.2.9 | 17 | 21 | 758 | First |
| Boosted FPS (Performance Optimized) (FB) | CurseForge | 520990 | 4133669 | 1.19.2 | fabric | 0.14.10 | 17 | 16 | 760 | First |
| Craft For Life Edition (enhanced RLCraft experience) | CurseForge | 364526 | 3902092 | 1.12.2 | forge | 14.23.5.2854 | 8 | 142 | 340 | Retest |
| CraftZ - Zombie Survival | CurseForge | 449921 | 9425477 | 1.20.1 | forge | 47.4.28 | 17 | 80 | 763 | First |
| Crazy Craft Updated Lite | CurseForge | 630993 | 5526926 | 1.16.5 | forge | 36.2.34 | 8 | 213 | 754 | First |
| Create on a Potato PC: Ultimate | CurseForge | 444395 | 7410717 | 1.21.1 | neoforge | 21.1.217 | 21 | 113 | 767 | Retest |
| Create: Gearworks | CurseForge | 1048557 | 6112882 | 1.20.1 | fabric | 0.16.9 | 17 | 112 | 763 | Retest |
| Create: Mekanized | CurseForge | 856216 | 6124867 | 1.19.2 | forge | 43.4.0 | 17 | 98 | 760 | First |
| Create: Perfect World | CurseForge | 919384 | 5181367 | 1.20.1 | forge | 47.2.0 | 17 | 116 | 763 | First |
| Create: Perfect World 2 | CurseForge | 1042227 | 5853392 | 1.20.1 | forge | 47.3.11 | 17 | 124 | 763 | First |
| Create: Sky Factory | CurseForge | 918437 | 4923628 | 1.19.2 | forge | 43.3.0 | 17 | 177 | 760 | First |
| Desertopolis | CurseForge | 909682 | 5209963 | 1.20.1 | forge | 47.2.0 | 17 | 125 | 763 | First |
| Feather \| Lightweight Vanilla+ Modpack | CurseForge | 530772 | 5083354 | 1.20.4 | fabric | 0.15.6 | 17 | 21 | 765 | First |
| Izakji's New Beginnings | CurseForge | 1021724 | 5439366 | 1.20.1 | forge | 47.2.20 | 17 | 87 | 763 | First |
| Just Create SMP | CurseForge | 1237007 | 6728718 | 1.21.1 | neoforge | 21.1.172 | 21 | 53 | 767 | Retest |
| Legends Infinite Origins SMP Modpack | CurseForge | 526871 | 6156400 | 1.21.1 | fabric | 0.16.10 | 21 | 21 | 767 | Retest |
| Mechanical Mastery | CurseForge | 622673 | 4684133 | 1.18.2 | forge | 40.2.10 | 17 | 153 | 758 | First |
| Mushoku Tensei (Jobless Reincarnation) | CurseForge | 1126844 | 9423930 | 1.20.1 | forge | 47.4.28 | 17 | 78 | 763 | First |
| RogueLite Adventures and Dungeons | CurseForge | 361713 | 3385173 | 1.12.2 | forge | 14.23.5.2847 | 8 | 148 | 340 | First |
| Seaopolis | CurseForge | 467342 | 8855768 | 1.16.5 | forge | 36.2.42 | 8 | 176 | 754 | First |
| SevTech: Ages | CurseForge | 268208 | 3569915 | 1.12.2 | forge | 14.23.5.2860 | 8 | 244 | 340 | First |
| Simply Lord of the Rings [LOTR] | CurseForge | 397826 | 7497887 | 1.16.5 | forge | 36.2.34 | 8 | 25 | 754 | First |
| Techopolis 2 | CurseForge | 826330 | 6182414 | 1.19.2 | forge | 43.4.13 | 17 | 122 | 760 | First |
| The Best of Twilight Forest | CurseForge | 1156581 | 8650426 | 1.21.1 | neoforge | 21.1.248 | 21 | 34 | 767 | First |
| The Vanilla Experience \| TVE | CurseForge | 347455 | 5620580 | 1.21.1 | fabric | 0.15.11 | 21 | 141 | 767 | First |
| Triforge [Legacy] | CurseForge | 630973 | 4414255 | 1.18.2 | forge | 40.2.0 | 17 | 116 | 758 | First |
| Volcano Block | CurseForge | 321627 | 5867968 | 1.12.2 | forge | 14.23.5.2860 | 8 | 143 | 340 | First |
| WebDisplays Plus | CurseForge | 1301979 | 10018286 | 1.20.1 | forge | 47.4.28 | 17 | 60 | 763 | First |
| 1.21.1 Create Extremely Optimised | Modrinth | XLLsF0FH | x0JuWtCE | 1.21.1 | neoforge | 21.1.162 | 21 | 81 | 767 | First |
| Alathra+ | Modrinth | CMWDmQ0e | 5xXyo3WN | 1.21.5 | fabric | 0.16.14 | 25 | 24 | 770 | First |
| AsguhoServer | Modrinth | 1Cc3HUFs | DT73bV61 | 1.21.4 | fabric | 0.16.10 | 21 | 12 | 769 | First |
| BACAPtimized | Modrinth | DX1XzyqW | SxisAdzs | 1.21.11 | fabric | 0.18.4 | 25 | 13 | 774 | First |
| Backrooms Found Footage: Lightweighted | Modrinth | Rul9hlIR | ynzFeq1O | 1.20.1 | fabric | 0.17.3 | 17 | 31 | 763 | First |
| Best look | Modrinth | tkTejRVE | HUbM7Ga7 | 1.21.11 | fabric | 0.18.4 | 21 | 7 | 774 | First |
| CDC Vanilla+ | Modrinth | Fg5nM7ZA | GMFxXAtT | 1.21.1 | fabric | 0.16.12 | 21 | 180 | 767 | First |
| ChainSMP | Modrinth | cIeNdll9 | 2P9QFtQD | 1.20.2 | fabric | 0.14.24 | 17 | 21 | 764 | First |
| Coperium Enhanced | Modrinth | 38gTvmFx | 7AEsw3eB | 1.21.10 | fabric | 0.17.3 | 21 | 7 | 773 | First |
| Cows Are Aliens Server | Modrinth | ANbRmDH5 | B8u38HSP | 1.21.10 | fabric | 0.17.3 | 25 | 87 | 773 | Retest |
| Create Lite | Modrinth | WZwys3LN | BJSvLVwK | 1.19.2 | quilt | 0.19.0-beta.18 | 17 | 25 | 760 | First |
| Create Vanilla+ | Modrinth | hliUVUOm | nxinke6D | 1.20.1 | fabric | 0.16.10 | 17 | 83 | 763 | First |
| Create: Farming & Delights! | Modrinth | cAh2fjKY | yxoFGRoF | 1.20.1 | fabric | 0.15.7 | 17 | 35 | 763 | Retest |
| EnhancedVanillaFps | Modrinth | Xql5QWFQ | flMaFico | 1.19.3 | fabric | 0.14.14 | 17 | 11 | 761 | First |
| Essentially Optimized (Server) | Modrinth | sTicmJba | D2dYG22N | 1.21.11 | fabric | 0.18.4 | 25 | 16 | 774 | First |
| Fabric Server Optimization | Modrinth | YkG1DyHE | vtGmZsbn | 1.19.3 | fabric | 0.14.12 | 17 | 11 | 761 | First |
| Farming And Friends | Modrinth | 78yoajSh | jnNxmSLM | 1.20.1 | fabric | 0.16.14 | 17 | 52 | 763 | First |
| FPS PACK | Modrinth | edsFxcHF | oXV2PqEG | 1.21.11 | fabric | 0.19.2 | 25 | 5 | 774 | First |
| FPS Unlock - Perfect World | Modrinth | tAOeAZ9j | oVEqnbdV | 1.21.4 | fabric | 0.16.9 | 21 | 24 | 769 | First |
| Hermitcraft Server Pack | Modrinth | yqI9DldQ | ykKA4FsG | 1.21.11 | fabric | 0.18.4 | 21 | 18 | 774 | First |
| Hermitcraft Setup Guide | Modrinth | fl6n6cRF | TFLI1utm | 1.20.1 | fabric | 0.15.3 | 17 | 6 | 763 | First |
| Immersing Pack | Modrinth | seep97KI | 2raZdxUS | 1.20.4 | fabric | 0.15.11 | 17 | 30 | 765 | First |
| Just Vanilla Server | Modrinth | pnM6CnOw | UllHMjly | 1.21.1 | fabric | 0.16.9 | 21 | 28 | 767 | First |
| Lilypad | Modrinth | 8l2y2Hpa | Z4IllhMy | 1.21.11 | fabric | 0.18.4 | 21 | 10 | 774 | First |
| Linarium | Modrinth | yVvj8Rpf | 3sJNe5Xv | 1.21.1 | fabric | 0.16.14 | 25 | 18 | 767 | First |
| linuxServerOptimization | Modrinth | LQ89p6bN | s6cEYZFH | 1.21.11 | fabric | 0.18.3 | 25 | 9 | 774 | First |
| Manic+Sodium | Modrinth | o1flwous | LBRuVSAb | 1.20.4 | fabric | 0.15.10 | 17 | 7 | 765 | First |
| Maxemi | Modrinth | ve7hiUnQ | y4bs5Xms | 1.19.3 | fabric | 0.14.12 | 17 | 12 | 761 | First |
| Modnilla 3 | Modrinth | va118DTO | T6UbaPha | 1.19.3 | fabric | 0.14.12 | 17 | 19 | 761 | First |
| modskie | Modrinth | 98AoDEKM | LgPzH3Ce | 1.21.8 | fabric | 0.16.14 | 25 | 18 | 772 | First |
| Mostly Vanilla Server | Modrinth | B4BdWliS | cxVE1k3o | 1.20.4 | fabric | 0.15.6 | 17 | 20 | 765 | First |
| Multi-Threading | Modrinth | rUVAa6qU | eXRM0w7l | 1.21.10 | fabric | 0.17.3 | 25 | 12 | 773 | First |
| Nick's Almost Vanilla Pack | Modrinth | E4l3AFMm | uCQ2Ubmy | 1.20.4 | fabric | 0.15.11 | 17 | 29 | 765 | First |
| NMI - server side mods only | Modrinth | lezk3Nxv | NA9LoQI3 | 1.21.1 | fabric | 0.16.7 | 21 | 180 | 767 | First |
| Odyssey Resewn Lite | Modrinth | YfXznbnM | BsMAQ8cA | 1.20.1 | fabric | 0.15.7 | 17 | 140 | 763 | Retest |
| One Island | Modrinth | OM1TkQFE | yharQdTf | 1.21.9 | fabric | 0.18.0 | 21 | 7 | 773 | First |
| OptiFlow | Modrinth | g04SWtUW | eWQqjLQT | 1.21.11 | fabric | 0.18.4 | 25 | 22 | 774 | First |
| Origins SMP | Modrinth | fPaa752e | 5Je29woE | 1.21.1 | fabric | 0.19.3 | 21 | 88 | 767 | First |
| Pi Craft | Modrinth | etDtUlDc | INVgP0KL | 1.21.11 | fabric | 0.18.4 | 25 | 22 | 774 | First |
| Pure Vanilla Server | Modrinth | cm9Ke4UE | G2xrUEZf | 1.21.1 | fabric | 0.16.5 | 21 | 7 | 767 | First |
| QuestCraft Essentials | Modrinth | hDbh6w6K | IjJ26sQ2 | 1.21.5 | fabric | 0.18.5 | 25 | 16 | 770 | First |
| Raspi's Modpack Server Edition | Modrinth | ZxfpkMSX | gWKm77p9 | 1.21.4 | fabric | 0.16.9 | 21 | 10 | 769 | First |
| Relentleserver | Modrinth | BphVh7LU | JUGrUQtx | 1.21 | fabric | 0.15.11 | 21 | 30 | 767 | First |
| Remarkably Scalable | Modrinth | Y7ynFmRp | tMXnsdYB | 1.21.11 | fabric | 0.19.3 | 25 | 12 | 774 | First |
| Retro Dead Modpack | Modrinth | mKcskBl3 | Ytug2DnE | 1.21.4 | fabric | 0.18.2 | 21 | 2 | 769 | First |
| RPG Origins - Rise of Power | Modrinth | FN5n6uAI | 69KSYqrq | 1.21.1 | fabric | 0.19.3 | 21 | 226 | 767 | First |
| Sanguine+Sodium | Modrinth | 3bNVVEQK | cf7yDmiB | 1.20.4 | fabric | 0.15.10 | 17 | 9 | 765 | First |
| SemiVanilla+ | Modrinth | dbNnZrui | f1UlSY1R | 1.21.1 | fabric | 0.16.2 | 21 | 22 | 767 | First |
| Server Archon | Modrinth | P99sKEl9 | uuxRkKt7 | 1.21.1 | fabric | 0.16.9 | 21 | 8 | 767 | First |
| Server FPS Enhancer | Modrinth | Bd8gxVOy | ervBqbcj | 1.21.4 | fabric | 0.16.10 | 21 | 11 | 769 | First |
| Server Optimization | Modrinth | 2wkV8mHp | mFGJP1Ye | 1.21.11 | fabric | 0.18.4 | 25 | 11 | 774 | First |
| Server Optimized | Modrinth | ca0m6gMz | MEznmVQB | 1.21.1 | fabric | 0.16.9 | 21 | 18 | 767 | First |
| Server-side modpack | Modrinth | wqNID6xZ | jIu0YC1u | 1.21.1 | fabric | 0.16.7 | 21 | 20 | 767 | First |
| Serverly Optimized | Modrinth | C8o4nA92 | aNb0OdNG | 1.21.4 | fabric | 0.16.9 | 21 | 12 | 769 | First |
| ServerOptimisationPack | Modrinth | kDViFL8V | PPTsTRa9 | 1.21.11 | fabric | 0.18.4 | 25 | 20 | 774 | First |
| Simply Skyblock | Modrinth | Bj1v3s2G | X5bsMAUF | 1.19.2 | fabric | 0.14.11 | 17 | 9 | 760 | First |
| Skyblock Evolved | Modrinth | q9r4r4e1 | 1cj6edB1 | 1.21.4 | fabric | 0.16.14 | 21 | 14 | 769 | First |
| SkyBlock Plus | Modrinth | cJJdkNYP | d3vJ5Z1r | 1.21.11 | fabric | 0.18.2 | 21 | 5 | 774 | First |
| Smart Performance | Modrinth | 8bMXHQL8 | QweDYwWs | 1.21.8 | fabric | 0.16.14 | 25 | 18 | 772 | First |
| Smooth Server | Modrinth | NnAGuoCJ | MHFFRxTR | 1.21.11 | fabric | 0.20.1 | 25 | 18 | 774 | First |
| SMP Server by Snod | Modrinth | VIuPmxvw | kl4ReCLv | 1.21.11 | fabric | 0.18.3 | 21 | 13 | 774 | First |
| Standard Fabric Server | Modrinth | r5ygbOIe | AM2dPoQC | 1.20 | fabric | 0.20.1 | 17 | 16 | 763 | First |
| SwiftOptiC | Modrinth | khnWP7Vk | Yykk5cSa | 1.21.11 | fabric | 0.18.2 | 25 | 11 | 774 | First |
| TerraLand | Modrinth | M5vQmX7T | HGRGj2bA | 1.20.4 | fabric | 0.15.11 | 17 | 14 | 765 | First |
| The Farm | Modrinth | TDM3I9Mu | 2OFE711L | 1.21.1 | fabric | 0.19.3 | 21 | 40 | 767 | First |
| Transformed Storage | Modrinth | EXLm9zpc | YDm7MqVI | 1.21.8 | fabric | 0.16.14 | 25 | 59 | 772 | First |
| Ultra Hardcore UHC | Modrinth | 49VqDBQz | GKyij0HC | 1.21.4 | fabric | 0.18.1 | 21 | 10 | 769 | First |
| Vanilla + | Modrinth | xcgAe7H1 | wJUpSdAN | 1.20.1 | fabric | 0.15.6 | 17 | 71 | 763 | First |
| Vanilla Fabric | Modrinth | ZUNS1MDz | s1KJ0Efs | 1.21.8 | fabric | 0.17.2 | 21 | 14 | 772 | First |
| Vanilla Sky: Everything From Nothing | Modrinth | CI2MbheN | FT7Q5Cx6 | 1.20.1 | fabric | 0.14.22 | 17 | 4 | 763 | First |
| Vanilla+ (Server) | Modrinth | Iq7FmTc8 | AeqrQEYq | 1.21.1 | fabric | 0.20.1 | 25 | 18 | 767 | First |
| WhitelistSMP | Modrinth | w64hGfg4 | d6U1UVhP | 1.21.3 | fabric | 0.16.9 | 21 | 9 | 768 | First |
| 云游轻量生存整合包【YunGames Lite Survival Optimization】 | Modrinth | MqP9FkC4 | wkmCYnRd | 1.21.11 | fabric | 0.18.2 | 21 | 11 | 774 | First |

## Repeating the checks

With the dependencies installed and local test consent recorded, run `node --import tsx tests/live-modpack-runs.ts --verified --fresh` from the repository root. The [release list](verified-modpacks.json) includes the original projects and newly verified releases. CurseForge requires an authorized local API key. Keep it outside the repository. A fresh run creates a new report in `.local/hundred/` and may reuse verified downloads.

The harness waits ten seconds after the first verification by default. Set `EMBER_TEST_PACK_SOAK_SECONDS` to an integer from 0 to 600 to change this interval. Use `node --import tsx tests/live-catalog-mods.ts --launch` for the separate mixed-catalog mod transaction and startup checks.
