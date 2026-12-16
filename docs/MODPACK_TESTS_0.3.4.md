# Ember 0.3.4 modpack tests on Windows x64

December 16, 2026. **115 of 186 completed tests passed** across 250 catalog listings. 26 passed on a fresh retry after an earlier failure.

| Catalog | Listings | Client-only | No archive | Not started | Interrupted | Completed | Passed | File restricted | Install | Startup | Status | Console | Stop |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Modrinth | 125 | 40 | 0 | 0 | 0 | 85 | 53 | 0 | 14 | 16 | 0 | 0 | 2 |
| CurseForge | 125 | 0 | 4 | 14 | 6 | 101 | 62 | 28 | 3 | 5 | 1 | 0 | 2 |
| Total | 250 | 40 | 4 | 14 | 6 | 186 | 115 | 28 | 17 | 21 | 1 | 0 | 4 |

The queue was closed after 192 installations had begun. Six were interrupted and 14 eligible listings were never started. Neither group contributes to the pass or failure counts.

## How to read the results

- The first 125 listings from each provider’s download sort were collected in batches without a game version or loader filter. The tables use recorded download counts in descending order. The Catalog column preserves the original position because CurseForge counters sometimes differed from its sort order.
- Selection used the newest stable pack archive returned by each provider, falling back to the newest listed archive when necessary. Each provider, project ID and version ID is a separate result. A project on both sites can have different files. Historical releases were outside this sample.
- An attempt starts with Ember creating a fresh isolated installation. A pass requires the startup marker, Ember’s status check, at least ten seconds of observation, an independent local status check, a console player list, exit code zero after stop, a saved world and a free port. No player joined as part of the test. Gameplay, long-term stability and client compatibility remain untested.
- A restricted archive was skipped before installation. A restricted file blocked an attempted installation. No download restriction was bypassed. Other failure columns record the stage reached. A startup marker alone never counts as a pass.
- When there were retries, First shows the original outcome. Final shows the most recent outcome for that exact release. The summary counts each release once. Game versions on blocked installs can come from catalog tags. Java and loader details are shown when measured by the runner.
- During testing, Create Live 5, DeceasedCraft and All the Mods 9 – To the Sky replaced the local bind with a wildcard address. Those processes were stopped. The logs showed no joins. After the template fix all three passed using their assigned loopback ports.

## What changed during testing

