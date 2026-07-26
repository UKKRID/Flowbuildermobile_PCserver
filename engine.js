// engine.js - Server-side execution engine for FlowBuilder-Mobile
// Port of client-side processNode/executeNode from index.html

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const MAX_EXECUTION_LIMIT = 50;
const MAX_NODE_EXECUTIONS = 3;

// ==================== SAFE EXPRESSION EVALUATOR ====================
function safeEval(expr, input) {
  try {
    const fn = new Function('input', 'with(input){return (' + expr + ')}');
    const result = fn(input);
    return { ok: true, value: !!result };
  } catch (e) {
    try {
      const fn2 = new Function('input', 'return (' + expr + ')');
      const result2 = fn2(input);
      return { ok: true, value: !!result2 };
    } catch (e2) {
      return { ok: false, error: e2.message };
    }
  }
}

// ==================== FEW-SHOT MEMORY ====================
function findSimilarExecutions(input, limit = 3) {
  try {
    const logPath = path.join(DATA_DIR, 'executions.jsonl');
    if (!fs.existsSync(logPath)) return [];
    const lines = fs.readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean);
    const executions = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(e => e && e.status === 'success' && e.input && e.output);
    if (executions.length === 0) return [];
    const inputLower = (input || '').toLowerCase();
    const inputWords = inputLower.split(/\s+/).filter(w => w.length > 2);
    const scored = executions.map(exec => {
      const execInput = (typeof exec.input === 'string' ? exec.input : JSON.stringify(exec.input || '')).toLowerCase();
      const execWords = execInput.split(/\s+/).filter(w => w.length > 2);
      let matches = 0;
      for (const w of inputWords) {
        if (execWords.includes(w) || execInput.indexOf(w) >= 0) matches++;
      }
      for (const w of execWords) {
        if (inputWords.includes(w) || inputLower.indexOf(w) >= 0) matches++;
      }
      const output = (typeof exec.output === 'string' ? exec.output : JSON.stringify(exec.output || '')).substring(0, 500);
      return { input: execInput.substring(0, 500), output, score: matches, timestamp: exec.timestamp };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).filter(e => e.score > 0);
  } catch (e) {
    return [];
  }
}

// ==================== HTTP FETCH WITH RETRY ====================
async function fetchWithRetry(url, options, retries = 3) {
  const retryDelay = 1000;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 420000);
      const resp = await fetch(url, {
        method: options.method || 'GET',
        headers: options.headers || {},
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal
      });
      clearTimeout(timeout);
      const data = await resp.json();
      return { ok: resp.ok, status: resp.status, data };
    } catch (err) {
      if (attempt >= retries) throw err;
      const delay = retryDelay * Math.pow(2, attempt);
      await new Promise(r => setTimeout(r, delay));
    }
  }
}

