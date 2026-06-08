// Script to update renderer.js for the new ChatGPT-style UI
const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'renderer.js');
let code = fs.readFileSync(filePath, 'utf8');

// ═══════════════════════════════════════════════════════════════════
// 1. Add new DOM references after the existing ones
// ═══════════════════════════════════════════════════════════════════
const oldDomRefs = `const sidebarResize = document.getElementById('sidebarResize');
const sidebar = document.getElementById('sidebar');`;

const newDomRefs = `const sidebarResize = document.getElementById('sidebarResize');
const sidebar = document.getElementById('sidebar');
const btnSidebarToggle = document.getElementById('btnSidebarToggle');
const btnNewChat = document.getElementById('btnNewChat');
const chatScrollInner = document.getElementById('chatScrollInner');`;

code = code.replace(oldDomRefs, newDomRefs);

// ═══════════════════════════════════════════════════════════════════
// 2. Add sidebar toggle, new chat, and suggestion card handlers
//    Insert after the IPC block and before fetchConnectSession
// ═══════════════════════════════════════════════════════════════════
const ipcBlock = `} catch (e) {
  console.log('[IPC] Not running in Electron, some features disabled');
}

// ── Fetch Connect session from backend`;

const ipcBlockNew = `} catch (e) {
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
    if (chatScrollInner) {
      chatScrollInner.innerHTML = '';
      // Re-add welcome screen
      const welcome = document.createElement('div');
      welcome.className = 'welcome';
      welcome.id = 'welcomeScreen';
      welcome.innerHTML = \`
        <div class="welcome-logo">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
        </div>
        <h2>What can I help with?</h2>
        <p>Connect your NVIDIA API key to start chatting with any model on NVIDIA NIM.</p>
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
      \`;
      chatScrollInner.appendChild(welcome);
      // Re-bind suggestion card handlers
      bindSuggestionCards();
      // Update the welcomeScreen reference
      window.welcomeScreen = welcome;
    } else {
      chatArea.innerHTML = '';
    }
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

// ── Fetch Connect session from backend`;

code = code.replace(ipcBlock, ipcBlockNew);

// ═══════════════════════════════════════════════════════════════════
// 3. Update hideWelcome() to hide instead of remove
// ═══════════════════════════════════════════════════════════════════
const oldHideWelcome = `function hideWelcome() {
  const w = document.getElementById('welcomeScreen');
  if (w) w.remove();
}`;

const newHideWelcome = `function hideWelcome() {
  const w = document.getElementById('welcomeScreen');
  if (w) w.style.display = 'none';
}`;

code = code.replace(oldHideWelcome, newHideWelcome);

