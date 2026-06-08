require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Nango } = require('@nangohq/node');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { SSEClientTransport } = require('@modelcontextprotocol/sdk/client/sse.js');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

const nango = new Nango({
  secretKey: process.env.NANGO_SECRET_KEY,
  host: process.env.NANGO_HOST || 'https://api.nango.dev'
});

const DEFAULT_NVIDIA_ENDPOINT = process.env.NVIDIA_ENDPOINT || 'https://integrate.api.nvidia.com/v1';
const DEFAULT_NVIDIA_API_KEY = process.env.NVIDIA_API_KEY || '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';

const mcpServerInstances = new Map();

// ── Filesystem Tool Handlers ──

const toolHandlers = {
  read_file: async ({ file_path, max_lines = 500 }) => {
    try {
      const content = await fsp.readFile(file_path, 'utf-8');
      const lines = content.split('\n');
      const truncated = lines.length > max_lines;
      return {
        success: true,
        content: lines.slice(0, max_lines).join('\n'),
        truncated,
        total_lines: lines.length,
        file_path
      };
    } catch (err) {
      return { success: false, error: err.message || String(err), file_path };
    }
  },

  write_file: async ({ file_path, content }) => {
    try {
      const dir = path.dirname(file_path);
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(file_path, content, 'utf-8');
      const stats = await fsp.stat(file_path);
      return { success: true, file_path, bytes_written: stats.size };
    } catch (err) {
      return { success: false, error: err.message || String(err), file_path };
    }
  },

  edit_file: async ({ file_path, old_str, new_str }) => {
    try {
      const content = await fsp.readFile(file_path, 'utf-8');
      if (!content.includes(old_str)) {
        return { success: false, error: 'String not found in file', file_path };
      }
      const newContent = content.replace(old_str, new_str);
      await fsp.writeFile(file_path, newContent, 'utf-8');
      return { success: true, file_path, bytes_written: newContent.length };
    } catch (err) {
      return { success: false, error: err.message || String(err), file_path };
    }
  },

  list_directory: async ({ dir_path }) => {
    try {
      const dirents = await fsp.readdir(dir_path, { withFileTypes: true });
      const entries = dirents.map(dirent => ({
        name: dirent.name,
        path: path.join(dir_path, dirent.name),
        is_directory: dirent.isDirectory(),
        is_file: dirent.isFile()
      })).sort((a, b) => {
        if (a.is_directory && !b.is_directory) return -1;
        if (!a.is_directory && b.is_directory) return 1;
        return a.name.localeCompare(b.name);
      });
      return { success: true, dir_path, entries };
    } catch (err) {
      return { success: false, error: err.message || String(err), dir_path };
    }
  },

  delete_file: async ({ file_path }) => {
    try {
      const stats = await fsp.stat(file_path);
      if (stats.isDirectory()) {
        await fsp.rm(file_path, { recursive: true, force: true });
      } else {
        await fsp.unlink(file_path);
      }
      return { success: true, file_path };
    } catch (err) {
      return { success: false, error: err.message || String(err), file_path };
    }
  },

  create_directory: async ({ dir_path }) => {
    try {
      await fsp.mkdir(dir_path, { recursive: true });
      return { success: true, dir_path };
    } catch (err) {
      return { success: false, error: err.message || String(err), dir_path };
    }
  },

  file_exists: async ({ file_path }) => {
    try {
      const exists = await fsp.stat(file_path).then(s => !!s).catch(() => false);
      if (exists) {
        const stats = await fsp.stat(file_path);
        return { success: true, exists: true, file_path, is_directory: stats.isDirectory(), is_file: stats.isFile(), size: stats.size };
      }
      return { success: true, exists: false, file_path };
    } catch (err) {
      return { success: false, error: err.message || String(err), file_path };
    }
  },

  search_files: async ({ dir_path, pattern, max_results = 50 }) => {
    const results = [];
    const regex = new RegExp(pattern, 'i');

    async function walkDir(dir) {
      if (results.length >= max_results) return;
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch (e) { return; }
      for (const entry of entries) {
        if (results.length >= max_results) break;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!['node_modules', '.git', '__pycache__'].includes(entry.name)) {
            await walkDir(fullPath);
          }
        } else if (regex.test(entry.name)) {
          results.push({ name: entry.name, path: fullPath });
        }
      }
    }

    await walkDir(dir_path);
    return { success: true, dir_path, pattern, results };
  }
};

// Tool definitions for the model (OpenAI function calling format)
const filesystemTools = [
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read the contents of a file from the filesystem.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Absolute path to the file' },
          max_lines: { type: 'number', description: 'Maximum number of lines to read (default 500)' }
        },
        required: ['file_path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Create or overwrite a file with the given content.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Absolute path to the file' },
          content: { type: 'string', description: 'Content to write' }
        },
        required: ['file_path', 'content']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description: 'Replace a specific string in a file.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Absolute path to the file' },
          old_str: { type: 'string', description: 'String to replace' },
          new_str: { type: 'string', description: 'Replacement string' }
        },
        required: ['file_path', 'old_str', 'new_str']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_directory',
      description: 'List all files and subdirectories in a directory.',
      parameters: {
        type: 'object',
        properties: {
          dir_path: { type: 'string', description: 'Absolute path to the directory' }
        },
        required: ['dir_path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'delete_file',
      description: 'Delete a file or empty a directory.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Absolute path to the file or directory' }
        },
        required: ['file_path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_directory',
      description: 'Create a new directory.',
      parameters: {
        type: 'object',
        properties: {
          dir_path: { type: 'string', description: 'Absolute path to the directory' }
        },
        required: ['dir_path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'file_exists',
      description: 'Check if a file or directory exists at the given path.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Absolute path to check' }
        },
        required: ['file_path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_files',
      description: 'Recursively search for files matching a pattern within a directory.',
      parameters: {
        type: 'object',
        properties: {
          dir_path: { type: 'string', description: 'Absolute path to search in' },
          pattern: { type: 'string', description: 'Regex pattern or substring to match filenames' },
          max_results: { type: 'number', description: 'Maximum results (default 50)' }
        },
        required: ['dir_path', 'pattern']
      }
    }
  }
];