// ==================== NODE EXECUTION ====================
async function executeNodeServerSide(node, ctx) {
  const c = node.config || {};
  const OLLAMA_HOST = process.env.OLLAMA_HOST || '127.0.0.1';
  const OLLAMA_PORT = process.env.OLLAMA_PORT || 11434;
  const MIMO_API_KEY = process.env.MIMO_API_KEY || '';
  const MIMO_API_URL = process.env.MIMO_API_URL || 'https://api.xiaomimimo.com/v1/chat/completions';
  const serverUrl = process.env.SERVER_URL || `http://127.0.0.1:${process.env.PORT || 8890}`;

  switch (node.type) {
    // ===== PURE/LOCAL NODES =====
    case 'start':
      ctx.input = c.command || ctx.input || '';
      return { value: ctx.input };

    case 'prompt':
      const tpl = c.template || '{{input}}';
      const result = tpl.replace(/\{\{input\}\}/g, ctx.input || '').replace(/\{\{command\}\}/g, ctx.input || '');
      ctx.response = result;
      ctx.input = result;
      return { value: result };

    case 'process':
      let procInput = ctx.input || '';
      let procOutput = '';
      switch (c.operation) {
        case 'uppercase': procOutput = procInput.toUpperCase(); break;
        case 'lowercase': procOutput = procInput.toLowerCase(); break;
        case 'trim': procOutput = procInput.trim(); break;
        case 'reverse': procOutput = procInput.split('').reverse().join(''); break;
        case 'count': procOutput = String(procInput.length); break;
        case 'json':
          try { procOutput = JSON.stringify(JSON.parse(procInput), null, 2); } catch (e) { procOutput = procInput; }
          break;
        case 'regex':
          try { procOutput = procInput.replace(new RegExp(c.pattern, 'g'), c.replaceWith || ''); } catch (e) { procOutput = procInput; }
          break;
        case 'extract':
          try { const m = procInput.match(new RegExp(c.pattern)); procOutput = m ? m[0] : ''; } catch (e) { procOutput = procInput; }
          break;
        case 'base64encode':
          procOutput = Buffer.from(procInput, 'utf-8').toString('base64');
          break;
        case 'base64decode':
          procOutput = Buffer.from(procInput, 'base64').toString('utf-8');
          break;
        default: procOutput = procInput;
      }
      ctx.response = procOutput;
      ctx.input = procOutput;
      return { value: procOutput };

    case 'decision':
      const decField = ctx[c.field] || ctx.response || ctx.input || '';
      const decVal = c.value;
      let decResult = false;
      switch (c.operator) {
        case 'contains': decResult = decField.indexOf(decVal) >= 0; break;
        case 'equals': decResult = decField === decVal; break;
        case '>': decResult = Number(decField) > Number(decVal); break;
        case '<': decResult = Number(decField) < Number(decVal); break;
        case '>=': decResult = Number(decField) >= Number(decVal); break;
        case '<=': decResult = Number(decField) <= Number(decVal); break;
        case 'regex': try { decResult = new RegExp(decVal).test(decField); } catch (e) { decResult = false; } break;
        case 'isEmpty': decResult = !decField || decField.trim() === ''; break;
        case 'isJSON': try { JSON.parse(decField); decResult = true; } catch (e) { decResult = false; } break;
        default: decResult = !!decField;
      }
      return { branch: decResult };

    case 'imagegen': {
      const imgPrompt = c.prompt || ctx.input || 'abstract art';
      const imgUrl = 'https://picsum.photos/' + (c.width || 512) + '/' + (c.height || 512) + '?random=' + Date.now();
      ctx.response = '[IMG]' + imgUrl + '[/IMG]';
      ctx.input = ctx.response;
      return { value: ctx.response };
    }
    case 'videogen': {
      const vidPrompt = c.prompt || ctx.input || 'sample video';
      const vidUrl = 'https://www.w3schools.com/html/mov_bbb.mp4';
      ctx.response = '[VID]' + vidUrl + '[/VID]';
      ctx.input = ctx.response;
      return { value: ctx.response };
    }
    case 'tts': ctx.response = '[TTS: ' + (c.text || ctx.input) + ']'; return { value: ctx.response };
    case 'metrics': ctx.response = '[Metrics: ' + (c.model || 'default') + ']'; return { value: ctx.response };

    case 'output':
      const outVal = ctx.response || ctx.input || 'No output';
      ctx.response = outVal;
      return { value: outVal };

    case 'end':
      return { value: ctx.response };

    case 'error':
      if (c.action === 'fallback') {
        ctx.response = c.fallbackValue || '';
        ctx.input = ctx.response;
      }
      return { value: ctx.response };

    case 'verify':
      const verInput = ctx.input || '';
      const verOutput = ctx.response || ctx.input || '';
      const hasHTML = verOutput.indexOf('<html') >= 0 || verOutput.indexOf('<div') >= 0;
      const hasPython = verOutput.indexOf('def ') >= 0 || verOutput.indexOf('import ') >= 0;
      const hasJS = verOutput.indexOf('function ') >= 0 || verOutput.indexOf('const ') >= 0;
      const requestedHTML = verInput.indexOf('html') >= 0 || verInput.indexOf('css') >= 0;
      const requestedPython = verInput.indexOf('python') >= 0;
      const requestedJS = verInput.indexOf('javascript') >= 0 || verInput.indexOf('js') >= 0;
      if (requestedHTML && hasHTML) ctx.response = '✅ PASS: Output is HTML/CSS';
      else if (requestedPython && hasPython) ctx.response = '✅ PASS: Output is Python';
      else if (requestedJS && hasJS) ctx.response = '✅ PASS: Output is JavaScript';
      else ctx.response = '⚠️ Cannot verify format';
      return { value: ctx.response };

    case 'retry':
      await new Promise(r => setTimeout(r, c.retryDelay || 1000));
      return { value: ctx.response };

    case 'webhook':
      ctx.response = '[Webhook: ' + c.path + ']';
      return { value: ctx.response };

    case 'qualitygate':
      const qgInput = ctx.response || ctx.input || '';
      const qgErrors = [];
      if (c.checkNotEmpty && qgInput.trim().length === 0) qgErrors.push('Output is empty');
      if (c.minLength && qgInput.length < c.minLength) qgErrors.push('Too short');
      if (c.maxLength && qgInput.length > c.maxLength) qgErrors.push('Too long');
      if (c.checkFormat === 'json') { try { JSON.parse(qgInput); } catch (e) { qgErrors.push('Not valid JSON'); } }
      if (c.checkFormat === 'html' && qgInput.indexOf('<') === -1) qgErrors.push('Not HTML');
      if (c.checkFormat === 'code' && qgInput.indexOf('```') === -1) qgErrors.push('Not code');
      if (qgErrors.length > 0) {
        const qgReason = qgErrors.join(', ');
        ctx.response = '❌ QUALITY GATE FAILED: ' + qgReason;
        ctx._lastQualityGateError = qgReason;
        try {
          const failureLog = {
            timestamp: new Date().toISOString(),
            workflowId: ctx.workflowId || 'unknown',
            nodeId: node.id,
            input: (ctx.input || '').substring(0, 2000),
            output: (qgInput || '').substring(0, 2000),
            failureReason: qgReason,
            execution_id: ctx.executionId || Date.now().toString(36)
          };
          const failurePath = path.join(DATA_DIR, 'failures.jsonl');
          fs.appendFileSync(failurePath, JSON.stringify(failureLog) + '\n');
        } catch (e) { /* ignore log errors */ }
        throw new Error('QUALITY_GATE_FAILED: ' + qgReason);
      }
      ctx.response = '✅ QUALITY GATE PASSED: ' + qgInput.length + ' chars';
      return { value: ctx.response, passed: true };

    case 'transform':
      let tInput = ctx.input || '';
      let tOutput = '';
      switch (c.operation) {
        case 'trim': tOutput = tInput.trim(); break;
        case 'uppercase': tOutput = tInput.toUpperCase(); break;
        case 'lowercase': tOutput = tInput.toLowerCase(); break;
        case 'reverse': tOutput = tInput.split('').reverse().join(''); break;
        case 'extract':
          try { const m = tInput.match(new RegExp(c.pattern || '.*')); tOutput = m ? m[0] : ''; } catch (e) { tOutput = ''; }
          break;
        case 'replace':
          try { tOutput = tInput.replace(new RegExp(c.pattern || '', 'g'), c.replaceWith || ''); } catch (e) { tOutput = tInput; }
          break;
        case 'prefix': tOutput = (c.replaceWith || '') + tInput; break;
        case 'suffix': tOutput = tInput + (c.replaceWith || ''); break;
        case 'count': tOutput = String(tInput.length); break;
        case 'split': tOutput = tInput.split(c.pattern || '\n').join('\\n'); break;
        default: tOutput = tInput;
      }
      ctx.response = tOutput;
      ctx.input = tOutput;
      return { value: tOutput };

    case 'delay':
      const delayMs = parseInt(c.ms) || 1000;
      await new Promise(r => setTimeout(r, delayMs));
      return { value: ctx.response };

    case 'loop':
      const maxIter = parseInt(c.maxIterations) || 3;
      ctx._loopCount = (ctx._loopCount || 0) + 1;
      if (ctx._loopCount > maxIter) return { value: ctx.response };
      return { value: ctx.response, shouldLoop: ctx._loopCount < maxIter };

    case 'if':
      const ifResult = safeEval(c.condition || 'false', ctx);
      if (!ifResult.ok) return { branch: false };
      return { branch: ifResult.value };

    case 'switch':
      const switchCases = c.cases || [];
      let matchedIdx = -1;
      for (let si = 0; si < switchCases.length; si++) {
        const sc = switchCases[si];
        const scResult = safeEval(sc.condition || 'false', ctx);
        if (scResult.ok && scResult.value) { matchedIdx = si; break; }
      }
      if (matchedIdx === -1) return { switchBranch: switchCases.length };
      return { switchBranch: matchedIdx };

    // ===== DATA NODE (file-based server-side) =====
    case 'data':
      const dataFile = path.join(DATA_DIR, 'node_data_' + node.id + '.json');
      if (c.mode === 'store-save') {
        try { fs.writeFileSync(dataFile, JSON.stringify(c.content || ctx.input)); } catch (e) {}
        ctx.response = c.content || ctx.input;
      } else if (c.mode === 'store-load') {
        try { ctx.response = fs.existsSync(dataFile) ? JSON.parse(fs.readFileSync(dataFile, 'utf8')) : ''; } catch (e) { ctx.response = ''; }
        ctx.input = ctx.response;
      } else {
        ctx.response = c.content || '';
        ctx.input = ctx.response;
      }
      return { value: ctx.response };

    // ===== EXTERNAL API NODES =====
    case 'localai': {
      const body = {
        model: c.model || 'gemma4:e4b',
        messages: [
          { role: 'system', content: c.systemPrompt || 'You are a helpful assistant.' },
          { role: 'user', content: ctx.input || '' }
        ],
        stream: false
      };
      const ollamaUrl = `http://${OLLAMA_HOST}:${OLLAMA_PORT}/api/chat`;
      const resp = await fetchWithRetry(ollamaUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, c.maxRetries || 3);
      ctx.response = (resp.data && resp.data.message && resp.data.message.content) || JSON.stringify(resp.data);
      ctx.input = ctx.response;
      return { value: ctx.response };
    }

    case 'agent': {
      let agentUrl = '';
      const isMimoAgent = c.provider === 'mimo' || (c.url && c.url.indexOf('xiaomimimo') >= 0);
      if (isMimoAgent) agentUrl = serverUrl + '/api/chat';
      else if (c.url) agentUrl = c.url;
      else if (c.provider === 'openrouter') agentUrl = 'https://openrouter.ai/api/v1/chat/completions';
      else if (c.provider === 'gemini') agentUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent';
      else if (c.provider === 'claude') agentUrl = 'https://api.anthropic.com/v1/messages';
      else if (c.provider === 'openai') agentUrl = 'https://api.openai.com/v1/chat/completions';
      else agentUrl = serverUrl + '/api/ollama/api/chat';

      let bodyStr = c.body || '{"model":"mimo-v2.5","messages":[{"role":"user","content":"{{input}}"}]}';
      bodyStr = bodyStr.replace(/\{\{input\}\}/g, ctx.input || '').replace(/\{\{command\}\}/g, ctx.input || '');
      let agentBody = {};
      try { agentBody = JSON.parse(bodyStr); } catch (e) {}
      if (!agentBody.model) agentBody.model = c.model || 'mimo-v2.5';
      if (!agentBody.messages) agentBody.messages = [{ role: 'user', content: ctx.input || '' }];
      if (c.systemPrompt) agentBody.messages.unshift({ role: 'system', content: c.systemPrompt });
      if (c.useFewShot === 'true' || c.useFewShot === true) {
        const similar = findSimilarExecutions(ctx.input || '', 3);
        if (similar.length > 0) {
          let fewShotPrefix = 'Here are examples of similar tasks that succeeded before:\n';
          similar.forEach((ex, i) => {
            fewShotPrefix += 'Example ' + (i + 1) + ': Input: "' + ex.input + '" → Output: "' + ex.output + '"\n';
          });
          fewShotPrefix += '\nNow complete this task: ';
          const userMsgIdx = agentBody.messages.findIndex(m => m.role === 'user');
          if (userMsgIdx >= 0) {
            agentBody.messages[userMsgIdx].content = fewShotPrefix + agentBody.messages[userMsgIdx].content;
          } else {
            agentBody.messages.push({ role: 'user', content: fewShotPrefix + (ctx.input || '') });
          }
        }
      }
      if (ctx._lastQualityGateError) {
        const originalInput = ctx.input || '';
        const retryPrefix = 'Your previous attempt did not pass quality check. Reason: ' + ctx._lastQualityGateError + '\nPlease fix this and try again.\n\nOriginal task: ';
        const userMsgIdx = agentBody.messages.findIndex(m => m.role === 'user');
        if (userMsgIdx >= 0) {
          agentBody.messages[userMsgIdx].content = retryPrefix + originalInput;
        } else {
          agentBody.messages.push({ role: 'user', content: retryPrefix + originalInput });
        }
        delete ctx._lastQualityGateError;
      }
      agentBody.stream = false;

      const agentHeaders = { 'Content-Type': 'application/json' };
      if (isMimoAgent && MIMO_API_KEY) {
        agentHeaders['Authorization'] = 'Bearer ' + MIMO_API_KEY;
      } else if (c.apiKey) {
        agentHeaders['Authorization'] = 'Bearer ' + c.apiKey;
      }
      try { Object.assign(agentHeaders, JSON.parse(c.headers || '{}')); } catch (e) {}

      const resp = await fetchWithRetry(agentUrl, { method: 'POST', headers: agentHeaders, body: agentBody }, c.maxRetries || 3);
      let respText = '';
      if (resp.data && resp.data.message && resp.data.message.content) respText = resp.data.message.content;
      else if (resp.data && resp.data.choices && resp.data.choices[0]) respText = resp.data.choices[0].message ? resp.data.choices[0].message.content : resp.data.choices[0].text;
      else respText = JSON.stringify(resp.data);
      if (c.responsePath) {
        const parts = c.responsePath.split('.');
        let val = resp.data;
        parts.forEach(p => { if (val) val = val[p]; });
        if (val !== undefined) respText = typeof val === 'string' ? val : JSON.stringify(val);
      }
      ctx.response = respText;
      ctx.input = respText;
      return { value: respText };
    }

    case 'search': {
      if (c.source === 'wikipedia') {
        const q = encodeURIComponent(ctx.input || '');
        try {
          const resp = await fetchWithRetry('https://en.wikipedia.org/api/rest_v1/page/summary/' + q, { method: 'GET' }, 2);
          ctx.response = (resp.data && resp.data.extract) || 'No results';
        } catch (e) {
          ctx.response = 'Search failed';
        }
      } else {
        ctx.response = '[Search results for: ' + (ctx.input || '') + ']';
      }
      ctx.input = ctx.response;
      return { value: ctx.response };
    }

    case 'database': {
      const dbHeaders = { 'Content-Type': 'application/json' };
      try { Object.assign(dbHeaders, JSON.parse(c.headers || '{}')); } catch (e) {}
      let dbBody = {};
      try { dbBody = JSON.parse(c.body || '{}'); } catch (e) {}
      if (!dbBody.data && ctx.input) dbBody.data = ctx.input;
      if (c.url) {
        const resp = await fetchWithRetry(c.url, {
          method: c.method || 'GET',
          headers: dbHeaders,
          body: c.method !== 'GET' ? dbBody : undefined
        }, c.maxRetries || 3);
        ctx.response = JSON.stringify(resp.data);
      } else {
        ctx.response = '[No URL configured]';
      }
      ctx.input = ctx.response;
      return { value: ctx.response };
    }

    default:
      return { value: '' };
  }
}

