// ── Configuration ───────────────────────────────────────────────────
const NANGO_HOST = 'https://api.nango.dev';
const BACKEND_URL = 'http://localhost:3000';
const PROVIDER_CONFIG = 'private-api-generic';
const CURRENT_USER_ID = 'windows-user-123';

// ── State ───────────────────────────────────────────────────────────
let isConnected = false;
let chatHistory = [];
let connectLink = null;
let currentModel = 'meta/llama-3.1-70b-instruct';
let allModels = [];
let workspacePath = null;
let workspaceEntries = [];
let activeSkill = 'chat';
let activeMode = 'think';
const MODE_LABELS = {
  think: 'thinking',
  code: 'coding',
  browse: 'browsing',
  automate: 'automating'
};
let skillList = [];
let skillPromptMap = {};
let slashPopupOpen = false;
let skillPopupOpen = false;
let slashFilter = '';
let slashActiveIndex = 0;
let abortController = null;
let isStreaming = false;

// ── DOM References ──────────────────────────────────────────────────
const btnConnect = document.getElementById('btnConnect');
const btnSend = document.getElementById('btnSend');
const messageInput = document.getElementById('messageInput');
const chatArea = document.getElementById('chatArea');
const welcomeScreen = document.getElementById('welcomeScreen');
const typingIndicator = document.getElementById('typingIndicator');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const modelSelectorBtn = document.getElementById('modelSelectorBtn');
const modelDisplayName = document.getElementById('modelDisplayName');
const modelDropdown = document.getElementById('modelDropdown');
const modelSearchInput = document.getElementById('modelSearchInput');
const modelList = document.getElementById('modelList');
const modelLoading = document.getElementById('modelLoading');
const modelCount = document.getElementById('modelCount');
const btnOpenFolder = document.getElementById('btnOpenFolder');
const workspacePathEl = document.getElementById('workspacePath');
const fileTree = document.getElementById('fileTree');
const slashPopup = document.getElementById('slashPopup');
const skillPopup = document.getElementById('skillPopup');
const skillPopupList = document.getElementById('skillPopupList');
const sidebarResize = document.getElementById('sidebarResize');
const sidebar = document.getElementById('sidebar');
const btnSidebarToggle = document.getElementById('btnSidebarToggle');
const btnNewChat = document.getElementById('btnNewChat');
const chatScrollInner = document.getElementById('chatScrollInner');
const btnAddMcp = document.getElementById('btnAddMcp');
const btnMcpCatalog = document.getElementById('btnMcpCatalog');
const mcpAddPanel = document.getElementById('mcpAddPanel');
const mcpServerNameInput = document.getElementById('mcpServerName');
const mcpServerCommandInput = document.getElementById('mcpServerCommand');

// ── IPC (Electron) ──────────────────────────────────────────────────
let ipcRenderer = null;
try {
  ipcRenderer = require('electron').ipcRenderer;
} catch (e) {
  console.log('[IPC] Not running in Electron, some features disabled');
}

// ── Sidebar Toggle ──────────────────────────────────────────────────
if (btnSidebarToggle) {
  btnSidebarToggle.addEventListener('click', () => {
    sidebar.classList.toggle('collapsed');
  });
}

// ── New Chat Button ─────────────────────────────────────────────────
if (btnNewChat) {
  btnNewChat.addEventListener('click', () => {
    chatHistory = [];
    const target = chatScrollInner || chatArea;
    target.innerHTML = '';
    // Re-add welcome screen
    const welcome = document.createElement('div');
    welcome.className = 'welcome';
    welcome.id = 'welcomeScreen';
    welcome.innerHTML = `
      <div class="welcome-logo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
        </svg>
      </div>
      <h2>Welcome to SuperGPT.</h2>
      <p>Your modern AI command center for rich conversations, reasoning, and creative workflows.</p>
      <div class="welcome-suggestions">
        <div class="suggestion-card" data-prompt="Explain the key differences between LLaMA 4 and LLaMA 3 models">
          <div class="suggestion-title">Compare models</div>
          <div class="suggestion-desc">Explain LLaMA 4 vs LLaMA 3</div>
        </div>
        <div class="suggestion-card" data-prompt="Write a Python function that finds all prime numbers up to N using the Sieve of Eratosthenes">
          <div class="suggestion-title">Write code</div>
          <div class="suggestion-desc">Sieve of Eratosthenes in Python</div>
        </div>
        <div class="suggestion-card" data-prompt="Help me analyze the pros and cons of using microservices vs monolithic architecture">
          <div class="suggestion-title">Analyze trade-offs</div>
          <div class="suggestion-desc">Microservices vs monolithic</div>
        </div>
        <div class="suggestion-card" data-prompt="Create a creative short story about an AI discovering emotions for the first time">
          <div class="suggestion-title">Creative writing</div>
          <div class="suggestion-desc">AI discovering emotions</div>
        </div>
      </div>
      <div class="shortcuts">
        <div class="shortcut"><kbd>/</kbd> Commands</div>
        <div class="shortcut"><kbd>Enter</kbd> Send</div>
        <div class="shortcut"><kbd>Shift+Enter</kbd> New line</div>
      </div>
    `;
    target.appendChild(welcome);
    bindSuggestionCards();
    appendSystem('Chat cleared');
    messageInput.focus();
  });
}

// ── Suggestion Card Click Handlers ──────────────────────────────────
function bindSuggestionCards() {
  document.querySelectorAll('.suggestion-card[data-prompt]').forEach(card => {
    card.addEventListener('click', () => {
      const prompt = card.dataset.prompt;
      if (prompt && isConnected) {
        messageInput.value = prompt;
        autoResizeTextarea();
        sendMessage();
      } else if (prompt) {
        messageInput.value = prompt;
        autoResizeTextarea();
        messageInput.focus();
      }
    });
  });
}
bindSuggestionCards();

function bindQuickActionCards() {
  document.querySelectorAll('.panel-card[data-prompt]').forEach(card => {
    card.addEventListener('click', () => {
      const prompt = card.dataset.prompt;
      if (!prompt) return;
      messageInput.value = prompt;
      autoResizeTextarea();
      if (isConnected) {
        sendMessage();
      } else {
        messageInput.focus();
      }
    });
  });
}
bindQuickActionCards();

function bindQuickActionToggle() {
  const toggle = document.querySelector('.panel-view-all');
  const cards = document.querySelector('.panel-cards');
  if (!toggle || !cards) return;

  const setExpanded = (expanded) => {
    if (expanded) {
      cards.classList.remove('collapsed');
      toggle.textContent = 'Hide quick actions';
    } else {
      cards.classList.add('collapsed');
      toggle.textContent = 'Show quick actions';
    }
  };

  toggle.addEventListener('click', () => {
    const newState = cards.classList.contains('collapsed');
    setExpanded(newState);
    try { localStorage.setItem('quickActionsCollapsed', String(newState)); } catch (e) {}
  });
  // restore saved state from localStorage (true means collapsed)
  let saved = null;
  try { saved = localStorage.getItem('quickActionsCollapsed'); } catch (e) { saved = null; }
  if (saved === 'true') setExpanded(true); else setExpanded(false);
}

function bindModePills() {
  const pills = document.querySelectorAll('.mode-pill');
  if (!pills.length) return;

  const setMode = (mode) => {
    activeMode = mode;
    pills.forEach(pill => pill.classList.toggle('active', pill.dataset.mode === mode));
    if (isConnected) {
      messageInput.placeholder = `Message SuperGPT for ${MODE_LABELS[activeMode]}...`;
    }
    appendSystem(`Mode set to ${activeMode.charAt(0).toUpperCase() + activeMode.slice(1)}`);
  };

  pills.forEach(pill => {
    pill.addEventListener('click', () => {
      setMode(pill.dataset.mode);
    });
  });
  setMode(activeMode);
}

bindQuickActionCards();
bindQuickActionToggle();
bindModePills();