// ═══════════════════════════════════════════════════════════════════
// 4. Update appendMessage() to use new ChatGPT-style structure
// ═══════════════════════════════════════════════════════════════════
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
  const target = chatScrollInner || chatArea;
  const wrapper = document.createElement('div');
  wrapper.className = \`message \${role}\`;

  if (role === 'user') {
    // User message: green bubble, right-aligned
    const content = document.createElement('div');
    content.className = 'message-content';
    content.innerHTML = renderMarkdown(text);
    wrapper.appendChild(content);
  } else {
    // AI message: avatar + content
    const avatar = document.createElement('div');
    avatar.className = 'ai-avatar';
    avatar.textContent = '✦';
    wrapper.appendChild(avatar);

    const contentWrap = document.createElement('div');
    contentWrap.className = 'message-content';
    contentWrap.innerHTML = renderMarkdown(text);
    wrapper.appendChild(contentWrap);

    // Message actions (copy button)
    const actions = document.createElement('div');
    actions.className = 'message-actions';
    const copyBtn = document.createElement('button');
    copyBtn.className = 'message-action-btn';
    copyBtn.title = 'Copy';
    copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(text).then(() => {
        copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
        setTimeout(() => {
          copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
        }, 2000);
      });
    });
    actions.appendChild(copyBtn);
    wrapper.appendChild(actions);
  }

  target.appendChild(wrapper);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

code = code.replace(oldAppendMessage, newAppendMessage);

// ═══════════════════════════════════════════════════════════════════
// 5. Update createStreamingMessage() to use new structure
// ═══════════════════════════════════════════════════════════════════
const oldCreateStreamingStart = `function createStreamingMessage() {
  hideWelcome();
  const wrapper = document.createElement('div');
  wrapper.className = 'message ai';
  const label = document.createElement('div');
  label.className = 'message-label';
  label.textContent = currentModel;
  wrapper.appendChild(label);`;

const newCreateStreamingStart = `function createStreamingMessage() {
  hideWelcome();
  const target = chatScrollInner || chatArea;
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
  wrapper.appendChild(contentWrap);`;

code = code.replace(oldCreateStreamingStart, newCreateStreamingStart);

// Now update the thinking/tool/body blocks to append to contentWrap instead of wrapper
// and use contentWrap as the parent for body

// Update: thinking block appended to contentWrap
const oldThinkingAppend = `  thinkingBlock.appendChild(thinkingHeader);
  thinkingBlock.appendChild(thinkingBody);
  wrapper.appendChild(thinkingBlock);`;

const newThinkingAppend = `  thinkingBlock.appendChild(thinkingHeader);
  thinkingBlock.appendChild(thinkingBody);
  contentWrap.appendChild(thinkingBlock);`;

code = code.replace(oldThinkingAppend, newThinkingAppend);

// Update: tool calls block appended to contentWrap
const oldToolCallsAppend = `  toolCallsBlock.appendChild(toolCallsHeader);
  wrapper.appendChild(toolCallsBlock);`;

const newToolCallsAppend = `  toolCallsBlock.appendChild(toolCallsHeader);
  contentWrap.appendChild(toolCallsBlock);`;

code = code.replace(oldToolCallsAppend, newToolCallsAppend);

// Update: body appended to contentWrap
const oldBodyAppend = `  const body = document.createElement('div');
  body.className = 'message-body streaming-cursor';
  wrapper.appendChild(body);
  chatArea.appendChild(wrapper);`;

const newBodyAppend = `  const body = document.createElement('div');
  body.className = 'message-body streaming-cursor';
  contentWrap.appendChild(body);

  // Message actions (copy + regenerate)
  const actions = document.createElement('div');
  actions.className = 'message-actions';
  const copyBtn = document.createElement('button');
  copyBtn.className = 'message-action-btn';
  copyBtn.title = 'Copy';
  copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  actions.appendChild(copyBtn);
  wrapper.appendChild(actions);

  target.appendChild(wrapper);`;

code = code.replace(oldBodyAppend, newBodyAppend);

// Update the return object to include contentWrap reference and update copy button on finalize
const oldReturnObj = `  return {
    wrapper, body, thinkingBlock, thinkingBody, thinkingHeader, toolCallsBlock,`;

const newReturnObj = `  // Store reference for copy button update
  let finalContentText = '';

  return {
    wrapper, body, thinkingBlock, thinkingBody, thinkingHeader, toolCallsBlock, contentWrap,`;

code = code.replace(oldReturnObj, newReturnObj);

// Update appendContent to also store content for copy
const oldAppendContent = `  appendContent(text) {
        contentText += text;
        body.innerHTML = renderMarkdown(contentText);
        chatArea.scrollTop = chatArea.scrollHeight;
      },`;

const newAppendContent = `  appendContent(text) {
        contentText += text;
        finalContentText = contentText;
        body.innerHTML = renderMarkdown(contentText);
        chatArea.scrollTop = chatArea.scrollHeight;
      },`;

code = code.replace(oldAppendContent, newAppendContent);

// Update finalize to set up copy button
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
        // Set up copy button
        copyBtn.addEventListener('click', () => {
          navigator.clipboard.writeText(finalContentText).then(() => {
            copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
            setTimeout(() => {
              copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
            }, 2000);
          });
        });
        chatArea.scrollTop = chatArea.scrollHeight;
      },`;

code = code.replace(oldFinalize, newFinalize);

// ═══════════════════════════════════════════════════════════════════
// 6. Update appendSystem() and appendError() to use chatScrollInner
// ═══════════════════════════════════════════════════════════════════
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
  const target = chatScrollInner || chatArea;
  const el = document.createElement('div');
  el.className = 'message system';
  el.textContent = text;
  target.appendChild(el);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

code = code.replace(oldAppendSystem, newAppendSystem);

const oldAppendError = `function appendError(text) {
  const el = document.createElement('div');
  el.className = 'message error';
  el.textContent = \`⚠ \${text}\`;
  chatArea.appendChild(el);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

const newAppendError = `function appendError(text) {
  const target = chatScrollInner || chatArea;
  const el = document.createElement('div');
  el.className = 'message error';
  el.textContent = \`⚠ \${text}\`;
  target.appendChild(el);
  chatArea.scrollTop = chatArea.scrollHeight;
}`;

code = code.replace(oldAppendError, newAppendError);

// ═══════════════════════════════════════════════════════════════════
// 7. Update setConnected() placeholder text
// ═══════════════════════════════════════════════════════════════════
const oldSetConnected = `function setConnected(connected) {
  isConnected = connected;
  statusDot.classList.toggle('connected', connected);
  statusText.textContent = connected ? 'Connected' : 'Disconnected';
  btnConnect.textContent = connected ? 'Connected ✓' : 'Connect';
  btnConnect.classList.toggle('connected', connected);
  messageInput.disabled = !connected;
  btnSend.disabled = !connected;
  messageInput.placeholder = connected ? \`Message NIM (\${activeSkill} mode)…\` : 'Connect to start chatting…';
  if (connected) {
    fetchModels();
  }
}`;

const newSetConnected = `function setConnected(connected) {
  isConnected = connected;
  statusDot.classList.toggle('connected', connected);
  statusText.textContent = connected ? 'Connected' : 'Disconnected';
  btnConnect.textContent = connected ? 'Connected ✓' : 'Connect';
  btnConnect.classList.toggle('connected', connected);
  messageInput.disabled = !connected;
  btnSend.disabled = !connected;
  messageInput.placeholder = connected ? \`Message NIM (\${activeSkill} mode)…\` : 'Connect to start chatting…';
  if (connected) {
    fetchModels();
  }
}`;

// setConnected is already fine - no change needed, but let's make sure the placeholder
// matches the new UI style. Actually it's fine as-is.

// ═══════════════════════════════════════════════════════════════════
// 8. Update /clear command to use chatScrollInner
// ═══════════════════════════════════════════════════════════════════
// There are multiple places where chatArea.innerHTML = '' is used for clearing.
// We need to update them to clear chatScrollInner instead.

// In the slash popup click handler
code = code.replace(
  /else if \(cmd === '\/clear'\) \{\s+chatHistory = \[\];\s+chatArea\.innerHTML = '';\s+appendSystem\('Chat cleared'\);/,
  `else if (cmd === '/clear') {
    chatHistory = [];
    if (chatScrollInner) chatScrollInner.innerHTML = '';
    else chatArea.innerHTML = '';
    appendSystem('Chat cleared');`
);

// In the handleSlashCommand function
code = code.replace(
  /case '\/clear':\s+chatHistory = \[\];\s+chatArea\.innerHTML = '';\s+appendSystem\('Chat cleared'\);/,
  `case '/clear':
      chatHistory = [];
      if (chatScrollInner) chatScrollInner.innerHTML = '';
      else chatArea.innerHTML = '';
      appendSystem('Chat cleared');`
);

// ═══════════════════════════════════════════════════════════════════
// 9. Update showCatalogBrowser to use chatScrollInner
// ═══════════════════════════════════════════════════════════════════
// The catalog browser appends to chatArea - update to chatScrollInner
code = code.replace(
  "chatArea.appendChild(wrapper);\n  chatArea.scrollTop = chatArea.scrollHeight;\n\n  fetch(`${BACKEND_URL}/api/skills/catalog`)",
  "const target = chatScrollInner || chatArea;\n  target.appendChild(wrapper);\n  chatArea.scrollTop = chatArea.scrollHeight;\n\n  fetch(`${BACKEND_URL}/api/skills/catalog`)"
);

// ═══════════════════════════════════════════════════════════════════
// 10. Update setActiveSkill placeholder
// ═══════════════════════════════════════════════════════════════════
const oldPlaceholder = "messageInput.placeholder = `Message NIM (${name} mode)…`;";
const newPlaceholder = "messageInput.placeholder = `Message NIM (${name} mode)…`;";
// This is already fine, no change needed.

// ═══════════════════════════════════════════════════════════════════
// 11. Update sidebar section toggle to use new IDs
// ═══════════════════════════════════════════════════════════════════
// The existing code uses querySelectorAll('.sidebar-section-header') which
// should still work with the new HTML. Let's verify the toggle logic works
// with the new structure where headers have IDs like workspaceToggle, etc.
// The existing code looks for header.nextElementSibling which should work
// since the body div follows the header div in the new HTML.
// No change needed here.

// ═══════════════════════════════════════════════════════════════════
// Write the updated file
// ═══════════════════════════════════════════════════════════════════
fs.writeFileSync(filePath, code, 'utf8');
console.log('renderer.js updated successfully!');

// Verify key changes
const checks = [
  ['btnSidebarToggle', code.includes('btnSidebarToggle')],
  ['btnNewChat', code.includes('btnNewChat')],
  ['chatScrollInner', code.includes('chatScrollInner')],
  ['ai-avatar', code.includes("className = 'ai-avatar'")],
  ['message-content', code.includes("className = 'message-content'")],
  ['message-actions', code.includes("className = 'message-actions'")],
  ['suggestion-card', code.includes('bindSuggestionCards')],
  ['hideWelcome display:none', code.includes("w.style.display = 'none'")],
  ['sidebar toggle handler', code.includes('sidebar.classList.toggle')],
];

console.log('\nVerification:');
checks.forEach(([name, passed]) => {
  console.log(`  ${passed ? '✅' : '❌'} ${name}`);
});
