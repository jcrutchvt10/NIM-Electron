// Script to update renderer.js for the new ChatGPT-style UI
// Handles CRLF line endings properly
const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'renderer.js');
let code = fs.readFileSync(filePath, 'utf8');

// Normalize to LF for easier matching, then convert back at the end
const hasCRLF = code.includes('\r\n');
if (hasCRLF) {
  code = code.replace(/\r\n/g, '\n');
}

let changes = 0;

// ═══════════════════════════════════════════════════════════════════
// 1. Add new DOM references after the existing ones
// ═══════════════════════════════════════════════════════════════════
const oldDomRefs = `const sidebarResize = document.getElementById('sidebarResize');\nconst sidebar = document.getElementById('sidebar');`;

const newDomRefs = `const sidebarResize = document.getElementById('sidebarResize');\nconst sidebar = document.getElementById('sidebar');\nconst btnSidebarToggle = document.getElementById('btnSidebarToggle');\nconst btnNewChat = document.getElementById('btnNewChat');\nconst chatScrollInner = document.getElementById('chatScrollInner');`;

if (code.includes(oldDomRefs)) {
  code = code.replace(oldDomRefs, newDomRefs);
  changes++;
  console.log('✅ Added new DOM references');
} else {
  console.log('❌ Could not find DOM references block');
}

// ═══════════════════════════════════════════════════════════════════
// 2. Add sidebar toggle, new chat, and suggestion card handlers
//    Insert after the IPC block
// ═══════════════════════════════════════════════════════════════════
const ipcEnd = `} catch (e) {\n  console.log('[IPC] Not running in Electron, some features disabled');\n}\n\n// ── Fetch Connect session from backend`;

const newHandlers = `} catch (e) {\n  console.log('[IPC] Not running in Electron, some features disabled');\n}\n\n// ── Sidebar Toggle ──────────────────────────────────────────────────\nif (btnSidebarToggle) {\n  btnSidebarToggle.addEventListener('click', () => {\n    sidebar.classList.toggle('collapsed');\n  });\n}\n\n// ── New Chat Button ─────────────────────────────────────────────────\nif (btnNewChat) {\n  btnNewChat.addEventListener('click', () => {\n    chatHistory = [];\n    const target = chatScrollInner || chatArea;\n    target.innerHTML = '';\n    // Re-add welcome screen\n    const welcome = document.createElement('div');\n    welcome.className = 'welcome';\n    welcome.id = 'welcomeScreen';\n    welcome.innerHTML = \`\n      <div class="welcome-logo">\n        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">\n          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>\n        </svg>\n      </div>\n      <h2>What can I help with?</h2>\n      <p>Connect your NVIDIA API key to start chatting with any model on NVIDIA NIM.</p>\n      <div class="welcome-suggestions">\n        <div class="suggestion-card" data-prompt="Explain the key differences between LLaMA 4 and LLaMA 3 models">\n          <div class="suggestion-title">Compare models</div>\n          <div class="suggestion-desc">Explain LLaMA 4 vs LLaMA 3</div>\n        </div>\n        <div class="suggestion-card" data-prompt="Write a Python function that finds all prime numbers up to N using the Sieve of Eratosthenes">\n          <div class="suggestion-title">Write code</div>\n          <div class="suggestion-desc">Sieve of Eratosthenes in Python</div>\n        </div>\n        <div class="suggestion-card" data-prompt="Help me analyze the pros and cons of using microservices vs monolithic architecture">\n          <div class="suggestion-title">Analyze trade-offs</div>\n          <div class="suggestion-desc">Microservices vs monolithic</div>\n        </div>\n        <div class="suggestion-card" data-prompt="Create a creative short story about an AI discovering emotions for the first time">\n          <div class="suggestion-title">Creative writing</div>\n          <div class="suggestion-desc">AI discovering emotions</div>\n        </div>\n      </div>\n      <div class="shortcuts">\n        <div class="shortcut"><kbd>/</kbd> Commands</div>\n        <div class="shortcut"><kbd>Enter</kbd> Send</div>\n        <div class="shortcut"><kbd>Shift+Enter</kbd> New line</div>\n      </div>\n    \`;\n    target.appendChild(welcome);\n    bindSuggestionCards();\n    appendSystem('Chat cleared');\n    messageInput.focus();\n  });\n}\n\n// ── Suggestion Card Click Handlers ──────────────────────────────────\nfunction bindSuggestionCards() {\n  document.querySelectorAll('.suggestion-card[data-prompt]').forEach(card => {\n    card.addEventListener('click', () => {\n      const prompt = card.dataset.prompt;\n      if (prompt && isConnected) {\n        messageInput.value = prompt;\n        autoResizeTextarea();\n        sendMessage();\n      } else if (prompt) {\n        messageInput.value = prompt;\n        autoResizeTextarea();\n        messageInput.focus();\n      }\n    });\n  });\n}\nbindSuggestionCards();\n\n// ── Fetch Connect session from backend`;