// ── Fetch Connect session from backend ──────────────────────────────
async function fetchConnectSession() {
  try {
    const response = await fetch(`${BACKEND_URL}/api/nango/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endUserId: CURRENT_USER_ID })
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `Session endpoint returned ${response.status}`);
    }
    const data = await response.json();
    const session = data.session || data;
    if (!session.token) throw new Error('No session token received from backend');
    connectLink = session.connectLink || null;
    return data;
  } catch (err) {
    console.error('[Connect Session Error]', err);
    throw err;
  }
}

// ── Fetch models from backend ───────────────────────────────────────
async function fetchModels() {
  try {
    const response = await fetch(`${BACKEND_URL}/api/models?endUserId=${encodeURIComponent(CURRENT_USER_ID)}`);
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `Models endpoint returned ${response.status}`);
    }
    const data = await response.json();
    allModels = data.models || [];
    renderModelList();
    return allModels;
  } catch (err) {
    console.error('[Models Error]', err);
    modelLoading.textContent = `Error: ${err.message}`;
    return [];
  }
}

// ── Render model list ───────────────────────────────────────────────
function renderModelList(filter = '') {
  const filtered = filter
    ? allModels.filter(m => m.id.toLowerCase().includes(filter.toLowerCase()))
    : allModels;

  modelList.innerHTML = '';
  if (filtered.length === 0) {
    modelList.innerHTML = '<div class="model-loading">No models found</div>';
  } else {
    filtered.forEach(m => {
      const el = document.createElement('div');
      el.className = `model-option${m.id === currentModel ? ' selected' : ''}`;
      // Build capability badges
      const cfg = m.config || {};
      const badges = [];
      if (cfg.supports_tools) badges.push('<span class="badge badge-tools">🔧</span>');
      if (cfg.enable_thinking) badges.push('<span class="badge badge-reason">🧠</span>');
      const ctxWin = cfg.context_window ? (cfg.context_window >= 1048576 ? `${(cfg.context_window/1048576).toFixed(0)}M` : cfg.context_window >= 1024 ? `${(cfg.context_window/1024).toFixed(0)}K` : cfg.context_window) : '';
      if (ctxWin) badges.push(`<span class="badge badge-ctx">${ctxWin}</span>`);
      const badgeHtml = badges.length ? `<span class="model-badges">${badges.join('')}</span>` : '';
      el.innerHTML = `<span class="model-id">${m.id}</span>${badgeHtml}<span class="model-owner">${m.owned_by}</span>`;
      el.addEventListener('click', () => selectModel(m.id));
      modelList.appendChild(el);
    });
  }
  modelCount.textContent = `${filtered.length} of ${allModels.length} models`;
}

function selectModel(modelId) {
  currentModel = modelId;
  modelDisplayName.textContent = modelId;
  // Show model config info in status
  const m = allModels.find(x => x.id === modelId);
  const cfg = m?.config || {};
  const info = [];
  if (cfg.context_window) info.push(`${cfg.context_window >= 1048576 ? (cfg.context_window/1048576).toFixed(0)+'M' : cfg.context_window >= 1024 ? (cfg.context_window/1024).toFixed(0)+'K' : cfg.context_window} ctx`);
  if (cfg.temperature != null) info.push(`temp=${cfg.temperature}`);
  if (cfg.enable_thinking) info.push('reasoning');
  const infoStr = info.length ? ` (${info.join(', ')})` : '';
  modelDropdown.classList.remove('open');
  if (isConnected) statusText.textContent = 'Connected · ' + modelId + infoStr;
  appendSystem(`Model changed to ${modelId}${infoStr}`);
}

// ── Model dropdown toggle ───────────────────────────────────────────
modelSelectorBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = modelDropdown.classList.toggle('open');
  if (isOpen) {
    modelSearchInput.value = '';
    renderModelList();
    setTimeout(() => modelSearchInput.focus(), 50);
  }
});

modelSearchInput.addEventListener('input', () => {
  renderModelList(modelSearchInput.value);
});

modelSearchInput.addEventListener('click', (e) => e.stopPropagation());

document.addEventListener('click', (e) => {
  if (!e.target.closest('.model-selector')) {
    modelDropdown.classList.remove('open');
  }
});

// ── Helpers ─────────────────────────────────────────────────────────
function setConnected(connected) {
  isConnected = connected;
  btnConnect.textContent = connected ? '✓ Connected' : 'Connect';
  btnConnect.classList.toggle('connected', connected);
  messageInput.disabled = !connected;
  btnSend.disabled = !connected;
  statusDot.classList.toggle('online', connected);
  statusText.textContent = connected ? `Connected · ${currentModel}` : 'Disconnected';

  if (connected) {
    messageInput.placeholder = `Message SuperGPT for ${MODE_LABELS[activeMode]}...`;
    fetchModels();
  } else {
    messageInput.placeholder = 'Connect to SuperGPT to start the conversation';
  }
}

function hideWelcome() {
  const w = document.getElementById('welcomeScreen');
  if (w) w.style.display = 'none';
}
function showWelcome() {
  const w = document.getElementById('welcomeScreen');
  if (w) w.style.display = '';
}

function scrollChatToBottom() {
  const container = chatArea;
  const inner = chatScrollInner || container;
  if (!container) return;
  // Allow DOM updates to flush, then scroll both containers to bottom
  requestAnimationFrame(() => {
    try {
      container.scrollTop = container.scrollHeight;
      if (inner && inner.scrollHeight) inner.scrollTop = inner.scrollHeight;
      if (typeof container.scrollTo === 'function') container.scrollTo({ top: container.scrollHeight });
    } catch (e) {
      // ignore
    }
  });
}

// ── HTML Escaping ──────────────────────────────────────────────────
function escapeHtml(str) {
    return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
}

// ── Lightweight Markdown Renderer ──────────────────────────────────
function renderMarkdown(text) {
    // Protect code blocks first
    const codeBlocks = [];
    let processed = text.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, code) => {
        const idx = codeBlocks.length;
        const langLabel = lang || 'code';
        const escapedCode = escapeHtml(code.trimEnd());
        codeBlocks.push(`<div class="code-block"><div class="code-header"><span class="code-lang">${langLabel}</span><button class="code-copy" onclick="window.copyCodeBlock(this)">Copy</button></div><pre><code>${escapedCode}</code></pre></div>`);
        return `%%CB${idx}%%`;
    });

    // Protect inline code
    const inlineCodes = [];
    processed = processed.replace(/`([^`]+)`/g, (_, code) => {
        const idx = inlineCodes.length;
        inlineCodes.push(`<code class="inline-code">${escapeHtml(code)}</code>`);
        return `%%IC${idx}%%`;
    });

    // Split into lines for block-level processing
    const lines = processed.split('\n');
    let html = '';
    let inList = false;
    let listType = '';
    let inBlockquote = false;

    for (let i = 0; i < lines.length; i++) {
        let line = lines[i];

        // Skip lines that are code block placeholders
        if (line.match(/^%%CB\d+%%$/)) {
            if (inList) { html += listType === 'ul' ? '</ul>' : '</ol>'; inList = false; }
            if (inBlockquote) { html += '</blockquote>'; inBlockquote = false; }
            html += line + '\n';
            continue;
        }

        // Headings
        const headingMatch = line.match(/^(#{1,4})\s+(.+)/);
        if (headingMatch) {
            if (inList) { html += listType === 'ul' ? '</ul>' : '</ol>'; inList = false; }
            if (inBlockquote) { html += '</blockquote>'; inBlockquote = false; }
            const level = headingMatch[1].length;
            html += `<h${level}>${inlineFormat(headingMatch[2])}</h${level}>\n`;
            continue;
        }

        // Horizontal rule
        if (line.match(/^(-{3,}|\*{3,}|_{3,})\s*$/)) {
            if (inList) { html += listType === 'ul' ? '</ul>' : '</ol>'; inList = false; }
            html += '<hr>\n';
            continue;
        }

        // Blockquote
        const bqMatch = line.match(/^>\s?(.*)/);
        if (bqMatch) {
            if (inList) { html += listType === 'ul' ? '</ul>' : '</ol>'; inList = false; }
            if (!inBlockquote) { html += '<blockquote>'; inBlockquote = true; }
            html += inlineFormat(bqMatch[1]) + '<br>\n';
            continue;
        } else if (inBlockquote) {
            html += '</blockquote>';
            inBlockquote = false;
        }

        // Unordered list
        const ulMatch = line.match(/^[\s]*[-*+]\s+(.*)/);
        if (ulMatch) {
            if (inList && listType !== 'ul') { html += '</ol>'; inList = false; }
            if (!inList) { html += '<ul>'; inList = true; listType = 'ul'; }
            html += `<li>${inlineFormat(ulMatch[1])}</li>\n`;
            continue;
        }

        // Ordered list
        const olMatch = line.match(/^[\s]*\d+[.)]\s+(.*)/);
        if (olMatch) {
            if (inList && listType !== 'ol') { html += '</ul>'; inList = false; }
            if (!inList) { html += '<ol>'; inList = true; listType = 'ol'; }
            html += `<li>${inlineFormat(olMatch[1])}</li>\n`;
            continue;
        }

        if (inList) { html += listType === 'ul' ? '</ul>' : '</ol>'; inList = false; }
        if (inBlockquote) { html += '</blockquote>'; inBlockquote = false; }

        // Empty line
        if (line.trim() === '') { html += '<br>\n'; continue; }

        // Paragraph
        html += `<p>${inlineFormat(line)}</p>\n`;
    }

    if (inList) html += listType === 'ul' ? '</ul>' : '</ol>';
    if (inBlockquote) html += '</blockquote>';

    // Restore code blocks and inline code
    codeBlocks.forEach((block, i) => { html = html.replace(`%%CB${i}%%`, block); });
    inlineCodes.forEach((code, i) => { html = html.replace(`%%IC${i}%%`, code); });

    return html;
}

function inlineFormat(text) {
    return text
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/~~(.+?)~~/g, '<del>$1</del>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

window.copyCodeBlock = function(btn) {
    const pre = btn.closest('.code-block').querySelector('pre code');
    if (pre) {
        navigator.clipboard.writeText(pre.textContent).then(() => {
            btn.textContent = 'Copied!';
            setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
        });
    }
};

// ── Message Rendering ──────────────────────────────────────────────
function appendMessage(role, text) {
  hideWelcome();
  const wrapper = document.createElement('div');
  wrapper.className = `message ${role}`;

  if (role === 'user') {
    const contentWrap = document.createElement('div');
    contentWrap.className = 'message-content';
    const body = document.createElement('div');
    body.className = 'message-body';
    body.innerHTML = renderMarkdown(text);
    contentWrap.appendChild(body);
    wrapper.appendChild(contentWrap);
  } else {
    const avatar = document.createElement('div');
    avatar.className = 'ai-avatar';
    avatar.textContent = '✦';
    wrapper.appendChild(avatar);

    const contentWrap = document.createElement('div');
    contentWrap.className = 'message-content';
    const body = document.createElement('div');
    body.className = 'message-body';
    body.innerHTML = renderMarkdown(text);
    contentWrap.appendChild(body);

    const actions = document.createElement('div');
    actions.className = 'message-actions';
    const copyBtn = document.createElement('button');
    copyBtn.className = 'message-action-btn';
    copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>';
    copyBtn.title = 'Copy';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(text).then(() => {
        copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>';
        setTimeout(() => {
          copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>';
        }, 2000);
      });
    });
    actions.appendChild(copyBtn);
    contentWrap.appendChild(actions);
    wrapper.appendChild(contentWrap);
  }

  (chatScrollInner || chatArea).appendChild(wrapper);
  scrollChatToBottom();
}

// ── Streaming Message Builder ──────────────────────────────────────
function createStreamingMessage() {
  hideWelcome();
  const wrapper = document.createElement('div');
  wrapper.className = 'message ai';

  // AI avatar
  const avatar = document.createElement('div');
  avatar.className = 'ai-avatar';
  avatar.textContent = '✦';
  wrapper.appendChild(avatar);

  // Content wrapper
  const contentWrap = document.createElement('div');
  contentWrap.className = 'message-content';

  // Thinking/reasoning block (hidden until we get reasoning_content)
  const thinkingBlock = document.createElement('div');
  thinkingBlock.className = 'thinking-block';
  thinkingBlock.style.display = 'none';

  const thinkingHeader = document.createElement('div');
  thinkingHeader.className = 'thinking-header';
  thinkingHeader.innerHTML = '<span class="thinking-icon">💭</span><span class="thinking-label">Thinking</span><span class="thinking-timer"></span><span class="thinking-chevron">▼</span>';

  const thinkingBody = document.createElement('div');
  thinkingBody.className = 'thinking-body';

  thinkingBlock.appendChild(thinkingHeader);
  thinkingBlock.appendChild(thinkingBody);
  contentWrap.appendChild(thinkingBlock);

  // Tool calls block (hidden until we get tool_calls)
  const toolCallsBlock = document.createElement('div');
  toolCallsBlock.className = 'tool-calls-block';
  toolCallsBlock.style.display = 'none';

  const toolCallsHeader = document.createElement('div');
  toolCallsHeader.className = 'tool-calls-header';
  toolCallsHeader.innerHTML = '<span class="tool-icon">🔧</span><span class="tool-label">Tool Calls</span>';
  toolCallsBlock.appendChild(toolCallsHeader);
  contentWrap.appendChild(toolCallsBlock);

  // Message body
  const body = document.createElement('div');
  body.className = 'message-body streaming-cursor';
  contentWrap.appendChild(body);

  // Message actions (will be populated on finalize)
  const actions = document.createElement('div');
  actions.className = 'message-actions';
  actions.style.display = 'none';
  contentWrap.appendChild(actions);

  wrapper.appendChild(contentWrap);
  (chatScrollInner || chatArea).appendChild(wrapper);
  scrollChatToBottom();

    // State
    let contentText = '';
    let reasoningText = '';
    let thinkingStartTime = null;
    let thinkingTimerInterval = null;
    let toolCalls = [];
    let isThinkingCollapsed = false;

    // Toggle thinking block
    thinkingHeader.addEventListener('click', () => {
        isThinkingCollapsed = !isThinkingCollapsed;
        thinkingBody.classList.toggle('collapsed', isThinkingCollapsed);
        thinkingHeader.querySelector('.thinking-chevron').classList.toggle('collapsed', isThinkingCollapsed);
    });

  return {
        wrapper,
        body,
    contentWrap,
    actions,
        thinkingBlock,
        thinkingBody,
        thinkingHeader,
        toolCallsBlock,
    appendContent(text) {
      contentText += text;
      body.innerHTML = renderMarkdown(contentText);
      scrollChatToBottom();
    },
        appendReasoning(text) {
            if (!thinkingStartTime) {
                thinkingStartTime = Date.now();
                thinkingBlock.style.display = '';
                thinkingTimerInterval = setInterval(() => {
                    const elapsed = ((Date.now() - thinkingStartTime) / 1000).toFixed(1);
                    thinkingHeader.querySelector('.thinking-timer').textContent = elapsed + 's';
                }, 100);
            }
            reasoningText += text;
            thinkingBody.textContent = reasoningText;
            scrollChatToBottom();
        },
        finishReasoning() {
            if (thinkingTimerInterval) {
                clearInterval(thinkingTimerInterval);
                thinkingTimerInterval = null;
            }
            if (thinkingStartTime) {
                const elapsed = ((Date.now() - thinkingStartTime) / 1000).toFixed(1);
                thinkingHeader.querySelector('.thinking-timer').textContent = elapsed + 's';
            }
        },
        addToolCall(toolCall) {
            const idx = toolCall.index ?? toolCalls.length;
            while (toolCalls.length <= idx) toolCalls.push(null);
            toolCalls[idx] = { id: toolCall.id || '', name: toolCall.function?.name || '', arguments: toolCall.function?.arguments || '' };
            toolCallsBlock.style.display = '';
            this._renderToolCalls();
        },
        updateToolCall(index, partial) {
            if (toolCalls[index]) {
                if (partial.id) toolCalls[index].id = partial.id;
                if (partial.function?.name) toolCalls[index].name += partial.function.name;
                if (partial.function?.arguments) toolCalls[index].arguments += partial.function.arguments;
                this._renderToolCalls();
            }
        },
        _renderToolCalls() {
            const items = toolCallsBlock.querySelectorAll('.tool-call-item');
            items.forEach(i => i.remove());
            toolCalls.forEach((tc, i) => {
                if (!tc) return;
                const item = document.createElement('div');
                item.className = 'tool-call-item';
                item.dataset.toolCallId = tc.id || i;
                let argsDisplay = tc.arguments;
                try { argsDisplay = JSON.stringify(JSON.parse(tc.arguments), null, 2); } catch {}
                const statusHtml = tc.status
                    ? `<span class="tool-call-status ${tc.status}">${tc.status === 'executing' ? '⏳' : tc.status === 'completed' ? '✅' : tc.status === 'failed' ? '❌' : ''}</span>`
                    : '';
                let resultDisplay = '';
                if (tc.result) {
                    let resultStr = tc.result;
                    try { resultStr = JSON.stringify(JSON.parse(tc.result), null, 2); } catch {}
                    const truncated = resultStr.length > 500 ? resultStr.substring(0, 500) + '...' : resultStr;
                    resultDisplay = `<div class="tool-call-result"><pre>${escapeHtml(truncated)}</pre></div>`;
                }
                item.innerHTML = `<div class="tool-call-header"><span class="tool-call-index">#${i}</span><span class="tool-call-name">${escapeHtml(tc.name || '…')}</span>${statusHtml}</div><div class="tool-call-args">${escapeHtml(argsDisplay)}</div>${resultDisplay}`;
                toolCallsBlock.appendChild(item);
            });
            scrollChatToBottom();
        },
        _updateToolCallStatus(toolCallId, status, result) {
            // Find the tool call by id or array position and update its status
            let tc = toolCalls.find(t => t && t.id === toolCallId);
            if (!tc && typeof toolCallId === 'number' && toolCalls[toolCallId]) {
              tc = toolCalls[toolCallId];
            }
            if (tc) {
                tc.status = status;
                if (result) tc.result = typeof result === 'string' ? result : JSON.stringify(result);
                this._renderToolCalls();
            }
        },
  finalize() {
    body.classList.remove('streaming-cursor');
    this.finishReasoning();
    body.innerHTML = renderMarkdown(contentText);
    finalContentText = contentText;
    // Show message actions with copy button
    actions.style.display = '';
    actions.innerHTML = '';
    const copyBtn = document.createElement('button');
    copyBtn.className = 'message-action-btn';
    copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>';
    copyBtn.title = 'Copy';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(contentText).then(() => {
        copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>';
        setTimeout(() => {
          copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>';
        }, 2000);
      });
    });
    actions.appendChild(copyBtn);
    scrollChatToBottom();
  },
        getContent() { return contentText; },
        getReasoning() { return reasoningText; },
        getToolCalls() { return toolCalls.filter(Boolean); }
    };
}

function appendSystem(text) {
    hideWelcome();
    const el = document.createElement('div');
    el.className = 'message system';
    el.textContent = text;
  (chatScrollInner || chatArea).appendChild(el);
    scrollChatToBottom();
}

function appendError(text) {
    const el = document.createElement('div');
    el.className = 'message error';
    el.textContent = `⚠ ${text}`;
  (chatScrollInner || chatArea).appendChild(el);
    scrollChatToBottom();
}

// ── Streaming / Stop Button Toggle ─────────────────────────────────
function setStreamingState(streaming) {
    isStreaming = streaming;
    if (streaming) {
        btnSend.classList.add('streaming');
        btnSend.disabled = false;
    } else {
        btnSend.classList.remove('streaming');
        btnSend.disabled = !messageInput.value.trim();
    }
}

function stopStreaming() {
    if (abortController) {
        abortController.abort();
        abortController = null;
    }
    setStreamingState(false);
}

// ── Connect Button ──────────────────────────────────────────────────
btnConnect.addEventListener('click', async () => {
  btnConnect.disabled = true;
  btnConnect.textContent = 'Connecting…';
  appendSystem('Checking for default NVIDIA connection…');

  const verifyDefaultConnection = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/nango/check-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endUserId: CURRENT_USER_ID, providerConfigKey: PROVIDER_CONFIG })
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      return null;
    }
  };

  try {
    const checkData = await verifyDefaultConnection();
    if (checkData?.connected) {
      appendSystem(checkData.endpoint
        ? `Connected to NVIDIA endpoint: ${checkData.endpoint}`
        : 'Connected with default NVIDIA API key.');
      setConnected(true);
      return;
    }

    appendSystem('No default connection found. Opening Connect flow…');
    if (!connectLink) {
      await fetchConnectSession();
      appendSystem('Session token received. Opening Connect UI…');
    }
    if (!connectLink) throw new Error('No connect link received from backend');
    appendSystem('Opening Nango Connect window…');
    if (ipcRenderer) {
      const result = await ipcRenderer.invoke('open-connect-window', { url: connectLink });
      console.log('[Connect] Window closed with result:', result);
    } else {
      window.open(connectLink, '_blank', 'width=900,height=700');
    }

    appendSystem('Connect window closed. Verifying connection…');
    const verifyDataAfter = await verifyDefaultConnection();
    if (verifyDataAfter?.connected) {
      appendSystem(`Successfully connected (${PROVIDER_CONFIG})!`);
      setConnected(true);
    } else {
      setConnected(false);
      appendSystem('No connection was created. Try again.');
    }
  } catch (err) {
    console.error('[Connect Error]', err);
    setConnected(false);
    appendError(`Failed to open Connect UI: ${err.message || err}`);
  } finally {
    btnConnect.disabled = false;
    if (!isConnected) {
      btnConnect.textContent = 'Connect';
    }
  }
});

