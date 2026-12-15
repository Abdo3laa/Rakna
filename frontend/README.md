# Rakna Mobile App

Expo and React Native client for the Rakna smart-parking system. The app provides customer reservation flows and administration screens, and communicates with the backend through HTTP and Socket.IO.

## Requirements

- Bun and a Node.js runtime compatible with the Expo SDK version in package.json
- A Firebase project configured for the app
- A running Rakna backend for authenticated and parking features

## Setup

    bun install
    cp .env.example .env
    # PowerShell equivalent: Copy-Item .env.example .env
    npx expo start

Set the Firebase web configuration, Google web OAuth client ID, Google Maps API key, Stripe publishable key, and backend URL in .env before using those features. EXPO_PUBLIC_ variables are bundled into the client application; use them only for public client configuration. Never put Firebase Admin credentials, service-account private keys, payment secrets, or server credentials in this project.

Native Android and iOS builds need Firebase and Google Sign-In configuration provisioned for your own application identifiers. Keep GoogleService-Info.plist and google-services.json out of Git; add the locally provisioned files to the native build environment.

## Available scripts

- bun run start - start the Expo development server
- bun run android - start on an Android target
- bun run ios - start on an iOS target
- bun run web - start the web target
- bun run lint - run Expo lint

## Project layout

- src/app - Expo Router screens and route groups
- src/components - shared UI components
- src/hooks - authentication, reservations, sessions, slots, vehicles, and socket state
- src/services - API clients and Firebase initialization
- src/constants - shared theme and application constants