if (code.includes(ipcEnd)) {
  code = code.replace(ipcEnd, newHandlers);
  changes++;
  console.log('✅ Added sidebar toggle, new chat, suggestion card handlers');
} else {
  console.log('❌ Could not find IPC end block');
  // Try to find it with different whitespace
  const lines = code.split('\n');
  const ipcLine = lines.findIndex(l => l.includes("Not running in Electron, some features disabled"));
  console.log('  IPC line found at:', ipcLine);
  if (ipcLine > 0) {
    console.log('  Line content:', JSON.stringify(lines[ipcLine]));
    console.log('  Next line:', JSON.stringify(lines[ipcLine+1]));
    console.log('  Next+1:', JSON.stringify(lines[ipcLine+2]));
  }
}

// ═══════════════════════════════════════════════════════════════════
// 3. Update hideWelcome() to hide instead of remove
// ═══════════════════════════════════════════════════════════════════
const oldHideWelcome = `function hideWelcome() {\n  const w = document.getElementById('welcomeScreen');\n  if (w) w.remove();\n}`;

const newHideWelcome = `function hideWelcome() {\n  const w = document.getElementById('welcomeScreen');\n  if (w) w.style.display = 'none';\n}`;

if (code.includes(oldHideWelcome)) {
  code = code.replace(oldHideWelcome, newHideWelcome);
  changes++;
  console.log('✅ Updated hideWelcome()');
} else {
  console.log('❌ Could not find hideWelcome()');
}

// ═══════════════════════════════════════════════════════════════════
// 4. Update appendMessage() to use new ChatGPT-style structure
// ═══════════════════════════════════════════════════════════════════
const oldAppendMessage = `function appendMessage(role, text) {\n  hideWelcome();\n  const wrapper = document.createElement('div');\n  wrapper.className = \`message \${role}\`;\n  const label = document.createElement('div');\n  label.className = 'message-label';\n  label.textContent = role === 'user' ? 'You' : currentModel;\n  wrapper.appendChild(label);\n  const body = document.createElement('div');\n  body.className = 'message-body';\n  body.innerHTML = renderMarkdown(text);\n  wrapper.appendChild(body);\n  chatArea.appendChild(wrapper);\n  chatArea.scrollTop = chatArea.scrollHeight;\n}`;

const newAppendMessage = `function appendMessage(role, text) {\n  hideWelcome();\n  const target = chatScrollInner || chatArea;\n  const wrapper = document.createElement('div');\n  wrapper.className = \`message \${role}\`;\n\n  if (role === 'user') {\n    // User message: green bubble, right-aligned\n    const content = document.createElement('div');\n    content.className = 'message-content';\n    content.innerHTML = renderMarkdown(text);\n    wrapper.appendChild(content);\n  } else {\n    // AI message: avatar + content\n    const avatar = document.createElement('div');\n    avatar.className = 'ai-avatar';\n    avatar.textContent = '✦';\n    wrapper.appendChild(avatar);\n\n    const contentWrap = document.createElement('div');\n    contentWrap.className = 'message-content';\n    contentWrap.innerHTML = renderMarkdown(text);\n    wrapper.appendChild(contentWrap);\n\n    // Message actions (copy button)\n    const actions = document.createElement('div');\n    actions.className = 'message-actions';\n    const copyBtn = document.createElement('button');\n    copyBtn.className = 'message-action-btn';\n    copyBtn.title = 'Copy';\n    copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';\n    copyBtn.addEventListener('click', () => {\n      navigator.clipboard.writeText(text).then(() => {\n        copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';\n        setTimeout(() => {\n          copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';\n        }, 2000);\n      });\n    });\n    actions.appendChild(copyBtn);\n    wrapper.appendChild(actions);\n  }\n\n  target.appendChild(wrapper);\n  chatArea.scrollTop = chatArea.scrollHeight;\n}`;