// ── Tool Execution (Agentic Loop) ──────────────────────────────────
/**
 * Execute a single tool call via IPC (preferred) or backend fallback.
 * Returns the tool result object.
 */
async function executeToolCall(toolName, toolArgs, signal) {
  const TOOL_TIMEOUT = 35000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TOOL_TIMEOUT);
  const mergedSignal = signal ? combineSignals(signal, controller.signal) : controller.signal;

  try {
    // MCP tool calls go to the backend
    if (toolName.startsWith('mcp__')) {
      const response = await fetch(`${BACKEND_URL}/api/mcp/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool_name: toolName, args: toolArgs }),
        signal: mergedSignal
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        return { success: false, error: err.error || `MCP execution failed: ${response.status}` };
      }
      return await response.json();
    }
    // Built-in tools: prefer IPC (local Electron) for direct filesystem access
    if (ipcRenderer) {
      try {
        const result = await ipcRenderer.invoke('execute-tool', { toolName, toolArgs });
        return result;
      } catch (err) {
        console.warn('[Tool Exec] IPC failed, falling back to backend:', err.message);
      }
    }
    // Fallback: call backend /api/execute-tool
    const response = await fetch(`${BACKEND_URL}/api/execute-tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool_name: toolName, arguments: toolArgs }),
      signal: mergedSignal
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      return { success: false, error: err.error || `Tool execution failed: ${response.status}` };
    }
    return await response.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      return { success: false, error: 'Tool execution timed out or was cancelled' };
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

