const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'desktop-app', 'renderer.js');
let content = fs.readFileSync(filePath, 'utf8');

// Normalize to LF for processing
content = content.replace(/\r\n/g, '\n');

const lines = content.split('\n');
let changeCount = 0;

function getLine(idx) { return lines[idx] || ''; }
function setLine(idx, val) { lines[idx] = val; }

// ── Change 1: hideWelcome() — already done, verify ──
const hideWelcomeIdx = lines.findIndex(l => l.includes('function hideWelcome()'));
if (hideWelcomeIdx >= 0) {
  const l = lines[hideWelcomeIdx];
  if (l.includes("welcomeScreen.remove()")) {
    // Replace lines hideWelcomeIdx through hideWelcomeIdx+1
    lines[hideWelcomeIdx] = "function hideWelcome() {";
    lines[hideWelcomeIdx + 1] = "  const w = document.getElementById('welcomeScreen');";
    lines.splice(hideWelcomeIdx + 2, 0,
      "  if (w) w.style.display = 'none';",
      "}",
      "function showWelcome() {",
      "  const w = document.getElementById('welcomeScreen');",
      "  if (w) w.style.display = '';",
      "}"
    );
    changeCount++;
    console.log('✅ Change 1: hideWelcome updated');
  } else {
    console.log('⏭️  Change 1: already updated');
  }
}

// ── Change 2: appendMessage() — line 399 (0-indexed: 398) ──
const appendMsgIdx = lines.findIndex(l => l.includes('function appendMessage(role, text)'));
if (appendMsgIdx >= 0) {
  // Find the end of this function (next line that starts with 'function' or is empty after })
  let endIdx = appendMsgIdx + 1;
  while (endIdx < lines.length) {
    const l = lines[endIdx];
    if (l === '}' && (endIdx + 1 >= lines.length || lines[endIdx + 1] === '' || lines[endIdx + 1].startsWith('function') || lines[endIdx + 1].startsWith('//'))) {
      endIdx++;
      break;
    }
    endIdx++;
  }
  // Actually find the closing brace
  let braceCount = 0;
  let funcEnd = appendMsgIdx;
  for (let i = appendMsgIdx; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') braceCount++;
      if (ch === '}') braceCount--;
    }
    if (braceCount === 0 && i > appendMsgIdx) {
      funcEnd = i + 1;
      break;
    }
  }

  const newAppendMessage = [
    "function appendMessage(role, text) {",
    "  hideWelcome();",
    "  const wrapper = document.createElement('div');",
    "  wrapper.className = `message ${role}`;",
    "",
    "  if (role === 'user') {",
    "    const contentWrap = document.createElement('div');",
    "    contentWrap.className = 'message-content';",
    "    contentWrap.innerHTML = renderMarkdown(text);",
    "    wrapper.appendChild(contentWrap);",
    "  } else {",
    "    const avatar = document.createElement('div');",
    "    avatar.className = 'ai-avatar';",
    "    avatar.textContent = '✦';",
    "    wrapper.appendChild(avatar);",
    "",
    "    const contentWrap = document.createElement('div');",
    "    contentWrap.className = 'message-content';",
    "    const body = document.createElement('div');",
    "    body.className = 'message-body';",
    "    body.innerHTML = renderMarkdown(text);",
    "    contentWrap.appendChild(body);",
    "",
    "    const actions = document.createElement('div');",
    "    actions.className = 'message-actions';",
    "    const copyBtn = document.createElement('button');",
    "    copyBtn.className = 'message-action-btn';",
    "    copyBtn.innerHTML = '<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"9\" y=\"9\" width=\"13\" height=\"13\" rx=\"2\"/><path d=\"M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1\"/></svg>';",
    "    copyBtn.title = 'Copy';",
    "    copyBtn.addEventListener('click', () => {",
    "      navigator.clipboard.writeText(text).then(() => {",
    "        copyBtn.innerHTML = '<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><polyline points=\"20 6 9 17 4 12\"/></svg>';",
    "        setTimeout(() => {",
    "          copyBtn.innerHTML = '<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"9\" y=\"9\" width=\"13\" height=\"13\" rx=\"2\"/><path d=\"M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1\"/></svg>';",
    "        }, 2000);",
    "      });",
    "    });",
    "    actions.appendChild(copyBtn);",
    "    contentWrap.appendChild(actions);",
    "    wrapper.appendChild(contentWrap);",
    "  }",
    "",
    "  (chatScrollInner || chatArea).appendChild(wrapper);",
    "  chatArea.scrollTop = chatArea.scrollHeight;",
    "}"
  ];

  lines.splice(appendMsgIdx, funcEnd - appendMsgIdx, ...newAppendMessage);
  changeCount++;
  console.log(`✅ Change 2: appendMessage updated (lines ${appendMsgIdx+1}-${funcEnd})`);
}

