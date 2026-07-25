# FlowBuilder Mobile - Project Report

## 📋 สรุปโปรเจก

| รายการ | รายละเอียด |
|--------|-----------|
| **ชื่อ** | FlowBuilder Mobile |
| **เวอร์ชัน** | 2.0 |
| **วันที่อัพเดทล่าสุด** | 25 กรกฎาคม 2568 |
| **GitHub** | https://github.com/UKKRID/FlowBuilder-Mobile |
| **Live Demo** | http://100.66.197.93:8890 |
| **Phone Server** | OnePlus 7T Pro (Termux + Node.js) |

---

## 📊 สถิติโปรเจก

| Metric | ค่า |
|--------|-----|
| ไฟล์หลัก | 2 (index.html + server.js) |
| โค้ดทั้งหมด | ~4,700 บรรทัด |
| Git commits | 54 commits |
| ขนาด APK | 3.0 MB |
| Node types | 19 ประเภท |
| Flow templates | 15+ templates |
| API endpoints | 15+ endpoints |

---

## 🏗️ สถาปัตยกรรม

```
┌─────────────────────────────┐
│     Android App (APK)       │
│     WebView Wrapper         │
│     MainActivity.java       │
└──────────┬──────────────────┘
           │ loads URL
           ▼
┌─────────────────────────────┐
│     Web App (index.html)    │
│     - CSS UI (glassmorphism)│
│     - Flow Builder Canvas   │
│     - Wireframe Builder     │
│     - Chat with AI          │
│     - User Management       │
└──────────┬──────────────────┘
           │ HTTP API calls
           ▼
┌─────────────────────────────┐
│     Server (server.js)      │
│     - JWT Authentication    │
│     - Flow CRUD             │
│     - MiMo Proxy            │
│     - Ollama Proxy          │
│     - File Storage          │
└──────────┬──────────────────┘
           │
           ▼
┌─────────────────────────────┐
│     External APIs           │
│     - MiMo (Xiaomi AI)      │
│     - Ollama (Local AI)     │
│     - OpenAI/Claude/Gemini  │
└─────────────────────────────┘
```

---

## 🎯 Features ทั้งหมด

### 1. Authentication & Security
| Feature | สถานะ |
|---------|-------|
| JWT Authentication | ✅ |
| Role-based Access (admin/user/viewer) | ✅ |
| Password Hashing (SHA-256) | ✅ |
| Rate Limiting (100 req/min) | ✅ |
| CSP Headers | ✅ |
| CORS Protection | ✅ |
| Audit Logging | ✅ |
| Path Traversal Protection | ✅ |
| Input Sanitization | ✅ |

### 2. Flow Builder (Canvas)
| Feature | สถานะ |
|---------|-------|
| 19 Node Types | ✅ |
| Drag & Drop nodes | ✅ |
| Node connections (in/out ports) | ✅ |
| 15+ Flow Templates | ✅ |
| Flow Execution Engine | ✅ |
| Quality Gate (output validation) | ✅ |
| Retry Logic | ✅ |
| Save/Load flows | ✅ |
| Export/Import JSON | ✅ |
| Share flows via link | ✅ |

### 3. Grid Wireframe Builder
| Feature | สถานะ |
|---------|-------|
| Grid system (configurable cols/rows) | ✅ |
| 12 block types | ✅ |
| Drag-to-create blocks | ✅ |
| Generate AI prompt | ✅ |
| Send prompt to Flow | ✅ |

### 4. Chat with AI
| Feature | สถานะ |
|---------|-------|
| MiMo Cloud API | ✅ |
| Ollama Local | ✅ |
| AI Provider Profiles | ✅ |
| Chat History (20 messages) | ✅ |
| View Full (long messages) | ✅ |
| Open in new tab | ✅ |

### 5. UI/UX
| Feature | สถานะ |
|---------|-------|
| Dark/Light Theme | ✅ |
| Glassmorphism CSS | ✅ |
| Gradient Colors | ✅ |
| Material Design 3 Navigation | ✅ |
| Touch Friendly (48px targets) | ✅ |
| Safe Areas (notch/cutout) | ✅ |
| Responsive Layout | ✅ |

---

## 🐛 Bugs Fixed (14 รายการ)

| # | Bug | Fix |
|---|-----|-----|
| 1 | `conns={}` ใช้เป็น array ไม่ได้ | เปลี่ยนเป็น `conns=[]` |
| 2 | `authToken` ไม่ได้ declare | เพิ่ม `var authToken=...` |
| 3 | 12 ฟังก์ชันหาย | เพิ่มครบ 12 ฟังก์ชัน |
| 4 | CORS ไม่มี PUT/DELETE | เพิ่ม methods |
| 5 | Share URL `undefined` | Fallback to host header |
| 6 | testServer ต้องมี models | เปลี่ยนเป็น check `d.server` |
| 7 | Fullscreen auto-request | เปลี่ยนเป็น first-tap only |
| 8 | CSS class `.msg` ผิด | เปลี่ยนเป็น `.log-msg` |
| 9 | XSS ใน log messages | เพิ่ม `escHtml()` |
| 10 | Math.max empty array crash | เพิ่ม empty check |
| 11 | srcdoc double-escape | แก้ escaping logic |
| 12 | h.steps.length crash | เพิ่ม null check |
| 13 | Flow ID query string | เพิ่ม `.split('?')[0]` |
| 14 | Content-Disposition injection | Sanitize filename |

---

## 📁 โครงสร้างไฟล์

