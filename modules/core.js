const { ipcRenderer, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

try {
    window.$ = window.jQuery = require('jquery');
    window.persianDate = require('persian-date');
} catch (e) {}

// مسیرها و متغیرهای گلوبال (قابل دسترس در تمام فایل‌ها)
var userDataPath = (process.env.APPDATA || (process.platform == 'darwin' ? process.env.HOME + '/Library/Preferences' : process.env.HOME + "/.local/share")) + "/IT-Accounting-Data";
var dbPath = path.join(userDataPath, 'db.json');
var logPath = path.join(userDataPath, 'log.json');
var trashPath = path.join(userDataPath, 'trash.json');
var imagesPath = path.join(userDataPath, 'images');

if (!fs.existsSync(userDataPath)) fs.mkdirSync(userDataPath, { recursive: true });
if (!fs.existsSync(imagesPath)) fs.mkdirSync(imagesPath, { recursive: true });

var db = { products: [], kits: [], sales: [], finance: [], settings: { tags: ["CPU", "GPU"], units: [{label: "عدد", type: "int"}], theme: { primary: "#8b0000", accent: "#ff0000" }, backup: { interval: "none" }, storeInfo: {} } };
var dbTrash = { products: [], kits: [], sales: [], finance: [] };
var dbLog = []; 

// توابع کمکی و عمومی
window.formatCurrency = (inp) => { let v=inp.value.replace(/,/g,'').replace(/\D/g,''); inp.value=v?parseInt(v).toLocaleString():''; };
function parseCurrency(v) { if(!v)return 0; return parseInt(v.replace(/,/g,'').replace(/\D/g,''))||0; }
function toPersianDate(iso) { return iso ? new Date(iso).toLocaleDateString('fa-IR') : '-'; }

function deleteImage(fileName) {
    if(fileName && fileName !== 'default.png' && fileName !== '') {
        const p = path.join(imagesPath, fileName);
        if(fs.existsSync(p)) fs.unlinkSync(p);
    }
}

function showConfirm(msg, callback) {
    document.getElementById('confirmBody').innerText = msg;
    document.getElementById('confirmModal').style.display = 'flex';
    document.getElementById('confirmBtnYes').onclick = () => { closeConfirm(); callback(); };
}
function closeConfirm() { document.getElementById('confirmModal').style.display = 'none'; }
function showMsg(t, b) { document.getElementById('msgTitle').innerText = t; document.getElementById('msgBody').innerText = b; document.getElementById('msgModal').style.display = 'flex'; }
function closeModal(id) { 
    document.getElementById(id).style.display = 'none'; 
    if(id === 'buyModal') { stopCamera(); document.getElementById('fileInput').value = ''; }
}

// مدیریت دیتابیس
function loadDB() {
    if (fs.existsSync(dbPath)) { try { const t = JSON.parse(fs.readFileSync(dbPath)); db = { ...db, ...t }; } catch (e) {} } else saveDB();
    if (fs.existsSync(logPath)) { try { dbLog = JSON.parse(fs.readFileSync(logPath)); } catch (e) {} }
    if (fs.existsSync(trashPath)) { try { dbTrash = JSON.parse(fs.readFileSync(trashPath)); } catch (e) {} }
    
    if(!db.settings.storeInfo) db.settings.storeInfo = {};
    if(!db.settings.tags) db.settings.tags = ["CPU", "GPU"];
    if(!db.settings.units) db.settings.units = [{label: "عدد", type: "int"}];
    if(!db.kits) db.kits = []; 
    
    applyTheme(); checkAutoBackup(); updateFinanceWidget();
}
function saveDB() { fs.writeFileSync(dbPath, JSON.stringify(db, null, 2)); }

function addLog(action, collection, oldData, newData) {
    dbLog.push({ date: new Date().toISOString(), action: action, collection: collection, oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : null, newData: newData ? JSON.parse(JSON.stringify(newData)) : null });
    fs.writeFileSync(logPath, JSON.stringify(dbLog, null, 2));
}

function moveToTrash(collection, item) {
    if(!dbTrash[collection]) dbTrash[collection] = [];
    dbTrash[collection].push({ ...item, deletedAt: new Date().toISOString() });
    fs.writeFileSync(trashPath, JSON.stringify(dbTrash, null, 2));
}

function showPanel(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    if (id==='buyPanel') renderInventory();
    if (id==='sellPanel') loadSellItems();
    if (id==='home') { updateChart(); updateFinanceWidget(); }
    if (id==='reportsPanel') loadReports();
    if (id==='settingsPanel') loadSettingsUI();
    
    // 🐛 باگ برطرف شد: فقط اگر هیچ ردیفی وجود نداشت یک ردیف خالی می‌سازد، اما فاکتور را ریست نمی‌کند
    if (id==='invoicePanel') { 
        if(!document.getElementById('invoiceRows').innerHTML) {
            addInvoiceRow(); 
        }
    }
    
    if (id==='systemLogsPanel' && window.loadSystemLogs) loadSystemLogs();
}

// اجرای اولیه
$(document).ready(() => { loadDB(); });