// ── Model Configurations ────────────────────────────────────────────
// Per-model ideal configurations sourced from build.nvidia.com API examples.
// Each entry: { temperature, top_p, max_tokens, reasoning_budget, enable_thinking, frequency_penalty, presence_penalty, supports_tools, context_window }
const MODEL_CONFIGS = {
  // ── Meta LLaMA ──
  'meta/llama-3.3-70b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'meta/llama-3.1-70b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'meta/llama-3.1-8b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'meta/llama-3.2-1b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 131072
  },
  'meta/llama-3.2-3b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'meta/llama-3.2-11b-vision-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'meta/llama-3.2-90b-vision-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'meta/llama-4-maverick-17b-128e-instruct': {
    temperature: 1.0, top_p: 1.0, max_tokens: 512,
    frequency_penalty: 0.0, presence_penalty: 0.0,
    supports_tools: true, context_window: 1048576
  },

  // ── NVIDIA Nemotron ──
  'nvidia/nemotron-3-ultra-550b-a55b': {
    temperature: 1.0, top_p: 0.95, max_tokens: 16384,
    reasoning_budget: 16384, enable_thinking: true,
    supports_tools: true, context_window: 131072
  },
  'nvidia/nemotron-3-super-120b-a12b': {
    temperature: 1.0, top_p: 0.95, max_tokens: 16384,
    reasoning_budget: 16384, enable_thinking: true,
    supports_tools: true, context_window: 131072
  },
  'nvidia/nemotron-3-nano-30b-a3b': {
    temperature: 1.0, top_p: 1.0, max_tokens: 16384,
    reasoning_budget: 16384, enable_thinking: false,
    supports_tools: true, context_window: 131072
  },
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning': {
    temperature: 0.6, top_p: 0.95, max_tokens: 65536,
    reasoning_budget: 16384, enable_thinking: true,
    supports_tools: true, context_window: 131072
  },
  'nvidia/nemotron-mini-4b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 4096
  },
  'nvidia/nvidia-nemotron-nano-9b-v2': {
    temperature: 0.6, top_p: 0.95, max_tokens: 2048,
    frequency_penalty: 0.0, presence_penalty: 0.0,
    supports_tools: true, context_window: 4096
  },
  'nvidia/llama-3.1-nemotron-70b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'nvidia/llama-3.3-nemotron-super-49b-v1': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'nvidia/llama-3.3-nemotron-super-49b-v1.5': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'nvidia/llama-3.1-nemotron-51b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'nvidia/llama-3.1-nemotron-nano-8b-v1': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'nvidia/llama-3.1-nemotron-ultra-253b-v1': {
    temperature: 1.0, top_p: 0.95, max_tokens: 16384,
    reasoning_budget: 16384, enable_thinking: true,
    supports_tools: true, context_window: 131072
  },
  'nvidia/llama3-chatqa-1.5-70b': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 32768
  },
  'nvidia/nemotron-nano-3-30b-a3b': {
    temperature: 1.0, top_p: 1.0, max_tokens: 16384,
    reasoning_budget: 16384, enable_thinking: false,
    supports_tools: true, context_window: 131072
  },
  'nvidia/mistral-nemo-minitron-8b-8k-instruct': {
    temperature: 0.6, top_p: 0.95, max_tokens: 2048,
    supports_tools: false, context_window: 8192
  },

  // ── DeepSeek ──
  'deepseek-ai/deepseek-v4-pro': {
    temperature: 1.0, top_p: 0.95, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },
  'deepseek-ai/deepseek-v4-flash': {
    temperature: 1.0, top_p: 0.95, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },
  'deepseek-ai/deepseek-coder-6.7b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 16384
  },

  // ── Google Gemma ──
  'google/gemma-4-31b-it': {
    temperature: 1.0, top_p: 0.95, max_tokens: 16384,
    enable_thinking: true,
    supports_tools: true, context_window: 131072
  },
  'google/gemma-3-12b-it': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 32768
  },
  'google/gemma-3-4b-it': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 32768
  },
  'google/gemma-2-2b-it': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 8192
  },
  'google/gemma-3n-e4b-it': {
    temperature: 0.2, top_p: 0.7, max_tokens: 512,
    frequency_penalty: 0.0, presence_penalty: 0.0,
    supports_tools: false, context_window: 32768
  },
  'google/gemma-3n-e2b-it': {
    temperature: 0.2, top_p: 0.7, max_tokens: 512,
    frequency_penalty: 0.0, presence_penalty: 0.0,
    supports_tools: false, context_window: 32768
  },

  // ── Mistral ──
  'mistralai/mistral-large-3-675b-instruct-2512': {
    temperature: 0.15, top_p: 1.0, max_tokens: 2048,
    frequency_penalty: 0.0, presence_penalty: 0.0,
    supports_tools: true, context_window: 131072
  },
  'mistralai/mistral-medium-3.5-128b': {
    temperature: 0.7, top_p: 1.0, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },
  'mistralai/mistral-small-4-119b-2603': {
    temperature: 0.1, top_p: 1.0, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },
  'mistralai/mistral-nemotron': {
    temperature: 0.6, top_p: 0.7, max_tokens: 4096,
    supports_tools: true, context_window: 131072
  },
  'mistralai/ministral-14b-instruct-2512': {
    temperature: 0.15, top_p: 1.0, max_tokens: 2048,
    frequency_penalty: 0.0, presence_penalty: 0.0,
    supports_tools: true, context_window: 32768
  },
  'mistralai/mistral-large': {
    temperature: 0.15, top_p: 1.0, max_tokens: 2048,
    supports_tools: true, context_window: 32768
  },
  'mistralai/mistral-large-2-instruct': {
    temperature: 0.15, top_p: 1.0, max_tokens: 2048,
    supports_tools: true, context_window: 32768
  },
  'mistralai/mixtral-8x22b-v0.1': {
    temperature: 0.3, top_p: 0.95, max_tokens: 2048,
    supports_tools: true, context_window: 65536
  },
  'mistralai/mixtral-8x7b-instruct-v0.1': {
    temperature: 0.3, top_p: 0.95, max_tokens: 2048,
    supports_tools: true, context_window: 32768
  },
  'mistralai/mistral-7b-instruct-v0.3': {
    temperature: 0.3, top_p: 0.95, max_tokens: 2048,
    supports_tools: false, context_window: 32768
  },
  'mistralai/codestral-22b-instruct-v0.1': {
    temperature: 0.2, top_p: 0.7, max_tokens: 2048,
    supports_tools: false, context_window: 32768
  },
  'nv-mistralai/mistral-nemo-12b-instruct': {
    temperature: 0.6, top_p: 0.95, max_tokens: 2048,
    supports_tools: true, context_window: 32768
  },

  // ── Qwen ──
  'qwen/qwen3-coder-480b-a35b-instruct': {
    temperature: 0.7, top_p: 0.8, max_tokens: 4096,
    supports_tools: true, context_window: 131072
  },
  'qwen/qwen3-next-80b-a3b-instruct': {
    temperature: 0.6, top_p: 0.7, max_tokens: 4096,
    supports_tools: true, context_window: 131072
  },
  'qwen/qwen3.5-122b-a10b': {
    temperature: 0.6, top_p: 0.95, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },
  'qwen/qwen3.5-397b-a17b': {
    temperature: 0.6, top_p: 0.95, max_tokens: 16384,
    presence_penalty: 0.0,
    supports_tools: true, context_window: 131072
  },

  // ── Microsoft Phi ──
  'microsoft/phi-4-mini-instruct': {
    temperature: 0.1, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },
  'microsoft/phi-4-multimodal-instruct': {
    temperature: 0.1, top_p: 0.7, max_tokens: 512,
    frequency_penalty: 0.0, presence_penalty: 0.0,
    supports_tools: false, context_window: 131072
  },
  'microsoft/phi-3.5-moe-instruct': {
    temperature: 0.1, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 32768
  },
  'microsoft/phi-3-vision-128k-instruct': {
    temperature: 0.1, top_p: 0.7, max_tokens: 1024,
    supports_tools: false, context_window: 131072
  },

  // ── IBM Granite ──
  'ibm/granite-3.0-8b-instruct': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: true, context_window: 131072
  },
  'ibm/granite-34b-code-instruct': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: true, context_window: 131072
  },
  'ibm/granite-8b-code-instruct': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: true, context_window: 131072
  },
  'ibm/granite-3.0-3b-a800m-instruct': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: false, context_window: 8192
  },

  // ── Moonshot / Z-AI ──
  'moonshotai/kimi-k2.6': {
    temperature: 1.0, top_p: 1.0, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },
  'z-ai/glm-5.1': {
    temperature: 1.0, top_p: 1.0, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },

  // ── OpenAI OSS ──
  'openai/gpt-oss-120b': {
    temperature: 1.0, top_p: 1.0, max_tokens: 4096,
    supports_tools: true, context_window: 131072
  },
  'openai/gpt-oss-20b': {
    temperature: 1.0, top_p: 1.0, max_tokens: 4096,
    supports_tools: true, context_window: 131072
  },

  // ── StepFun ──
  'stepfun-ai/step-3.5-flash': {
    temperature: 1.0, top_p: 0.9, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },
  'stepfun-ai/step-3.7-flash': {
    temperature: 1.0, top_p: 0.95, max_tokens: 16384,
    supports_tools: true, context_window: 131072
  },

  // ── MiniMax ──
  'minimaxai/minimax-m2.7': {
    temperature: 1.0, top_p: 0.95, max_tokens: 8192,
    supports_tools: true, context_window: 131072
  },

  // ── ByteDance ──
  'bytedance/seed-oss-36b-instruct': {
    temperature: 1.1, top_p: 0.95, max_tokens: 4096,
    frequency_penalty: 0.0, presence_penalty: 0.0,
    supports_tools: true, context_window: 131072
  },

  // ── Sarvam AI ──
  'sarvamai/sarvam-m': {
    temperature: 0.5, top_p: 1.0, max_tokens: 16384,
    supports_tools: false, context_window: 32768
  },

  // ── Stockmark ──
  'stockmark/stockmark-2-100b-instruct': {
    temperature: 0.7, top_p: 0.95, max_tokens: 1024,
    supports_tools: false, context_window: 32768
  },

  // ── Writer Palmyra ──
  'writer/palmyra-creative-122b': {
    temperature: 0.7, top_p: 0.95, max_tokens: 4096,
    supports_tools: true, context_window: 131072
  },
  'writer/palmyra-fin-70b-32k': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: true, context_window: 32768
  },
  'writer/palmyra-med-70b': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: true, context_window: 8192
  },
  'writer/palmyra-med-70b-32k': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: true, context_window: 32768
  },

  // ── AI21 Labs ──
  'ai21labs/jamba-1.5-large-instruct': {
    temperature: 0.7, top_p: 0.95, max_tokens: 2048,
    supports_tools: true, context_window: 262144
  },

  // ── 01.AI ──
  '01-ai/yi-large': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: false, context_window: 32768
  },

  // ── Databricks ──
  'databricks/dbrx-instruct': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: true, context_window: 32768
  },

  // ── Abacus AI ──
  'abacusai/dracarys-llama-3.1-70b-instruct': {
    temperature: 0.2, top_p: 0.7, max_tokens: 1024,
    supports_tools: true, context_window: 131072
  },

  // ── AI Singapore ──
  'aisingapore/sea-lion-7b-instruct': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: false, context_window: 32768
  },

  // ── Upstage ──
  'upstage/solar-10.7b-instruct': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: false, context_window: 32768
  },

  // ── Zyphra ──
  'zyphra/zamba2-7b-instruct': {
    temperature: 0.3, top_p: 0.9, max_tokens: 2048,
    supports_tools: false, context_window: 32768
  },
};

