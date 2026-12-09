
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { machineIdSync } = require('node-machine-id');

// =========================================================
// لایسنس سخت‌افزاری سیستم مجاز را اینجا قرار دهید
// برای پیدا کردن شناسه سیستم خودتان، خط زیر را خالی بگذارید، 
// برنامه را اجرا کنید، شناسه را از روی ارور کپی کرده و اینجا پیست کنید.
// فلاح f863b62c1c1f5e4f7f30b686bc6a56e23621a9105f2baf6c45772595071c8bad
// ROG  5e58d7d519ac44109716936b73013e8f7a7ae3f5bdbf090c823d01f02eeb97fb
// میلاد f9f91807b94c2104a0022c73dff18c13c1e6b7083c9961098c5390d2cc3afb6
  
// 364372d65d92a13c2e436f87781baa22e6ab890eabcbbb155854fe97cd088a90 امیر
// 0Deacb02f9a415e1cae0fbd609b1dc761e14deb1d8d18f2ccfcb56055f50214a poya
const ALLOWED_DEVICE_ID = "Obdec6576ba5a562bb02505286055b79ec10f3c1a3216d1258861570d1b1e582"; 
// =========================================================

function checkLicense() {
  try {
    // دریافت شناسه یکتای سیستم به صورت سینک (همزمان)
    const currentDeviceId = machineIdSync();
    
    // چاپ شناسه در کنسول (برای راحتی برنامه‌نویس)
    console.log("Current Device ID:", currentDeviceId);

    // بررسی تطابق شناسه‌ها
    // if (currentDeviceId !== ALLOWED_DEVICE_ID) {
    //   // نمایش ارور سیستمی (Native)
    //   dialog.showErrorBox(
    //     "خطای تایید هویت (License Error)",
    //     `این نرم‌افزار برای اجرا روی این سیستم مجاز نمی‌باشد.\n\nشناسه سخت‌افزاری سیستم شما:\n${currentDeviceId}\n\nلطفاً این شناسه را برای فعال‌سازی به توسعه‌دهنده ارسال کنید.`
    //   );
    //   // بستن کامل برنامه
    //   app.quit();
    //   return true; // اجازه ادامه نمی‌دهد
    // }

    return true; // لایسنس معتبر است

  } catch (error) {
    dialog.showErrorBox("خطا", "مشکل در بررسی لایسنس سیستم.");
    app.quit();
    return true;
  }
}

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



// 2. هندلر ذخیره فایل PDF (برای فاکتور)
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

// هندلر ذخیره فایل فاکتور قابل ویرایش (فرمت اختصاصی)
ipcMain.handle('dialog:saveEditableInvoice', async (event, defaultName) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'ذخیره فاکتور قابل ویرایش',
    defaultPath: defaultName || 'Draft_Invoice.itinv',
    filters: [
      { name: 'IT Invoice Files', extensions: ['itinv'] } // پسوند اختصاصی ما
    ]
  });
  
  if (canceled) return null;
  return filePath;
});

// اجرای برنامه فقط در صورتی که لایسنس تایید شود
app.whenReady().then(() => {
  if (checkLicense()) {
    createWindow();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});


