const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'desktop-app', 'renderer.js');
let content = fs.readFileSync(filePath, 'utf8');

// Normalize to LF for processing
content = content.replace(/\r\n/g, '\n');

let changeCount = 0;

// ── Change 1: hideWelcome() ──
// Old: function hideWelcome() { if (welcomeScreen) welcomeScreen.remove(); }
// New: hide by setting display:none so we can re-show it
const oldHideWelcome = "function hideWelcome() { if (welcomeScreen) welcomeScreen.remove(); }";
const newHideWelcome = `function hideWelcome() {
  const w = document.getElementById('welcomeScreen');
  if (w) w.style.display = 'none';
}
function showWelcome() {
  const w = document.getElementById('welcomeScreen');
  if (w) w.style.display = '';
}`;
if (content.includes(oldHideWelcome)) {
  content = content.replace(oldHideWelcome, newHideWelcome);
  changeCount++;
  console.log('✅ Change 1: hideWelcome updated');
} else {
  console.log('❌ Change 1: hideWelcome not found');
}

// ── Change 2: appendMessage() ──
// Old: simple wrapper with label + body, chatArea.appendChild
// New: ChatGPT-style with .message-content, .ai-avatar, .message-actions with copy button
const oldAppendMessage = `function appendMessage(role, text) {
  hideWelcome();
  const wrapper = document.createElement('div');
  wrapper.className = \`message \${role}\`;
  const label = document.createElement('div');
  label.className = 'message-label';
  label.textContent = role === 'user' ? 'You' : currentModel;
  wrapper.appendChild(label);
  const body = document.createElement('div');
  body.className = 'message-body';
  body.innerHTML = renderMarkdown(text);
  wrapper.appendChild(body);
  chatArea.appendChild(wrapper);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

const newAppendMessage = `function appendMessage(role, text) {
  hideWelcome();
  const wrapper = document.createElement('div');
  wrapper.className = \`message \${role}\`;

  if (role === 'user') {
    const contentWrap = document.createElement('div');
    contentWrap.className = 'message-content';
    contentWrap.innerHTML = renderMarkdown(text);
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

    // Message actions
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
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

if (content.includes(oldAppendMessage)) {
  content = content.replace(oldAppendMessage, newAppendMessage);
  changeCount++;
  console.log('✅ Change 2: appendMessage updated');
} else {
  console.log('❌ Change 2: appendMessage not found');
}

// ── Change 3: createStreamingMessage() ──
// This is a big function. We'll replace the entire function.
const oldCreateStreamingStart = `function createStreamingMessage() {
  hideWelcome();
  const wrapper = document.createElement('div');
  wrapper.className = 'message ai';

  const label = document.createElement('div');
  label.className = 'message-label';
  label.textContent = currentModel;
  wrapper.appendChild(label);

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
  wrapper.appendChild(thinkingBlock);

  // Tool calls block (hidden until we get tool_calls)
  const toolCallsBlock = document.createElement('div');
  toolCallsBlock.className = 'tool-calls-block';
  toolCallsBlock.style.display = 'none';

  const toolCallsHeader = document.createElement('div');
  toolCallsHeader.className = 'tool-calls-header';
  toolCallsHeader.innerHTML = '<span class="tool-icon">🔧</span><span class="tool-label">Tool Calls</span>';
  toolCallsBlock.appendChild(toolCallsHeader);
  wrapper.appendChild(toolCallsBlock);

  // Message body
  const body = document.createElement('div');
  body.className = 'message-body streaming-cursor';
  wrapper.appendChild(body);

  chatArea.appendChild(wrapper);
  chatArea.scrollTop = chatArea.scrollHeight;`;

const newCreateStreamingStart = `function createStreamingMessage() {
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
  chatArea.scrollTop = chatArea.scrollHeight;`;

if (content.includes(oldCreateStreamingStart)) {
  content = content.replace(oldCreateStreamingStart, newCreateStreamingStart);
  changeCount++;
  console.log('✅ Change 3: createStreamingMessage structure updated');
} else {
  console.log('❌ Change 3: createStreamingMessage start not found');
}

// ── Change 4: Return object in createStreamingMessage ──
// Old: return { wrapper, body, thinkingBlock, ...
// New: add contentWrap, actions, finalContentText
const oldReturn = `  return {
    wrapper,
    body,
    thinkingBlock,
    thinkingBody,
    thinkingHeader,
    toolCallsBlock,
    appendContent(text) {
      contentText += text;
      body.innerHTML = renderMarkdown(contentText);
      chatArea.scrollTop = chatArea.scrollHeight;
    },`;

const newReturn = `  return {
    wrapper,
    body,
    contentWrap,
    actions,
    thinkingBlock,
    thinkingBody,
    thinkingHeader,
    toolCallsBlock,
    finalContentText: '',
    appendContent(text) {
      contentText += text;
      finalContentText = contentText;
      body.innerHTML = renderMarkdown(contentText);
      chatArea.scrollTop = chatArea.scrollHeight;
    },`;

if (content.includes(oldReturn)) {
  content = content.replace(oldReturn, newReturn);
  changeCount++;
  console.log('✅ Change 4: Return object updated');
} else {
  console.log('❌ Change 4: Return object not found');
}

// ── Change 5: finalize() method ──
// Old: finalize() { body.classList.remove('streaming-cursor'); this.finishReasoning(); body.innerHTML = ...; chatArea.scrollTop = ...; },
// New: add copy button, show actions
const oldFinalize = `  finalize() {
    body.classList.remove('streaming-cursor');
    this.finishReasoning();
    body.innerHTML = renderMarkdown(contentText);
    chatArea.scrollTop = chatArea.scrollHeight;
  },`;

const newFinalize = `  finalize() {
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
    chatArea.scrollTop = chatArea.scrollHeight;
  },`;

if (content.includes(oldFinalize)) {
  content = content.replace(oldFinalize, newFinalize);
  changeCount++;
  console.log('✅ Change 5: finalize updated');
} else {
  console.log('❌ Change 5: finalize not found');
}

// ── Change 6: _renderToolCalls scrollTop ──
// Old: chatArea.scrollTop = chatArea.scrollHeight; } (inside _renderToolCalls)
// This one is tricky - it's inside _renderToolCalls. Let's leave it as is since
// chatArea.scrollTop still works (chatArea is the scrollable container).

// ── Change 7: appendSystem() ──
const oldAppendSystem = `function appendSystem(text) {
  hideWelcome();
  const el = document.createElement('div');
  el.className = 'message system';
  el.textContent = text;
  chatArea.appendChild(el);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

const newAppendSystem = `function appendSystem(text) {
  hideWelcome();
  const el = document.createElement('div');
  el.className = 'message system';
  el.textContent = text;
  (chatScrollInner || chatArea).appendChild(el);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

if (content.includes(oldAppendSystem)) {
  content = content.replace(oldAppendSystem, newAppendSystem);
  changeCount++;
  console.log('✅ Change 7: appendSystem updated');
} else {
  console.log('❌ Change 7: appendSystem not found');
}

// ── Change 8: appendError() ──
const oldAppendError = `function appendError(text) {
  const el = document.createElement('div');
  el.className = 'message error';
  el.textContent = \`⚠ \${text}\`;
  chatArea.appendChild(el);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

const newAppendError = `function appendError(text) {
  const el = document.createElement('div');
  el.className = 'message error';
  el.textContent = \`⚠ \${text}\`;
  (chatScrollInner || chatArea).appendChild(el);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

if (content.includes(oldAppendError)) {
  content = content.replace(oldAppendError, newAppendError);
  changeCount++;
  console.log('✅ Change 8: appendError updated');
} else {
  console.log('❌ Change 8: appendError not found');
}

// ── Change 9: /clear command at line 1110 ──
const oldClear = "if (cmd === '/clear') { chatHistory = []; chatArea.innerHTML = ''; appendSystem('Chat cleared'); }";
const newClear = "if (cmd === '/clear') { chatHistory = []; if (chatScrollInner) chatScrollInner.innerHTML = ''; else chatArea.innerHTML = ''; appendSystem('Chat cleared'); }";

if (content.includes(oldClear)) {
  content = content.replace(oldClear, newClear);
  changeCount++;
  console.log('✅ Change 9: /clear command updated');
} else {
  console.log('❌ Change 9: /clear command not found');
}

// ── Change 10: Update sendMessage to use chatScrollInner for user messages ──
// The sendMessage function creates user messages inline. Let's find it.
// Actually, sendMessage calls appendMessage for user messages, which we already updated.
// But it also directly creates elements in some cases. Let's check.

// ── Change 11: Update the new chat button to also show welcome ──
// The btnNewChat handler already exists from the earlier update. Let's verify it calls showWelcome.

// Convert back to CRLF for Windows
content = content.replace(/\n/g, '\r\n');

fs.writeFileSync(filePath, content, 'utf8');
console.log(`\nTotal changes applied: ${changeCount}/9`);
