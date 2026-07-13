# FlowBuilder Android Build Guide

## Requirements
- Java JDK 11+ (https://adoptium.net/)
- Android SDK (https://developer.android.com/studio)

## Build Steps

### Option 1: Android Studio (Recommended)
1. Open Android Studio
2. File → Open → Select `android/` folder
3. Wait for Gradle sync
4. Build → Build Bundle(s) / APK(s) → Build APK(s)
5. APK will be at: `android/app/build/outputs/apk/debug/app-debug.apk`

### Option 2: Command Line
```bash
cd android
./gradlew assembleDebug
# APK: app/build/outputs/apk/debug/app-debug.apk
```

### Option 3: Online Builder (No Android Studio)
1. Go to https://appetize.io/
2. Upload the project as ZIP
3. Build APK online

## Install on Samsung S23 Ultra
1. Copy APK to phone
2. Settings → Biometrics and security → Install unknown apps
3. Allow file manager to install apps
4. Open APK file to install

## Configuration
Edit `app/src/main/assets/index.html` to change:
- Default Ollama server IP
- UI colors
- Node configurations
