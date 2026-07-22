#!/bin/bash
# FlowBuilder Update Script
# Run this on Termux to update both files and restart server

MACBOOK_IP="100.109.228.37"
FILE_SERVER_PORT="9999"

echo "🔄 Downloading updated files from MacBook..."
curl -o ~/flowbuilder/index.html "http://${MACBOOK_IP}:${FILE_SERVER_PORT}/index.html" && echo "  ✅ index.html updated" || echo "  ❌ Failed to download index.html"
curl -o ~/flowbuilder/server.js "http://${MACBOOK_IP}:${FILE_SERVER_PORT}/server.js" && echo "  ✅ server.js updated" || echo "  ❌ Failed to download server.js"

echo "🔄 Restarting server..."
kill -9 $(pgrep node) 2>/dev/null
sleep 1
cd ~/flowbuilder
nohup node server.js >> server.log 2>&1 &
sleep 2

if curl -s http://127.0.0.1:8890/api/status > /dev/null 2>&1; then
  echo "✅ Server restarted successfully!"
  curl -s http://127.0.0.1:8890/api/status | python3 -c "import sys,json; d=json.load(sys.stdin); print('  Status: Ollama', d.get('ollama','unknown'))" 2>/dev/null
else
  echo "❌ Server failed to start. Check server.log"
fi