function combineSignals(...signals) {
  const controller = new AbortController();
  for (const sig of signals) {
    if (sig.aborted) {
      controller.abort(sig.reason);
      return controller.signal;
    }
    sig.addEventListener('abort', () => controller.abort(sig.reason), { once: true });
  }
  return controller.signal;
}

/**
 * Some models (e.g. llama-4-maverick) return tool calls as JSON text
 * in the content field instead of structured tool_calls. This function
 * detects and extracts them.
 */
function extractToolCallsFromContent(content) {
  if (!content || typeof content !== 'string') return null;
  const results = [];
  const jsonBlockRegex = /```(?:json)?\s*([\s\S]*?)```|({(?:[^{}]|{(?:[^{}]|{[^{}]*})*})*})/g;
  let match;
  while ((match = jsonBlockRegex.exec(content)) !== null) {
    const raw = (match[1] || match[2] || '').trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item.name && item.parameters) {
          results.push({
            id: item.id || `call_text_${results.length}`,
            type: 'function',
            function: {
              name: item.name,
              arguments: typeof item.parameters === 'string' ? item.parameters : JSON.stringify(item.parameters)
            }
          });
        }
      }
    } catch {}
  }
  return results.length > 0 ? results : null;
}

/**
 * Run the agentic tool loop: call the model, execute any tool_calls,
 * feed results back, repeat until the model gives a final text answer.
 * This is used when workspacePath is set (tools are available).
 */
async function runAgenticLoop(chatHistoryLocal, model, streamMsg, signal) {
  const workingMessages = [...chatHistoryLocal];
  let iteration = 0;
  while (true) {
    if (signal?.aborted) {
      console.log(`[Agentic] Aborted after ${iteration} iterations`);
      return { messages: workingMessages, iterations: iteration };
    }
    iteration++;
    // Call the model (non-streaming for tool loop to get complete response)
    console.log(`[Agentic] Iteration ${iteration}: calling model with ${workingMessages.length} messages`);
    // Truncate messages to prevent 413 errors
    const truncateMessages = (msgs) => {
      if (!Array.isArray(msgs) || msgs.length <= 40) return msgs;
      const system = msgs.find((m) => m.role === 'system');
      const recent = msgs.slice(-30);
      return system ? [system, ...recent] : recent;
    };
    const compressToolResults = (msgs) => {
      return msgs.map((m) => {
        if (m.role === 'tool' && m.content && m.content.length > 2000) {
          return { ...m, content: m.content.substring(0, 2000) + '\n...[truncated]' };
        }
        return m;
      });
    };
    const messagesToSend = compressToolResults(truncateMessages(workingMessages));
    const response = await fetch(`${BACKEND_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endUserId: CURRENT_USER_ID, messages: messagesToSend, model: model, stream: false, workspacePath: workspacePath, clientTools: true }),
      signal
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      throw new Error(errBody.error || `Server returned ${response.status}`);
    }

    const data = await response.json();
    const choice = data.choices?.[0];
    if (!choice) throw new Error('No choices in response');

    const assistantMsg = choice.message || {};

    // Display the assistant's content if any
    if (assistantMsg.content) {
      streamMsg.appendContent(assistantMsg.content);
    }

    // Display reasoning if any
    if (assistantMsg.reasoning_content) {
      streamMsg.appendReasoning(assistantMsg.reasoning_content);
    }

    console.log(`[Agentic] Iteration ${iteration}: tool_calls=${assistantMsg.tool_calls?.length || 0}, finish_reason=${choice.finish_reason}, content="${(assistantMsg.content || '').substring(0, 80)}"`);

    // If no structured tool_calls, try to extract JSON tool calls from content text
    // (some models like llama-4-maverick return tool calls as JSON text)
    let toolCalls = assistantMsg.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      const extracted = extractToolCallsFromContent(assistantMsg.content);
      if (extracted && extracted.length > 0) {
        console.log(`[Agentic] Extracted ${extracted.length} tool call(s) from content text`);
        toolCalls = extracted;
        // Remove the JSON tool call text from display content
        for (const tc of extracted) {
          const jsonStr = JSON.stringify({ name: tc.function.name, parameters: JSON.parse(tc.function.arguments) });
          if (assistantMsg.content.includes(jsonStr)) {
            assistantMsg.content = assistantMsg.content.replace(jsonStr, '').trim();
          }
        }
      }
    }

    // If no tool calls (structured or extracted), we're done
    if (!toolCalls || toolCalls.length === 0) {
      // Push the final assistant message to working history
      workingMessages.push({ role: 'assistant', content: assistantMsg.content || '' });
      console.log(`[Agentic] Done after ${iteration} iterations`);
      return { messages: workingMessages, iterations: iteration };
    }

    // Push the assistant message with tool_calls to working history
    workingMessages.push({
      role: 'assistant',
      content: assistantMsg.content || null,
      tool_calls: toolCalls
    });

    // Display tool calls in the UI
    for (const tc of toolCalls) {
      streamMsg.addToolCall(tc);
    }

    // Execute each tool call
    for (const tc of toolCalls) {
      const toolName = tc.function?.name || '';
      let toolArgs = {};
      try {
        toolArgs = JSON.parse(tc.function?.arguments || '{}');
      } catch (e) {
        toolArgs = {};
      }

      // Update UI to show execution status
      streamMsg._updateToolCallStatus(tc.id || tc.index, 'executing');

      // Execute the tool
      console.log(`[Agentic] Executing tool: ${toolName}`);
      const toolResult = await executeToolCall(toolName, toolArgs, signal);
      const resultStr = JSON.stringify(toolResult);
      console.log(`[Agentic] Tool result (${resultStr.length} chars): ${resultStr.substring(0, 100)}`);

      // Update UI to show completion
      streamMsg._updateToolCallStatus(tc.id || tc.index, 'completed', toolResult);

      // Add tool result message to working history
      workingMessages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: resultStr
      });
    }
  }
  // Unreachable - loop only exits via return on no-tool-calls or abort
}

// ── Send Message ────────────────────────────────────────────────────
async function sendMessage() {
  const text = messageInput.value.trim();
  if (!text || !isConnected) return;

  // If streaming, stop button was clicked
  if (isStreaming) {
    stopStreaming();
    return;
  }

  // Handle slash commands
  if (text.startsWith('/')) {
    handleSlashCommand(text);
    messageInput.value = '';
    autoResizeTextarea();
    return;
  }

  messageInput.value = '';
  autoResizeTextarea();
  appendMessage('user', text);
  chatHistory.push({ role: 'user', content: text });

  // ── Inject skill system prompt if not already present ──
  let skillPrompt = skillPromptMap[activeSkill] || skillPromptMap.chat || '';
  if (workspacePath) {
    skillPrompt += `\n\nThe user's workspace is at: ${workspacePath}\nYou have access to filesystem tools: read_file, write_file, edit_file, list_directory, delete_file, create_directory, file_exists, and search_files. When the user asks you to work with files or code in their workspace, ALWAYS use the workspace directory as the base/root. All file paths must start with "${workspacePath}". Do not guess file contents — always use read_file to check existing code. After writing or editing files, always inform the user what was done.`;
  }
  if (chatHistory.length === 0 || chatHistory[0].role !== 'system') {
    chatHistory.unshift({ role: 'system', content: skillPrompt });
  } else {
    chatHistory[0].content = skillPrompt;
  }

  // Set up abort controller
  abortController = new AbortController();
  const signal = abortController.signal;

  // Create streaming message element
  const streamMsg = createStreamingMessage();
  setStreamingState(true);
  showTyping(true);
  messageInput.disabled = true;

  try {
    // ── Agentic path: if workspace is open, use tool-enabled chat ──
    if (workspacePath) {
      const result = await runAgenticLoop(chatHistory, currentModel, streamMsg, signal);

      // Finalize the streaming message
      streamMsg.finalize();

      // Update chat history with the full agentic conversation
      chatHistory = result.messages;
    } else {
      // ── Standard streaming path (no tools) ──
      const response = await fetch(`${BACKEND_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endUserId: CURRENT_USER_ID,
          messages: chatHistory,
          model: currentModel,
          stream: true,
          tools: false
        }),
        signal
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Server returned ${response.status}`);
      }

      // Check if response is actually streaming (SSE) or JSON
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream')) {
        // ── SSE Streaming Consumer ──
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || ''; // Keep incomplete line in buffer
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data:')) continue;
            const dataStr = trimmed.slice(5).trim();
            if (dataStr === '[DONE]') continue;
            try {
              const parsed = JSON.parse(dataStr);
              const delta = parsed.choices?.[0]?.delta;
              if (!delta) continue;
              // Handle reasoning/thinking content
              if (delta.reasoning_content) {
                streamMsg.appendReasoning(delta.reasoning_content);
              }
              // Handle regular content
              if (delta.content) {
                streamMsg.appendContent(delta.content);
              }
              // Handle tool calls
              if (delta.tool_calls) {
                for (const tc of delta.tool_calls) {
                  const idx = tc.index ?? 0;
                  if (tc.id || (tc.function?.name && !streamMsg.getToolCalls()[idx])) {
                    streamMsg.addToolCall(tc);
                  } else {
                    streamMsg.updateToolCall(idx, tc);
                  }
                }
              }
            } catch (parseErr) {
              // Skip unparseable lines
            }
          }
        }
      } else {
        // ── Non-streaming JSON fallback ──
        const data = await response.json();
        const choice = data?.choices?.[0];
        const aiText = choice?.message?.content || data?.output?.text || data?.message || JSON.stringify(data);
        streamMsg.appendContent(aiText);
        // Handle reasoning from non-streaming response
        if (choice?.message?.reasoning_content) {
          streamMsg.appendReasoning(choice.message.reasoning_content);
        }
        // Handle tool calls from non-streaming response
        if (choice?.message?.tool_calls) {
          for (const tc of choice.message.tool_calls) {
            streamMsg.addToolCall(tc);
          }
        }
      }

      // Finalize the streaming message
      streamMsg.finalize();

      // Add to chat history
      const assistantMsg = { role: 'assistant', content: streamMsg.getContent() };
      chatHistory.push(assistantMsg);
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      streamMsg.finalize();
      appendSystem('Stream stopped by user.');
      // Still add partial content to history if any
      const partialContent = streamMsg.getContent();
      if (partialContent) {
        chatHistory.push({ role: 'assistant', content: partialContent });
      }
    } else {
      console.error('[Chat Error]', err);
      streamMsg.wrapper.remove();
      appendError(err.message || 'Failed to get response from SuperGPT');
    }
  } finally {
    abortController = null;
    setStreamingState(false);
    showTyping(false);
    messageInput.disabled = false;
    messageInput.focus();
  }
}