// Default configuration for models not in MODEL_CONFIGS
const DEFAULT_MODEL_CONFIG = {
  temperature: 0.6,
  top_p: 0.9,
  max_tokens: 4096,
  supports_tools: true,
  context_window: 32768,
};

// Get model-specific config, falling back to defaults
function getModelConfig(modelId) {
  const config = MODEL_CONFIGS[modelId];
  if (!config) return { ...DEFAULT_MODEL_CONFIG };
  return { ...DEFAULT_MODEL_CONFIG, ...config };
}

async function getApiKey(endUserId) {
  try {
    const allConnections = await nango.listConnections();
    const PROVIDER_KEY = 'private-api-generic';
    const conn = allConnections.connections.find(
      c => c.provider_config_key === PROVIDER_KEY && c.end_user?.id === endUserId
    );
    if (!conn) {
      return DEFAULT_NVIDIA_API_KEY;
    }
    const connection = await nango.getConnection(PROVIDER_KEY, conn.connection_id);
    return connection.credentials?.apiKey || connection.credentials?.access_token || DEFAULT_NVIDIA_API_KEY;
  } catch (error) {
    console.warn('[getApiKey] Nango unavailable, falling back to default NVIDIA API key.');
    return DEFAULT_NVIDIA_API_KEY;
  }
}