if (code.includes(oldAppendMessage)) {
  code = code.replace(oldAppendMessage, newAppendMessage);
  changes++;
  console.log('✅ Updated appendMessage()');
} else {
  console.log('❌ Could not find appendMessage()');
}

// ═══════════════════════════════════════════════════════════════════
// 5. Update createStreamingMessage() to use new structure
// ═══════════════════════════════════════════════════════════════════
const oldCreateStreamingStart = `function createStreamingMessage() {\n  hideWelcome();\n  const wrapper = document.createElement('div');\n  wrapper.className = 'message ai';\n  const label = document.createElement('div');\n  label.className = 'message-label';\n  label.textContent = currentModel;\n  wrapper.appendChild(label);`;

const newCreateStreamingStart = `function createStreamingMessage() {\n  hideWelcome();\n  const target = chatScrollInner || chatArea;\n  const wrapper = document.createElement('div');\n  wrapper.className = 'message ai';\n\n  // AI avatar\n  const avatar = document.createElement('div');\n  avatar.className = 'ai-avatar';\n  avatar.textContent = '✦';\n  wrapper.appendChild(avatar);\n\n  // Content wrapper\n  const contentWrap = document.createElement('div');\n  contentWrap.className = 'message-content';\n  wrapper.appendChild(contentWrap);`;

if (code.includes(oldCreateStreamingStart)) {
  code = code.replace(oldCreateStreamingStart, newCreateStreamingStart);
  changes++;
  console.log('✅ Updated createStreamingMessage() start');
} else {
  console.log('❌ Could not find createStreamingMessage() start');
}

// Update thinking block to append to contentWrap
const oldThinkingAppend = `  thinkingBlock.appendChild(thinkingHeader);\n  thinkingBlock.appendChild(thinkingBody);\n  wrapper.appendChild(thinkingBlock);`;

const newThinkingAppend = `  thinkingBlock.appendChild(thinkingHeader);\n  thinkingBlock.appendChild(thinkingBody);\n  contentWrap.appendChild(thinkingBlock);`;

if (code.includes(oldThinkingAppend)) {
  code = code.replace(oldThinkingAppend, newThinkingAppend);
  changes++;
  console.log('✅ Updated thinking block append');
} else {
  console.log('❌ Could not find thinking block append');
}

// Update tool calls block to append to contentWrap
const oldToolCallsAppend = `  toolCallsBlock.appendChild(toolCallsHeader);\n  wrapper.appendChild(toolCallsBlock);`;

const newToolCallsAppend = `  toolCallsBlock.appendChild(toolCallsHeader);\n  contentWrap.appendChild(toolCallsBlock);`;

if (code.includes(oldToolCallsAppend)) {
  code = code.replace(oldToolCallsAppend, newToolCallsAppend);
  changes++;
  console.log('✅ Updated tool calls block append');
} else {
  console.log('❌ Could not find tool calls block append');
}

// Update body append and add message actions
const oldBodyAppend = `  const body = document.createElement('div');\n  body.className = 'message-body streaming-cursor';\n  wrapper.appendChild(body);\n  chatArea.appendChild(wrapper);`;

const newBodyAppend = `  const body = document.createElement('div');\n  body.className = 'message-body streaming-cursor';\n  contentWrap.appendChild(body);\n\n  // Message actions (copy button)\n  const actions = document.createElement('div');\n  actions.className = 'message-actions';\n  const copyBtn = document.createElement('button');\n  copyBtn.className = 'message-action-btn';\n  copyBtn.title = 'Copy';\n  copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';\n  actions.appendChild(copyBtn);\n  wrapper.appendChild(actions);\n\n  target.appendChild(wrapper);`;