- RLCraft 2.9.3 started with its original Spartan Weaponry JAR. Life in the village prompted a check for another version of MixinBooter. The installer matches the loader declarations inside the files.
- Valhelsia: Enhanced Vanilla included a stale Fabric launcher filename. Managed Fabric installations now point at the verified game JAR.
- GT New Horizons 2.9.3 passed with Java 21 and the verified LWJGL3ify 3.1.0 server launcher. Ember checks both JARs against the [upstream release](https://github.com/GTNewHorizons/lwjgl3ify/releases/tag/3.1.0) and constructs the launch command without using a bundled script.
- Both Cave Horror Project listings and Horrorland passed after preserving a conflicting Fabric 1.16 file as disabled in their new Forge 1.20.1 installations. The files were bundled outside the list of requested downloads.
- Endless Horror included Spark heap dumps. Ember skips these diagnostics during extraction. The pack then encountered a required file with a third-party download restriction.

## Offline checks after the live runs

The ten startup failures marked “Follow-up checked offline” remain failures in the table. The final build recognizes an individual Forge client-only declaration and exact builds implicated by dedicated-server crash reports. The checks cover CIT Resewn, Just Enough Characters, Fog Overrides, ToroHealth, Fastquit, Enhanced Block Entities, Enhanced Boss Bars, Atlas Client, Distant Horizons, Euphoria Patcher and Cobblemon UI Tweaks. The [build list](../src/main/compatibility/client-builds.ts) matches the mod ID, loader, Minecraft version and SHA-256 digest. It applies to fresh provider installations only.

The offline pass checked saved mod lists and JARs. Fourteen files matched across ten affected releases. The remaining dependency checks passed for all ten, and the same checks flagged no files across the 115 previously passing releases. These results do not establish successful startup with the changes. New installations keep disabled files for inspection.

## Repeating the checks

Runs spanned several development builds. The tables preserve successful results from those builds and fresh attempts after relevant fixes. They are not a complete rerun of every project on the final executable.

Use a dedicated Windows test environment with the project dependencies installed, an explicit local test EULA record and the CurseForge key configured through the existing test credential store. The live runner downloads third-party code and creates real worlds. Keep sufficient free disk space and RAM.

Run the following from the repository root in PowerShell. The discovery step records the current rankings. Review the local choices before running the installations.

~~~powershell
$env:EMBER_TEST_PACK_BATCH = 'ranked-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
$env:EMBER_TEST_RANK_COUNT = '125'
$env:EMBER_TEST_RANK_OFFSET = '0'
$env:EMBER_TEST_PACK_JOBS = '2'
$env:EMBER_TEST_PACK_PORT = '31600'
node --import tsx tests/live-modpack-runs.ts --ranked --discover
$env:EMBER_TEST_PACK_TARGET = [string]@((Get-Content -Raw -Encoding utf8 ('.local/hundred/' + $env:EMBER_TEST_PACK_BATCH + '-choices.json') | ConvertFrom-Json)).Count
node --import tsx tests/live-modpack-runs.ts
~~~

Reuse the batch name without the discovery flags to continue unattempted projects and retry interrupted attempts in fresh directories. A failed attempt is saved and counted once. A nonzero exit is expected when the target number of passes is unmet. Rankings and published releases can change. The tables below preserve the IDs used in this run.

## Modrinth

| Catalog | Downloads | Project | Project ID | File or version ID | Minecraft | Loader | Java | First | Final | Notes |
| ---: | ---: | --- | --- | --- | --- | --- | ---: | --- | --- | --- |
| 1 | 20,139,621 | Fabulously Optimized | 1KVo5zza | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 2 | 15,560,788 | Zombie Invade 100 Days | l9m9tuPN | M8j2mfGj | 1.20.1 | forge 47.4.10 | 17 | Install | Startup | CIT Resewn loads client textures during server startup. Follow-up checked offline. |
| 3 | 11,684,000 | Cobblemon Official Modpack Fabric | 5FFgwNNP | YQpPe5Iu | 1.21.1 | fabric 0.20.1 | 21 | — | Pass | All checks passed. |
| 4 | 7,606,498 | COBBLEVERSE - Pokemon Adventure Cobblemon | Jkb29YJU | 3H4vNHWe | 1.21.1 | — | — | Install | Install | Required Athena and Fusion libraries excluded from the server manifest. |
| 5 | 3,800,731 | Better MC FABRIC - BMC2 | shFhR8Vx | M5BnAIQy | 1.20.1 | — | — | — | Install | Missing server dependencies including TerraBlender and Balm. |
| 6 | 3,031,476 | Sodium Plus | ch7UHY2J | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 7 | 2,757,503 | Vanilla Perfected | 1ocGzRHv | IFYAmjXO | 26.3 | fabric 0.19.5 | 25 | — | Pass | All checks passed. |
| 8 | 2,470,495 | The Pixelmon Modpack | vwgtbO0y | QrMCpUER | 1.21.1 | neoforge 21.1.248 | 21 | — | Pass | All checks passed. |
| 9 | 2,366,211 | Better MC FORGE - BMC4 | 4BV47HRn | bdRIjRgs | 1.20.1 | — | — | — | Install | Missing server dependencies including flib and Twilight Forest. |
| 10 | 2,271,692 | Prominence II: Hasturian Era | EGs3lC8D | bKDkeZt4 | 1.20.1 | — | — | — | Install | Missing server dependencies including Athena. |
| 11 | 2,151,138 | SkyBlock Enhanced (Hypixel) | e0oMrxjp | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 12 | 2,132,826 | Slimes Adventure | 8yKzGJOG | ylSYr50H | 1.21.1 | fabric 0.19.5 | 21 | — | Pass | All checks passed. |
| 13 | 1,975,308 | Cave Horror Project 1 | KRCZSt8F | LeVs6Z14 | 1.20.1 | forge 47.4.29 | 17 | Install | Pass | Fresh retry passed. |
| 14 | 1,795,823 | OptiFabric | bHUKuhiA | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 15 | 1,756,230 | FPS Modpack | nJ2Rn3SV | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 16 | 1,743,610 | Cobblemon Delta | C9FChyZ3 | 6MRxATfX | 1.21.1 | fabric 0.19.3 | 21 | — | Pass | All checks passed. |
| 17 | 1,632,035 | Fresh & Smooth | ICQPO4fX | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 18 | 1,573,788 | Create+ | t1tOiUHZ | OirSzesD | 1.19.2 | forge 43.5.1 | 17 | Install | Startup | The duplicate was resolved. The server still exited during client class loading. |
| 19 | 1,540,998 | Remarkably Optimized | MNW3LUwK | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 20 | 1,526,339 | Aged | i4XHCd7Q | yy7fL7IQ | 1.21.1 | fabric 0.20.1 | 25 | Install | Pass | Fresh retry passed. |
| 21 | 1,323,236 | 红石生电优化【Redstone Survival Optimization】 | 1Fv3GHYS | R69H4Fti | 26.3 | — | — | — | Install | FancyMenu requires the missing Melody library. |
| 22 | 1,277,239 | Pokemon Elysium | fgUCZ5nU | 3P8petnB | 1.20.1 | — | — | Install | Install | The index repeats were resolved. Athena and Fusion are still missing. |
| 23 | 1,168,086 | Skyblocker Modpack - Hypixel Skyblock | KmiWHzQ4 | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 24 | 1,163,351 | ArdaCraft | X2bWRWhV | EnpdeID9 | 1.20.1 | fabric 0.18.4 | 17 | — | Pass | All checks passed. |
| 25 | 1,095,908 | Hoplite for Lunar Client | oVn5uNcU | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 26 | 1,081,266 | Landscapes Reimagined Genesis | MdznSbKA | sNVLpajC | 1.20.1 | — | — | — | Install | Chipped requires the missing Athena library. |
| 27 | 1,008,684 | RealisticCraft | 7zBMp9RO | mU4d2SPO | 1.19 | fabric 0.14.24 | 17 | Console | Pass | Fresh retry passed. |
| 28 | 949,333 | Backrooms: Found Footage | KHwMgdkE | Im7Al6bO | 1.20.1 | fabric 0.20.1 | 17 | — | Pass | All checks passed. |
| 29 | 907,792 | Cobblemon Brasil Mobile | HghLSUi5 | K2NXJbTx | 1.21.1 | fabric 0.18.4 | 21 | Startup | Pass | Fresh retry passed. |
| 30 | 889,148 | Distant Horizons & Iris Shaders | yiYYuulE | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 31 | 874,995 | SVC for Lunar Client | Mo0nlQxI | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 32 | 861,176 | the horrors in the fog | uPkIzDYf | e5sVUHuu | 1.19.2 | — | — | — | Install | A Fabric mod is bundled in a Forge pack without a supported bridge. |
| 33 | 853,471 | Homestead | 6HvKwSky | 6C8Kc0Ea | 1.20.1 | — | — | — | Install | Chipped requires the missing Athena library. |
| 34 | 801,439 | Parasites: Reloaded | ougHSXcz | A3ktvMQw | 1.12.2 | forge 14.23.5.2860 | 8 | — | Pass | All checks passed. |
| 35 | 775,847 | OptiFine for Fabric | BHtwz1lb | oEiijEbM | 1.21.4 | fabric 0.17.2 | 25 | — | Pass | All checks passed. |
| 36 | 764,897 | Optimized fps | aOOJ2mte | k4ZcC43I | 26.3 | neoforge 26.3.0.119 | 25 | — | Pass | All checks passed. |
| 37 | 764,378 | Spunky Boost | 8fxQRGcg | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 38 | 706,361 | Servidor Jornadas Cobblemon | 7ude6Ebx | KAPJzfD9 | 1.21.1 | fabric 0.19.5 | 21 | — | Pass | All checks passed. |
| 39 | 701,280 | THE DWELLERS | 5rDdTb9b | UiogdQAP | 1.19.2 | forge 43.3.5 | 17 | — | Pass | All checks passed. |
| 40 | 685,873 | Cobblemon Official Modpack NeoForge | mHMxXbIu | fF4SbfGc | 1.21.1 | neoforge 21.1.264 | 21 | — | Pass | All checks passed. |
| 41 | 647,922 | Vulkan Optimized | u76hn1pF | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 42 | 621,855 | Re-Console | g9O0WaGR | 4ZNeNK0I | 26.1.2 | fabric 0.20.1 | 25 | — | Pass | All checks passed. |
| 43 | 600,049 | SkyBlock Plus | cJJdkNYP | Nte4eTsy | 26.2 | fabric 0.19.5 | 25 | — | Pass | All checks passed. |
| 44 | 576,638 | Pokemania Cobblemon | wleDCmw2 | gdh7fJ8u | 1.21.1 | fabric 0.17.3 | 21 | — | Pass | All checks passed. |
| 45 | 567,660 | Haste | L9xxumt0 | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 46 | 562,533 | Wynncraft for Lunar Client | cqIwxyhH | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 47 | 556,504 | One block horror | mvnoIGxi | P2af6EYw | 1.19.2 | forge 43.5.0 | 17 | — | Pass | All checks passed. |
| 48 | 548,908 | Keo Optimized | oePruTVg | i3KX30ue | 26.4 | fabric 0.20.1 | 25 | — | Pass | All checks passed. |
| 49 | 548,369 | Performium | IDrxZk6D | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 50 | 546,136 | Spunky Optimized | 22jj8tHD | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 51 | 541,347 | MCC Island for Lunar Client | PITslCIA | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 52 | 536,699 | 月亮工厂MCF 【Moon Create factory】 | uvlobdYF | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 53 | 508,265 | Optimization | ddF4bxsz | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 54 | 503,645 | BlockFront: Guns, War & More | tT6OXNXX | OQn2gBOh | 1.21.1 | neoforge 21.1.262 | 21 | — | Pass | All checks passed. |
| 55 | 503,213 | XPlus PerioTable Modpack (Fabric) | UCpApD3P | dsZVQUwS | 26.3 | fabric 0.20.1 | 25 | — | Pass | All checks passed. |
| 56 | 502,037 | uku's pvp modpack | JR0bkFKa | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 57 | 500,414 | Rapid Optimization | 1q7QX7Ne | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 58 | 490,453 | Prehistoric World | tlWx9npV | x2WkJp01 | 1.20.1 | forge 47.4.0 | 17 | — | Pass | All checks passed. |
| 59 | 476,401 | Official HeroPack-Verse SuperHeroes Server | SzFfKsVP | pwJGNgI7 | 1.7.10 | forge 10.13.4.1614-1.7.10 | 8 | Install | Pass | Fresh retry passed. |
| 60 | 474,361 | 最小的机械动力 | Pwyu7to9 | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 61 | 462,011 | Zombie Storm 100 Days | jzO4AHJD | zoF05MXC | 1.20.1 | forge 47.3.25 | 17 | — | Startup | CIT Resewn, Just Enough Characters and Fog Overrides failed to load. Follow-up checked offline. |
| 62 | 461,712 | Isle of Berk (Claws of Berk) | MQkboJhx | ZF9EXVsS | 1.18.2 | forge 40.3.12 | 17 | — | Startup | Client mod errors include ToroHealth and Fastquit. Follow-up checked offline. |
| 63 | 455,842 | Additive | paoFU4Vl | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 64 | 443,383 | Hypixel Skyblock for Lunar Client | 6jLwq7KU | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 65 | 424,871 | Elysium Days | lz3ryGPQ | y7mjY4Sh | 1.20.1 | fabric 0.19.3 | 17 | Install | Pass | Fresh retry passed. |
| 66 | 414,779 | 命运齿轮FOM机械动力航空学【Fate's Machinery】 | fom4Ovsz | cCYSYq2w | 1.21.1 | neoforge 21.1.248 | 21 | — | Startup | The supplied org.lwjgl.tinyexr module requires org.lwjgl, which was missing at startup. |
| 67 | 412,807 | Kimetsu no Yaiba (Demon-Slayer) | 8jHBWQlK | hRCavF9J | 1.20.1 | forge 47.4.28 | 17 | — | Pass | All checks passed. |
| 68 | 403,153 | Adrenaline | BYN9yKrV | 1eZDhZai | 26.3 | fabric 0.20.1 | 25 | — | Pass | All checks passed. |
| 69 | 400,697 | Better MC FABRIC - BMC3 | NHUidpfR | OdTbhRit | 1.21.1 | fabric 0.16.14 | 21 | Install | Stop | Reached readiness after client filtering. Java did not exit after stop. |
| 70 | 397,919 | 机械动力：更多附属与优化 Creat : More Attachments and Optimization | PhgBGZtJ | XWRqqdEd | 1.20.1 | forge 47.4.10 | 17 | — | Pass | All checks passed. |
| 71 | 384,032 | Cobblemon.gg - Ultimate Pokemon Experience | QnuhhrEb | l578s5ft | 1.21.1 | fabric 0.20.1 | 21 | Startup | Startup | Atlas Client loaded a client class during startup. Follow-up checked offline. |
| 72 | 380,167 | SuperHeroes | m2PsjPTL | V3tfASVA | 1.20.1 | forge 47.4.13 | 17 | Install | Pass | Fresh retry passed. |
| 73 | 375,341 | Alaskan Wilderness | xlldJYiz | Caz5DKK5 | 1.20.1 | forge 47.3.39 | 17 | — | Startup | Distant Horizons failed while initializing a configuration screen. Follow-up checked offline. |
| 74 | 373,199 | Spunky PVP Plus | klacsX7T | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 75 | 368,648 | Jujutsu Kaisen (Sorcery Fight) | 91tn21DV | 6e1244aa | 1.20.1 | forge 47.4.28 | 17 | — | Pass | All checks passed. |
| 76 | 358,722 | Lucky Block Challenge | FycBo1BI | 90iuEp0W | 1.21.1 | neoforge 21.1.265 | 21 | — | Pass | All checks passed. |
| 77 | 354,563 | Conquest Reforged Modpack (Fabric) | kTa7HfI5 | zn6KpcS7 | 1.21.1 | fabric 0.19.3 | 21 | — | Pass | All checks passed. |
| 78 | 345,175 | Better MC NEOFORGE BMC5 | B37WQ89b | Mo8ro6Ra | 1.21.1 | neoforge 21.1.176 | 21 | — | Pass | All checks passed. |
| 79 | 339,861 | Hope and despair | UeU522Qh | lFQQcjwx | 1.20.1 | — | — | Install | Install | Koremods is recognized. Tool Stats Tweaker requires Fabric in this Forge pack. |
| 80 | 319,577 | Low Res Trailer Recreation | 8xOSkvVU | 74GQsMn2 | 1.21.5 | fabric 0.16.14 | 21 | — | Pass | All checks passed. |
| 81 | 315,959 | Cobblemon Legends - Adds all Legendaries + Megas | njITF4u1 | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 82 | 311,983 | FPS Booster | B3qfdQCh | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 83 | 309,149 | Cobblemon Expanded (by Jonathan) | CZmX2vbs | A9ZVNyTm | 1.21.1 | fabric 0.16.13 | 21 | Startup | Startup | Cobblemon UI Tweaks failed during a client mixin transformation. Follow-up checked offline. |
| 84 | 308,473 | The Broken Script Enhanced | J1obrPL3 | lnnlvPdc | 1.21.1 | neoforge 21.1.193 | 21 | Install | Pass | Fresh retry passed. |
| 85 | 305,320 | OneClient (Modpack / Client) Optimized FPS / Vulkan | QhX1nx34 | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 86 | 304,840 | UnstableSMP - Law Fight | ZwWTJxVd | bnOO7HIs | 1.21.11 | fabric 0.18.4 | 21 | — | Pass | All checks passed. |
| 87 | 302,268 | The Last Voyage of the Harpy Express | qusMP4Bj | pGekvIav | 1.21.1 | fabric 0.17.2 | 21 | — | Pass | All checks passed. |
| 88 | 293,325 | The Lost Era Modpack | p87Jiw2q | aEKi4ihe | 1.7.10 | forge 10.13.4.1614-1.7.10 | 8 | Startup | Startup | The server shut down immediately after the startup marker, before responding to status. |
| 89 | 285,992 | Essentials++ | yVWMnzS8 | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 90 | 285,310 | OptiMobile (Fabric) | SGTgPNR7 | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 91 | 282,583 | Rising Legends | Qx4KOI2G | i6zyHTyK | 1.20.1 | — | — | — | Install | Missing libraries including Antique Atlas. |
| 92 | 280,688 | Better Adventures++ | 23niDfW7 | e18PwvTU | 1.21.11 | — | — | — | Install | Archive includes a path with a trailing period, unsafe on Windows. |
| 93 | 278,230 | Reimagined Intro MOVED TO NEW PROJECT | JV4lvByf | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 94 | 266,876 | Better PvP | 3W4mv2wu | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 95 | 266,857 | Everything Voxy | pBFoZh84 | CZbd0sVU | 26.2 | fabric 0.19.5 | 25 | — | Pass | All checks passed. |
| 96 | 266,415 | RTX ON | y7tVcQjg | FqGqaWKx | 26.2 | fabric 0.19.3 | 25 | — | Pass | All checks passed. |
| 97 | 258,719 | Create Live 5 | VUmd23oG | QKVowWlC | 1.20.1 | forge 47.2.17 | 17 | Startup | Pass | Fresh retry passed. |
| 98 | 256,186 | HORIZONS | py9uozed | dXlLdz4h | 1.20.1 | fabric 0.16.10 | 17 | Startup | Startup | Distant Horizons failed while initializing a configuration screen. Follow-up checked offline. |
| 99 | 255,857 | AHZNB Modpack | iYN5XZIN | ZzQlZbb1 | 1.12.2 | forge 14.23.5.2860 | 8 | — | Startup | Startup failed while loading a client tooltip class. |
| 100 | 255,593 | Versatile | SfTr5hl1 | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 101 | 253,584 | Thunder | ehPxCT2J | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 102 | 248,273 | GTA 5 | p5c2JVYR | dds4fCg7 | 1.20.1 | forge 47.3.1 | 17 | — | Pass | All checks passed. |
| 103 | 248,162 | Act. & Better | HA3JZt1u | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 104 | 238,476 | RaftPack | aYYSB5Qo | VuwFul7V | 1.20.1 | fabric 0.16.0 | 17 | — | Pass | All checks passed. |
| 105 | 232,148 | Shalz One Block Survival Create | JMy1PlL1 | N09NtYx4 | 1.20.1 | fabric 0.16.10 | 17 | — | Pass | All checks passed. |
| 106 | 227,380 | FPS Essentials | WeGC6tLm | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 107 | 226,877 | Plants vs. Zombies | TzAElSCL | suIvQ8zh | 1.21 | fabric 0.16.13 | 21 | — | Startup | The pack’s Rendering API mod threw a startup exception from its server lifecycle handler. |
| 108 | 225,406 | Horrorland - With Verity! | mJcQB7OR | 5FVuJsJt | 1.20.1 | forge 47.4.29 | 17 | Install | Pass | Fresh retry passed. |
| 109 | 220,856 | Winter Zombies | 5Rf6PLOA | KP5Rub80 | 1.12.2 | forge 14.23.5.2860 | 8 | — | Pass | All checks passed. |
| 110 | 220,722 | SpeedrunPack | 1uJaMUOm | 97ivOWNu | 1.16.1 | fabric 0.20.1 | 8 | — | Startup | The speedrunapi entry point tried to load a client class. |
| 111 | 217,739 | Better Adventures+ | 39X4pv9r | KknRQkHj | 26.3 | fabric 0.19.5 | 25 | — | Pass | All checks passed. |
| 112 | 213,994 | Shingeki no Craft Official Modpack | jMjQOK0C | QKlqfTOu | 1.21.11 | fabric 0.18.6 | 21 | — | Pass | All checks passed. |
| 113 | 207,156 | Medieval MC FORGE - MMC4 | cad6ZNtm | UwCGH2RP | 1.20.1 | forge 47.3.12 | 17 | — | Startup | CIT Resewn tried to load client textures on the server. Follow-up checked offline. |
| 114 | 200,541 | Cobblemon Islands Server Modpack | XAuN8CD3 | Dfptif3i | 1.21.1 | fabric 0.18.4 | 21 | — | Stop | The server saved all dimensions but Java did not exit after stop. |
| 115 | 200,509 | Cobblemon Rivals | IKdO4lts | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 116 | 200,111 | AnimateCraft: Lankeren | rqoNUSYX | iRG9ktbA | 1.20.1 | — | — | — | Install | The manifest supplied Forge MoreLeads for this Fabric release. |
| 117 | 196,677 | Simple Voice Chat Connections! | 8Gbixvts | jNAjigM3 | 26.3 | fabric 0.20.1 | 25 | — | Pass | All checks passed. |
| 118 | 195,366 | Create: OneBlock | iWCBmNTX | h0ITdteu | 1.21.1 | neoforge 21.1.228 | 21 | — | Pass | All checks passed. |
| 119 | 186,675 | Unstable SMP Simulator | zHP6LZ7W | cx34z7SO | 1.21.11 | — | — | Install | Install | Null optional fields now parse. Three mods require Fabric Loader 0.19.3 or newer, but the pack specifies 0.18.6. |
| 120 | 185,058 | Spunky X Vulkan | 39iM6LnU | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 121 | 182,294 | Into the backrooms: found footage horror | fkjIdiuQ | xsZBYnPY | 1.20.1 | fabric 0.16.14 | 17 | — | Startup | The spb-revamped mixin required a client class during server startup. |
| 122 | 181,579 | Sensible MC | tVX2TBKb | ARS0gKXS | 1.21 | fabric 0.16.10 | 21 | — | Pass | All checks passed. |
| 123 | 180,971 | FPSBOOST | IyU3ZIlD | — | — | — | — | — | Client-only | Publisher excludes dedicated servers. |
| 124 | 180,921 | Undertale | Qjm1NyeL | hK2hL10A | 1.21 | fabric 0.16.10 | 21 | — | Startup | Lithium reported an already loaded mixin target during libjf-base startup. |
| 125 | 173,370 | Timeless and Classics Zero Unofficial Modpack UPDATE SOON! | BWFpK9vZ | GcX66DS9 | 1.20.1 | forge 47.3.22 | 17 | — | Pass | All checks passed. |

## CurseForge

| Catalog | Downloads | Project | Project ID | File or version ID | Minecraft | Loader | Java | First | Final | Notes |
| ---: | ---: | --- | --- | --- | --- | --- | ---: | --- | --- | --- |
| 1 | 30,811,384 | RLCraft | 285109 | 4612979 | 1.12.2 | forge 14.23.5.2860 | 8 | Pass | Pass | Repeat run passed. |
| 2 | 23,550,490 | All the Mods 10 - ATM10 | 925200 | 10130060 | 1.21.1 | neoforge 21.1.268 | 21 | — | Pass | All checks passed. |
| 3 | 20,248,370 | The Pixelmon Modpack | 389615 | 9806674 | 1.21.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 4 | 19,409,691 | Better MC FORGE BMC4 | 876781 | 10354569 | 1.20.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 7 | 14,311,346 | SkyFactory 4 | 296062 | 3565683 | 1.12.2 | forge 14.23.5.2860 | 8 | Install | Pass | Fresh retry passed. |
| 5 | 13,722,998 | All the Mods 9 - ATM9 | 715572 | 7097953 | 1.20.1 | forge 47.4.0 | 17 | — | Pass | All checks passed. |
| 6 | 13,610,349 | Prominence™ II: Hasturian Era | 466901 | 10170286 | 1.20.1 | fabric 0.19.5 | 17 | — | Pass | All checks passed. |
| 8 | 10,652,951 | DawnCraft - Echoes of Legends | 829758 | 7243862 | 1.18.2 | forge 40.2.17 | 17 | — | Pass | All checks passed. |
| 9 | 10,441,825 | DeceasedCraft - Urban Zombie Apocalypse | 490660 | 10354656 | 1.20.1 | forge 47.4.10 | 17 | Install | Pass | Fresh retry passed. |
| 10 | 9,324,241 | All the Mods 8 - ATM8 | 520914 | 4962718 | 1.19.2 | forge 43.2.14 | 17 | — | Pass | All checks passed. |
| 11 | 8,966,729 | Cursed Walking - A Modern Zombie Apocalypse | 682001 | 8603430 | 1.20.1 | forge 47.4.0 | 17 | — | Stop | The log confirms all dimensions saved, then reports a stuck worker thread. |
| 12 | 8,349,711 | Fabulously Optimized | 396246 | 9393620 | 26.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 13 | 7,890,536 | Better MC FABRIC BMC1 | 452013 | 4883118 | 1.19.2 | fabric 0.14.24 | 17 | — | Pass | All checks passed. |
| 14 | 7,667,553 | Roguelike Adventures and Dungeons | 289267 | 8091170 | 1.12.2 | forge 14.23.5.2864 | 8 | Install | Pass | Fresh retry passed. |
| 15 | 7,228,779 | SevTech: Ages | 268208 | 3569915 | 1.12.2 | forge 14.23.5.2860 | 8 | — | Pass | All checks passed. |
| 16 | 6,837,416 | FTB Presents SkyFactory 3 | 256183 | 3558966 | 1.10.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 17 | 6,484,517 | All the Mods 6 - ATM6 | 381671 | 5056732 | 1.16.5 | forge 36.2.39 | 8 | — | Pass | All checks passed. |
| 18 | 6,294,670 | Cave Horror Project 1 - Best Horror Modpack with Quests! | 952976 | 9574108 | 1.20.1 | forge 47.4.29 | 17 | Install | Pass | Fresh retry passed. |
| 19 | 5,972,159 | Vault Hunters Third Edition | 711537 | 10203028 | 1.18.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 20 | 5,831,438 | Better MC FORGE BMC1 | 429793 | 6684691 | 1.16.5 | forge 36.2.42 | 8 | — | Pass | All checks passed. |
| 22 | 5,769,224 | COBBLEVERSE - Pokemon Adventure Cobblemon | 1210677 | 9916857 | 1.21.1 | — | — | — | Archive restricted | No permitted pack download. |
| 21 | 5,732,542 | FTB Infinity Evolved | 227724 | 2731544 | 1.7.10 | forge 10.13.4.1614-1.7.10 | 8 | Install | Pass | Fresh retry passed. |
| 23 | 5,278,047 | Cisco's Fantasy Medieval RPG Ultimate | 957753 | 10319668 | 1.19.2 | forge 43.5.1 | 17 | — | Pass | All checks passed. |
| 24 | 4,991,332 | StoneBlock | 290913 | 9131806 | 1.12.2 | forge 14.23.5.2860 | 8 | — | Pass | All checks passed. |
| 25 | 4,869,135 | MC Eternal | 349129 | 5555417 | 1.12.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 26 | 4,826,168 | Roguelike Adventures and Dungeons 2 | 572778 | 9025483 | 1.16.5 | forge 36.2.39 | 8 | Install | Pass | Fresh retry passed. |
| 27 | 4,727,117 | Mustard Virus by Forge Labs | 445369 | 3510753 | 1.12.2 | forge 14.23.5.2855 | 8 | — | Pass | All checks passed. |
| 28 | 4,543,020 | Crazy Craft Updated | 466761 | 9636892 | 1.16.5 | forge 36.2.35 | 8 | — | Startup | Enhanced Boss Bars tried to load the Minecraft client. Follow-up checked offline. |
| 29 | 4,520,054 | Immersed With Shaders | 702170 | 10217899 | 26.4 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 31 | 4,446,162 | FTB Presents Stoneblock 2 | 310396 | 2818169 | 1.12.2 | forge 14.23.5.2846 | 8 | — | Pass | All checks passed. |
| 30 | 4,401,885 | Medieval MC FABRIC MMC1 | 461725 | 4885676 | 1.19.2 | fabric 0.14.24 | 17 | — | Stop | Reached readiness but Java did not exit after stop. |
| 32 | 4,291,480 | All in One Modded One Block | 439293 | 4735035 | 1.16.5 | forge 36.2.34 | 8 | Install | Pass | Fresh retry passed. |
| 34 | 3,965,990 | All the Mods 10: To the Sky ATM10SKY | 1298402 | 9981054 | 1.21.1 | neoforge 21.1.265 | 21 | — | Startup | Euphoria Patcher failed on the dedicated server. Follow-up checked offline. |
| 33 | 3,924,589 | DarkRPG - RPG with Magic, Origins, Quests, Adventure | 515345 | 10203345 | 1.20.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 35 | 3,877,902 | Cobblemon Official Modpack Fabric | 821748 | 9342092 | 1.21.1 | fabric 0.20.1 | 21 | — | Pass | All checks passed. |
| 36 | 3,623,153 | Valhelsia 3 | 388169 | 3707295 | 1.16.5 | forge 36.2.31 | 8 | — | Pass | All checks passed. |
| 37 | 3,491,371 | Beyond Depth | 1134605 | 10028168 | 1.20.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 51 | 3,224,823 | Craftoria | 1039252 | 8874369 | 1.21.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 41 | 3,206,535 | Project Ozone 3 A New Way Forward | 256289 | 4345063 | 1.12.2 | forge 14.23.5.2860 | 8 | — | Pass | All checks passed. |
| 50 | 3,173,044 | Better MC NEOFORGE BMC5 | 462042 | 9359712 | 1.21 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 48 | 3,168,839 | Homestead - A Cozy Survival Experience | 1258033 | 10152020 | 1.20.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 38 | 3,150,404 | All the Mods 3 - ATM3 | 269708 | 3615258 | 1.12.2 | forge 14.23.5.2860 | 8 | Install | Pass | Fresh retry passed. |
| 39 | 3,133,419 | All the Mods 9 - To the Sky - atm9sky | 967745 | 7976938 | 1.20.1 | forge 47.4.10 | 17 | Startup | Pass | Fresh retry passed. |
| 43 | 3,118,933 | FTB StoneBlock 4 | 1373378 | 10031745 | 1.21.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 40 | 3,112,135 | Farming Valley | 254202 | 8830235 | 1.10.2 | forge 12.18.3.2511 | 8 | Install | Pass | Fresh retry passed. |
| 42 | 3,072,396 | All the Mods 7 - ATM7 | 426926 | 5199593 | 1.18.2 | forge 40.2.17 | 17 | — | Pass | All checks passed. |
| 47 | 3,048,979 | Dungeons, Dragons and Space Shuttles | 301717 | 3074829 | 1.12.2 | forge 14.23.5.2847 | 8 | Install | Pass | Fresh retry passed. |
| 44 | 3,039,723 | FTB Revelation | 283861 | 3133852 | 1.12.2 | forge 14.23.5.2846 | 8 | — | Pass | All checks passed. |
| 45 | 3,011,067 | Forever Stranded | 253026 | 9827318 | 1.10.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 46 | 3,004,137 | SteamPunk Inspired | 643605 | 8120708 | 1.20.1 | forge 47.4.20 | 17 | — | Pass | All checks passed. |
| 49 | 2,962,399 | Fear Nightfall: Remains of Chaos | 887839 | 9389072 | 1.20.1 | — | — | — | Install | Two Curios providers. One JAR also declares cclayer, so disabling a whole JAR is ambiguous. |
| 55 | 2,900,646 | Craft to Exile 2 - 2.0 Atlas Update | 936875 | 8853074 | 1.20.1 | forge 47.4.23 | 17 | — | Pass | All checks passed. |
| 52 | 2,785,708 | BounceSMP: Public | 711776 | 4876545 | 1.18.2 | fabric 0.14.21 | 17 | — | Status | Responded to status with protocol 758 but omitted the player count. |
| 53 | 2,783,233 | Valhelsia 2 | 357858 | 3559557 | 1.15.2 | forge 31.2.56 | 8 | Install | Startup | Quark failed during common setup after the JavaFML fix. |
| 54 | 2,747,892 | Create: Above and Beyond | 542763 | 3567550 | 1.16.5 | forge 36.2.20 | 8 | — | Startup | The pinned Forge build calls an obsolete Java archive verification method. |
| 59 | 2,578,828 | DREAD - A Horror Survival Pack | 953413 | 9509941 | 1.19.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 56 | 2,551,131 | Better MC FORGE BMC3 | 550864 | 4889399 | 1.19.2 | forge 43.3.5 | 17 | Install | Pass | Fresh retry passed. |
| 57 | 2,542,072 | Agrarian Skies 2 | 225550 | 3016703 | 1.7.10 | forge 10.13.4.1614-1.7.10 | 8 | — | Pass | All checks passed. |
| 58 | 2,531,773 | Project Ozone 2: Reloaded | 244939 | 2504853 | 1.7.10 | forge 10.13.4.1614-1.7.10 | 8 | — | Pass | All checks passed. |
| 60 | 2,458,389 | Better MC FORGE BMC2 | 482878 | 4657635 | 1.18.2 | forge 40.2.10 | 17 | — | Pass | All checks passed. |
| 61 | 2,385,362 | NightfallCraft - The Casket of Reveries | 1354886 | 9330272 | 1.20.1 | — | — | — | Archive restricted | No permitted pack download. |
| 62 | 2,326,404 | BigChadGuys Plus (w/ Cobblemon!) | 904321 | 9171197 | 1.20.1 | fabric 0.19.5 | 17 | — | Pass | All checks passed. |
| 63 | 2,314,562 | FTB Beyond | 261783 | 2468604 | 1.10.2 | forge 12.18.3.2422 | 8 | Install | Pass | Fresh retry passed. |
| 64 | 2,306,596 | Lucky World Invasion | 1040332 | 6813910 | 1.20.1 | forge 47.4.4 | 17 | — | Pass | All checks passed. |
| 83 | 2,267,116 | InsaneCraft Modpack | 527180 | 5698730 | 1.12.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 65 | 2,248,391 | FTB Presents Direwolf20 1.12 | 281999 | 6643304 | 1.12.2 | forge 14.23.5.2860 | 8 | — | Pass | All checks passed. |
| 72 | 2,215,355 | All the Mons - ATMons | 1356598 | 9900138 | 1.21.1 | neoforge 21.1.268 | 21 | — | Pass | All checks passed. |
| 66 | 2,178,113 | Better MC FABRIC BMC2 | 873389 | 7517035 | 1.20.1 | fabric 0.18.4 | 17 | — | Pass | All checks passed. |
| 67 | 2,153,568 | All the Mods 7 - To the Sky - atm7sky | 655739 | 4497267 | 1.18.2 | forge 40.2.1 | 17 | — | Pass | All checks passed. |
| 69 | 2,142,079 | RLCraft Dregora | 1003933 | 7285701 | 1.12.2 | — | — | — | Install | Both official CurseForge download links returned HTTP 404 for Dregora v1.1.2b. |
| 68 | 2,137,898 | Hexxit Updated | 274563 | 6952932 | 1.12.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 70 | 2,134,085 | Mineshafts & Monsters | 436653 | 4075706 | 1.16.3 | — | — | — | Archive restricted | No permitted pack download. |
| 71 | 2,099,830 | Zeefski Jujutsu Kaisen Craft | 913090 | 10295463 | 1.20.1 | forge 47.4.3 | 17 | — | Pass | All checks passed. |
| 73 | 2,083,626 | HORROR - Into The Backrooms - Found Footage (dweller) | 1256625 | 9658526 | 1.20.1 | fabric 0.19.5 | 17 | — | Pass | All checks passed. |
| 77 | 2,071,004 | Modern Skyblock 3: Departed | 286377 | 2680147 | 1.12.2 | forge 14.23.5.2808 | 8 | — | Pass | All checks passed. |
| 96 | 2,038,063 | MC Eternal 2 | 1243287 | 9682579 | 1.20.1 | forge 47.4.2 | 17 | — | Pass | All checks passed. |
| 75 | 2,015,472 | Better Adventures+ | 834525 | 7427743 | 1.21.11 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 74 | 2,012,900 | Pokehaan Craft | 407010 | 8829477 | 1.12.2 | forge 14.23.5.2860 | 8 | — | Pass | All checks passed. |
| 79 | 2,010,195 | Dungeon Heroes (RPG Series) | 671029 | 9046574 | 1.21.1 | fabric 0.19.5 | 21 | — | Pass | All checks passed. |
| 76 | 1,990,904 | Fantasy MC Fabric | 532141 | 10255461 | 1.21.1 | — | — | — | Install | This Fabric release bundled NeoForge-only JARs for Book of Dragons and FAUNA Engine. |
| 80 | 1,952,940 | FTB Presents SkyFactory 2.5 | 245163 | 3558961 | 1.7.10 | forge 10.13.4.1614-1.7.10 | 8 | Startup | Startup | CodeChicken’s dependency downloader timed out during startup on both attempts. |
| 78 | 1,942,991 | Parasites by Forge Labs | 472730 | 3279040 | 1.12.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 81 | 1,930,562 | All of Create | 885460 | 9916896 | 1.21.1 | neoforge 21.1.267 | 21 | — | Pass | All checks passed. |
| 86 | 1,923,925 | Kimetsu no Yaiba (Demon-Slayer) ModPack | 486883 | 5432790 | 1.16.5 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 84 | 1,907,976 | GT New Horizons | 252507 | 10314674 | 1.7.10 | forge 10.13.4.1614-1.7.10 | 21 | Install | Pass | Fresh retry passed. |
| 85 | 1,886,313 | Integrated MC | 663737 | 9279569 | 1.20.1 | forge 47.4.28 | 17 | — | Pass | All checks passed. |
| 82 | 1,880,761 | Lucky Block Challenge | 243694 | 9478504 | 1.21.1 | neoforge 21.1.265 | 21 | — | Pass | All checks passed. |
| 87 | 1,864,862 | Solo Leveling - Reawakening | 1133557 | 9611628 | 1.21.1 | neoforge 21.1.262 | 21 | — | Pass | All checks passed. |
| 111 | 1,841,110 | Create: Perfect World | 919384 | 5181367 | 1.20.1 | forge 47.2.0 | 17 | — | Pass | All checks passed. |
| 91 | 1,834,378 | TerraFirmaGreg-Modern | 385053 | 10284056 | 1.20.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 88 | 1,797,752 | Medieval MC FORGE MMC1 | 456356 | 4650641 | 1.16.5 | forge 36.2.39 | 8 | — | Pass | All checks passed. |
| 90 | 1,769,847 | Valhelsia: Enhanced Vanilla | 496007 | 3983578 | 1.18.2 | fabric 0.14.9 | 17 | Startup | Pass | Fresh retry passed. |
| 89 | 1,749,867 | Enigmatica 2: Expert - E2E | 282744 | 9088147 | 1.12.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 92 | 1,744,860 | Vault Hunters Official Modpack (Second Edition) | 458201 | 3998439 | 1.16.5 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 95 | 1,685,292 | Boosted FPS (Performance Optimized) (FB) | 520990 | 9701051 | 26.3 | fabric 0.20.1 | 25 | — | Pass | All checks passed. |
| 93 | 1,684,614 | MineColonies Official | 250424 | 9829302 | 1.21.1 | neoforge 21.1.268 | 21 | — | Pass | All checks passed. |
| 94 | 1,669,941 | Kinda Crazy Craft | 291086 | 2947350 | 1.7.10 | forge 10.13.4.1566-1.7.10 | 8 | — | Pass | All checks passed. |
| 101 | 1,643,372 | Society: Sunlit Valley | 1093382 | 9792131 | 1.20.1 | — | — | — | Interrupted | Testing stopped before a complete result. |
| 97 | 1,612,631 | Life in the village | 293902 | 5375402 | 1.12.2 | forge 14.23.5.2860 | 8 | Install | Pass | Fresh retry passed. |
| 102 | 1,603,215 | Isle of Berk (Claws of Berk) | 1010000 | 10117020 | 1.18.2 | forge 40.3.12 | 17 | — | Pass | All checks passed. |
| 100 | 1,601,592 | Endless Horror - The ULTIMATE Horror Experience | 1194574 | 8852226 | 1.19.2 | — | — | Install | File restricted | A required file blocks third-party downloads. |
| 98 | 1,580,265 | Enigmatica 6 - E6 - 1.16.5 | 389471 | 6881844 | 1.16.5 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 99 | 1,568,315 | Demon Slayers Unleashed | 477028 | 4543263 | 1.16.5 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 103 | 1,565,283 | Astrid's FNAF Pack | 618253 | 5458793 | 1.19.2 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 109 | 1,541,370 | SevTech: Ages of the Sky | 403521 | 3583101 | 1.12.2 | — | — | — | Interrupted | Testing stopped before a complete result. |
| 105 | 1,536,814 | FTB OceanBlock 2 | 1198207 | 10131621 | 1.21.1 | — | — | — | File restricted | A required file blocks third-party downloads. |
| 104 | 1,535,436 | Cobblemon SMP - The #1 Legendary Pokemon Adventure | 1360926 | 9856445 | 1.21.1 | — | — | — | Archive restricted | No permitted pack download. |
| 106 | 1,513,147 | Better MC FABRIC BMC3 | 826731 | 8051910 | 1.21 | — | — | — | Interrupted | Testing stopped before a complete result. |
| 107 | 1,493,567 | FTB StoneBlock 3 | 1091305 | 9798607 | 1.18.2 | — | — | — | Interrupted | Testing stopped before a complete result. |
| 108 | 1,491,469 | Create: Astral | 681792 | 8718266 | 1.18.2 | — | — | — | Interrupted | Testing stopped before a complete result. |
| 112 | 1,451,569 | Linggango | 1343057 | 10085608 | 1.20.1 | — | — | — | Interrupted | Testing stopped before a complete result. |
| 113 | 1,432,436 | VerityCraft - A Realistic Horror Experience with Verity | 1600389 | 10359772 | 1.20.1 | — | — | — | Not started | Queue closed before installation. |
| 110 | 1,421,396 | Play as Dragon Abandoned | 653683 | 4567700 | 1.18.2 | — | — | — | Not started | Queue closed before installation. |
| 120 | 1,409,620 | All the Mods 11 - ATM11 | 1148445 | 10158371 | 26.1.2 | — | — | — | Not started | Queue closed before installation. |
| 115 | 1,370,362 | Last Days of Humanity | 489929 | 5382330 | 1.12.2 | — | — | — | Not started | Queue closed before installation. |
| 116 | 1,360,436 | FTB Ultimate Reloaded | 313956 | 5681137 | 1.12.2 | — | — | — | Not started | Queue closed before installation. |
| 114 | 1,350,388 | Simply Shaders | 574091 | 4424755 | 1.19.3 | — | — | — | Not started | Queue closed before installation. |
| 117 | 1,339,456 | Winter Zombies by Forge Labs | 445370 | 3520177 | 1.12.2 | — | — | — | Not started | Queue closed before installation. |
| 122 | 1,308,021 | Soulrend - Dark Fantasy RPG Soulslike | 1229700 | 9272906 | 1.20.1 | — | — | — | Not started | Queue closed before installation. |
| 118 | 1,305,254 | World of Dragons (wod) | 270244 | 7381010 | 1.12.2 | — | — | — | Not started | Queue closed before installation. |
| 119 | 1,291,072 | Rebirth of the Night (RotN) | 338901 | 7564531 | 1.12.2 | — | — | — | Not started | Queue closed before installation. |
| 121 | 1,289,544 | Space Astronomy | 233384 | 2597634 | 1.7.10 | — | — | — | Not started | Queue closed before installation. |
| 123 | 1,257,196 | MineColonies: Dimensional Adventure | 852146 | 9922462 | 1.21.1 | — | — | — | Not started | Queue closed before installation. |
| 124 | 1,253,413 | One piece Craft | 333539 | 4981577 | 1.7.10 | — | — | — | Not started | Queue closed before installation. |
| 125 | 1,233,649 | M-Tech | 704982 | 6067669 | 1.19.2 | — | — | — | Not started | Queue closed before installation. |