// ── Change 3: createStreamingMessage() ──
const createStreamIdx = lines.findIndex(l => l.includes('function createStreamingMessage()'));
if (createStreamIdx >= 0) {
  // Find the end of this function
  let braceCount = 0;
  let funcEnd = createStreamIdx;
  for (let i = createStreamIdx; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') braceCount++;
      if (ch === '}') braceCount--;
    }
    if (braceCount === 0 && i > createStreamIdx) {
      funcEnd = i + 1;
      break;
    }
  }

  // Find the line with "chatArea.appendChild(wrapper);" inside createStreamingMessage
  let chatAreaAppendIdx = -1;
  for (let i = createStreamIdx; i < funcEnd; i++) {
    if (lines[i].includes('chatArea.appendChild(wrapper);')) {
      chatAreaAppendIdx = i;
      break;
    }
  }

  // Replace the first part (up to and including chatArea.appendChild(wrapper); chatArea.scrollTop...)
  let partEndIdx = chatAreaAppendIdx + 1;
  // Find the blank line after scrollTop
  while (partEndIdx < funcEnd && lines[partEndIdx] !== '') {
    partEndIdx++;
  }
  partEndIdx++; // include the blank line

  const newFirstPart = [
    "function createStreamingMessage() {",
    "  hideWelcome();",
    "  const wrapper = document.createElement('div');",
    "  wrapper.className = 'message ai';",
    "",
    "  // AI avatar",
    "  const avatar = document.createElement('div');",
    "  avatar.className = 'ai-avatar';",
    "  avatar.textContent = '✦';",
    "  wrapper.appendChild(avatar);",
    "",
    "  // Content wrapper",
    "  const contentWrap = document.createElement('div');",
    "  contentWrap.className = 'message-content';",
    "",
    "  // Thinking/reasoning block (hidden until we get reasoning_content)",
    "  const thinkingBlock = document.createElement('div');",
    "  thinkingBlock.className = 'thinking-block';",
    "  thinkingBlock.style.display = 'none';",
    "",
    "  const thinkingHeader = document.createElement('div');",
    "  thinkingHeader.className = 'thinking-header';",
    "  thinkingHeader.innerHTML = '<span class=\"thinking-icon\">💭</span><span class=\"thinking-label\">Thinking</span><span class=\"thinking-timer\"></span><span class=\"thinking-chevron\">▼</span>';",
    "",
    "  const thinkingBody = document.createElement('div');",
    "  thinkingBody.className = 'thinking-body';",
    "",
    "  thinkingBlock.appendChild(thinkingHeader);",
    "  thinkingBlock.appendChild(thinkingBody);",
    "  contentWrap.appendChild(thinkingBlock);",
    "",
    "  // Tool calls block (hidden until we get tool_calls)",
    "  const toolCallsBlock = document.createElement('div');",
    "  toolCallsBlock.className = 'tool-calls-block';",
    "  toolCallsBlock.style.display = 'none';",
    "",
    "  const toolCallsHeader = document.createElement('div');",
    "  toolCallsHeader.className = 'tool-calls-header';",
    "  toolCallsHeader.innerHTML = '<span class=\"tool-icon\">🔧</span><span class=\"tool-label\">Tool Calls</span>';",
    "  toolCallsBlock.appendChild(toolCallsHeader);",
    "  contentWrap.appendChild(toolCallsBlock);",
    "",
    "  // Message body",
    "  const body = document.createElement('div');",
    "  body.className = 'message-body streaming-cursor';",
    "  contentWrap.appendChild(body);",
    "",
    "  // Message actions (will be populated on finalize)",
    "  const actions = document.createElement('div');",
    "  actions.className = 'message-actions';",
    "  actions.style.display = 'none';",
    "  contentWrap.appendChild(actions);",
    "",
    "  wrapper.appendChild(contentWrap);",
    "  (chatScrollInner || chatArea).appendChild(wrapper);",
    "  chatArea.scrollTop = chatArea.scrollHeight;",
    ""
  ];

  lines.splice(createStreamIdx, partEndIdx - createStreamIdx, ...newFirstPart);
  changeCount++;
  console.log(`✅ Change 3: createStreamingMessage structure updated (lines ${createStreamIdx+1}-${partEndIdx+1})`);
}

