const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8889;
const BASE = __dirname;
const OLLAMA_HOST = '127.0.0.1';
const OLLAMA_PORT = 11434;

const MIME = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml'
};

// Proxy to Ollama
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
            timeout: 30000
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

// Read POST body
function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => resolve(body));
        req.on('error', reject);
    });
}

const server = http.createServer(async (req, res) => {
    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }
    
    // Proxy API requests to Ollama
    if (req.url.startsWith('/api/ollama/')) {
        try {
            const targetPath = '/' + req.url.replace('/api/ollama/', '');
            const body = req.method === 'POST' ? JSON.parse(await readBody(req)) : null;
            const result = await proxyToOllama(targetPath, req.method, body);
            res.writeHead(result.status, { 'Content-Type': 'application/json' });
            res.end(result.data);
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
        }
        return;
    }
    
    // Status endpoint
    if (req.url === '/api/status') {
        try {
            const result = await proxyToOllama('/api/tags', 'GET', null);
            const data = JSON.parse(result.data);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ 
                ollama: 'online', 
                models: data.models || [],
                mac_ip: require('os').networkInterfaces()['en0']?.find(i => i.family === 'IPv4')?.address || 'unknown'
            }));
        } catch (err) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ollama: 'offline', models: [], error: err.message }));
        }
        return;
    }
    
    // Static files
    let filePath = req.url === '/' ? '/index.html' : req.url;
    if (filePath.includes('?')) filePath = filePath.split('?')[0];
    filePath = path.join(BASE, filePath);
    
    const ext = path.extname(filePath);
    const contentType = MIME[ext] || 'application/octet-stream';
    
    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404);
            res.end('Not found');
            return;
        }
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(data);
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log('Flow Builder Mobile running on http://0.0.0.0:' + PORT);
    console.log('Ollama proxy: http://127.0.0.1:' + OLLAMA_PORT);
    console.log('API endpoints:');
    console.log('  GET  /api/status         - Server status + models');
    console.log('  POST /api/ollama/api/chat - Chat with Ollama');
    console.log('  GET  /api/ollama/api/tags - List Ollama models');
});