```
FlowBuilder-Mobile/
├── index.html              (3,455 lines) - Web app หลัก
├── server.js               (1,235 lines) - Backend server
├── share.html              - Shared flow viewer
├── sw.js                   - Service worker (PWA)
├── manifest.json           - PWA manifest
├── deploy.sh               - Deploy script
├── APK_SUMMARY.md          - APK summary
├── PROJECT_SUMMARY.md      - Project summary
├── PROJECT_REPORT.md       - This report
├── android/
│   └── app/src/main/
│       ├── java/.../MainActivity.java (87 lines)
│       ├── AndroidManifest.xml
│       └── assets/index.html (bundled fallback)
└── data/                   - Server data (users, flows, shared)
```

---

## 🔧 API Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | /api/auth/login | - | JWT Login |
| GET | /api/auth/profile | ✅ | User profile |
| POST | /api/auth/change-password | ✅ | Change password |
| GET | /api/users | ✅ admin | List users |
| POST | /api/users | ✅ admin | Create user |
| PUT | /api/users/:id | ✅ admin | Update user |
| DELETE | /api/users/:id | ✅ admin | Delete user |
| GET | /api/status | - | Server status |
| POST | /api/chat | - | MiMo chat |
| POST | /api/ollama/api/chat | ✅ | Ollama chat |
| GET | /api/flows | ✅ | List flows |
| POST | /api/flows | ✅ | Create flow |
| GET | /api/flows/:id | ✅ | Get flow |
| PUT | /api/flows/:id | ✅ | Update flow |
| DELETE | /api/flows/:id | ✅ | Delete flow |
| GET | /api/flows/:id/export | ✅ | Export flow |
| POST | /api/flows/import | ✅ | Import flow |
| POST | /api/flows/:id/share | ✅ | Share flow |
| GET | /api/shared | - | List shared |
| GET | /api/shared/:id | - | View shared |

---

## 🧪 Test Results

### API Tests (10/10 passed)
| Test | Result |
|------|--------|
| Login/Auth | ✅ |
| User CRUD | ✅ |
| Password Change | ✅ |
| Flow CRUD | ✅ |
| Flow Share | ✅ |
| Flow Export/Import | ✅ |
| MiMo Chat | ✅ |
| CORS PUT/DELETE | ✅ |
| Quality Gate | ✅ |
| Transform/Delay/Loop | ✅ |

### Flow Templates (13/13 passed)
| Template | Result |
|----------|--------|
| Start → Output | ✅ |
| Start → Agent(MiMo) → Output | ✅ |
| Start → QualityGate → Output | ✅ |
| Start → Transform → Output | ✅ |
| Start → Delay → Output | ✅ |
| Start → Agent → QG → Output | ✅ |
| Start → Decision → Output | ✅ |
| Share Flow | ✅ |
| Export/Import | ✅ |
| Code Review | ✅ |
| Content Gen | ✅ |
| Translate | ✅ |
| Wireframe Builder | ✅ |

### Data Format Tests (5/5 passed)
| Format | Result |
|--------|--------|
| Thai text | ✅ |
| English code | ✅ |
| JSON | ✅ |
| HTML | ✅ |
| Mixed Thai+English | ✅ |

---

## 📱 Phone Server Status

| รายการ | สถานะ |
|--------|-------|
| Device | OnePlus 7T Pro |
| Server | ✅ Running (Node.js) |
| Port | 8890 |
| MiMo API | ✅ Accessible |
| Ollama | ⚪ Offline |
| Tailscale | ✅ Connected |

---

## 🚀 Build & Deploy

### Build APK
```bash
cd ~/FlowBuilder-Mobile/android
export JAVA_HOME=/opt/homebrew/opt/openjdk@17
export ANDROID_HOME=~/Library/Android/sdk
./gradlew assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk ~/Desktop/FlowBuilderMobile.apk
```

### Deploy to Phone
```bash
# Copy files to phone
adb push ~/FlowBuilder-Mobile/index.html /sdcard/flowbuilder-index.html
adb push ~/FlowBuilder-Mobile/server.js /sdcard/flowbuilder-server.js

# Install APK
adb install -r ~/Desktop/FlowBuilderMobile.apk

# On Termux (phone)
cd ~/flowbuilder
cp /sdcard/flowbuilder-index.html index.html
cp /sdcard/flowbuilder-server.js server.js
kill -9 $(pgrep node) 2>/dev/null
node server.js &
```

### SSH to Phone
```bash
sshpass -p "112233" ssh -p 8022 100.66.197.93
```

---

## 🔗 Links

| Link | URL |
|------|-----|
| GitHub | https://github.com/UKKRID/FlowBuilder-Mobile |
| Live Demo | http://100.66.197.93:8890 |
| APK Summary | APK_SUMMARY.md |
| Project Summary | PROJECT_SUMMARY.md |

---

## 📋 Login Credentials

| Username | Password | Role |
|----------|----------|------|
| admin | admin123 | admin |
| user | user123 | user |

---

## 📝 Recent Changes

### July 23, 2026
- ✅ CSS UI redesign (glassmorphism, gradients, shadows)
- ✅ Grid Wireframe Builder integration
- ✅ 4 new nodes: Quality Gate, Transform, Delay, Loop
- ✅ 14 bug fixes
- ✅ Output format: proper newlines + clean summary
- ✅ Login required before use
- ✅ Chat view button for long messages
- ✅ Connection lines zoom sync
- ✅ Quality Gate maxLength 50000
- ✅ Open in new tab button
- ✅ ClearCanvas SVG recreation fix

### July 22, 2026
- ✅ CSS UI redesign
- ✅ 4 new nodes added
- ✅ 14 bugs fixed
- ✅ Deployed to phone server
