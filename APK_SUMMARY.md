# FlowBuilder Mobile - APK Summary

## 📱 App Overview

| รายการ | รายละเอียด |
|--------|-----------|
| **ชื่อ** | FlowBuilder Mobile |
| **เวอร์ชัน** | 2.0 |
| **แพลตฟอร์ม** | Android (API 33+) |
| **ขนาด APK** | ~3 MB |
| **สถาปัตยกรรม** | WebView + Node.js Server |
| **UI Framework** | Pure HTML/CSS/JavaScript |
| **Backend** | Node.js (runs on Termux) |

## 📦 โครงสร้างไฟล์

```
FlowBuilder-Mobile/
├── index.html              (3,455 lines) - Web app หลัก
├── server.js               (1,235 lines) - Backend server
├── share.html              - Shared flow viewer
├── sw.js                   - Service worker (PWA)
├── manifest.json           - PWA manifest
├── deploy.sh               - Deploy script
├── android/
│   └── app/src/main/
│       ├── java/.../MainActivity.java (87 lines)
│       ├── AndroidManifest.xml
│       └── assets/index.html (bundled fallback)
└── data/                   - Server data (users, flows, shared)
```

## 🎯 Features

### Authentication & Security
| Feature | รายละเอียด |
|---------|-----------|
| JWT Authentication | Login ด้วย username/password ได้ token |
| Role-based Access | admin, user, viewer |
| Password Hashing | SHA-256 |
| Rate Limiting | 100 requests/minute/IP |
| CSP Headers | Content Security Policy |
| CORS | Configurable origins |
| Audit Logging | บันทึกทุก action |
| Path Traversal Protection | ป้องกัน directory traversal |

### Flow Builder (Canvas)
| Feature | รายละเอียด |
|---------|-----------|
| Node Types | 19 ประเภท (Start, Agent, LocalAI, Prompt, Search, Process, Decision, Data, HTTP API, ImageGen, VideoGen, TTS, Metrics, Output, End, Error, Retry, QualityGate, Transform, Delay, Loop) |
| Drag & Drop | ลากโหนดบน canvas |
| Connections | เชื่อมโหนดด้วย port in/out |
| Templates | 15+ flow templates สำเร็จรูป |
| Flow Execution | รัน flow ได้จริง พร้อม retry logic |
| Quality Gate | เช็ค output ก่อนส่งงาน |
| Save/Load | บันทึก/โหลด flow บน server |
| Export/Import | ส่งออก/นำเข้า JSON |
| Share | แชร์ flow ผ่าน link |

### Wireframe Builder
| Feature | รายละเอียด |
|---------|-----------|
| Grid System | 12x10 default, ปรับได้ 2-24 columns, 2-30 rows |
| Block Types | 12 ประเภท (Header, Navbar, Hero, Sidebar, Content, Card, Image, Form, Button, Text, Footer, Custom) |
| Drag to Create | ลากบนกริดสร้าง block |
| Generate Prompt | สร้าง AI prompt จาก wireframe |
| Send to Flow | ส่ง prompt เข้า Start node |

### Chat
| Feature | รายละเอียด |
|---------|-----------|
| MiMo Cloud | เชื่อมต่อ MiMo API ผ่าน server proxy |
| Ollama Local | เชื่อมต่อ Ollama บน local machine |
| AI Profiles | บันทึก/สลับ provider หลายตัว |
| Providers | MiMo, OpenAI, Claude, Gemini, OpenRouter, Custom |
| Chat History | เก็บ 20 messages |
| View Full | กดดูข้อความยาวแบบเต็ม |

### User Management (Admin)
| Feature | รายละเอียด |
|---------|-----------|
| User CRUD | เพิ่ม/แก้ไข/ลบ user |
| Role Management | admin, user, viewer |
| Password Change | เปลี่ยนรหัสผ่าน |

### UI/UX
| Feature | รายละเอียด |
|---------|-----------|
| Dark/Light Theme | สลับธีมได้ |
| Material Design 3 | Bottom navigation |
| Glassmorphism | Backdrop blur effects |
| Gradient Colors | Modern gradient theme |
| Touch Friendly | 48px min touch targets |
| Responsive | ปรับขนาดตามหน้าจอ |
| Safe Areas | รองรับ Android notch/cutout |

## 🔧 Technical Details

### Server (server.js)
| Component | รายละเอียด |
|-----------|-----------|
| Runtime | Node.js |
| Port | 8890 (HTTP), 8443 (HTTPS) |
| Auth | JWT (HS256) |
| API Endpoints | 15+ endpoints |
| File Storage | JSON files |
| MiMo Proxy | 代理 MiMo API requests |
| Ollama Proxy | 代理 Ollama requests |

### Android App (MainActivity.java)
| Component | รายละเอียด |
|-----------|-----------|
| WebView | โหลด URL จาก server |
| JavaScript | เปิดใช้งาน |
| DOM Storage | เปิดใช้งาน |
| Mixed Content | อนุญาต HTTP on HTTPS |
| Fullscreen | Immersive mode |
| Safe Areas | รองรับ notch/cutout |

### API Endpoints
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

## 📊 Code Statistics

| Metric | ค่า |
|--------|-----|
| ไฟล์ทั้งหมด | 25 files |
| โค้ดทั้งหมด | ~4,800 lines |
| Commits | 53 commits |
| ขนาด APK | ~3 MB |
| ขนาด index.html | 209 KB |
| ขนาด server.js | 53 KB |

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
adb push ~/FlowBuilder-Mobile/index.html /sdcard/flowbuilder-index.html
adb push ~/FlowBuilder-Mobile/server.js /sdcard/flowbuilder-server.js
adb install -r ~/Desktop/FlowBuilderMobile.apk
```

### Phone Server (Termux)
```bash
cd ~/flowbuilder
cp /sdcard/flowbuilder-index.html index.html
cp /sdcard/flowbuilder-server.js server.js
kill -9 $(pgrep node) 2>/dev/null
node server.js &
```

## 🔗 Links

- **GitHub:** https://github.com/UKKRID/FlowBuilder-Mobile
- **Live Demo:** http://100.66.197.93:8890
- **Phone Server:** 100.66.197.93:8890 (OnePlus 7T Pro via Tailscale)

## 📋 Login Credentials

| Username | Password | Role |
|----------|----------|------|
| admin | admin123 | admin |
| user | user123 | user |
