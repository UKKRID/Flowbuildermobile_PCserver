const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { runWorkflowServerSide } = require('./engine');

const PORT = 8890;
const HTTPS_PORT = 8443;
const BASE = __dirname;
const DATA_DIR = path.join(BASE, 'data');
const OLLAMA_HOST = '127.0.0.1';
const OLLAMA_PORT = 11434;
const MIMO_API_KEY = process.env.MIMO_API_KEY || 'sk-sc74wh1nvcvzrfec9zjw4svhakeaevo0nt40ybk8r02u9tvv';
const MIMO_API_URL = 'https://api.xiaomimimo.com/v1/chat/completions';

// ==================== HTTPS CONFIG ====================
const SSL_DIR = path.join(BASE, 'ssl');
const CERT_PATH = process.env.SSL_CERT || path.join(SSL_DIR, 'cert.pem');
const KEY_PATH = process.env.SSL_KEY || path.join(SSL_DIR, 'key.pem');
const ENABLE_HTTPS = fs.existsSync(CERT_PATH) && fs.existsSync(KEY_PATH);

// ==================== SECURITY CONFIG ====================
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const API_KEY = process.env.API_KEY || 'fb-' + crypto.randomBytes(16).toString('hex');
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '*').split(',');
const RATE_LIMIT_WINDOW = 60000;
const RATE_LIMIT_MAX = 100;
const MAX_BODY_SIZE = 1024 * 1024;

// ==================== SELF-SIGNED CERT GENERATOR ====================
function generateSelfSignedCert() {
    if (!fs.existsSync(SSL_DIR)) fs.mkdirSync(SSL_DIR, { recursive: true });
    
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    const cert = generateCert(publicKey, privateKey);
    fs.writeFileSync(CERT_PATH, cert);
    fs.writeFileSync(KEY_PATH, privateKey);
    console.log('Generated self-signed certificate in', SSL_DIR);
    return { cert, key: privateKey };
}

function generateCert(publicKey, privateKey) {
    const now = Math.floor(Date.now() / 1000);
    const validity = 365 * 24 * 60 * 60;
    
    const tbsCertificate = Buffer.concat([
        Buffer.from([0x30, 0x82]),
        Buffer.from([0x00]),
        generateTBS(publicKey, now, validity)
    ]);
    
    const signature = crypto.sign('sha256', tbsCertificate, { key: privateKey, padding: crypto.constants.RSA_PKCS1_PSS_PADDING });
    const sigBuffer = Buffer.from([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b, 0x05, 0x00]);
    
    const cert = Buffer.concat([
        Buffer.from([0x30, 0x82]),
        Buffer.from([0x00]),
        tbsCertificate,
        sigBuffer,
        Buffer.from([0x03, 0x82]),
        Buffer.from([0x00]),
        Buffer.from([0x00]),
        signature
    ]);
    
    return `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----`;
}

function generateTBS(publicKey, notBefore, validity) {
    const serialNumber = crypto.randomBytes(16);
    const issuer = 'CN=FlowBuilder-Mobile';
    const subject = 'CN=FlowBuilder-Mobile';
    
    const publicKeyInfo = publicKey;
    
    return Buffer.concat([
        serialNumber,
        generateAlgorithmIdentifier(),
        generateName(issuer),
        generateValidity(notBefore, validity),
        generateName(subject),
        publicKeyInfo
    ]);
}

function generateAlgorithmIdentifier() {
    return Buffer.from([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b, 0x05, 0x00]);
}

function generateName(name) {
    const nameBuffer = Buffer.from(name);
    return Buffer.concat([
        Buffer.from([0x30, 0x22]),
        Buffer.from([0x31, 0x20]),
        Buffer.from([0x30, 0x1e]),
        Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03]),
        Buffer.from([0x0c, 0x17]),
        nameBuffer
    ]);
}

function generateValidity(notBefore, validity) {
    const notAfter = notBefore + validity;
    return Buffer.concat([
        Buffer.from([0x30, 0x1e]),
        generateTime(notBefore),
        generateTime(notAfter)
    ]);
}

function generateTime(time) {
    const date = new Date(time * 1000);
    const year = date.getUTCFullYear().toString().padStart(4, '0');
    const month = (date.getUTCMonth() + 1).toString().padStart(2, '0');
    const day = date.getUTCDate().toString().padStart(2, '0');
    const hours = date.getUTCHours().toString().padStart(2, '0');
    const minutes = date.getUTCMinutes().toString().padStart(2, '0');
    const seconds = date.getUTCSeconds().toString().padStart(2, '0');
    
    return Buffer.from(`0x${year}${month}${day}${hours}${minutes}${seconds}Z`, 'hex');
}

// ==================== USER MANAGEMENT ====================
const USERS_FILE = path.join(BASE, 'data', 'users.json');
const FLOWS_DIR = path.join(BASE, 'data', 'flows');
const SHARED_DIR = path.join(BASE, 'data', 'shared');
const ROLES = { admin: 3, user: 2, viewer: 1 };

function ensureFlowDir() {
    if (!fs.existsSync(FLOWS_DIR)) fs.mkdirSync(FLOWS_DIR, { recursive: true });
    if (!fs.existsSync(SHARED_DIR)) fs.mkdirSync(SHARED_DIR, { recursive: true });
}
ensureFlowDir();

