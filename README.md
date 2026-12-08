# Murajaa (مُرَاجَعَة)

A mobile app I built to help people keep their Quran memorization from slipping. You tell it what you have memorized, and it spreads the revision over the days of the week so every hizb comes back regularly.

## What it does

- **Weekly program**: splits your memorized hizbs across the week, so you always know what to revise today
- **Daily log**: mark what you revised and keep a history
- **Khatma map**: a visual view of your progress across the whole Quran
- **Reminders**: local notifications at the time you choose
- **Works offline**: everything is stored on the phone in SQLite. Signing in with Google is optional and only used to sync your data with Supabase
- Arabic interface, light and dark themes

## Stack

React Native with Expo (Expo Router), TypeScript, NativeWind, Zustand, expo-sqlite, Supabase.

## Run it locally

```bash
npm install
npx expo start
```

Then open it in Expo Go or an Android/iOS emulator.

## Contact

Questions or suggestions: murajaa.quran@gmail.com
