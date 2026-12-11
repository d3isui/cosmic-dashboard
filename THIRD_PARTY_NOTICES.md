# Third-party notices

This project bundles the following third-party software. Their licenses are in [`licenses/`](licenses/).

| Component | Files | License | Copyright |
|---|---|---|---|
| [Preact](https://preactjs.com) 10 | `public/vendor/preact-htm.js` (bundled inside htm's standalone build) | MIT ([text](licenses/preact-MIT.txt)) | © 2015-present Jason Miller |
| [htm](https://github.com/developit/htm) 3.1.1 | `public/vendor/preact-htm.js` | Apache-2.0 ([text](licenses/htm-Apache-2.0.txt)) | © 2018 Google Inc. |
| [Baloo 2](https://github.com/EkType/Baloo2) font, via Fontsource 5.3.1 | `public/fonts/baloo-2-*.woff2` | SIL Open Font License 1.1 ([text](licenses/Baloo2-OFL-1.1.txt)) | © 2019 The Baloo 2 Project Authors |
| [Nunito Sans](https://github.com/Fonthausen/NunitoSans) font, via Fontsource 5.3.1 | `public/fonts/nunito-sans-*.woff2` | SIL Open Font License 1.1 ([text](licenses/NunitoSans-OFL-1.1.txt)) | © 2016 The Nunito Sans Project Authors |

npm dependencies installed at build time (Express, mysql2, bcryptjs, yaml) are not bundled in this repository; their licenses ship with the packages.

`server-patch/cosmic-admin-api.patch` and `server/gm-commands.json` are derived from [Cosmic](https://github.com/P0nk/Cosmic), which is licensed under the GNU AGPL v3.

## Game assets

This repository contains no MapleStory game files. The search index is built on your machine from the WZ XML files of your own server and is not committed. Item, monster and NPC sprites are loaded in the browser from [maplestory.io](https://maplestory.io) when available. MapleStory is a trademark of Nexon; this project is not affiliated with or endorsed by Nexon.