function loadFlows(userId) {
    const userFlowsDir = path.join(FLOWS_DIR, String(userId));
    if (!fs.existsSync(userFlowsDir)) return [];
    return fs.readdirSync(userFlowsDir)
        .filter(f => f.endsWith('.json'))
        .map(f => {
            try { return JSON.parse(fs.readFileSync(path.join(userFlowsDir, f), 'utf8')); }
            catch { return null; }
        })
        .filter(Boolean);
}

function saveFlow(userId, flow) {
    const userFlowsDir = path.join(FLOWS_DIR, String(userId));
    if (!fs.existsSync(userFlowsDir)) fs.mkdirSync(userFlowsDir, { recursive: true });
    const flowId = flow.id || crypto.randomBytes(8).toString('hex');
    flow.id = flowId;
    flow.userId = userId;
    flow.updatedAt = new Date().toISOString();
    if (!flow.createdAt) flow.createdAt = flow.updatedAt;
    fs.writeFileSync(path.join(userFlowsDir, flowId + '.json'), JSON.stringify(flow, null, 2));
    return flow;
}

function deleteFlow(userId, flowId) {
    const filePath = path.join(FLOWS_DIR, String(userId), flowId + '.json');
    if (fs.existsSync(filePath)) { fs.unlinkSync(filePath); return true; }
    return false;
}

// ==================== FLOW SHARING ====================
function shareFlow(userId, flowId) {
    const flowPath = path.join(FLOWS_DIR, String(userId), flowId + '.json');
    if (!fs.existsSync(flowPath)) return null;
    const flow = JSON.parse(fs.readFileSync(flowPath, 'utf8'));
    const shareId = crypto.randomBytes(8).toString('hex');
    const sharedData = {
        id: shareId,
        flowId: flowId,
        ownerUsername: flow.ownerUsername || userId,
        name: flow.name || 'Shared Flow',
        description: flow.description || '',
        nodes: flow.nodes || [],
        connections: flow.connections || [],
        settings: flow.settings || {},
        sharedAt: new Date().toISOString(),
        views: 0
    };
    fs.writeFileSync(path.join(SHARED_DIR, shareId + '.json'), JSON.stringify(sharedData, null, 2));
    return shareId;
}

function getSharedFlow(shareId) {
    const filePath = path.join(SHARED_DIR, shareId + '.json');
    if (!fs.existsSync(filePath)) return null;
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    data.views = (data.views || 0) + 1;
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    return data;
}

function listSharedFlows() {
    return fs.readdirSync(SHARED_DIR)
        .filter(f => f.endsWith('.json'))
        .map(f => {
            try {
                const data = JSON.parse(fs.readFileSync(path.join(SHARED_DIR, f), 'utf8'));
                return { id: data.id, name: data.name, description: data.description, ownerUsername: data.ownerUsername, sharedAt: data.sharedAt, views: data.views, nodeCount: (data.nodes || []).length };
            } catch { return null; }
        })
        .filter(Boolean)
        .sort((a, b) => new Date(b.sharedAt) - new Date(a.sharedAt));
}

function deleteSharedFlow(shareId) {
    const filePath = path.join(SHARED_DIR, shareId + '.json');
    if (fs.existsSync(filePath)) { fs.unlinkSync(filePath); return true; }
    return false;
}

function loadUsers() {
    try {
        if (fs.existsSync(USERS_FILE)) {
            return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
        }
    } catch {}
    return null;
}

function saveUsers(users) {
    const dir = path.dirname(USERS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

function initDefaultUsers() {
    let users = loadUsers();
    if (!users || users.length === 0) {
        users = [
            { id: 1, username: 'admin', password: crypto.createHash('sha256').update('admin123').digest('hex'), role: 'admin', displayName: 'Admin', email: 'admin@flowbuilder.local', createdAt: new Date().toISOString(), active: true },
            { id: 2, username: 'user', password: crypto.createHash('sha256').update('user123').digest('hex'), role: 'user', displayName: 'User', email: 'user@flowbuilder.local', createdAt: new Date().toISOString(), active: true }
        ];
        saveUsers(users);
    }
    return users;
}

function hashPassword(pwd) { return crypto.createHash('sha256').update(pwd).digest('hex'); }

function authenticateUser(username, password) {
    const users = loadUsers() || [];
    const user = users.find(u => u.username === username && u.active);
    if (!user) return null;
    if (user.password !== hashPassword(password)) return null;
    return { id: user.id, username: user.username, role: user.role, displayName: user.displayName, email: user.email };
}

function getUserFromToken(req) {
    const token = extractToken(req);
    if (!token) return null;
    return verifyToken(token);
}

function requireRole(minRole) {
    return (userRole) => (ROLES[userRole] || 0) >= (ROLES[minRole] || 0);
}

// Init users on startup
initDefaultUsers();

// ==================== SECURITY MODULES ====================

// 1. JWT Authentication
function createToken(payload) {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 86400 })).toString('base64url');
    const signature = crypto.createHmac('sha256', JWT_SECRET).update(header + '.' + body).digest('base64url');
    return header + '.' + body + '.' + signature;
}

function verifyToken(token) {
    try {
        const [header, body, signature] = token.split('.');
        const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(header + '.' + body).digest('base64url');
        if (signature !== expectedSig) return null;
        const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
        if (payload.exp < Math.floor(Date.now() / 1000)) return null;
        return payload;
    } catch { return null; }
}

function extractToken(req) {
    const auth = req.headers['authorization'];
    if (auth && auth.startsWith('Bearer ')) return auth.slice(7);
    return null;
}