// ── Routes ──

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/tools', (_req, res) => {
  res.json({ tools: filesystemTools });
});

app.post('/api/nango/session', async (req, res) => {
  const { endUserId } = req.body;
  if (!endUserId) {
    return res.status(400).json({ error: 'Missing endUserId' });
  }
  try {
    const session = await nango.createConnectSession();
    console.log('[Connect Session] Created for', endUserId);
    res.json({ session });
  } catch (error) {
    console.error('[Connect Session Error]', error.message || error);
    const statusCode = error.status || error.response?.status || 500;
    const message = error.message || error.response?.data?.error?.message || 'Failed to create Connect session';
    res.status(statusCode).json({ error: message });
  }
});

app.post('/api/nango/check-connection', async (req, res) => {
  const { endUserId, providerConfigKey } = req.body;
  if (!endUserId || !providerConfigKey) {
    return res.status(400).json({ error: 'Missing parameters' });
  }
  try {
    const apiKey = await getApiKey(endUserId);
    if (!apiKey) {
      return res.json({ connected: false });
    }
    console.log('[Check Connection] Found:', providerConfigKey, 'for end_user:', endUserId);
    res.json({ connected: true, endpoint: DEFAULT_NVIDIA_ENDPOINT });
  } catch (error) {
    console.log('[Check Connection] Error:', error.message || error);
    res.json({ connected: false });
  }
});

app.post('/api/chat', async (req, res) => {
  const { endUserId, messages, stream, clientTools, workspacePath, model } = req.body;
  if (!endUserId || !messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'Missing or invalid parameters' });
  }
  try {
    const handlerStart = Date.now();
    const apiKey = await getApiKey(endUserId);
    if (!apiKey) {
      return res.status(401).json({ error: 'No API key found. Please connect first.' });
    }
    const useStream = stream === true;
    const useTools = clientTools !== false;
    const resolvedModel = model || 'meta/llama-3.1-70b-instruct';
    const modelConfig = getModelConfig(resolvedModel);
    // Truncate and compress messages to prevent 413 Payload Too Large errors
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
    const processedMessages = compressToolResults(truncateMessages(messages));
    const requestBody = { model: resolvedModel, messages: processedMessages, temperature: modelConfig.temperature, top_p: modelConfig.top_p, max_tokens: modelConfig.max_tokens, stream: useStream };
    // Apply optional parameters if set
    if (modelConfig.frequency_penalty != null) requestBody.frequency_penalty = modelConfig.frequency_penalty;
    if (modelConfig.presence_penalty != null) requestBody.presence_penalty = modelConfig.presence_penalty;
    // Apply reasoning/thinking parameters for supported models
    if (modelConfig.enable_thinking != null || modelConfig.reasoning_budget != null) {
      requestBody.chat_template_kwargs = {};
      if (modelConfig.enable_thinking != null) requestBody.chat_template_kwargs.enable_thinking = modelConfig.enable_thinking;
      if (modelConfig.reasoning_budget != null) requestBody.chat_template_kwargs.reasoning_budget = modelConfig.reasoning_budget;
    }
    requestBody.tools = [...filesystemTools];
    for (const [name, inst] of mcpServerInstances) {
      if (!inst.running) continue;
      for (const tool of inst.tools) {
        requestBody.tools.push({
          type: 'function',
          function: {
            name: `mcp__${name}__${tool.name}`,
            description: `[MCP:${name}] ${tool.description}`,
            parameters: tool.inputSchema || {}
          }
        });
      }
    }
    requestBody.tool_choice = 'auto';

    const nvidiaStart = Date.now();
    const nvidiaResponse = await fetch(`${DEFAULT_NVIDIA_ENDPOINT}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(requestBody)
    });
    const nvidiaFetchMs = Date.now() - nvidiaStart;

    if (!nvidiaResponse.ok) {
      const errBody = await nvidiaResponse.json().catch(() => ({}));
      throw new Error(errBody.error?.message || `NVIDIA NIM returned ${nvidiaResponse.status}`);
    }

    if (useStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      const reader = nvidiaResponse.body.getReader();
      const decoder = new TextDecoder();
      let aborted = false;

      req.on('close', () => {
        aborted = true;
        reader.cancel().catch(() => {});
      });

      (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done || aborted) break;
            const chunk = decoder.decode(value, { stream: true });
            res.write(chunk);
          }
          // send final timing event before ending stream
          const totalMs = Date.now() - handlerStart;
          try { res.write(`data: ${JSON.stringify({ server_timing: { total_ms: totalMs, nvidia_ms: nvidiaFetchMs } })}\n\n`); } catch(e){}
        } catch (err) {
          if (!aborted) {
            console.error('[Stream Error]', err.message);
          }
        } finally {
          res.end();
        }
      })();
    } else {
      const data = await nvidiaResponse.json();
      // attach timing info
      const totalMs = Date.now() - handlerStart;
      data.server_timing = { total_ms: totalMs, nvidia_ms: nvidiaFetchMs };
      res.json(data);
    }
  } catch (error) {
    console.error('[Chat Error]', error.message);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/models', async (req, res) => {
  const { endUserId } = req.query;
  if (!endUserId) {
    return res.status(400).json({ error: 'Missing endUserId' });
  }
  try {
    const apiKey = await getApiKey(endUserId);
    if (!apiKey) {
      return res.status(401).json({ error: 'No API key found' });
    }

    const nvidiaResponse = await fetch(`${DEFAULT_NVIDIA_ENDPOINT}/models`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`
      }
    });
    if (!nvidiaResponse.ok) {
      const errBody = await nvidiaResponse.json().catch(() => ({}));
      throw new Error(errBody.error?.message || `NVIDIA models API returned ${nvidiaResponse.status}`);
    }
    const data = await nvidiaResponse.json();
    const chatModels = (data.data || [])
      .filter(m => {
        const id = m.id.toLowerCase();
        if (/embed|image|tts|rerank|safety|retriev|clip|stt|asr|codestral|diffus|cosmos|lip|relight|active.speak|synthetic|ising|chatterbox/.test(id)) return false;
        return true;
      })
      .map(m => {
        const config = getModelConfig(m.id);
        return {
          ...m,
          config: {
            temperature: config.temperature,
            top_p: config.top_p,
            max_tokens: config.max_tokens,
            supports_tools: config.supports_tools,
            context_window: config.context_window,
            enable_thinking: config.enable_thinking || false,
            reasoning_budget: config.reasoning_budget || null,
          },
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
    res.json({ models: chatModels });
  } catch (error) {
    console.error('[Models Error]', error.message || error);
    res.status(500).json({ error: error.message });
  }
});

