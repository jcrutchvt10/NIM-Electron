const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'SuperGPT Chat',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });
  mainWindow.loadFile('index.html');
}

// IPC handler: open Nango Connect UI in a separate BrowserWindow
ipcMain.handle('open-connect-window', (event, { url }) => {
  return new Promise((resolve) => {
    const connectWin = new BrowserWindow({
      width: 900,
      height: 700,
      title: 'SuperGPT Connect',
      parent: mainWindow,
      modal: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true
      }
    });
    connectWin.loadURL(url);
    connectWin.on('closed', () => {
      resolve({ type: 'close' });
    });
  });
});

// IPC handler: open folder picker dialog
ipcMain.handle('open-folder-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Workspace Folder',
    properties: ['openDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  const folderPath = result.filePaths[0];
  let entries = [];
  try {
    entries = fs.readdirSync(folderPath, { withFileTypes: true })
      .map(dirent => ({
        name: dirent.name,
        isDirectory: dirent.isDirectory(),
        isFile: dirent.isFile()
      }))
      .sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name);
      });
  } catch (err) {
    console.error('[Folder Read Error]', err.message);
  }
  return { canceled: false, path: folderPath, entries };
});

// IPC handler: read subdirectory contents (for expanding folders)
ipcMain.handle('read-directory', async (event, { dirPath }) => {
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
      .map(dirent => ({
        name: dirent.name,
        path: path.join(dirPath, dirent.name),
        isDirectory: dirent.isDirectory(),
        isFile: dirent.isFile()
      }))
      .sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name);
      });
    return { entries };
  } catch (err) {
    return { error: err.message };
  }
});

// IPC handler: read file contents
ipcMain.handle('read-file', async (event, { filePath, maxLines = 500 }) => {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n').slice(0, maxLines);
    return { content: lines.join('\n'), truncated: content.split('\n').length > maxLines };
  } catch (err) {
    return { error: err.message };
  }
});

// IPC handler: write file contents
ipcMain.handle('write-file', async (event, { filePath, content }) => {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, content, 'utf-8');
    const stats = fs.statSync(filePath);
    return { success: true, file_path: filePath, bytes_written: stats.size };
  } catch (err) {
    return { success: false, error: err.message, file_path: filePath };
  }
});

// IPC handler: edit file (replace string)
ipcMain.handle('edit-file', async (event, { filePath, oldStr, newStr }) => {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    if (!content.includes(oldStr)) {
      return { success: false, error: 'String not found in file', file_path: filePath };
    }
    const newContent = content.replace(oldStr, newStr);
    fs.writeFileSync(filePath, newContent, 'utf-8');
    return { success: true, file_path: filePath, bytes_written: newContent.length };
  } catch (err) {
    return { success: false, error: err.message, file_path: filePath };
  }
});

// IPC handler: delete file or directory
ipcMain.handle('delete-file', async (event, { filePath }) => {
  try {
    const stats = fs.statSync(filePath);
    if (stats.isDirectory()) {
      fs.rmdirSync(filePath, { recursive: true });
    } else {
      fs.unlinkSync(filePath);
    }
    return { success: true, file_path: filePath };
  } catch (err) {
    return { success: false, error: err.message, file_path: filePath };
  }
});

// IPC handler: create directory
ipcMain.handle('create-directory', async (event, { dirPath }) => {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    return { success: true, dir_path: dirPath };
  } catch (err) {
    return { success: false, error: err.message, dir_path: dirPath };
  }
});

// IPC handler: check if file exists
ipcMain.handle('file-exists', async (event, { filePath }) => {
  try {
    const exists = fs.existsSync(filePath);
    if (exists) {
      const stats = fs.statSync(filePath);
      return { success: true, exists: true, file_path: filePath, is_directory: stats.isDirectory(), is_file: stats.isFile(), size: stats.size };
    }
    return { success: true, exists: false, file_path: filePath };
  } catch (err) {
    return { success: false, exists: false, error: err.message, file_path: filePath };
  }
});