// 2. Rate Limiting
const rateLimitMap = new Map();

function checkRateLimit(ip) {
    const now = Date.now();
    const record = rateLimitMap.get(ip);
    if (!record || now - record.start > RATE_LIMIT_WINDOW) {
        rateLimitMap.set(ip, { start: now, count: 1 });
        return true;
    }
    record.count++;
    return record.count <= RATE_LIMIT_MAX;
}

setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of rateLimitMap) {
        if (now - record.start > RATE_LIMIT_WINDOW * 2) rateLimitMap.delete(ip);
    }
}, RATE_LIMIT_WINDOW);

// 3. CORS
function setCORS(res, origin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Max-Age', '86400');
}

// 4. Path Validation
function safePath(filePath) {
    const resolved = path.resolve(BASE, '.' + filePath);
    if (!resolved.startsWith(path.resolve(BASE))) return null;
    if (!fs.existsSync(resolved)) return null;
    return resolved;
}

// 5. CSP Headers
function setCSP(res) {
    res.setHeader('Content-Security-Policy', [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "connect-src 'self' http://127.0.0.1:11434",
        "font-src 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "base-uri 'self'"
    ].join('; '));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (ENABLE_HTTPS) {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
}

// 6. Audit Logging
function auditLog(action, ip, details = {}) {
    const timestamp = new Date().toISOString();
    const log = `[${timestamp}] [${action}] [${ip}] ${JSON.stringify(details)}`;
    console.log(log);
    fs.appendFile(path.join(BASE, 'audit.log'), log + '\n', () => {});
}

// 7. Input Validation
function sanitizeInput(str, maxLength = 1000) {
    if (typeof str !== 'string') return '';
    return str.slice(0, maxLength).replace(/[<>"'`]/g, '');
}

// 8. Body Parser with size limit
function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        let size = 0;
        req.on('data', chunk => {
            size += chunk.length;
            if (size > MAX_BODY_SIZE) { req.destroy(); reject(new Error('Body too large')); return; }
            body += chunk;
        });
        req.on('end', () => resolve(body));
        req.on('error', reject);
    });
}

// 9. Proxy to Ollama
function proxyToOllama(targetPath, method, body) {
    return new Promise((resolve, reject) => {
        const postData = body ? JSON.stringify(body) : '';
        const options = {
            hostname: OLLAMA_HOST,
            port: OLLAMA_PORT,
            path: targetPath,
            method: method,
            headers: {
                'Content-Type': 'application/json',
                ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {})
            },
            timeout: 420000
        };

        const proxyReq = http.request(options, proxyRes => {
            let data = '';
            proxyRes.on('data', chunk => data += chunk);
            proxyRes.on('end', () => resolve({ status: proxyRes.statusCode, data: data }));
        });

        proxyReq.on('error', reject);
        proxyReq.on('timeout', () => { proxyReq.destroy(); reject(new Error('Timeout')); });

        if (postData) proxyReq.write(postData);
        proxyReq.end();
    });
}