// ── MCP Server Management ──

// Helper to start an MCP server process or connect to an MCP endpoint
async function startMcpProcess({ name, command, url, args = [], env = {} }) {
  if (!name) throw new Error('Missing name');
  if (mcpServerInstances.has(name) && mcpServerInstances.get(name).running) throw new Error('Already running');

  const { spawn } = require('child_process');
  let client;
  let proc = null;

  if (command) {
    proc = spawn(command, args || [], { cwd: __dirname, env: { ...process.env, ...(env || {}) }, stdio: ['pipe', 'pipe', 'inherit'] });
    const transport = new StdioClientTransport(proc.stdin, proc.stdout);
    client = new Client({ transport });
  } else if (url) {
    const transport = new SSEClientTransport(url);
    client = new Client({ transport });
  } else {
    throw new Error('Either command or url must be provided');
  }

  // Attempt to list tools exposed by the MCP server; tolerate failures
  let tools = [];
  try {
    if (typeof client.listTools === 'function') {
      tools = await client.listTools();
    } else if (typeof client.getTools === 'function') {
      tools = await client.getTools();
    } else if (typeof client.describe === 'function') {
      const desc = await client.describe();
      tools = desc?.tools || [];
    }
  } catch (err) {
    console.warn(`[MCP] Warning: failed to list tools for "${name}": ${err.message}`);
    tools = [];
  }

  const instance = { client, proc, tools, running: true, config: { name, command, url, args, env } };
  mcpServerInstances.set(name, instance);

  if (proc) {
    proc.on('exit', (code, sig) => {
      instance.running = false;
      console.log(`[MCP] Process "${name}" exited with code ${code} signal ${sig}`);
    });
    proc.on('error', (err) => {
      instance.running = false;
      console.error(`[MCP] Process "${name}" error:`, err.message);
    });
  }

  console.log(`[MCP] Started server "${name}" with ${tools.length} tools`);
  return instance;
}