// ── Change 4: Return object in createStreamingMessage ──
// After the first part replacement, line numbers shifted. Re-find.
const createStreamIdx2 = lines.findIndex(l => l.includes('function createStreamingMessage()'));
if (createStreamIdx2 >= 0) {
  // Find "return {" inside this function
  let returnIdx = -1;
  let braceCount2 = 0;
  let funcEnd2 = createStreamIdx2;
  for (let i = createStreamIdx2; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') braceCount2++;
      if (ch === '}') braceCount2--;
    }
    if (braceCount2 === 0 && i > createStreamIdx2) {
      funcEnd2 = i + 1;
      break;
    }
    if (lines[i].trim() === 'return {' && returnIdx === -1) {
      returnIdx = i;
    }
  }

  if (returnIdx >= 0) {
    // Find the end of the return object (the closing } of return)
    let returnEndIdx = returnIdx;
    let rb = 0;
    for (let i = returnIdx; i < funcEnd2; i++) {
      for (const ch of lines[i]) {
        if (ch === '{') rb++;
        if (ch === '}') rb--;
      }
      if (rb === 0 && i > returnIdx) {
        returnEndIdx = i + 1;
        break;
      }
    }

    // Find the line with "appendContent(text) {" inside return
    let appendContentIdx = -1;
    for (let i = returnIdx; i < returnEndIdx; i++) {
      if (lines[i].includes('appendContent(text) {')) {
        appendContentIdx = i;
        break;
      }
    }

    if (appendContentIdx >= 0) {
      // Replace the return object header and appendContent line
      const newReturnHeader = "  return {";
      const newAppendContentLine = "    appendContent(text) {";
      const newFinalContentLine = "      finalContentText = contentText;";

      lines[returnIdx] = newReturnHeader;
      // Insert contentWrap, actions, finalContentText after wrapper and body
      let insertIdx = returnIdx + 1;
      // Find where to insert (after wrapper, body lines)
      while (insertIdx < returnEndIdx && !lines[insertIdx].includes('thinkingBlock,')) {
        insertIdx++;
      }
      lines.splice(insertIdx, 0, "    contentWrap,", "    actions,");
      // Adjust indices after splice
      returnEndIdx += 2;
      appendContentIdx += 2;

      // Update appendContent to add finalContentText tracking
      const origAppendContent = lines[appendContentIdx + 1]; // "contentText += text;"
      const nextLine = lines[appendContentIdx + 2]; // "body.innerHTML = ..."
      lines[appendContentIdx] = "    appendContent(text) {";
      lines[appendContentIdx + 1] = "      contentText += text;";
      lines.splice(appendContentIdx + 2, 0, "      finalContentText = contentText;");

      changeCount++;
      console.log(`✅ Change 4: Return object updated`);
    }
  }
}

// ── Change 5: finalize() method ──
// Find finalize inside createStreamingMessage's return object
const createStreamIdx3 = lines.findIndex(l => l.includes('function createStreamingMessage()'));
if (createStreamIdx3 >= 0) {
  let braceCount3 = 0;
  let funcEnd3 = createStreamIdx3;
  for (let i = createStreamIdx3; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') braceCount3++;
      if (ch === '}') braceCount3--;
    }
    if (braceCount3 === 0 && i > createStreamIdx3) {
      funcEnd3 = i + 1;
      break;
    }
  }

  // Find finalize() inside the return object
  let finalizeIdx = -1;
  for (let i = createStreamIdx3; i < funcEnd3; i++) {
    if (lines[i].includes('finalize() {')) {
      finalizeIdx = i;
      break;
    }
  }

  if (finalizeIdx >= 0) {
    // Find the end of finalize method
    let fb = 0;
    let finalizeEnd = finalizeIdx;
    for (let i = finalizeIdx; i < funcEnd3; i++) {
      for (const ch of lines[i]) {
        if (ch === '{') fb++;
        if (ch === '}') fb--;
      }
      if (fb === 0 && i > finalizeIdx) {
        finalizeEnd = i + 1;
        break;
      }
    }

    const newFinalize = [
      "  finalize() {",
      "    body.classList.remove('streaming-cursor');",
      "    this.finishReasoning();",
      "    body.innerHTML = renderMarkdown(contentText);",
      "    finalContentText = contentText;",
      "    // Show message actions with copy button",
      "    actions.style.display = '';",
      "    actions.innerHTML = '';",
      "    const copyBtn = document.createElement('button');",
      "    copyBtn.className = 'message-action-btn';",
      "    copyBtn.innerHTML = '<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"9\" y=\"9\" width=\"13\" height=\"13\" rx=\"2\"/><path d=\"M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1\"/></svg>';",
      "    copyBtn.title = 'Copy';",
      "    copyBtn.addEventListener('click', () => {",
      "      navigator.clipboard.writeText(contentText).then(() => {",
      "        copyBtn.innerHTML = '<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><polyline points=\"20 6 9 17 4 12\"/></svg>';",
      "        setTimeout(() => {",
      "          copyBtn.innerHTML = '<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"9\" y=\"9\" width=\"13\" height=\"13\" rx=\"2\"/><path d=\"M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1\"/></svg>';",
      "        }, 2000);",
      "      });",
      "    });",
      "    actions.appendChild(copyBtn);",
      "    chatArea.scrollTop = chatArea.scrollHeight;",
      "  },"
    ];

    lines.splice(finalizeIdx, finalizeEnd - finalizeIdx, ...newFinalize);
    changeCount++;
    console.log(`✅ Change 5: finalize updated (lines ${finalizeIdx+1}-${finalizeEnd+1})`);
  }
}