// ==================== GRAPH WALKER ====================
function getOutgoing(conns, nodeId) {
  return conns.filter(c => c.from === nodeId).map(c => c.to);
}

async function runWorkflowServerSide(workflowId, initialInput) {
  const startTime = Date.now();
  const executionLog = [];
  const nodeExecCount = {};
  const executionPath = [];

  // Load workflow
  const flowPath = path.join(DATA_DIR, 'flows', workflowId + '.json');
  if (!fs.existsSync(flowPath)) {
    throw new Error('Workflow not found: ' + workflowId);
  }
  const flowData = JSON.parse(fs.readFileSync(flowPath, 'utf8'));
  const nodes = flowData.nodes || [];
  const conns = flowData.connections || [];

  // Find start node
  const startNode = nodes.find(n => n.type === 'start');
  if (!startNode) throw new Error('No start node found');

  // Initialize context
  const executionId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ctx = {
    input: (startNode.config && startNode.config.command) || initialInput || '',
    response: '',
    data: null,
    error: null,
    _loopCount: 0,
    workflowId: workflowId,
    executionId: executionId
  };

  // Recursive node executor
  async function executeNode(nid, retryCount = 0) {
    if (executionPath.length >= MAX_EXECUTION_LIMIT) {
      throw new Error('Execution limit reached');
    }
    const n = nodes.find(x => x.id === nid);
    if (!n) return;

    // Cycle detection
    if (executionPath.includes(nid) && n.type !== 'start') {
      executionLog.push({ nodeId: nid, type: n.type, title: n.title, status: 'skipped', reason: 'cycle' });
      return;
    }

    // Per-node execution limit
    nodeExecCount[nid] = (nodeExecCount[nid] || 0) + 1;
    if (nodeExecCount[nid] > MAX_NODE_EXECUTIONS) {
      executionLog.push({ nodeId: nid, type: n.type, title: n.title, status: 'skipped', reason: 'max executions' });
      return;
    }

    executionPath.push(nid);
    const nodeStart = Date.now();

    try {
      const result = await executeNodeServerSide(n, ctx);
      const duration = Date.now() - nodeStart;
      executionPath.splice(executionPath.indexOf(nid), 1);

      executionLog.push({
        nodeId: nid,
        type: n.type,
        title: n.title,
        status: 'success',
        duration_ms: duration,
        output: (ctx.response || '').substring(0, 200)
      });

      // Route to next nodes
      const outIds = getOutgoing(conns, nid);

      if (n.type === 'decision' || n.type === 'if') {
        const trueIds = outIds.slice(0, 1);
        const falseIds = outIds.slice(1);
        const nextIds = result.branch ? trueIds : falseIds;
        for (const nextId of nextIds) {
          await executeNode(nextId);
        }
      } else if (n.type === 'switch') {
        const sb = result.switchBranch || 0;
        let nextIds = outIds.slice(sb, sb + 1);
        if (nextIds.length === 0) nextIds = outIds.slice(-1);
        for (const nextId of nextIds) {
          await executeNode(nextId);
        }
      } else if (n.type === 'loop') {
        if (result.shouldLoop) {
          // Re-execute this node
          await executeNode(nid);
        } else {
          for (const nextId of outIds) {
            await executeNode(nextId);
          }
        }
      } else if (n.type === 'end') {
        // Do nothing, flow ends
      } else if (n.type === 'error') {
        ctx.error = null;
        for (const nextId of outIds) {
          await executeNode(nextId);
        }
      } else {
        for (const nextId of outIds) {
          await executeNode(nextId);
        }
      }
    } catch (err) {
      const duration = Date.now() - nodeStart;
      executionPath.splice(executionPath.indexOf(nid), 1);

      executionLog.push({
        nodeId: nid,
        type: n.type,
        title: n.title,
        status: 'error',
        duration_ms: duration,
        error: err.message
      });

      // Retry logic
      const maxRetries = (n.config && n.config.maxRetries) || 3;
      if (n.config && n.config.retryOnFail && retryCount < maxRetries) {
        nodeExecCount[nid]--;
        await new Promise(r => setTimeout(r, 1000 * (retryCount + 1)));
        await executeNode(nid, retryCount + 1);
      } else {
        // Try error handler node
        const errorNodes = nodes.filter(nn => nn.type === 'error');
        if (errorNodes.length > 0 && !ctx._errorHandled) {
          ctx._errorHandled = true;
          ctx.error = err.message;
          await executeNode(errorNodes[0].id);
        } else {
          throw err;
        }
      }
    }
  }

  // Start execution
  await executeNode(startNode.id);

  const duration = Date.now() - startTime;
  return {
    status: 'success',
    output: ctx.response || '',
    duration_ms: duration,
    executionLog
  };
}

module.exports = {
  executeNodeServerSide,
  runWorkflowServerSide,
  safeEval
};
