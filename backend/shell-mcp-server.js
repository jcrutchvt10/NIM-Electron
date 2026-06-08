const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { exec } = require('node:child_process');
const path = require('node:path');

const server = new McpServer({ name: 'shell-mcp', version: '1.0.0' });

server.tool(
  'shell.exec',
  'Execute a shell command and return stdout, stderr, and exit code.',
  async ({ command, cwd, timeout = 15000 }) => {
    return new Promise(resolve => {
      exec(command, { shell: true, cwd: cwd ? path.resolve(cwd) : process.cwd(), timeout, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
        resolve({
          success: !error,
          stdout: stdout?.toString() || '',
          stderr: stderr?.toString() || '',
          exitCode: error?.code || 0
        });
      });
    });
  }
);

const transport = new StdioServerTransport();
transport.onerror = (err) => {
  console.error('[Shell MCP] Transport error:', err);
};

server.connect(transport).then(() => {
  console.log('[Shell MCP] Connected to transport and ready.');
}).catch((err) => {
  console.error('[Shell MCP] Failed to connect:', err);
  process.exit(1);
});