app.post('/api/mcp/start', async (req, res) => {
  const { name, command, url, args, env } = req.body;
  try {
    const instance = await startMcpProcess({ name, command, url, args, env });
    res.json({ status: 'started', toolCount: instance.tools.length });
  } catch (err) {
    console.error(`[MCP] Failed to start server "${name}":`, err.message);
    if (err.message === 'Already running') {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/mcp/stop', async (req, res) => {
  const { name } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Missing name' });
  }
  const instance = mcpServerInstances.get(name);
  if (!instance || !instance.running) {
    return res.status(400).json({ error: 'Not running' });
  }
  try {
    await instance.client.close();
    instance.running = false;
    console.log(`[MCP] Stopped server "${name}"`);
    res.json({ status: 'stopped' });
  } catch (err) {
    console.error(`[MCP] Error stopping server "${name}":`, err.message);
    instance.running = false;
    res.json({ status: 'stopped' });
  }
});

app.get('/api/mcp/status', (_req, res) => {
  const servers = {};
  for (const [name, instance] of mcpServerInstances) {
    servers[name] = {
      running: instance.running,
      toolCount: instance.tools.length,
      tools: instance.tools.map(t => t.name),
      config: instance.config
    };
  }
  res.json(servers);
});

app.get('/api/mcp/tools', (_req, res) => {
  const allTools = [];
  for (const [name, instance] of mcpServerInstances) {
    if (!instance.running) continue;
    for (const tool of instance.tools) {
      allTools.push({
        type: 'function',
        function: {
          name: `mcp__${name}__${tool.name}`,
          description: `[MCP:${name}] ${tool.description}`,
          parameters: tool.inputSchema || {}
        }
      });
    }
  }
  res.json(allTools);
});

app.post('/api/mcp/execute', async (req, res) => {
  const { tool_name, args } = req.body;
  if (!tool_name) {
    return res.status(400).json({ error: 'Missing tool_name' });
  }
  const match = tool_name.match(/^mcp__(.+)__(.+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Invalid tool format' });
  }
  const [, serverName, actualToolName] = match;
  const instance = mcpServerInstances.get(serverName);
  if (!instance || !instance.running) {
    return res.status(400).json({ error: 'Server not running' });
  }
  try {
    const timeoutMs = 30000;

    // Coerce argument types and names based on the tool's inputSchema
    // (models sometimes use wrong types or param names from similar built-in tools)
    const schema = instance.tools.find(t => t.name === actualToolName)?.inputSchema;
    const coercedArgs = { ...(args || {}) };
    if (schema?.properties) {
      const schemaKeys = Object.keys(schema.properties);
      // Map common param name aliases: what the model might send -> what MCP expects
      const paramAliases = {
        file_path: ['path', 'filePath', 'filepath'],
        dir_path: ['directory', 'dirPath', 'dirpath', 'folder'],
        old_str: ['oldString', 'old'],
        new_str: ['newString', 'new'],
        max_lines: ['head', 'limit', 'maxLines', 'maxLength'],
        max_results: ['maxResults', 'max'],
      };
      // If model sends a known alias but not the schema key, map it
      for (const [alias, targets] of Object.entries(paramAliases)) {
        if (coercedArgs[alias] !== undefined && !schemaKeys.includes(alias)) {
          for (const target of targets) {
            if (schemaKeys.includes(target)) {
              coercedArgs[target] = coercedArgs[alias];
              delete coercedArgs[alias];
              break;
            }
          }
        }
      }
      // Coerce types: string -> number where schema expects number
      for (const [key, prop] of Object.entries(schema.properties)) {
        if (prop.type === 'number' && coercedArgs[key] !== undefined) {
          const val = coercedArgs[key];
          if (typeof val === 'string' && !isNaN(Number(val))) {
            coercedArgs[key] = Number(val);
          }
        }
        if (prop.type === 'integer' && coercedArgs[key] !== undefined) {
          const val = coercedArgs[key];
          if (typeof val === 'string' && !isNaN(Number(val))) {
            coercedArgs[key] = parseInt(val, 10);
          }
        }
      }
    }

    const result = await Promise.race([
      instance.client.callTool({ name: actualToolName, arguments: coercedArgs }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`MCP tool call timed out after ${timeoutMs}ms`)), timeoutMs)
      )
    ]);
    res.json(result);
  } catch (err) {
    console.error(`[MCP] Tool execution failed for ${serverName}:`, err.message);
    res.status(err.message.includes('timed out') ? 408 : 500).json({ error: err.message });
  }
});

// ── Skills Storage ──

const SKILLS_FILE = path.join(__dirname, 'skills.json');

