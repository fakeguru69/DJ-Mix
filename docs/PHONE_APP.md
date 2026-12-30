# Phone app packaging

The player can be wrapped as a local phone app with Capacitor. Each phone keeps its own songs and analysis. The web build stays the same.

## Per phone
- Songs and detection data live in the app's local storage (IndexedDB).
- Phone A and Phone B do not share a library.
- Clearing the app's data on one phone does not affect another.

## Missing songs
On launch the app checks every local track. If the audio file is gone (deleted from the phone or storage was cleared), that track is removed from the library and from every playlist. The rest of the library stays. If storage cannot be read, nothing is removed.

## Build steps
1. `npm install`
2. `npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios`
3. `npx cap add android` and/or `npx cap add ios`
4. `npm run cap:android` or `npm run cap:ios`

Android produces an APK/AAB. iOS needs a Mac and an Apple developer account for a real device or the App Store.

Any change to the web app needs a rebuild and a new package for each platform.
