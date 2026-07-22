# FlowBuilder Mobile - Project Summary

## Project Structure
```
~/FlowBuilder-Mobile/
├── index.html          (Main web app - 2420+ lines)
├── server.js           (Backend server - 1055 lines)
├── share.html          (Shared flow viewer)
├── sw.js               (Service worker)
├── manifest.json       (PWA manifest)
├── android/
│   └── app/src/main/
│       ├── java/com/kmp/flowbuilder/MainActivity.java
│       ├── AndroidManifest.xml
│       ├── assets/index.html (bundled)
│       └── res/xml/network_security_config.xml
└── data/               (users.json, flows/, shared/)
```

## Current Architecture
- **Phone Server (OnePlus 7T Pro)**: `100.66.197.93:8890`
- **Phone Tailscale IP**: `100.66.197.93`
- **Server runs on**: Android (Termux)
- **No MacBook/Linux server needed**

## Key Files
| File | Purpose |
|------|---------|
| `server.js` | Node.js server with JWT auth, MiMo proxy, user mgmt, flow CRUD |
| `index.html` | Web app with chat, canvas, templates, settings |
| `MainActivity.java` | Android WebView that loads `http://100.66.197.93:8890` |
| `network_security_config.xml` | Allows HTTP cleartext |

## Features
1. ✅ JWT Authentication (admin/user)
2. ✅ User Management (CRUD + roles)
3. ✅ Chat with MiMo (server proxy)
4. ✅ Chat Memory (20 messages)
5. ✅ AI Profile System (MiMo/Gemini/OpenAI/Claude/Custom)
6. ✅ Flow Save/Load/Export/Share
7. ✅ View Node Output (ดูซ้ำได้)
8. ✅ Timeout 7 minutes (420s)
9. ✅ Rate Limiting, CSP, Audit Logging

## Known Issues
- Phone server (OnePlus 7T Pro) shows "Error" status - auto-connect doesn't work
- Status stays red even though server is online
- The `send()` function works but chat doesn't appear to respond on app
- Need to fix: INIT code auto-connect on Android WebView

## Login Credentials
- admin / admin123
- user / user123

## API Endpoints
- POST /api/auth/login
- GET /api/status
- POST /api/chat (MiMo, no auth)
- POST /api/ollama/api/chat (Ollama, no auth)
- GET/POST/PUT/DELETE /api/users (admin only)
- GET/POST/PUT/DELETE /api/flows
- POST /api/flows/:id/share
- GET /api/shared

## Build Commands
```bash
# Build APK
cd ~/FlowBuilder-Mobile/android
export JAVA_HOME=/opt/homebrew/opt/openjdk@17
./gradlew assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk ~/Desktop/FlowBuilderMobile.apk

# Sync to phone
adb push ~/FlowBuilder-Mobile/index.html /sdcard/flowbuilder-index.html
adb push ~/FlowBuilder-Mobile/server.js /sdcard/flowbuilder-server.js
adb install -r ~/Desktop/FlowBuilderMobile.apk
```

## Phone Server Commands
```bash
# On Termux (OnePlus 7T Pro)
cd ~/flowbuilder
cp /sdcard/flowbuilder-index.html index.html
cp /sdcard/flowbuilder-server.js server.js
pkill node
node server.js &
```
