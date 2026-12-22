# iPhone and iPad app

The app is the same web app as in the browser and in the desktop app, wrapped
with [Capacitor](https://capacitorjs.com) (MIT) in `ios/`. There is no second
code base and no second feature set: what the browser build can do, the app can
do, minus what WKWebView does not offer.

**State:** builds in CI and starts on the iOS simulator (iPhone and iPad,
screenshots as an artifact of the `iOS` workflow). **Nothing is checked on real
hardware:** camera, the device library over the network, the camera bridge, 3D
performance and Stage Manager.

## What the app can do

| | iPhone | iPad | How |
|---|---|---|---|
| Plan, lens calculation, shot list, rig moves | yes | yes | the same as in the browser |
| 3D view through the lens, multiview | yes | yes | WebGL2 in WKWebView; the iOS workflow fails if the WebView has no WebGL2 |
| Open a floor plan (image, PDF, DXF) | yes | yes | the system file picker, including iCloud Drive |
| Phone as a viewfinder (#237) | yes | yes | `getUserMedia`, the picture stays on the device |
| Export (project, `.avplan`, venue, camera list, crew sheets, PDF, PNG) | yes | yes | written to `Documents/` and then the iOS share sheet — see below |
| Device library (devices.zumpelars.de) | yes | yes | HTTPS as usual |
| Camera bridge, ATEM multiview | over the network | over the network | the bridge must be reachable in the same network |
| Save straight back into the opened file | no | no | WKWebView has no File System Access API; every save is a new export |

Operation: the layout is the same as in the browser. Under 900 px (`SCHMAL_BIS_PX`)
the preview stacks instead of sitting side by side, so on the iPhone the picture
gets the width. The header and the tab row scroll sideways instead of being cut
off. Pinch zooms the plan, not the page. Split View, Slide Over and Stage Manager
are supported on the iPad (`UIRequiresFullScreen` is false).

## Where exports end up

There is no download folder in an iOS app. Every export is written to the app's
`Documents/` folder and the iOS share sheet opens on top of it: from there it
goes to Files, Mail, AirDrop or any app that takes the type. `Documents/` is also
visible in the Files app under "On My iPhone → LZ Multicam Planner"
(`UIFileSharingEnabled`), so an export is not lost if the sheet is swiped away.

All of this sits in one place, `src/lib/herunterladen.ts`; the browser and the
desktop app keep the ordinary download. Crew sheets write their seven files one
after another, because each one opens its own share sheet.

## Building

Requires a Mac with Xcode 26 or newer (Capacitor 8).

```bash
npm ci
npm run ios:sync      # vite build + cap sync ios
npm run ios:open      # opens ios/App/App.xcodeproj in Xcode
```

In Xcode pick target `App`, a simulator or a connected device, then Run. For your
own device choose the team under Signing & Capabilities. With a free Apple account
that works for your own devices only, and the app then runs for a few days.

The app icon and the launch image come from `public/favicon.svg`, which is the
product icon from `larszu/lz-icons` (key `lz-multicam-planner`):
`npm run ios:bilder` (needs `rsvg-convert`, `brew install librsvg`). Only needed
when the mark or the brand colour changes; the images are in the repo.

CI: `.github/workflows/ios.yml` builds on `macos-26` without signing for the
simulator, starts the app on an iPhone and an iPad, and uploads screenshots and
the console. The console must carry the `[lzm-ios] … WebGL2 ja` line from
`src/native/ios.ts` — a screenshot on its own could also be the launch image.

## Signing and TestFlight

The app is signed with an Apple Distribution certificate and distributed through
TestFlight as "LZ Multicam Planner" (`de.zumpelars.multicamplanner`, one build for iPhone and iPad). It is not in
the App Store.

A new build is made on the Mac, not in CI, so this repo holds no secrets for it.
The script lives in the private repo `larszu/lz-regeln` under `werkzeuge/ios`:
`release.sh lz-multicam-planner` builds from a fresh clone of `main`, takes the version from
the latest `v*` tag, checks signature, version and web content of the package
and only then uploads it. A TestFlight build expires after 90 days.

Also needed before the App Store: privacy details (camera, local network; no data
is collected), screenshots from real devices and a support URL.