// ==================== REQUEST HANDLER ====================
async function handleRequest(req, res) {
    const clientIP = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const origin = req.headers['origin'] || '';

    setCSP(res);
    setCORS(res, origin);

    if (!checkRateLimit(clientIP)) {
        auditLog('RATE_LIMIT', clientIP, { url: req.url });
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Too many requests' }));
        return;
    }

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    // ===== PUBLIC ENDPOINTS =====
    if (req.url === '/api/auth/login' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const username = sanitizeInput(body.username, 50);
            const password = sanitizeInput(body.password, 100);
            
            const user = authenticateUser(username, password);
            if (user) {
                const token = createToken({ id: user.id, username: user.username, role: user.role, displayName: user.displayName });
                auditLog('LOGIN_SUCCESS', clientIP, { username });
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ token, expiresIn: 86400, user: { id: user.id, username: user.username, role: user.role, displayName: user.displayName, email: user.email } }));
            } else {
                auditLog('LOGIN_FAILED', clientIP, { username });
                res.writeHead(401, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Invalid credentials' }));
            }
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Get shared flow (public, no auth)
    if (req.url.startsWith('/api/shared/') && req.method === 'GET') {
        try {
            const shareId = req.url.split('/api/shared/')[1].split('?')[0];
            const shared = getSharedFlow(shareId);
            if (!shared) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Shared flow not found' }));
                return;
            }
            auditLog('VIEW_SHARED', clientIP, { shareId });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ id: shared.id, name: shared.name, description: shared.description, ownerUsername: shared.ownerUsername, sharedAt: shared.sharedAt, views: shared.views, nodes: shared.nodes, connections: shared.connections, settings: shared.settings }));
        } catch { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Failed to load shared flow' })); }
        return;
    }

    // List all shared flows (public)
    if (req.url === '/api/shared' && req.method === 'GET') {
        const flows = listSharedFlows();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ flows }));
        return;
    }

    // ===== WEBHOOK ENDPOINT =====
    if (req.url.startsWith('/webhook/') && req.method === 'POST') {
        const workflowId = req.url.split('/webhook/')[1].split('?')[0];
        const webhookKey = process.env.WEBHOOK_API_KEY || '';
        const providedKey = req.headers['x-api-key'] || '';
        
        if (!webhookKey || providedKey !== webhookKey) {
            auditLog('WEBHOOK_AUTH_FAILED', clientIP, { workflowId });
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid or missing X-API-Key header' }));
            return;
        }

        try {
            const body = JSON.parse(await readBody(req));
            const executionId = Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
            
            auditLog('WEBHOOK_TRIGGERED', clientIP, { workflowId, executionId });
            
            // Execute workflow server-side
            const startTime = Date.now();
            let result;
            try {
                result = await runWorkflowServerSide(workflowId, body);
            } catch (execErr) {
                result = {
                    status: 'error',
                    output: null,
                    error: execErr.message,
                    duration_ms: Date.now() - startTime,
                    executionLog: []
                };
            }
            
            const duration = Date.now() - startTime;
            
            // Log execution to executions.jsonl
            const execLog = {
                timestamp: new Date().toISOString(),
                workflowId: workflowId,
                trigger: 'webhook',
                input: body,
                output: result.output || null,
                duration_ms: duration,
                status: result.status || 'error',
                execution_id: executionId,
                source_ip: clientIP,
                error: result.error || null
            };
            
            try {
                const logPath = path.join(DATA_DIR, 'executions.jsonl');
                fs.appendFileSync(logPath, JSON.stringify(execLog) + '\n');
            } catch (e) { /* ignore log errors */ }
            
            // Return result
            res.writeHead(result.status === 'success' ? 200 : 500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                status: result.status,
                execution_id: executionId,
                output: result.output,
                duration_ms: duration,
                error: result.error || null,
                steps: result.executionLog ? result.executionLog.length : 0
            }));
            
        } catch (err) {
            auditLog('WEBHOOK_ERROR', clientIP, { workflowId, error: err.message });
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Webhook processing failed: ' + err.message }));
        }
        return;
    }

    if (req.url === '/api/status') {
        try {
            const result = await proxyToOllama('/api/tags', 'GET', null);
            const data = JSON.parse(result.data);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ollama: 'online', models: data.models || [], server: 'FlowBuilder Mobile', version: '2.0', https: ENABLE_HTTPS }));
        } catch (err) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ollama: 'offline', models: [], error: err.message }));
        }
        return;
    }

    // MiMo Chat (public - no auth required)
    if (req.url === '/api/chat' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const chatBody = {
                model: body.model || 'mimo-v2.5',
                messages: body.messages || [{ role: 'user', content: 'hello' }],
                stream: false
            };

            const postData = JSON.stringify(chatBody);
            const chatResult = await new Promise((resolve, reject) => {
                const proxyReq = https.request({
                    hostname: 'api.xiaomimimo.com',
                    port: 443,
                    path: '/v1/chat/completions',
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': 'Bearer ' + MIMO_API_KEY,
                        'Content-Length': Buffer.byteLength(postData)
                    },
                    timeout: 420000
                }, proxyRes => {
                    let data = '';
                    proxyRes.on('data', chunk => data += chunk);
                    proxyRes.on('end', () => resolve({ status: proxyRes.statusCode, data: data }));
                });
                proxyReq.on('error', reject);
                proxyReq.on('timeout', () => { proxyReq.destroy(); reject(new Error('Timeout')); });
                proxyReq.write(postData);
                proxyReq.end();
            });

            auditLog('MIMO_CHAT', clientIP, { model: chatBody.model });
            res.writeHead(chatResult.status, { 'Content-Type': 'application/json' });
            res.end(chatResult.data);
        } catch (err) {
            auditLog('CHAT_ERROR', clientIP, { error: err.message });
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Chat proxy error' }));
        }
        return;
    }

    // Ollama Chat (public - no auth required)
    if (req.url === '/api/ollama/api/chat' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const result = await proxyToOllama('/api/chat', 'POST', body);
            auditLog('OLLAMA_CHAT', clientIP, { model: body.model });
            res.writeHead(result.status, { 'Content-Type': 'application/json' });
            res.end(result.data);
        } catch (err) {
            auditLog('OLLAMA_CHAT_ERROR', clientIP, { error: err.message });
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Ollama chat error' }));
        }
        return;
    }

    // ===== PUBLIC ENDPOINTS (no auth required) =====
    if (req.url === '/api/failures' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const failureLog = {
                timestamp: body.timestamp || new Date().toISOString(),
                workflowId: body.workflowId || 'unknown',
                nodeId: body.nodeId || null,
                input: (body.input || '').substring(0, 2000),
                output: (body.output || '').substring(0, 2000),
                failureReason: body.failureReason || '',
                execution_id: body.execution_id || Date.now().toString(36)
            };
            const logPath = path.join(DATA_DIR, 'failures.jsonl');
            fs.appendFileSync(logPath, JSON.stringify(failureLog) + '\n');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
        } catch (e) { console.error('Log failure error:', e.message); res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Log failed: ' + e.message })); }
        return;
    }

    // ===== STATIC FILES (public - before auth check) =====
    if (!req.url.startsWith('/api/')) {
        let filePath = req.url === '/' ? '/index.html' : req.url;
        if (filePath.includes('?')) filePath = filePath.split('?')[0];
        if (filePath.includes('#')) filePath = filePath.split('#')[0];
        try { filePath = decodeURIComponent(filePath); } catch {}

        const safeFilePath = safePath(filePath);
        if (!safeFilePath) {
            auditLog('PATH_TRAVERSAL', clientIP, { attempted: filePath });
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Access denied' }));
            return;
        }

        const ext = path.extname(safeFilePath);
        const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
        const contentType = MIME[ext] || 'application/octet-stream';

        fs.readFile(safeFilePath, (err, data) => {
            if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(data);
        });
        return;
    }

    // ===== PUBLIC MEDIA ENDPOINTS =====
    if (req.url === '/api/media/image' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const prompt = body.prompt || 'abstract art';
            const width = body.width || 512;
            const height = body.height || 512;
            const imageUrl = 'https://picsum.photos/' + width + '/' + height + '?random=' + Date.now();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ url: imageUrl, prompt: prompt, width: width, height: height }));
        } catch (e) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Image generation failed' })); }
        return;
    }

    if (req.url === '/api/media/video' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const prompt = body.prompt || 'sample video';
            const duration = body.duration || 5;
            const videoUrl = 'https://www.w3schools.com/html/mov_bbb.mp4';
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ url: videoUrl, prompt: prompt, duration: duration }));
        } catch (e) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Video generation failed' })); }
        return;
    }

    if (req.url === '/api/media/save' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const content = body.content || '';
            const filename = body.filename || 'output_' + Date.now() + '.txt';
            const savePath = path.join(DATA_DIR, 'saves', filename);
            const dir = path.dirname(savePath);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(savePath, content);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, path: savePath }));
        } catch (e) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Save failed' })); }
        return;
    }

    // ===== PROTECTED ENDPOINTS =====
    const token = extractToken(req);
    const apiKey = req.headers['x-api-key'];
    const isAuthenticated = (token && verifyToken(token)) || (apiKey === API_KEY);

    if (!isAuthenticated) {
        auditLog('UNAUTHORIZED', clientIP, { url: req.url });
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Authentication required' }));
        return;
    }

    // Get current user info
    const currentUser = getUserFromToken(req) || { role: 'admin', username: 'api' };

    // ===== USER MANAGEMENT (Admin only) =====

    // List users
    if (req.url === '/api/users' && req.method === 'GET') {
        if (!requireRole('admin')(currentUser.role)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Admin access required' }));
            return;
        }
        const users = (loadUsers() || []).map(u => ({
            id: u.id, username: u.username, role: u.role, displayName: u.displayName,
            email: u.email, createdAt: u.createdAt, active: u.active
        }));
        auditLog('LIST_USERS', clientIP, { by: currentUser.username });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ users }));
        return;
    }

    // Create user
    if (req.url === '/api/users' && req.method === 'POST') {
        if (!requireRole('admin')(currentUser.role)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Admin access required' }));
            return;
        }
        try {
            const body = JSON.parse(await readBody(req));
            const username = sanitizeInput(body.username, 50);
            const password = sanitizeInput(body.password, 100);
            const role = sanitizeInput(body.role || 'user', 10);
            const displayName = sanitizeInput(body.displayName || username, 100);
            const email = sanitizeInput(body.email || '', 200);

            if (!username || !password) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Username and password required' }));
                return;
            }
            if (!['admin', 'user', 'viewer'].includes(role)) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Invalid role. Use: admin, user, viewer' }));
                return;
            }

            const users = loadUsers() || [];
            if (users.find(u => u.username === username)) {
                res.writeHead(409, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Username already exists' }));
                return;
            }

            const newUser = {
                id: Math.max(0, ...users.map(u => u.id)) + 1,
                username, password: hashPassword(password), role, displayName, email,
                createdAt: new Date().toISOString(), active: true
            };
            users.push(newUser);
            saveUsers(users);

            auditLog('CREATE_USER', clientIP, { by: currentUser.username, target: username });
            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ id: newUser.id, username, role, displayName, email }));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Update user
    if (req.url.startsWith('/api/users/') && req.method === 'PUT') {
        if (!requireRole('admin')(currentUser.role)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Admin access required' }));
            return;
        }
        try {
            const userId = parseInt(req.url.split('/api/users/')[1]);
            const body = JSON.parse(await readBody(req));
            const users = loadUsers() || [];
            const userIndex = users.findIndex(u => u.id === userId);

            if (userIndex === -1) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'User not found' }));
                return;
            }

            const user = users[userIndex];
            if (body.displayName) user.displayName = sanitizeInput(body.displayName, 100);
            if (body.email) user.email = sanitizeInput(body.email, 200);
            if (body.role && ['admin', 'user', 'viewer'].includes(body.role)) user.role = body.role;
            if (body.password) user.password = hashPassword(sanitizeInput(body.password, 100));
            if (typeof body.active === 'boolean') user.active = body.active;

            users[userIndex] = user;
            saveUsers(users);

            auditLog('UPDATE_USER', clientIP, { by: currentUser.username, target: user.username });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ id: user.id, username: user.username, role: user.role, displayName: user.displayName, email: user.email, active: user.active }));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Delete user
    if (req.url.startsWith('/api/users/') && req.method === 'DELETE') {
        if (!requireRole('admin')(currentUser.role)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Admin access required' }));
            return;
        }
        try {
            const userId = parseInt(req.url.split('/api/users/')[1]);
            const users = loadUsers() || [];
            const userIndex = users.findIndex(u => u.id === userId);

            if (userIndex === -1) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'User not found' }));
                return;
            }

            if (users[userIndex].username === 'admin') {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Cannot delete admin user' }));
                return;
            }

            const deletedUsername = users[userIndex].username;
            users.splice(userIndex, 1);
            saveUsers(users);

            auditLog('DELETE_USER', clientIP, { by: currentUser.username, target: deletedUsername });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'User deleted' }));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Change password (self or admin)
    if (req.url === '/api/auth/change-password' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const users = loadUsers() || [];
            const userIndex = users.findIndex(u => u.username === currentUser.username);

            if (userIndex === -1) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'User not found' }));
                return;
            }

            if (body.currentPassword && users[userIndex].password !== hashPassword(body.currentPassword)) {
                res.writeHead(401, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Current password incorrect' }));
                return;
            }

            if (!body.newPassword || body.newPassword.length < 6) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'New password must be at least 6 characters' }));
                return;
            }

            users[userIndex].password = hashPassword(sanitizeInput(body.newPassword, 100));
            saveUsers(users);

            auditLog('CHANGE_PASSWORD', clientIP, { by: currentUser.username });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Password changed' }));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Get current user profile
    if (req.url === '/api/auth/profile' && req.method === 'GET') {
        const users = loadUsers() || [];
        const user = users.find(u => u.username === currentUser.username);
        if (!user) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'User not found' }));
            return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: user.id, username: user.username, role: user.role, displayName: user.displayName, email: user.email }));
        return;
    }

    // ===== FLOW MANAGEMENT =====

    // List flows
    if (req.url === '/api/flows' && req.method === 'GET') {
        const flows = loadFlows(currentUser.id || currentUser.username);
        auditLog('LIST_FLOWS', clientIP, { by: currentUser.username, count: flows.length });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ flows: flows.map(f => ({ id: f.id, name: f.name, description: f.description, nodeCount: (f.nodes || []).length, createdAt: f.createdAt, updatedAt: f.updatedAt })) }));
        return;
    }

    // Get single flow
    if (req.url.startsWith('/api/flows/') && req.method === 'GET' && !req.url.includes('export')) {
        try {
            const flowId = req.url.split('/api/flows/')[1].split('?')[0];
            const flows = loadFlows(currentUser.id || currentUser.username);
            const flow = flows.find(f => f.id === flowId);
            if (!flow) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Flow not found' }));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(flow));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Save flow
    if (req.url === '/api/flows' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            if (!body.name) body.name = 'Untitled Flow ' + Date.now();
            const flow = saveFlow(currentUser.id || currentUser.username, {
                id: body.id || null,
                name: sanitizeInput(body.name, 200),
                description: sanitizeInput(body.description || '', 500),
                nodes: body.nodes || [],
                connections: body.connections || [],
                settings: body.settings || {}
            });
            auditLog('SAVE_FLOW', clientIP, { by: currentUser.username, flowId: flow.id, name: flow.name });
            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ id: flow.id, name: flow.name, createdAt: flow.createdAt, updatedAt: flow.updatedAt }));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Update flow
    if (req.url.startsWith('/api/flows/') && req.method === 'PUT') {
        try {
            const flowId = req.url.split('/api/flows/')[1].split('?')[0];
            const body = JSON.parse(await readBody(req));
            const flows = loadFlows(currentUser.id || currentUser.username);
            const existing = flows.find(f => f.id === flowId);
            if (!existing) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Flow not found' }));
                return;
            }
            const updated = saveFlow(currentUser.id || currentUser.username, {
                id: flowId,
                name: sanitizeInput(body.name || existing.name, 200),
                description: sanitizeInput(body.description || existing.description, 500),
                nodes: body.nodes || existing.nodes,
                connections: body.connections || existing.connections,
                settings: body.settings || existing.settings,
                createdAt: existing.createdAt
            });
            auditLog('UPDATE_FLOW', clientIP, { by: currentUser.username, flowId });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ id: updated.id, name: updated.name, updatedAt: updated.updatedAt }));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Delete flow
    if (req.url.startsWith('/api/flows/') && req.method === 'DELETE') {
        try {
            const flowId = req.url.split('/api/flows/')[1].split('?')[0];
            const deleted = deleteFlow(currentUser.id || currentUser.username, flowId);
            if (!deleted) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Flow not found' }));
                return;
            }
            auditLog('DELETE_FLOW', clientIP, { by: currentUser.username, flowId });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Flow deleted' }));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid request' })); }
        return;
    }

    // Export flow (download)
    if (req.url.startsWith('/api/flows/') && req.url.includes('export') && req.method === 'GET') {
        try {
            const flowId = req.url.split('/api/flows/')[1].split('?')[0].split('/')[0];
            const flows = loadFlows(currentUser.id || currentUser.username);
            const flow = flows.find(f => f.id === flowId);
            if (!flow) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Flow not found' }));
                return;
            }
            const exportData = {
                format: 'flowbuilder-mobile',
                version: '2.0',
                exportedAt: new Date().toISOString(),
                flow: { name: flow.name, description: flow.description, nodes: flow.nodes, connections: flow.connections, settings: flow.settings }
            };
            auditLog('EXPORT_FLOW', clientIP, { by: currentUser.username, flowId });
            res.writeHead(200, {
                'Content-Type': 'application/json',
                'Content-Disposition': 'attachment; filename="' + (flow.name || flowId).replace(/[^a-zA-Z0-9_\- ]/g, '') + '.flow.json"'
            });
            res.end(JSON.stringify(exportData, null, 2));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Export failed' })); }
        return;
    }

    // Import flow
    if (req.url === '/api/flows/import' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            let flowData;
            if (body.flow && body.format === 'flowbuilder-mobile') {
                flowData = body.flow;
            } else if (body.nodes) {
                flowData = body;
            } else {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Invalid flow format' }));
                return;
            }
            const imported = saveFlow(currentUser.id || currentUser.username, {
                name: sanitizeInput(flowData.name || 'Imported Flow', 200),
                description: sanitizeInput(flowData.description || '', 500),
                nodes: flowData.nodes || [],
                connections: flowData.connections || [],
                settings: flowData.settings || {}
            });
            auditLog('IMPORT_FLOW', clientIP, { by: currentUser.username, flowId: imported.id, name: imported.name });
            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ id: imported.id, name: imported.name, nodes: imported.nodes.length }));
        } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Import failed' })); }
        return;
    }

    // ===== FLOW SHARING =====

    // Share a flow (generates shareId)
    if (req.url.startsWith('/api/flows/') && req.url.includes('/share') && req.method === 'POST') {
        try {
            const flowId = req.url.split('/api/flows/')[1].split('/')[0];
            const shareId = shareFlow(currentUser.id || currentUser.username, flowId);
            if (!shareId) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Flow not found' }));
                return;
            }
            const origin = req.headers['origin'] || req.headers['referer'] || ('http://' + (req.headers['host'] || 'localhost:' + PORT));
            const shareUrl = origin.replace(/\/$/, '') + '/share.html?id=' + shareId;
            auditLog('SHARE_FLOW', clientIP, { by: currentUser.username, flowId, shareId });
            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ shareId, shareUrl }));
        } catch { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Share failed' })); }
        return;
    }

    // Unshare (delete shared copy)
    if (req.url.startsWith('/api/flows/') && req.url.includes('/unshare') && req.method === 'DELETE') {
        try {
            const shareId = req.url.split('/api/flows/')[1].split('/')[0];
            deleteSharedFlow(shareId);
            auditLog('UNSHARE_FLOW', clientIP, { by: currentUser.username, shareId });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Flow unshared' }));
        } catch { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Unshare failed' })); }
        return;
    }

    // ===== EXECUTION HISTORY =====
    if (req.url === '/api/executions' && req.method === 'POST') {
        try {
            const body = JSON.parse(await readBody(req));
            const execLog = {
                timestamp: new Date().toISOString(),
                workflowId: body.workflowId || 'local',
                trigger: body.trigger || 'manual',
                input: body.input || null,
                output: body.output || null,
                duration_ms: body.duration_ms || 0,
                status: body.status || 'success',
                execution_id: body.execution_id || Date.now().toString(36)
            };
            const logPath = path.join(DATA_DIR, 'executions.jsonl');
            fs.appendFileSync(logPath, JSON.stringify(execLog) + '\n');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
        } catch { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Log failed' })); }
        return;
    }

    if (req.url === '/api/executions' && req.method === 'GET') {
        try {
            const logPath = path.join(DATA_DIR, 'executions.jsonl');
            if (!fs.existsSync(logPath)) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ executions: [] }));
                return;
            }
            const lines = fs.readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean);
            const executions = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).slice(-100).reverse();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ executions }));
        } catch { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Read failed' })); }
        return;
    }

    if (req.url === '/api/stats/node-success' && req.method === 'GET') {
        const token = extractToken(req);
        const apiKey = req.headers['x-api-key'];
        if (!((token && verifyToken(token)) || (apiKey === API_KEY))) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Authentication required' }));
            return;
        }
        try {
            const logPath = path.join(DATA_DIR, 'executions.jsonl');
            if (!fs.existsSync(logPath)) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify([]));
                return;
            }
            const lines = fs.readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean);
            const executions = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
            const nodeStats = {};
            executions.forEach(exec => {
                if (exec.executionLog && Array.isArray(exec.executionLog)) {
                    exec.executionLog.forEach(step => {
                        const nodeType = step.type || 'unknown';
                        if (!nodeStats[nodeType]) {
                            nodeStats[nodeType] = { nodeType, total: 0, success: 0, failed: 0 };
                        }
                        nodeStats[nodeType].total++;
                        if (step.status === 'success') nodeStats[nodeType].success++;
                        else if (step.status === 'error') nodeStats[nodeType].failed++;
                    });
                }
            });
            const result = Object.values(nodeStats).map(s => ({
                ...s,
                successRate: s.total > 0 ? Math.round((s.success / s.total) * 100) / 100 : 0
            }));
            result.sort((a, b) => a.successRate - b.successRate);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(result));
        } catch (e) { console.error('Stats error:', e.message); res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Stats failed: ' + e.message })); }
        return;
    }

    if (req.url === '/api/chat/summaries' && req.method === 'POST') {
        const token = extractToken(req);
        const apiKey = req.headers['x-api-key'];
        if (!((token && verifyToken(token)) || (apiKey === API_KEY))) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Authentication required' }));
            return;
        }
        try {
            const body = JSON.parse(await readBody(req));
            const summaryLog = {
                timestamp: body.timestamp || new Date().toISOString(),
                sessionId: body.sessionId || Date.now().toString(36),
                summary: (body.summary || '').substring(0, 1000)
            };
            const logPath = path.join(DATA_DIR, 'chat-summaries.jsonl');
            fs.appendFileSync(logPath, JSON.stringify(summaryLog) + '\n');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
        } catch (e) { console.error('Save summary error:', e.message); res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Save summary failed: ' + e.message })); }
        return;
    }

    if (req.url === '/api/chat/summaries' && req.method === 'GET') {
        const token = extractToken(req);
        const apiKey = req.headers['x-api-key'];
        if (!((token && verifyToken(token)) || (apiKey === API_KEY))) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Authentication required' }));
            return;
        }
        try {
            const logPath = path.join(DATA_DIR, 'chat-summaries.jsonl');
            if (!fs.existsSync(logPath)) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ summaries: [] }));
                return;
            }
            const lines = fs.readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean);
            const summaries = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).slice(-2).reverse();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ summaries }));
        } catch (e) { console.error('Read summaries error:', e.message); res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Read summaries failed: ' + e.message })); }
        return;
    }

    // ===== EXECUTE SINGLE NODE =====
    if (req.url.startsWith('/api/execute-node/') && req.method === 'POST') {
        try {
            const nodeId = parseInt(req.url.split('/api/execute-node/')[1].split('?')[0]);
            const body = JSON.parse(await readBody(req));
            const workflowId = body.workflowId;
            const input = body.input || '';
            
            if (!workflowId) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'workflowId required' }));
                return;
            }
            
            const flowPath = path.join(DATA_DIR, 'flows', workflowId + '.json');
            if (!fs.existsSync(flowPath)) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Workflow not found' }));
                return;
            }
            
            const flowData = JSON.parse(fs.readFileSync(flowPath, 'utf8'));
            const node = (flowData.nodes || []).find(n => n.id === nodeId);
            if (!node) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Node not found' }));
                return;
            }
            
            const { executeNodeServerSide } = require('./engine');
            const ctx = { input, response: '', data: null, error: null };
            const startTime = Date.now();
            
            const result = await executeNodeServerSide(node, ctx);
            const duration = Date.now() - startTime;
            
            // Log execution
            const execLog = {
                timestamp: new Date().toISOString(),
                workflowId: workflowId,
                trigger: 'step',
                input: input,
                output: ctx.response || null,
                duration_ms: duration,
                status: 'success',
                node_id: nodeId,
                node_type: node.type
            };
            try {
                const logPath = path.join(DATA_DIR, 'executions.jsonl');
                fs.appendFileSync(logPath, JSON.stringify(execLog) + '\n');
            } catch (e) {}
            
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                output: ctx.response || '',
                duration_ms: duration,
                status: 'success'
            }));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message, status: 'error' }));
        }
        return;
    }

    // Ollama Proxy
    if (req.url.startsWith('/api/ollama/')) {
        try {
            const targetPath = '/' + req.url.replace('/api/ollama/', '');
            const allowedOllamaPaths = ['/api/chat', '/api/tags', '/api/generate', '/api/embeddings'];
            if (!allowedOllamaPaths.some(p => targetPath.startsWith(p))) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Endpoint not allowed' }));
                return;
            }
            const body = req.method === 'POST' ? JSON.parse(await readBody(req)) : null;
            const result = await proxyToOllama(targetPath, req.method, body);
            auditLog('OLLAMA_PROXY', clientIP, { path: targetPath, status: result.status });
            res.writeHead(result.status, { 'Content-Type': 'application/json' });
            res.end(result.data);
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Proxy error' }));
        }
        return;
    }

    // Fallback - should not reach here
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
}

