const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      enableRemoteModule: true
    },
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.ico')
  });

  win.loadFile('index.html');
}

// 1. هندلر انتخاب پوشه (برای بکاپ)
ipcMain.handle('dialog:openDirectory', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ['openDirectory']
  });
  if (canceled) return null;
  return filePaths[0];
});

// 2. هندلر ذخیره فایل PDF (برای فاکتور) - جدید
ipcMain.handle('dialog:savePdf', async (event, defaultName) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'ذخیره فاکتور',
    defaultPath: defaultName || 'Invoice.pdf',
    filters: [
      { name: 'PDF Files', extensions: ['pdf'] }
    ]
  });
  
  if (canceled) return null;
  return filePath;
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});