if (code.includes(oldBodyAppend)) {
  code = code.replace(oldBodyAppend, newBodyAppend);
  changes++;
  console.log('✅ Updated body append + added message actions');
} else {
  console.log('❌ Could not find body append');
}

// Update return object to include contentWrap
const oldReturnObj = `  return {\n    wrapper, body, thinkingBlock, thinkingBody, thinkingHeader, toolCallsBlock,`;

const newReturnObj = `  // Store reference for copy button\n  let finalContentText = '';\n\n  return {\n    wrapper, body, thinkingBlock, thinkingBody, thinkingHeader, toolCallsBlock, contentWrap,`;

if (code.includes(oldReturnObj)) {
  code = code.replace(oldReturnObj, newReturnObj);
  changes++;
  console.log('✅ Updated return object');
} else {
  console.log('❌ Could not find return object');
}

// Update appendContent to store content for copy
const oldAppendContent = `  appendContent(text) {\n        contentText += text;\n        body.innerHTML = renderMarkdown(contentText);\n        chatArea.scrollTop = chatArea.scrollHeight;\n      },`;

const newAppendContent = `  appendContent(text) {\n        contentText += text;\n        finalContentText = contentText;\n        body.innerHTML = renderMarkdown(contentText);\n        chatArea.scrollTop = chatArea.scrollHeight;\n      },`;

if (code.includes(oldAppendContent)) {
  code = code.replace(oldAppendContent, newAppendContent);
  changes++;
  console.log('✅ Updated appendContent()');
} else {
  console.log('❌ Could not find appendContent()');
}

// Update finalize to set up copy button
const oldFinalize = `  finalize() {\n        body.classList.remove('streaming-cursor');\n        this.finishReasoning();\n        body.innerHTML = renderMarkdown(contentText);\n        chatArea.scrollTop = chatArea.scrollHeight;\n      },`;

const newFinalize = `  finalize() {\n        body.classList.remove('streaming-cursor');\n        this.finishReasoning();\n        body.innerHTML = renderMarkdown(contentText);\n        finalContentText = contentText;\n        // Set up copy button\n        copyBtn.addEventListener('click', () => {\n          navigator.clipboard.writeText(finalContentText).then(() => {\n            copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';\n            setTimeout(() => {\n              copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';\n            }, 2000);\n          });\n        });\n        chatArea.scrollTop = chatArea.scrollHeight;\n      },`;

if (code.includes(oldFinalize)) {
  code = code.replace(oldFinalize, newFinalize);
  changes++;
  console.log('✅ Updated finalize()');
} else {
  console.log('❌ Could not find finalize()');
}

// ═══════════════════════════════════════════════════════════════════
// 6. Update appendSystem() and appendError() to use chatScrollInner
// ═══════════════════════════════════════════════════════════════════
const oldAppendSystem = `function appendSystem(text) {\n  hideWelcome();\n  const el = document.createElement('div');\n  el.className = 'message system';\n  el.textContent = text;\n  chatArea.appendChild(el);\n  chatArea.scrollTop = chatArea.scrollHeight;\n}`;

const newAppendSystem = `function appendSystem(text) {\n  hideWelcome();\n  const target = chatScrollInner || chatArea;\n  const el = document.createElement('div');\n  el.className = 'message system';\n  el.textContent = text;\n  target.appendChild(el);\n  chatArea.scrollTop = chatArea.scrollHeight;\n}`;

if (code.includes(oldAppendSystem)) {
  code = code.replace(oldAppendSystem, newAppendSystem);
  changes++;
  console.log('✅ Updated appendSystem()');
} else {
  console.log('❌ Could not find appendSystem()');
}

const oldAppendError = `function appendError(text) {\n  const el = document.createElement('div');\n  el.className = 'message error';\n  el.textContent = \`⚠ \${text}\`;\n  chatArea.appendChild(el);\n  chatArea.scrollTop = chatArea.scrollHeight;\n}`;

const newAppendError = `function appendError(text) {\n  const target = chatScrollInner || chatArea;\n  const el = document.createElement('div');\n  el.className = 'message error';\n  el.textContent = \`⚠ \${text}\`;\n  target.appendChild(el);\n  chatArea.scrollTop = chatArea.scrollHeight;\n}`;