btnSend.addEventListener('click', sendMessage);

// ── Textarea auto-resize ────────────────────────────────────────────
function autoResizeTextarea() {
  messageInput.style.height = 'auto';
  messageInput.style.height = Math.min(messageInput.scrollHeight, 160) + 'px';
}

messageInput.addEventListener('input', () => {
  autoResizeTextarea();
  // Slash command detection
  const val = messageInput.value;
  if (val.startsWith('/') && !val.includes('\n')) {
    const spaceIdx = val.indexOf(' ');
    const cmd = spaceIdx === -1 ? val : val.substring(0, spaceIdx);
    slashFilter = cmd.substring(1).toLowerCase();
    showSlashPopup();
  } else {
    hideSlashPopup();
  }
});

messageInput.addEventListener('keydown', (e) => {
  // Slash popup navigation
  if (slashPopupOpen) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      navigateSlashPopup(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      navigateSlashPopup(-1);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const options = slashPopup.querySelectorAll('.slash-option');
      if (options[slashActiveIndex]) {
        const cmd = options[slashActiveIndex].dataset.cmd;
        messageInput.value = cmd + ' ';
        hideSlashPopup();
        autoResizeTextarea();
        if (cmd === '/workspace') openFolderDialog();
        if (cmd === '/model') modelSelectorBtn.click();
        if (cmd === '/skills') showSkillPopup();
        if (cmd === '/mcp') appendSystem('MCP server management — configure servers in the sidebar');
        if (cmd === '/clear') { chatHistory = []; if (chatScrollInner) chatScrollInner.innerHTML = ''; else chatArea.innerHTML = ''; appendSystem('Chat cleared'); }
        if (cmd === '/help') appendSystem('Commands: /model <id>, /skills, /workspace, /mcp, /clear, /help');
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      hideSlashPopup();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const options = slashPopup.querySelectorAll('.slash-option');
      if (options[slashActiveIndex]) {
        const cmd = options[slashActiveIndex].dataset.cmd;
        messageInput.value = cmd + ' ';
        hideSlashPopup();
        autoResizeTextarea();
      }
      return;
    }
  }

  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// ── Slash Command Popup ─────────────────────────────────────────────
function showSlashPopup() {
  const options = slashPopup.querySelectorAll('.slash-option');
  let visibleCount = 0;
  options.forEach(opt => {
    const cmd = opt.dataset.cmd.toLowerCase();
    const match = !slashFilter || cmd.includes(slashFilter);
    opt.style.display = match ? 'flex' : 'none';
    if (match) visibleCount++;
  });
  if (visibleCount > 0 && messageInput.value.startsWith('/')) {
    slashPopup.classList.add('open');
    slashPopupOpen = true;
    slashActiveIndex = 0;
    updateSlashActive();
  } else {
    hideSlashPopup();
  }
}

function hideSlashPopup() {
  slashPopup.classList.remove('open');
  slashPopupOpen = false;
  slashFilter = '';
}

function navigateSlashPopup(dir) {
  const options = Array.from(slashPopup.querySelectorAll('.slash-option')).filter(o => o.style.display !== 'none');
  slashActiveIndex = Math.max(0, Math.min(slashActiveIndex + dir, options.length - 1));
  updateSlashActive();
}

function updateSlashActive() {
  const options = Array.from(slashPopup.querySelectorAll('.slash-option')).filter(o => o.style.display !== 'none');
  options.forEach((opt, i) => opt.classList.toggle('active', i === slashActiveIndex));
}

// Slash option click
slashPopup.querySelectorAll('.slash-option').forEach(opt => {
  opt.addEventListener('click', () => {
    const cmd = opt.dataset.cmd;
    messageInput.value = '';
    hideSlashPopup();
    if (cmd === '/workspace') openFolderDialog();
    else if (cmd === '/model') modelSelectorBtn.click();
    else if (cmd === '/skills') showSkillPopup();
    else if (cmd === '/mcp') appendSystem('MCP server management — configure servers in the sidebar');
    else if (cmd === '/clear') {
    chatHistory = [];
    if (chatScrollInner) chatScrollInner.innerHTML = '';
    else chatArea.innerHTML = '';
    appendSystem('Chat cleared'); }
    else if (cmd === '/help') appendSystem('Commands: /model <id>, /skills, /workspace, /mcp, /clear, /help');
  });
});

// ── Slash command handler (when sent as message) ────────────────────
async function startMcpServerFromCommandLine(text) {
  const raw = text.trim();
  if (!raw) {
    appendError('Use /mcp add <command> to start a custom MCP server.');
    return;
  }
  const tokens = parseCommandLine(raw);
  if (!tokens.length) {
    appendError('Could not parse the MCP command.');
    return;
  }
  const command = tokens[0];
  const args = tokens.slice(1);
  const name = deriveServerNameFromCommand(command, args);
  await startMcpServer({ name, command, args, env: {} });
}

function handleSlashCommand(text) {
  const parts = text.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1).join(' ');

  switch (cmd) {
    case '/model':
      if (args && allModels.find(m => m.id === args)) {
        selectModel(args);
      } else {
        modelSelectorBtn.click();
      }
      break;
    case '/skills':
      showSkillPopup();
      break;
    case '/workspace':
      openFolderDialog();
      break;
    case '/mcp':
      if (args.toLowerCase().startsWith('add ')) {
        startMcpServerFromCommandLine(args.slice(4));
      } else {
        appendSystem('MCP server management — configure servers in the sidebar');
      }
      break;
    case '/clear':
      chatHistory = [];
      if (chatScrollInner) chatScrollInner.innerHTML = '';
      else chatArea.innerHTML = '';
      appendSystem('Chat cleared');
      break;
    case '/help':
      appendSystem('Commands: /model <id>, /skills, /workspace, /mcp, /clear, /help');
      break;
    default:
      appendSystem(`Unknown command: ${cmd}. Type /help for available commands.`);
  }
}

// ── Skills: Load from backend ───────────────────────────────────────
async function loadSkills() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/skills`);
    if (!res.ok) throw new Error(`Skills endpoint returned ${res.status}`);
    const skills = await res.json();
    skillList = skills;
    skillPromptMap = {};
    for (const s of skills) {
      skillPromptMap[s.id] = s.prompt;
    }
    renderSkillsSidebar();
    renderSkillPopup();
    // Restore active skill or default to chat
    if (!skillList.find(s => s.id === activeSkill)) {
      activeSkill = 'chat';
    }
    setActiveSkill(activeSkill);
  } catch (err) {
    console.error('[Skills] Failed to load:', err.message);
    // Fallback: use minimal built-in skills
    skillList = [
      { id: 'chat', name: 'Chat', description: 'General conversation', icon: '💬', prompt: 'You are a helpful, friendly AI assistant.' }
    ];
    skillPromptMap = { chat: skillList[0].prompt };
    renderSkillsSidebar();
    renderSkillPopup();
  }
}

function renderSkillsSidebar() {
  const body = document.getElementById('skillsBody');
  body.innerHTML = '';
  for (const s of skillList) {
    const el = document.createElement('div');
    el.className = `skill-item${s.id === activeSkill ? ' active' : ''}`;
    el.dataset.skill = s.id;
    const icon = s.icon || (s.avatarUrl ? `<img src="${s.avatarUrl}" style="width:18px;height:18px;border-radius:3px;">` : '🧩');
    el.innerHTML = `<span class="skill-icon">${icon}</span><span class="skill-name">${s.name}</span><span class="skill-badge">${s.badge || 'skill'}</span>`;
    el.addEventListener('click', () => {
      setActiveSkill(s.id);
      messageInput.focus();
    });
    body.appendChild(el);
  }
  // Add catalog browse button at the bottom of sidebar
  const catalogBtn = document.createElement('button');
  catalogBtn.className = 'btn-open-folder';
  catalogBtn.style.cssText = 'border-top:1px solid var(--border);margin-top:4px;';
  catalogBtn.innerHTML = '📦 Browse Catalog';
  catalogBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showCatalogBrowser();
  });
  body.appendChild(catalogBtn);
}

function renderSkillPopup() {
  const list = document.getElementById('skillPopupList');
  list.innerHTML = '';
  for (const s of skillList) {
    const el = document.createElement('div');
    el.className = 'skill-popup-item';
    el.dataset.skill = s.id;
    const icon = s.icon || (s.avatarUrl ? `<img src="${s.avatarUrl}" style="width:18px;height:18px;border-radius:3px;">` : '🧩');
    el.innerHTML = `<span class="skill-icon">${icon}</span><div class="skill-info"><div class="name">${s.name}</div><div class="desc">${s.description || ''}</div></div>`;
    el.addEventListener('click', () => {
      setActiveSkill(s.id);
      hideSkillPopup();
      messageInput.focus();
    });
    list.appendChild(el);
  }
  // Add catalog browser entry at the bottom
  const catalogItem = document.createElement('div');
  catalogItem.className = 'skill-popup-item';
  catalogItem.dataset.skill = '_catalog';
  catalogItem.innerHTML = '<span class="skill-icon">📦</span><div class="skill-info"><div class="name">Browse Catalog</div><div class="desc">Install skills from the Google Gemini extension catalog</div></div>';
  catalogItem.addEventListener('click', () => {
    hideSkillPopup();
    showCatalogBrowser();
  });
  list.appendChild(catalogItem);
}

// ── Catalog Browser ─────────────────────────────────────────────────
let catalogSkills = [];

function showCatalogBrowser() {
  appendSystem('📦 Opening skill catalog…');
  const wrapper = document.createElement('div');
  wrapper.className = 'message ai';
  wrapper.style.maxWidth = '100%';
  wrapper.innerHTML = '<div class="message-body"><h3>📦 Skill Catalog</h3><p style="font-size:12px;color:var(--text-muted)">Loading available skills from the Gemini CLI extension registry…</p></div>';
  (chatScrollInner || chatArea).appendChild(wrapper);
  scrollChatToBottom();

  fetch(`${BACKEND_URL}/api/skills/catalog`)
    .then(r => r.json())
    .then(entries => {
      catalogSkills = entries;
      const installedIds = new Set(skillList.map(s => s.id));
      wrapper.innerHTML = `<div class="message-body"><h3>📦 Skill Catalog</h3><p style="font-size:11px;color:var(--text-muted);margin-bottom:8px;">${entries.length} skills available from the Gemini CLI extension registry. Click to install.</p></div>`;
      const listEl = document.createElement('div');
      listEl.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin-top:8px;';
      for (const ext of entries) {
        const isInstalled = installedIds.has(ext.id);
        const item = document.createElement('div');
        item.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--bg-tertiary);border-radius:6px;border:1px solid var(--border);font-size:11px;';
        const avatar = ext.avatarUrl ? `<img src="${ext.avatarUrl}" style="width:24px;height:24px;border-radius:4px;">` : '<span style="font-size:20px;">🧩</span>';
        const googleBadge = ext.isGoogleOwned ? '<span style="font-size:9px;padding:1px 4px;background:rgba(118,185,0,0.15);color:var(--accent);border-radius:3px;margin-left:4px;">Google</span>' : '';
        item.innerHTML = `
          ${avatar}
          <div style="flex:1;min-width:0;">
            <div style="font-weight:500;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${ext.name} ${googleBadge}</div>
            <div style="font-size:10px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${ext.description.substring(0, 80)}${ext.description.length > 80 ? '…' : ''}</div>
            <div style="font-size:9px;color:var(--text-muted);margin-top:2px;">⭐ ${ext.stars} · ${ext.lastUpdated ? new Date(ext.lastUpdated).toLocaleDateString() : ''}</div>
          </div>
          <button class="catalog-install-btn" data-id="${ext.id}" style="flex-shrink:0;padding:4px 12px;border:none;border-radius:4px;font-size:10px;font-weight:600;cursor:pointer;${isInstalled ? 'background:var(--bg-active);color:var(--text-muted);' : 'background:var(--accent);color:#000;'}">${isInstalled ? 'Installed' : 'Install'}</button>
        `;
        const btn = item.querySelector('.catalog-install-btn');
        btn.addEventListener('click', async () => {
          if (isInstalled) return;
          btn.textContent = '…';
          btn.disabled = true;
          try {
            const res = await fetch(`${BACKEND_URL}/api/skills/install`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: ext.id })
            });
            if (!res.ok) {
              const err = await res.json().catch(() => ({}));
              throw new Error(err.error || 'Install failed');
            }
            btn.textContent = '✅ Installed';
            btn.style.background = 'var(--bg-active)';
            btn.style.color = 'var(--text-muted)';
            appendSystem(`✅ Skill "${ext.name}" installed`);
            await loadSkills();
          } catch (err) {
            btn.textContent = 'Failed';
            btn.disabled = false;
            appendError(`Install failed: ${err.message}`);
          }
        });
        listEl.appendChild(item);
      }
      wrapper.querySelector('.message-body').appendChild(listEl);
      scrollChatToBottom();
    })
    .catch(err => {
      wrapper.innerHTML = `<div class="message-body"><h3>📦 Skill Catalog</h3><p style="color:var(--danger);font-size:12px;">Failed to load catalog: ${err.message}</p></div>`;
      scrollChatToBottom();
    });
}

// ── Skill Popup ─────────────────────────────────────────────────────
function showSkillPopup() {
  skillPopup.classList.add('open');
  skillPopupOpen = true;
}

function hideSkillPopup() {
  skillPopup.classList.remove('open');
  skillPopupOpen = false;
}

// ── Set Active Skill (updates state, UI, and system prompt) ────────
function setActiveSkill(skillId) {
  const skill = skillList.find(s => s.id === skillId);
  if (!skill) return;
  activeSkill = skillId;
  const name = skill.name || skillId;
  appendSystem(`Active skill: ${name}`);
  messageInput.placeholder = `Message SuperGPT (${name} mode)…`;
  // Update sidebar active state
  document.querySelectorAll('.skill-item').forEach(el => {
    el.classList.toggle('active', el.dataset.skill === skillId);
  });
  // Update skill system prompt in chatHistory if it exists
  const skillPrompt = skillPromptMap[skillId] || skillPromptMap.chat || '';
  if (chatHistory.length > 0 && chatHistory[0].role === 'system') {
    chatHistory[0].content = skillPrompt;
  }
}

document.addEventListener('click', (e) => {
  if (skillPopupOpen && !e.target.closest('.skill-popup') && !e.target.closest('.slash-option[data-cmd="/skills"]')) {
    hideSkillPopup();
  }
});

// ── Workspace Folder Picker ─────────────────────────────────────────
btnOpenFolder.addEventListener('click', openFolderDialog);
workspacePathEl.addEventListener('click', openFolderDialog);

async function openFolderDialog() {
  if (!ipcRenderer) {
    appendSystem('Folder picker requires Electron');
    return;
  }
  try {
    const result = await ipcRenderer.invoke('open-folder-dialog');
    if (result.canceled) return;
    const oldPath = workspacePath;
    workspacePath = result.path;
    workspaceEntries = result.entries || [];
    renderWorkspace();
    appendSystem(`Workspace: ${workspacePath}`);

    // If the filesystem MCP server was running with a different path, stop it
    if (oldPath && oldPath !== workspacePath) {
      try {
        await fetch(`${BACKEND_URL}/api/mcp/stop`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'filesystem' })
        });
        const dot = document.querySelector('#mcpFilesystem .mcp-dot');
        const countEl = document.querySelector('#mcpFilesystem .mcp-tools-count');
        if (dot) dot.className = 'mcp-dot stopped';
        if (countEl) countEl.textContent = '0 tools';
        appendSystem('Filesystem MCP server stopped (workspace changed) — click to restart');
      } catch {}
    }
  } catch (err) {
    appendError(`Failed to open folder: ${err.message}`);
  }
}

function renderWorkspace() {
  if (!workspacePath) {
    workspacePathEl.textContent = 'No folder opened';
    workspacePathEl.classList.add('empty');
    fileTree.style.display = 'none';
    return;
  }
  // Show just the folder name
  const folderName = workspacePath.split(/[\\/]/).pop();
  workspacePathEl.textContent = folderName;
  workspacePathEl.title = workspacePath;
  workspacePathEl.classList.remove('empty');
  fileTree.style.display = 'block';
  renderFileTreeLevel(fileTree, workspaceEntries, workspacePath);
}

function renderFileTreeLevel(container, entries, basePath) {
  container.innerHTML = '';
  entries.forEach(entry => {
    // Skip hidden files/folders
    if (entry.name.startsWith('.') && entry.name !== '.env') return;
    // Skip node_modules, .git
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '__pycache__') return;

    const item = document.createElement('div');
    item.className = `tree-item ${entry.isDirectory ? 'folder' : 'file'}`;

    const icon = entry.isDirectory ? '📁' : getFileIcon(entry.name);
    item.innerHTML = `<span class="icon">${icon}</span><span>${entry.name}</span>`;

    if (entry.isDirectory) {
      const children = document.createElement('div');
      children.className = 'tree-children hidden';
      item.addEventListener('click', async () => {
        if (children.classList.contains('hidden')) {
          children.classList.remove('hidden');
          item.classList.add('active');
          if (children.children.length === 0) {
            const fullPath = entry.path || `${basePath}/${entry.name}`;
            if (ipcRenderer) {
              const result = await ipcRenderer.invoke('read-directory', { dirPath: fullPath });
              if (result.entries) {
                renderFileTreeLevel(children, result.entries, fullPath);
              }
            }
          }
        } else {
          children.classList.add('hidden');
          item.classList.remove('active');
        }
      });
      item.appendChild(children);
    } else {
      item.addEventListener('click', async () => {
        if (ipcRenderer) {
          const fullPath = entry.path || `${basePath}/${entry.name}`;
          const result = await ipcRenderer.invoke('read-file', { filePath: fullPath });
          if (result.content) {
            appendSystem(`📄 ${entry.name}`);
            appendMessage('ai', result.content + (result.truncated ? '\n... (truncated)' : ''));
          } else if (result.error) {
            appendError(`Cannot read ${entry.name}: ${result.error}`);
          }
        }
      });
    }
    container.appendChild(item);
  });
}

function getFileIcon(name) {
  const ext = name.split('.').pop().toLowerCase();
  const icons = {
    js: '📜', ts: '📜', py: '🐍', json: '📋', md: '📝', txt: '📄',
    html: '🌐', css: '🎨', yml: '⚙️', yaml: '⚙️', env: '🔐',
    gitignore: '🚫', rs: '🦀', go: '🔵', java: '☕', cpp: '⚡',
    c: '⚡', h: '📎', sh: '🖥️', bat: '🖥️', ps1: '🖥️',
    toml: '⚙️', ini: '⚙️', cfg: '⚙️', lock: '🔒', svg: '🖼️',
    png: '🖼️', jpg: '🖼️', gif: '🖼️', sql: '🗃️'
  };
  return icons[ext] || '📄';
}

// ── Sidebar Section Toggles ─────────────────────────────────────────
document.querySelectorAll('.sidebar-section-header').forEach(header => {
  header.addEventListener('click', () => {
    const chevron = header.querySelector('.chevron');
    const body = header.nextElementSibling;
    if (body) {
      body.classList.toggle('collapsed');
      chevron.classList.toggle('collapsed');
      // persist quick actions sidebar state
      if (header.id === 'quickActionsToggle') {
        try { localStorage.setItem('quickActionsSectionCollapsed', String(body.classList.contains('collapsed'))); } catch (e) {}
      }
    }
  });
});

// Restore quick actions sidebar collapsed state if set
try {
  const v = localStorage.getItem('quickActionsSectionCollapsed');
  if (v !== null) {
    const hdr = document.getElementById('quickActionsToggle');
    const body = document.getElementById('quickActionsBody');
    const chevron = hdr?.querySelector('.chevron');
    if (body && hdr) {
      if (v === 'true') {
        body.classList.add('collapsed');
        if (chevron) chevron.classList.add('collapsed');
      } else {
        body.classList.remove('collapsed');
        if (chevron) chevron.classList.remove('collapsed');
      }
    }
  }
} catch (e) {}

// ── Sidebar Resize ──────────────────────────────────────────────────
let isResizing = false;
sidebarResize.addEventListener('mousedown', (e) => {
  isResizing = true;
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
});
document.addEventListener('mousemove', (e) => {
  if (!isResizing) return;
  const newWidth = Math.max(200, Math.min(500, e.clientX));
  sidebar.style.width = newWidth + 'px';
  sidebar.style.minWidth = newWidth + 'px';
});
document.addEventListener('mouseup', () => {
  if (isResizing) {
    isResizing = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }
});

// ── MCP Server Management ───────────────────────────────────────────
const MCP_SCRIPT_DIR = 'node_modules/@modelcontextprotocol';
let githubToken = '**insertTOKEN';

function parseCommandLine(text) {
  const regex = /"([^"]*)"|'([^']*)'|`([^`]*)`|([^\s]+)/g;
  const tokens = [];
  let match;
  while ((match = regex.exec(text))) {
    tokens.push(match[1] || match[2] || match[3] || match[4]);
  }
  return tokens;
}

function deriveServerNameFromCommand(command, args = []) {
  let base = command;
  if (command.toLowerCase() === 'node' && args.length > 0) {
    base = args[0];
  }
  base = base.split(/[\\/]/).pop().replace(/\.[^/.]+$/, '');
  base = base.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
  if (!base) base = 'mcp-server';
  let name = base;
  let counter = 1;
  while (document.querySelector(`#mcpBody .mcp-item[data-name="${name}"]`)) {
    name = `${base}-${counter++}`;
  }
  return name;
}

function createMcpSidebarItem(name, command, args = [], env = {}) {
  const body = document.getElementById('mcpBody');
  const item = document.createElement('div');
  item.className = 'mcp-item';
  item.dataset.name = name;
  item.dataset.command = command || '';
  item.dataset.args = JSON.stringify(args);
  item.dataset.env = JSON.stringify(env);
  item.innerHTML = `
    <div class="mcp-dot stopped"></div>
    <span class="mcp-name">${name}</span>
    <span class="mcp-tools-count">0 tools</span>
  `;
  const panel = document.getElementById('mcpAddPanel');
  body.insertBefore(item, panel);
  attachMcpItemListeners();
  return item;
}

function attachMcpItemListeners() {
  document.querySelectorAll('.mcp-item').forEach(item => {
    if (item.dataset.bound === 'true') return;
    item.dataset.bound = 'true';
    item.addEventListener('click', async () => {
      const name = item.dataset.name || item.querySelector('.mcp-name').textContent;
      const dot = item.querySelector('.mcp-dot');
      const countEl = item.querySelector('.mcp-tools-count');
      const wasRunning = dot.classList.contains('running');

      if (wasRunning) {
        const res = await fetch(`${BACKEND_URL}/api/mcp/stop`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name })
        });
        if (res.ok) {
          dot.className = 'mcp-dot stopped';
          countEl.textContent = '0 tools';
          appendSystem(`MCP server "${name}" stopped`);
        } else {
          appendError(`Failed to stop "${name}"`);
        }
        return;
      }

      dot.className = 'mcp-dot starting';
      countEl.textContent = 'starting…';

      if (name === 'filesystem' && !workspacePath) {
        dot.className = 'mcp-dot stopped';
        countEl.textContent = '0 tools';
        appendError('Open a workspace folder first before starting the filesystem MCP server');
        return;
      }

      let command = item.dataset.command || 'node';
      let args = JSON.parse(item.dataset.args || '[]');
      let env = JSON.parse(item.dataset.env || '{}');

      if (name === 'filesystem') {
        command = 'node';
        args = [`${MCP_SCRIPT_DIR}/server-filesystem/dist/index.js`, workspacePath];
      } else if (name === 'github') {
        command = 'node';
        args = [`${MCP_SCRIPT_DIR}/server-github/dist/index.js`];
        env = { GITHUB_TOKEN: githubToken };
      } else if (name === 'memory') {
        command = 'node';
        args = [`${MCP_SCRIPT_DIR}/server-memory/dist/index.js`];
      } else if (name === 'shell') {
        command = 'node';
        args = ['shell-mcp-server.js'];
        env = {};
      } else if (!item.dataset.command) {
        dot.className = 'mcp-dot stopped';
        countEl.textContent = '0 tools';
        appendError(`No launch command saved for MCP server "${name}"`);
        return;
      }

      const body = { name, command, args, env };
      const res = await fetch(`${BACKEND_URL}/api/mcp/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        dot.className = 'mcp-dot stopped';
        countEl.textContent = '0 tools';
        appendError(`Failed to start "${name}": ${err.error || res.status}`);
        return;
      }
      const data = await res.json();
      dot.className = 'mcp-dot running';
      countEl.textContent = `${data.toolCount || 0} tools`;
      appendSystem(`MCP server "${name}" started with ${data.toolCount || 0} tools`);
    });
  });
}

async function startMcpServer({ name, command, args = [], env = {} }) {
  let item = document.querySelector(`#mcpBody .mcp-item[data-name="${name}"]`);
  if (!item) {
    item = createMcpSidebarItem(name, command, args, env);
  } else {
    item.dataset.command = command;
    item.dataset.args = JSON.stringify(args);
    item.dataset.env = JSON.stringify(env);
  }

  const dot = item.querySelector('.mcp-dot');
  const countEl = item.querySelector('.mcp-tools-count');
  dot.className = 'mcp-dot starting';
  countEl.textContent = 'starting…';

  const res = await fetch(`${BACKEND_URL}/api/mcp/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, command, args, env })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    dot.className = 'mcp-dot stopped';
    countEl.textContent = '0 tools';
    appendError(`Failed to start "${name}": ${err.error || res.status}`);
    return;
  }
  const data = await res.json();
  dot.className = 'mcp-dot running';
  countEl.textContent = `${data.toolCount || 0} tools`;
  appendSystem(`MCP server "${name}" started with ${data.toolCount || 0} tools`);
}

function showMcpAddPanel(name = '', command = '') {
  if (!mcpAddPanel) return;
  mcpAddPanel.style.display = 'block';
  mcpServerNameInput.value = name || '';
  mcpServerCommandInput.value = command || '';
  mcpServerCommandInput.focus();
}

function hideMcpAddPanel() {
  if (!mcpAddPanel) return;
  mcpAddPanel.style.display = 'none';
}

async function showMcpCatalogBrowser() {
  appendSystem('📦 Opening MCP server catalog…');
  const wrapper = document.createElement('div');
  wrapper.className = 'message ai';
  wrapper.style.maxWidth = '100%';
  wrapper.innerHTML = '<div class="message-body"><h3>📦 MCP Server Catalog</h3><p style="font-size:12px;color:var(--text-muted)">Loading installable MCP servers from the catalog…</p></div>';
  (chatScrollInner || chatArea).appendChild(wrapper);
  scrollChatToBottom();

  try {
    const res = await fetch(`${BACKEND_URL}/api/mcp/catalog`);
    const entries = await res.json();
    const mcpEntries = Array.isArray(entries) ? entries.filter(ext => ext.hasMCP) : [];
    if (!mcpEntries.length) {
      wrapper.innerHTML = '<div class="message-body"><h3>📦 MCP Server Catalog</h3><p style="font-size:12px;color:var(--text-muted)">No MCP-enabled extensions found in the catalog.</p></div>';
      return;
    }

    wrapper.innerHTML = `<div class="message-body"><h3>📦 MCP Server Catalog</h3><p style="font-size:11px;color:var(--text-muted);margin-bottom:8px;">${mcpEntries.length} MCP-enabled entries available. Use the command below to add a custom server.</p></div>`;
    const listEl = document.createElement('div');
    listEl.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin-top:8px;';

    for (const ext of mcpEntries) {
      const item = document.createElement('div');
      item.style.cssText = 'display:flex;align-items:flex-start;gap:10px;padding:10px;border:1px solid var(--border);border-radius:12px;background:var(--bg-tertiary);font-size:12px;';
      item.innerHTML = `
        <div style="width:38px;height:38px;border-radius:12px;background:var(--bg-active);display:flex;align-items:center;justify-content:center;font-size:18px;">${ext.avatarUrl ? `<img src="${ext.avatarUrl}" style="width:100%;height:100%;border-radius:12px;object-fit:cover;"/>` : '🧩'}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-weight:600;color:var(--text-primary);">${ext.name}</div>
          <div style="font-size:11px;color:var(--text-muted);margin:4px 0;">${ext.description || 'No description available.'}</div>
          <div style="font-size:10px;color:var(--text-muted);">ID: ${ext.id} · ${ext.version || 'unknown version'}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;justify-content:center;">
          <button class="btn-mcp-action catalog-add-command" type="button">Add command</button>
          <button class="btn-mcp-action catalog-copy" type="button" data-id="${ext.id}">Copy ID</button>
          ${ext.url ? `<button class="btn-mcp-action btn-cancel catalog-open" type="button" data-url="${ext.url}">Open</button>` : ''}
        </div>
      `;
      item.querySelector('.catalog-add-command').dataset.name = ext.name;
      item.querySelector('.catalog-add-command').dataset.url = ext.url || '';
      item.querySelector('.catalog-copy').dataset.id = ext.id;
      listEl.appendChild(item);
    }

    wrapper.querySelector('.message-body').appendChild(listEl);
    wrapper.querySelectorAll('.catalog-add-command').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.name || '';
        const hint = btn.dataset.url ? `# Catalog entry: ${btn.dataset.url}` : `# Add a launch command for ${name}`;
        showMcpAddPanel(name.replace(/[^a-zA-Z0-9-_]+/g, '-').toLowerCase(), '');
        appendSystem(`Prepared MCP add panel for "${name}". Enter the launch command and click Start Server.`);
      });
    });
    wrapper.querySelectorAll('.catalog-copy').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        navigator.clipboard.writeText(id).then(() => {
          appendSystem(`Copied MCP extension ID: ${id}`);
        }).catch(() => {
          appendError('Failed to copy extension ID.');
        });
      });
    });

    wrapper.querySelectorAll('.catalog-open').forEach(btn => {
      btn.addEventListener('click', () => {
        const url = btn.dataset.url;
        if (ipcRenderer) {
          ipcRenderer.invoke('open-external', url);
        } else {
          window.open(url, '_blank');
        }
      });
    });
  } catch (err) {
    wrapper.innerHTML = `<div class="message-body"><h3>📦 MCP Server Catalog</h3><p style="color:var(--danger);font-size:12px;">Failed to load catalog: ${err.message}</p></div>`;
  }
}