function loadSkills() {
  try {
    if (fs.existsSync(SKILLS_FILE)) {
      return JSON.parse(fs.readFileSync(SKILLS_FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('[Skills] Failed to load:', e.message);
  }
  return [];
}

function saveSkills(skills) {
  fs.writeFileSync(SKILLS_FILE, JSON.stringify(skills, null, 2), 'utf-8');
}

const BUILT_IN_SKILLS = [
  {
    id: 'chat',
    name: 'Chat',
    description: 'General conversation',
    icon: '💬',
    badge: 'default',
    prompt: 'You are a helpful, friendly AI assistant. Engage in natural conversation, answer questions, and help with a wide range of topics. Be concise and clear.',
    builtIn: true
  },
  {
    id: 'code',
    name: 'Code Generation',
    description: 'Generate code from descriptions',
    icon: '⚡',
    badge: 'ai',
    prompt: 'You are an expert code generation assistant. When the user describes a feature or problem, write production-ready code. Include proper error handling, comments, and follow best practices. Prefer modern idioms and patterns. Always wrap code in appropriate markdown code blocks with language identifiers.',
    builtIn: true
  },
  {
    id: 'explain',
    name: 'Explain Code',
    description: 'Explain code in workspace',
    icon: '📖',
    badge: 'ai',
    prompt: 'You are a code explanation assistant. When the user shares code or asks about code, provide clear, detailed explanations. Break down complex logic step by step. Explain the purpose of each section, how data flows, and why specific patterns are used. Use analogies when helpful. Reference specific line numbers or function names.',
    builtIn: true
  },
  {
    id: 'debug',
    name: 'Debug',
    description: 'Debug code issues',
    icon: '🐛',
    badge: 'ai',
    prompt: 'You are a debugging assistant. When the user reports an issue or shares code with a bug, systematically analyze the problem. Identify the root cause, explain why the bug occurs, and provide a fix. Consider edge cases, error handling gaps, and common pitfalls. Show the corrected code with the fix clearly highlighted.',
    builtIn: true
  },
  {
    id: 'refactor',
    name: 'Refactor',
    description: 'Refactor and improve code',
    icon: '🔧',
    badge: 'ai',
    prompt: 'You are a code refactoring assistant. When the user shares code, analyze it for improvements. Focus on: readability, performance, DRY principles, proper naming, separation of concerns, error handling, and modern language features. Show the refactored code and explain each change you made and why.',
    builtIn: true
  }
];

app.get('/api/skills', (_req, res) => {
  const installed = loadSkills();
  const all = [...BUILT_IN_SKILLS, ...installed];
  res.json(all);
});

app.get('/api/skills/catalog', async (_req, res) => {
  try {
    const response = await fetch('https://geminicli.com/extensions.json');
    if (!response.ok) throw new Error(`Catalog fetch returned ${response.status}`);
    const data = await response.json();
    const extensions = Array.isArray(data) ? data : (data.extensions || []);
    const skillsEntries = extensions
      .filter(ext => ext.hasSkills)
      .map(ext => ({
        id: ext.id,
        name: ext.fullName || ext.extensionName,
        description: ext.extensionDescription || ext.repoDescription || '',
        url: ext.url,
        stars: ext.stars || 0,
        lastUpdated: ext.lastUpdated,
        isGoogleOwned: ext.isGoogleOwned || false,
        avatarUrl: ext.avatarUrl || '',
        version: ext.extensionVersion || '',
        hasMCP: ext.hasMCP || false,
        hasHooks: ext.hasHooks || false,
        hasCustomCommands: ext.hasCustomCommands || false
      }));
    res.json(skillsEntries);
  } catch (err) {
    console.error('[Skills Catalog] Failed to fetch:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/skills/install', async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).json({ error: 'Missing skill id' });
  try {
    const catalogRes = await fetch('https://geminicli.com/extensions.json');
    if (!catalogRes.ok) throw new Error('Failed to fetch catalog');
    const data = await catalogRes.json();
    const catalogEntries = Array.isArray(data) ? data : (data.extensions || []);
    const ext = catalogEntries.find(e => e.id === id);
    if (!ext) return res.status(404).json({ error: 'Skill not found in catalog' });

    const installed = loadSkills();
    if (installed.find(s => s.id === id)) {
      return res.status(400).json({ error: 'Skill already installed' });
    }
    if (BUILT_IN_SKILLS.find(s => s.id === id)) {
      return res.status(400).json({ error: 'Skill is built-in' });
    }

    const skill = {
      id: ext.id,
      name: ext.extensionName || ext.id.split('/').pop() || ext.id,
      description: ext.extensionDescription || ext.repoDescription || 'No description',
      icon: ext.avatarUrl ? undefined : '🧩',
      avatarUrl: ext.avatarUrl || '',
      badge: ext.isGoogleOwned ? 'google' : 'community',
      prompt: `You are an AI assistant using the "${ext.extensionName || ext.id}" skill from ${ext.fullName || ext.url}. ${ext.extensionDescription || ext.repoDescription || ''}. Follow the conventions and best practices of this tool or platform. Help the user effectively with tasks related to this domain.`,
      builtIn: false,
      source: ext.url,
      installedAt: new Date().toISOString()
    };
    installed.push(skill);
    saveSkills(installed);
    res.json(skill);
  } catch (err) {
    console.error('[Skills Install] Failed:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/skills/:id', (req, res) => {
  const { id } = req.params;
  const installed = loadSkills();
  const idx = installed.findIndex(s => s.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Skill not found' });
  installed.splice(idx, 1);
  saveSkills(installed);
  res.json({ status: 'uninstalled', id });
});

app.get('/api/mcp/catalog', async (_req, res) => {
  try {
    const response = await fetch('https://geminicli.com/extensions.json');
    if (!response.ok) {
      throw new Error(`Catalog fetch returned ${response.status}`);
    }
    const data = await response.json();
    const catalogEntries = Array.isArray(data) ? data : (data.extensions || []);
    const extensions = catalogEntries.map(ext => ({
      id: ext.id,
      name: ext.fullName || ext.extensionName,
      description: ext.extensionDescription || ext.repoDescription || '',
      url: ext.url,
      stars: ext.stars || 0,
      lastUpdated: ext.lastUpdated,
      hasMCP: ext.hasMCP || false,
      hasSkills: ext.hasSkills || false,
      hasContext: ext.hasContext || false,
      hasHooks: ext.hasHooks || false,
      isGoogleOwned: ext.isGoogleOwned || false,
      avatarUrl: ext.avatarUrl || '',
      version: ext.extensionVersion || ''
    }));
    res.json(extensions);
  } catch (err) {
    console.error('[MCP Catalog] Failed to fetch:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/execute-tool', async (req, res) => {
  const { tool_name, toolArgs } = req.body;
  if (!tool_name || !toolArgs) {
    return res.status(400).json({ error: 'Missing tool_name or toolArgs' });
  }
  const handler = toolHandlers[tool_name];
  if (!handler) {
    return res.status(400).json({ error: `Unknown tool: ${tool_name}` });
  }
  try {
    const result = await handler(toolArgs);
    res.json(result);
  } catch (err) {
    console.error('[Tool Execution Error]', tool_name, err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/chat/with-tools', async (req, res) => {
  const { endUserId, messages, workspacePath, model, maxIterations } = req.body;
  if (!endUserId || !messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'Missing endUserId or messages' });
  }
  if (!workspacePath) {
    return res.status(400).json({ error: 'Missing workspacePath' });
  }
  try {
    const handlerStart = Date.now();
    const apiKey = await getApiKey(endUserId);
    if (!apiKey) {
      return res.status(401).json({ error: 'No API key found' });
    }
    const workingMessages = [...messages];
    const toolCallLog = [];
    const resolvedModel = model || 'meta/llama-3.1-70b-instruct';
    const modelConfig = getModelConfig(resolvedModel);
    // Build base request body once (tools, model config don't change per iteration)
    const requestBodyBase = {
      model: resolvedModel,
      temperature: modelConfig.temperature,
      top_p: modelConfig.top_p,
      max_tokens: modelConfig.max_tokens,
      stream: false,
      tools: [...filesystemTools],
      tool_choice: 'auto'
    };
    if (modelConfig.frequency_penalty != null) requestBodyBase.frequency_penalty = modelConfig.frequency_penalty;
    if (modelConfig.presence_penalty != null) requestBodyBase.presence_penalty = modelConfig.presence_penalty;
    if (modelConfig.enable_thinking != null || modelConfig.reasoning_budget != null) {
      requestBodyBase.chat_template_kwargs = {};
      if (modelConfig.enable_thinking != null) requestBodyBase.chat_template_kwargs.enable_thinking = modelConfig.enable_thinking;
      if (modelConfig.reasoning_budget != null) requestBodyBase.chat_template_kwargs.reasoning_budget = modelConfig.reasoning_budget;
    }
    for (const [name, inst] of mcpServerInstances) {
      if (!inst.running) continue;
      for (const tool of inst.tools) {
        requestBodyBase.tools.push({ type: 'function', function: { name: `mcp__${name}__${tool.name}`, description: `[MCP:${name}] ${tool.description}`, parameters: tool.inputSchema || {} } });
      }
    }
    // Truncate message history to prevent 413 Payload Too Large errors
    // Keeps system prompt + most recent messages, and preserves assistant/tool call pairs
    const truncateMessages = (msgs) => {
      if (!Array.isArray(msgs) || msgs.length <= 40) return msgs;
      const system = msgs.find((m) => m.role === 'system');
      const recent = msgs.slice(-30);
      const preserved = new Set(recent);

      const findToolCallAssistant = (toolMsg) => {
        if (!toolMsg.tool_call_id) return null;
        const toolIndex = msgs.indexOf(toolMsg);
        for (let idx = toolIndex - 1; idx >= 0; idx--) {
          const prev = msgs[idx];
          if (prev.role === 'assistant' && Array.isArray(prev.tool_calls)) {
            if (prev.tool_calls.some((tc) => tc.id === toolMsg.tool_call_id)) {
              return prev;
            }
          }
        }
        return null;
      };

      recent.forEach((msg) => {
        if (msg.role === 'tool') {
          const assistantMsg = findToolCallAssistant(msg);
          if (assistantMsg) preserved.add(assistantMsg);
        }
      });

      const final = [];
      if (system) final.push(system);
      msgs.forEach((msg) => {
        if (msg.role === 'system') return;
        if (!preserved.has(msg)) return;
        final.push(msg);
      });
      return final;
    };
    // Compress large tool result contents to reduce payload size
    const compressToolResults = (msgs) => {
      return msgs.map((m) => {
        if (m.role === 'tool' && m.content && m.content.length > 2000) {
          return { ...m, content: m.content.substring(0, 2000) + '\n...[truncated]' };
        }
        return m;
      });
    };
    const effectiveMaxIterations = maxIterations ?? Infinity;
    for (let iteration = 0; iteration < effectiveMaxIterations; iteration++) {
      const requestBody = { ...requestBodyBase, messages: compressToolResults(truncateMessages(workingMessages)) };
      let nvidiaResponse;
      try {
        const nvidiaStart = Date.now();
        nvidiaResponse = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
          body: JSON.stringify(requestBody)
        });
        const nvidiaFetchMs = Date.now() - nvidiaStart;
      } catch (fetchErr) {
        throw new Error(`Failed to reach NVIDIA NIM: ${fetchErr.message}`);
      }
      // Handle 413 by aggressively truncating and retrying once
      if (nvidiaResponse.status === 413) {
        console.warn(`[Agentic] 413 Payload Too Large on iteration ${iteration}, truncating messages aggressively`);
        const aggressiveMessages = compressToolResults(truncateMessages(workingMessages)).map((m) => {
          if (m.role === 'tool' && m.content && m.content.length > 500) {
            return { ...m, content: m.content.substring(0, 500) + '\n...[truncated for size]' };
          }
          if (m.role === 'assistant' && m.content && m.content.length > 2000) {
            return { ...m, content: m.content.substring(0, 2000) + '\n...[truncated for size]' };
          }
          return m;
        });
        const retryBody = { ...requestBodyBase, messages: aggressiveMessages };
        nvidiaResponse = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
          body: JSON.stringify(retryBody)
        });
      }
      if (!nvidiaResponse.ok) {
        const errBody = await nvidiaResponse.json().catch(() => ({}));
        throw new Error(errBody.error?.message || `NVIDIA NIM returned ${nvidiaResponse.status}`);
      }
      const data = await nvidiaResponse.json();
      // record timing for this iteration
      const iterMs = Date.now() - handlerStart;
      const choice = data.choices?.[0];
      if (!choice) throw new Error('No choices in response');
      const assistantMsg = choice.message || {};
      workingMessages.push(assistantMsg);
      if (!assistantMsg.tool_calls || assistantMsg.tool_calls.length === 0) {
        return res.json({ choices: data.choices, model: data.model, usage: data.usage, tool_call_log: toolCallLog, iterations: iteration + 1 });
      }
      for (const toolCall of assistantMsg.tool_calls) {
        const toolName = toolCall.function?.name;
        const toolArgs = JSON.parse(toolCall.function?.arguments || '{}');
        let toolResult;
        const toolStart = Date.now();
        if (toolName.startsWith('mcp__')) {
          const mcpResponse = await fetch(`http://localhost:${PORT}/api/mcp/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tool_name: toolName, args: toolArgs })
          });
          toolResult = mcpResponse.ok ? await mcpResponse.json() : { error: `MCP call failed: ${mcpResponse.status}` };
        } else if (toolHandlers[toolName]) {
          toolResult = await toolHandlers[toolName](toolArgs);
        } else {
          toolResult = { error: `Unknown tool: ${toolName}` };
        }
        const toolMs = Date.now() - toolStart;
        toolCallLog.push({ id: toolCall.id, name: toolName, arguments: toolArgs, result: toolResult, iteration, tool_ms: toolMs, iter_ms: iterMs });
        workingMessages.push({ role: 'tool', tool_call_id: toolCall.id, content: JSON.stringify(toolResult) });
      }
    }
    // Only reached if maxIterations was explicitly set and hit
    return res.json({ choices: [], tool_call_log: toolCallLog, iterations: maxIterations, max_iterations_reached: true });
  } catch (error) {
    console.error('[Agentic Chat Error]', error.message || error);
    const statusCode = error.status || error.response?.status || 500;
    const message = error.message || error.response?.data?.error?.message || 'Failed to execute agentic chat';
    res.status(statusCode).json({ error: message, server_timing: { total_ms: Date.now() - (handlerStart || Date.now()) } });
  }
});

app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
  startMcpProcess({ name: 'shell', command: 'node', args: ['shell-mcp-server.js'], env: {} })
    .then(() => console.log('[MCP] Default shell server started automatically'))
    .catch(err => console.error('[MCP] Failed to auto-start default shell server:', err.message));
});
