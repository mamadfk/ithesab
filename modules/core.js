/*
 * نرم‌افزار «محمد فاکتور»
 * توسعه‌دهنده: محمد رضا فکور | GitHub: https://github.com/mamadfk
 */
const { ipcRenderer, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

try {
    window.$ = window.jQuery = require('jquery');
    window.persianDate = require('persian-date');
    require('persian-datepicker');
} catch (e) {}

// مسیرها و متغیرهای گلوبال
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

window.db = db;
window.dbTrash = dbTrash;
window.dbLog = dbLog;
window.imagesPath = imagesPath;
window.userDataPath = userDataPath;

// توابع کمکی و عمومی
window.openExternalLink = function(url) {
    if (url) shell.openExternal(url);
};
window.formatCurrency = (inp) => { let v = inp.value.replace(/,/g,'').replace(/\D/g,''); inp.value = v ? parseInt(v).toLocaleString() : ''; };
window.parseCurrency = function(v) { if (!v) return 0; return parseInt(v.toString().replace(/,/g,'').replace(/\D/g,'')) || 0; };
window.toPersianDate = function(iso) { return iso ? new Date(iso).toLocaleDateString('fa-IR') : '-'; };

window.deleteImage = function(fileName) {
    if (fileName && fileName !== 'default.png' && fileName !== '') {
        const p = path.join(imagesPath, fileName);
        if (fs.existsSync(p)) fs.unlinkSync(p);
    }
};

window.showConfirm = function(msg, callback) {
    document.getElementById('confirmBody').innerText = msg;
    document.getElementById('confirmModal').style.display = 'flex';
    document.getElementById('confirmBtnYes').onclick = () => { closeConfirm(); callback(); };
};

window.closeConfirm = function() { 
    document.getElementById('confirmModal').style.display = 'none'; 
};

window.showMsg = function(t, b) { 
    document.getElementById('msgTitle').innerText = t; 
    document.getElementById('msgBody').innerText = b; 
    document.getElementById('msgModal').style.display = 'flex'; 
};

window.closeModal = function(id) { 
    document.getElementById(id).style.display = 'none'; 
    if (id === 'buyModal' && typeof stopCamera === 'function') { 
        stopCamera(); 
        document.getElementById('fileInput').value = ''; 
    }
};

// مدیریت دیتابیس و همگام‌سازی پکیج‌ها
window.syncKitsWithProducts = function() {
    if (!db.kits || !Array.isArray(db.kits)) return false;
    let changed = false;
    db.kits.forEach(k => {
        if (!k.items) return;
        const validItems = k.items.filter(item => db.products.some(p => p.id === item.productId));
        if (validItems.length !== k.items.length) {
            changed = true;
            k.items = validItems;
            k.totalBuyPrice = k.items.reduce((sum, item) => {
                const p = db.products.find(x => x.id === item.productId);
                return sum + (item.count * (p ? p.buyPrice : 0));
            }, 0);
        }
    });
    return changed;
};

window.saveDB = function() { 
    fs.writeFileSync(dbPath, JSON.stringify(db, null, 2)); 
};

window.loadDB = function() {
    if (fs.existsSync(dbPath)) { 
        try { 
            const t = JSON.parse(fs.readFileSync(dbPath)); 
            db = { ...db, ...t }; 
            window.db = db; 
        } catch (e) {} 
    } else {
        window.saveDB();
    }

    if (fs.existsSync(logPath)) { 
        try { 
            dbLog = JSON.parse(fs.readFileSync(logPath)); 
            window.dbLog = dbLog; 
        } catch (e) {} 
    }

    if (fs.existsSync(trashPath)) { 
        try { 
            dbTrash = JSON.parse(fs.readFileSync(trashPath)); 
            window.dbTrash = dbTrash; 
        } catch (e) {} 
    }

    if (!db.settings.storeInfo) db.settings.storeInfo = {};
    if (!db.settings.tags) db.settings.tags = ["CPU", "GPU"];
    if (!db.settings.units) db.settings.units = [{label: "عدد", type: "int"}];
    if (!db.kits) db.kits = []; 
    window.syncKitsWithProducts();

    if (typeof applyTheme === 'function') applyTheme(); 
    if (typeof checkAutoBackup === 'function') checkAutoBackup(); 
    if (typeof updateFinanceWidget === 'function') updateFinanceWidget();
};

window.addLog = function(action, collection, oldData, newData) {
    dbLog.push({ 
        date: new Date().toISOString(), 
        action: action, 
        collection: collection, 
        oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : null, 
        newData: newData ? JSON.parse(JSON.stringify(newData)) : null 
    });
    fs.writeFileSync(logPath, JSON.stringify(dbLog, null, 2));
};

window.moveToTrash = function(collection, item) {
    if (!dbTrash[collection]) dbTrash[collection] = [];
    dbTrash[collection].push({ ...item, deletedAt: new Date().toISOString() });
    fs.writeFileSync(trashPath, JSON.stringify(dbTrash, null, 2));
};

window.showPanel = function(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.getElementById(id).classList.add('active');

    if (typeof autocompleteBox !== 'undefined' && autocompleteBox) {
        autocompleteBox.style.display = 'none';
    }
    if (window.jQuery) {
        $('.datepicker-plot-area').hide();
    }

    if (id === 'buyPanel' && typeof renderInventory === 'function') renderInventory();
    if (id === 'sellPanel' && typeof loadSellItems === 'function') loadSellItems();
    if (id === 'home') { 
        if (typeof updateChart === 'function') updateChart(); 
        if (typeof updateFinanceWidget === 'function') updateFinanceWidget(); 
        if (typeof initAllDatepickers === 'function') initAllDatepickers();
    }
    if (id === 'reportsPanel' && typeof loadReports === 'function') loadReports();
    if (id === 'settingsPanel' && typeof loadSettingsUI === 'function') loadSettingsUI();

    if (id === 'invoicePanel') { 
        if (!document.getElementById('invoiceRows').innerHTML.trim() && typeof addInvoiceRow === 'function') {
            addInvoiceRow(); 
        }
    }

    if (id === 'officialInvoicePanel') {
        if (typeof initOfficialInvoice === 'function') initOfficialInvoice();
    }

    if (id === 'systemLogsPanel' && window.loadSystemLogs) loadSystemLogs();
};

// اجرای اولیه
$(document).ready(() => { 
    window.loadDB(); 
});