// IPC handler: search files by pattern
ipcMain.handle('search-files', async (event, { dirPath, pattern, maxResults = 50 }) => {
  try {
    const results = [];
    const regex = new RegExp(pattern, 'i');
    function walkDir(dir) {
      if (results.length >= maxResults) return;
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (results.length >= maxResults) break;
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (!['node_modules', '.git', '__pycache__'].includes(entry.name)) {
              walkDir(fullPath);
            }
          } else if (regex.test(entry.name)) {
            results.push({ name: entry.name, path: fullPath });
          }
        }
      } catch (e) { /* skip inaccessible dirs */ }
    }
    walkDir(dirPath);
    return { success: true, dir_path: dirPath, pattern, results };
  } catch (err) {
    return { success: false, error: err.message, dir_path: dirPath };
  }
});

// IPC handler: execute a tool by name (generic dispatcher)
ipcMain.handle('execute-tool', async (event, { toolName, toolArgs }) => {
  const handlers = {
    read_file: async ({ file_path, max_lines }) => {
      const content = fs.readFileSync(file_path, 'utf-8');
      const lines = content.split('\n');
      const truncated = lines.length > (max_lines || 500);
      return { success: true, content: lines.slice(0, max_lines || 500).join('\n'), truncated, total_lines: lines.length, file_path };
    },
    write_file: async ({ file_path, content }) => {
      const dir = path.dirname(file_path);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file_path, content, 'utf-8');
      return { success: true, file_path, bytes_written: fs.statSync(file_path).size };
    },
    edit_file: async ({ file_path, old_str, new_str }) => {
      const content = fs.readFileSync(file_path, 'utf-8');
      if (!content.includes(old_str)) return { success: false, error: 'String not found in file', file_path };
      const newContent = content.replace(old_str, new_str);
      fs.writeFileSync(file_path, newContent, 'utf-8');
      return { success: true, file_path, bytes_written: newContent.length };
    },
    list_directory: async ({ dir_path }) => {
      const entries = fs.readdirSync(dir_path, { withFileTypes: true })
        .map(d => ({ name: d.name, path: path.join(dir_path, d.name), is_directory: d.isDirectory(), is_file: d.isFile() }))
        .sort((a, b) => { if (a.is_directory && !b.is_directory) return -1; if (!a.is_directory && b.is_directory) return 1; return a.name.localeCompare(b.name); });
      return { success: true, dir_path, entries };
    },
    delete_file: async ({ file_path }) => {
      const stats = fs.statSync(file_path);
      if (stats.isDirectory()) fs.rmdirSync(file_path, { recursive: true }); else fs.unlinkSync(file_path);
      return { success: true, file_path };
    },
    create_directory: async ({ dir_path }) => {
      fs.mkdirSync(dir_path, { recursive: true });
      return { success: true, dir_path };
    },
    file_exists: async ({ file_path }) => {
      const exists = fs.existsSync(file_path);
      if (exists) { const stats = fs.statSync(file_path); return { success: true, exists: true, file_path, is_directory: stats.isDirectory(), is_file: stats.isFile(), size: stats.size }; }
      return { success: true, exists: false, file_path };
    },
    search_files: async ({ dir_path, pattern, max_results = 50 }) => {
      const results = [];
      const regex = new RegExp(pattern, 'i');
      function walk(dir) {
        if (results.length >= max_results) return;
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (results.length >= max_results) break;
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) { if (!['node_modules', '.git', '__pycache__'].includes(entry.name)) walk(fullPath); }
            else if (regex.test(entry.name)) results.push({ name: entry.name, path: fullPath });
          }
        } catch (e) {}
      }
      walk(dir_path);
      return { success: true, dir_path, pattern, results };
    }
  };
  const handler = handlers[toolName];
  if (!handler) return { success: false, error: `Unknown tool: ${toolName}` };
  try {
    return await handler(toolArgs);
  } catch (err) {
    return { success: false, error: err.message, tool_name: toolName };
  }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') { app.quit(); } });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) { createWindow(); } });