// ── Change 6: appendSystem() ──
const appendSysIdx = lines.findIndex(l => l.includes('function appendSystem(text)'));
if (appendSysIdx >= 0) {
  let braceCount6 = 0;
  let funcEnd6 = appendSysIdx;
  for (let i = appendSysIdx; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') braceCount6++;
      if (ch === '}') braceCount6--;
    }
    if (braceCount6 === 0 && i > appendSysIdx) {
      funcEnd6 = i + 1;
      break;
    }
  }

  // Find chatArea.appendChild inside this function
  let chatAreaAppendSysIdx = -1;
  for (let i = appendSysIdx; i < funcEnd6; i++) {
    if (lines[i].includes('chatArea.appendChild(el);')) {
      chatAreaAppendSysIdx = i;
      break;
    }
  }

  if (chatAreaAppendSysIdx >= 0) {
    lines[chatAreaAppendSysIdx] = "  (chatScrollInner || chatArea).appendChild(el);";
    changeCount++;
    console.log(`✅ Change 6: appendSystem updated`);
  }
}

// ── Change 7: appendError() ──
const appendErrIdx = lines.findIndex(l => l.includes('function appendError(text)'));
if (appendErrIdx >= 0) {
  let braceCount7 = 0;
  let funcEnd7 = appendErrIdx;
  for (let i = appendErrIdx; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') braceCount7++;
      if (ch === '}') braceCount7--;
    }
    if (braceCount7 === 0 && i > appendErrIdx) {
      funcEnd7 = i + 1;
      break;
    }
  }

  let chatAreaAppendErrIdx = -1;
  for (let i = appendErrIdx; i < funcEnd7; i++) {
    if (lines[i].includes('chatArea.appendChild(el);')) {
      chatAreaAppendErrIdx = i;
      break;
    }
  }

  if (chatAreaAppendErrIdx >= 0) {
    lines[chatAreaAppendErrIdx] = "  (chatScrollInner || chatArea).appendChild(el);";
    changeCount++;
    console.log(`✅ Change 7: appendError updated`);
  }
}

// ── Change 8: /clear command at line 1110 ──
// Already done in update-renderer3.js, but verify
const clearIdx = lines.findIndex(l => l.includes("if (cmd === '/clear') { chatHistory = []; chatArea.innerHTML = '';"));
if (clearIdx >= 0) {
  lines[clearIdx] = "if (cmd === '/clear') { chatHistory = []; if (chatScrollInner) chatScrollInner.innerHTML = ''; else chatArea.innerHTML = ''; appendSystem('Chat cleared'); }";
  changeCount++;
  console.log(`✅ Change 8: /clear command updated`);
} else {
  console.log('⏭️  Change 8: /clear already updated or not found');
}

// ── Change 9: Update sendMessage to use chatScrollInner for user messages ──
// sendMessage calls appendMessage for user messages, which we already updated.
// But it also directly creates elements. Let's find and update.
const sendMsgIdx = lines.findIndex(l => l.includes('function sendMessage('));
if (sendMsgIdx >= 0) {
  // Find user message creation inside sendMessage
  let braceCount9 = 0;
  let funcEnd9 = sendMsgIdx;
  for (let i = sendMsgIdx; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') braceCount9++;
      if (ch === '}') braceCount9--;
    }
    if (braceCount9 === 0 && i > sendMsgIdx) {
      funcEnd9 = i + 1;
      break;
    }
  }

  // Find any direct chatArea.appendChild for user messages
  for (let i = sendMsgIdx; i < funcEnd9; i++) {
    if (lines[i].includes("chatArea.appendChild(wrapper);") && !lines[i].includes('chatScrollInner')) {
      lines[i] = lines[i].replace('chatArea.appendChild(wrapper);', '(chatScrollInner || chatArea).appendChild(wrapper);');
      changeCount++;
      console.log(`✅ Change 9: sendMessage user append updated at line ${i+1}`);
    }
  }
}

// Convert back to CRLF for Windows
content = lines.join('\n').replace(/\n/g, '\r\n');
fs.writeFileSync(filePath, content, 'utf8');
console.log(`\nTotal changes applied: ${changeCount}`);