document.addEventListener('click', (event) => {
  if (mcpAddPanel && !mcpAddPanel.contains(event.target) && event.target !== btnAddMcp) {
    hideMcpAddPanel();
  }
});

if (btnAddMcp) {
  btnAddMcp.addEventListener('click', (e) => {
    e.stopPropagation();
    showMcpAddPanel();
  });
}

if (btnCancelMcpAdd) {
  btnCancelMcpAdd.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMcpAddPanel();
  });
}

if (btnStartMcpServer) {
  btnStartMcpServer.addEventListener('click', async (e) => {
    e.stopPropagation();
    const raw = (mcpServerCommandInput?.value || '').trim();
    if (!raw) {
      appendError('Enter the MCP server launch command first.');
      return;
    }
    const tokens = parseCommandLine(raw);
    if (!tokens.length) {
      appendError('Could not parse the MCP command.');
      return;
    }
    const explicitName = (mcpServerNameInput?.value || '').trim();
    const command = tokens[0];
    const args = tokens.slice(1);
    const name = explicitName || deriveServerNameFromCommand(command, args);
    await startMcpServer({ name, command, args, env: {} });
    hideMcpAddPanel();
  });
}

if (btnMcpCatalog) {
  btnMcpCatalog.addEventListener('click', () => {
    showMcpCatalogBrowser();
  });
}