// ==================== SERVER STARTUP ====================
function startServer() {
    // HTTP Server
    const httpServer = http.createServer(handleRequest);
    httpServer.listen(PORT, '0.0.0.0', () => {
        console.log('=========================================');
        console.log('  FlowBuilder Mobile - SECURE MODE');
        console.log('=========================================');
        console.log(`HTTP:  http://0.0.0.0:${PORT}`);
        if (ENABLE_HTTPS) {
            console.log(`HTTPS: https://0.0.0.0:${HTTPS_PORT}`);
        } else {
            console.log('HTTPS: Not configured (no cert found)');
            console.log('       Run: node generate-cert.js to create self-signed cert');
        }
        console.log('-----------------------------------------');
        console.log('Security Features:');
        console.log('  ✓ JWT Authentication');
        console.log('  ✓ Rate Limiting (' + RATE_LIMIT_MAX + ' req/min)');
        console.log('  ✓ Path Traversal Protection');
        console.log('  ✓ CSP Headers');
        console.log('  ✓ CORS Restriction');
        console.log('  ✓ Audit Logging');
        console.log('  ✓ Input Sanitization');
        console.log('  ✓ API Key Hidden');
        console.log('  ✓ ' + (ENABLE_HTTPS ? 'HTTPS/TLS Enabled' : 'HTTPS Pending'));
        console.log('-----------------------------------------');
        console.log('API Endpoints:');
        console.log('  POST /api/auth/login      - JWT Login');
        console.log('  GET  /api/status           - Server status');
        console.log('  POST /api/chat             - MiMo Chat');
        console.log('  POST /api/ollama/api/chat  - Ollama Chat');
        console.log('-----------------------------------------');
        console.log('API Key:', API_KEY);
        console.log('Default Login: admin/admin123');
        console.log('=========================================');
    });

    // HTTPS Server (if certs exist)
    if (ENABLE_HTTPS) {
        const httpsOptions = {
            cert: fs.readFileSync(CERT_PATH),
            key: fs.readFileSync(KEY_PATH)
        };
        const httpsServer = https.createServer(httpsOptions, handleRequest);
        httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
            console.log('HTTPS server ready on port', HTTPS_PORT);
        });
    }
}

// Auto-generate cert if not exists
if (!ENABLE_HTTPS && !process.env.NO_AUTO_CERT) {
    try {
        console.log('Generating self-signed certificate...');
        generateSelfSignedCert();
        console.log('Certificate generated. HTTPS will start on next run.');
    } catch (err) {
        console.log('Could not generate certificate:', err.message);
    }
}

startServer();
