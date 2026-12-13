# Put Root on TestFlight with a public link

This guide takes Root from this repository to a TestFlight link that anyone with an iPhone can open to install the app. You do it once. After that, an update is one command.

The build runs in the cloud (Expo's EAS Build), so you do **not** need a Mac or Xcode. A Windows, Mac or Linux computer works.

## What you need

- **Apple Developer Program** membership (paid). You must be the Account Holder or an Admin.
- A free **Expo account**: sign up at https://expo.dev/signup.
- **Node.js 22** and this repository on your computer.

## What is already set up in the code

You do not need to change these. This list is here so you know what each one is for.

| Setting | Where | Why |
| --- | --- | --- |
| Bundle ID `app.rootvocab` | `app.json` › `ios.bundleIdentifier` | The app's permanent ID at Apple. **It cannot be changed after the first upload.** If you want another ID, change it in `app.json` before step 1. |
| Version `1.0.0`, build number counted by Expo | `app.json` › `version`, `eas.json` | Each upload must have a higher build number. Expo raises it for you (`autoIncrement`, `appVersionSource: remote`). |
| No special encryption | `app.json` › `ios.config.usesNonExemptEncryption: false` | Root only uses the normal HTTPS that iOS provides. So App Store Connect does not stop each build at "Missing Compliance". |
| Privacy manifest | `app.json` › `ios.privacyManifests` | Apple checks that apps say why they use some system features. Root tracks nobody and collects no data. |
| No background audio | `app.json` › `expo-audio` plugin | Root plays sound only while it is open. Declaring background audio that you do not use can make App Review reject the build. |
| Microphone, speech and motion messages | `app.json` | The text that iOS shows when Root asks for permission. |
| Photo library message | `app.json` › `ios.infoPlist.NSPhotoLibraryUsageDescription` | Root never opens photos, but `expo-file-system` (part of Expo) can, so Apple refuses the build without this message (error ITMS-90683). |
| App Store Connect app ID `6846210319` | `eas.json` › `submit.production.ios.ascAppId` | Lets uploads run without asking which app to upload to. |
| Privacy policy | [`docs/privacy.md`](privacy.md) | App Store Connect asks for a privacy policy link. |
| iPhone only, iOS 16.4 or newer | `app.json` › `supportsTablet: false`; Expo SDK 58 | The minimum iOS version for testers. |

## Step 1: Build and upload (one command)

On your computer, in the repository folder:

```bash
git pull
```

```bash
npm install
```

```bash
npx testflight
```

`npx testflight` is Expo's command for this. It does all of the following and asks you questions on the way:

1. **Log in to Expo.** Use your Expo account.
2. **Create the Expo project.** Say yes. It writes the project ID into `app.json`.
3. **Confirm the bundle ID** `app.rootvocab`.
4. **Log in to Apple.** Use the Apple ID of your developer account, then type the two-factor code.
5. **Make the certificate and provisioning profile.** Say yes when it asks to make them. Expo keeps them for future builds.
6. **Build in the cloud.** This usually takes 15 to 30 minutes, and longer if the free-plan queue is busy. You can watch it on https://expo.dev.
7. **Upload to App Store Connect.** If there is no app record for Root yet, it makes one. Then it turns on internal testing.

When it is done, commit the change it made to `app.json` (the project ID), so the next build uses the same project:

```bash
git add app.json && git commit -m "Link the Expo project" && git push
```

If `npx testflight` stops with an error, this does the same build and upload:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

After the upload, Apple processes the build for about 5 to 15 minutes. Apple sends you an email when it is ready.

## Step 2: Fill in the test information (once)

Go to https://appstoreconnect.apple.com › **Apps** › **Root** › **TestFlight** › **Test Information** (in the left column). Fill in:

- **Beta App Description**, for example: *Root is a vocabulary app for teenagers and adults with dyslexia. It teaches one word at a time through hearing, saying, tracing and spelling, and helps you find a word you cannot recall.*
- **Feedback Email**: the email address where testers' feedback goes.
- **Privacy Policy URL**: `https://github.com/LiamCarlin/root-vocab/blob/main/docs/privacy.md` (this link works after this branch is merged into `main`).
- **Beta App Review Information**: your first name, last name, phone number (with country code) and email.
- **Sign-in required**: turn it **off**. Root has no accounts.
- **Review Notes**, for example: *No account or sign-in. All data stays on the device. The microphone is optional: every step can be done without it. Tools for our own usability sessions are hidden and are not needed to review the app. Gems are points in the app, not money.*

## Step 3: Make the public group and send it for review

1. In **TestFlight**, check that there is an internal group. `npx testflight` usually makes one. Apple needs an internal group before you can add an external one.
2. Next to **External Testing**, click **+**. Name the group, for example `Public`, and click **Create**.
3. In the group, open **Builds**, click **+**, and pick the build.
4. In **What to Test**, write what testers should try, for example: *Set up Root, learn a word, find a word with the search button, and play the Daily mix in the Arcade. Tell us where you got stuck.*
5. Click **Submit for Review**.

Apple reviews the first build of each version (**TestFlight App Review**). It is often done within a day, but Apple does not promise a time. Apple emails you when it is done. Later builds of the same version usually do not need a full review.

## Step 4: Turn on the public link

When the review is approved:

1. Open the external group › **Testers** › **Create Public Link**.
2. Pick **Open to Anyone**.
3. If you want, set a **tester limit**, from 1 to 10,000.
4. Click **Confirm**, then **Copy Link**.

That link is the one you share. Anyone who has the link can share it again.

## What testers do

1. On an iPhone with iOS 16.4 or newer, install the free **TestFlight** app from the App Store.
2. Open your link on that iPhone and tap **Accept**, then **Install**.
3. To send feedback, take a screenshot in Root and tap **Share Beta Feedback**, or use the TestFlight app.

## Updating the app later

1. Make your changes and push them.
2. Run `npx testflight` again. The build number goes up by itself.
3. In App Store Connect, add the new build to the `Public` group. People who already installed Root get the update in TestFlight.

To change the version that people see (for example 1.0.0 to 1.1.0), change `version` in `app.json` first. The first build of a new version goes to TestFlight App Review again.

**Each build expires after 90 days.** Upload a new build before then, or the link stops working for new installs.

## If something goes wrong

- **The name "Root" is already used.** Every app in App Store Connect needs a name that no other app has, and a short name like "Root" is probably taken. When it asks, give a longer name, for example `Root: Words for Dyslexia`. The name under the icon on the iPhone stays "Root" (it comes from `name` in `app.json`).
- **The bundle ID is already taken.** Change `ios.bundleIdentifier` in `app.json` to something unique, for example `com.yourname.root`, and run step 1 again.
- **The build says "Missing Compliance".** This should not happen. If it does, answer that the app uses only the standard encryption that iOS provides (HTTPS) and no other encryption.
- **Apple emails about a missing privacy reason (ITMS-91053).** Add the API type and reason that the email names to `ios.privacyManifests` in `app.json`, then build again.
- **The upload says "Submitted", but no build ever shows up in TestFlight.** Expo only knows that Apple received the file, not whether Apple accepted it. Apple checks the build afterwards and drops it if something is wrong, usually with an email that names an `ITMS-` error. If there is no email, download the `.ipa` from the build page on expo.dev, open Apple's free **Transporter** app (Mac App Store), sign in, drag the file in and click **Deliver**: Transporter shows Apple's error on screen.
- **ITMS-90683: Missing purpose string.** A library in the app refers to a protected feature (photos, camera, location and so on), even if Root never uses it. Add the key that the error names to `ios.infoPlist` in `app.json` with a short honest message, then build again.
- **The build fails on Expo.** Open the build on https://expo.dev. The first red step in the log shows what went wrong.
- **Costs.** The Apple Developer Program costs a yearly fee. Expo's free plan includes a monthly number of cloud builds; see https://expo.dev/pricing.

## Before you share the link widely

These are not required, but think about them:

- **Moderator tools.** *You › Moderator* (skip a day, add 500 gems, reset everything) is hidden in TestFlight and App Store builds. To show it on a phone, press and hold the picture of Root on *You* for two seconds; do it again to hide it.
- **Test on a real iPhone first.** The app has only been tested in a browser until now. Try the microphone (Hear and Use steps), the marble run (tip the phone) and the sand tray (shake) on your own iPhone through internal testing, before you send the public link.