createMcpSidebarItem('shell', 'node', ['shell-mcp-server.js'], {});
attachMcpItemListeners();

async function refreshMcpStatus() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/mcp/status`);
    if (!res.ok) return;
    const servers = await res.json();
    for (const [name, serverInfo] of Object.entries(servers)) {
      let item = document.querySelector(`#mcpBody .mcp-item[data-name="${name}"]`);
      if (!item) {
        item = createMcpSidebarItem(name, serverInfo.config?.command || '', serverInfo.config?.args || [], serverInfo.config?.env || {});
      }
      item.dataset.command = serverInfo.config?.command || item.dataset.command;
      item.dataset.args = JSON.stringify(serverInfo.config?.args || []);
      item.dataset.env = JSON.stringify(serverInfo.config?.env || {});
      const dot = item.querySelector('.mcp-dot');
      const countEl = item.querySelector('.mcp-tools-count');
      if (serverInfo.running) {
        dot.className = 'mcp-dot running';
        countEl.textContent = `${serverInfo.toolCount || 0} tools`;
      } else {
        dot.className = 'mcp-dot stopped';
        countEl.textContent = '0 tools';
      }
    }
  } catch (err) {
    console.log('[MCP] Failed to refresh status:', err.message || err);
  }
}

// ── Auto-check existing connection on startup ──────────────────────
async function checkExistingConnection() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/nango/check-connection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endUserId: CURRENT_USER_ID, providerConfigKey: PROVIDER_CONFIG })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.connected) {
        setConnected(true);
        appendSystem('Restored existing connection');
        return;
      }
    }
  } catch (e) {
    console.log('[Auto-check] No existing connection found');
  }
  // Not connected — ensure UI reflects that
  setConnected(false);
}

checkExistingConnection();
refreshMcpStatus();

// ── Load skills from backend ────────────────────────────────────────
loadSkills();

// ── Initial focus ───────────────────────────────────────────────────
messageInput.focus();