if (code.includes(oldAppendError)) {
  code = code.replace(oldAppendError, newAppendError);
  changes++;
  console.log('✅ Updated appendError()');
} else {
  console.log('❌ Could not find appendError()');
}

// ═══════════════════════════════════════════════════════════════════
// 7. Update /clear commands to use chatScrollInner
// ═══════════════════════════════════════════════════════════════════
// In slash popup click handler
const oldClear1 = `else if (cmd === '/clear') {\n    chatHistory = [];\n    chatArea.innerHTML = '';\n    appendSystem('Chat cleared');`;

const newClear1 = `else if (cmd === '/clear') {\n    chatHistory = [];\n    if (chatScrollInner) chatScrollInner.innerHTML = '';\n    else chatArea.innerHTML = '';\n    appendSystem('Chat cleared');`;

if (code.includes(oldClear1)) {
  code = code.replace(oldClear1, newClear1);
  changes++;
  console.log('✅ Updated /clear in slash popup');
} else {
  console.log('❌ Could not find /clear in slash popup');
}

// In handleSlashCommand
const oldClear2 = `case '/clear':\n      chatHistory = [];\n      chatArea.innerHTML = '';\n      appendSystem('Chat cleared');`;

const newClear2 = `case '/clear':\n      chatHistory = [];\n      if (chatScrollInner) chatScrollInner.innerHTML = '';\n      else chatArea.innerHTML = '';\n      appendSystem('Chat cleared');`;

if (code.includes(oldClear2)) {
  code = code.replace(oldClear2, newClear2);
  changes++;
  console.log('✅ Updated /clear in handleSlashCommand');
} else {
  console.log('❌ Could not find /clear in handleSlashCommand');
}

// ═══════════════════════════════════════════════════════════════════
// 8. Update showCatalogBrowser to use chatScrollInner
// ═══════════════════════════════════════════════════════════════════
// Find the catalog browser chatArea.appendChild
const catalogOld = `chatArea.appendChild(wrapper);\n  chatArea.scrollTop = chatArea.scrollHeight;\n\n  fetch`;
const catalogNew = `(chatScrollInner || chatArea).appendChild(wrapper);\n  chatArea.scrollTop = chatArea.scrollHeight;\n\n  fetch`;

if (code.includes(catalogOld)) {
  code = code.replace(catalogOld, catalogNew);
  changes++;
  console.log('✅ Updated showCatalogBrowser()');
} else {
  console.log('❌ Could not find showCatalogBrowser append');
}

// ═══════════════════════════════════════════════════════════════════
// 9. Update the file tree click handler that uses appendMessage
//     (it shows file contents as AI message - should work with new structure)
// ═══════════════════════════════════════════════════════════════════
// The file tree click handler calls appendMessage('ai', ...) which is already updated.
// No additional change needed.

// ═══════════════════════════════════════════════════════════════════
// Convert back to CRLF if original was CRLF
// ═══════════════════════════════════════════════════════════════════
if (hasCRLF) {
  code = code.replace(/\n/g, '\r\n');
}

fs.writeFileSync(filePath, code, 'utf8');
console.log(`\nrenderer.js updated! ${changes} changes applied.`);

// Final verification
const finalCode = fs.readFileSync(filePath, 'utf8');
const checks = [
  ['btnSidebarToggle DOM ref', finalCode.includes("getElementById('btnSidebarToggle')")],
  ['btnNewChat DOM ref', finalCode.includes("getElementById('btnNewChat')")],
  ['chatScrollInner DOM ref', finalCode.includes("getElementById('chatScrollInner')")],
  ['ai-avatar class', finalCode.includes("className = 'ai-avatar'")],
  ['message-content class', finalCode.includes("className = 'message-content'")],
  ['message-actions class', finalCode.includes("className = 'message-actions'")],
  ['bindSuggestionCards', finalCode.includes('bindSuggestionCards')],
  ['hideWelcome display:none', finalCode.includes("w.style.display = 'none'")],
  ['sidebar toggle', finalCode.includes('sidebar.classList.toggle')],
  ['copy button SVG', finalCode.includes('message-action-btn')],
];

console.log('\nFinal verification:');
checks.forEach(([name, passed]) => {
  console.log(`  ${passed ? '✅' : '❌'} ${name}`);
});
