/*
 * نرم‌افزار «محمد فاکتور»
 * توسعه‌دهنده: محمد رضا فکور | GitHub: https://github.com/mamadfk
 */
const { ipcRenderer, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const AdmZip = require('adm-zip');

// ==========================================
// --- 1. Load Libraries & Setup Paths ---
// ==========================================
try {
    const $ = require('jquery');
    window.$ = window.jQuery = $;
    window.persianDate = require('persian-date');
    require(path.join(__dirname, 'node_modules/persian-datepicker/dist/js/persian-datepicker.min.js'));
} catch (e) { console.error("Error loading libs:", e); }

const userDataPath = (process.env.APPDATA || (process.platform == 'darwin' ? process.env.HOME + '/Library/Preferences' : process.env.HOME + "/.local/share")) + "/IT-Accounting-Data";
const dbPath = path.join(userDataPath, 'db.json');
const logPath = path.join(userDataPath, 'log.json');
const trashPath = path.join(userDataPath, 'trash.json');
const imagesPath = path.join(userDataPath, 'images');

if (!fs.existsSync(userDataPath)) fs.mkdirSync(userDataPath, { recursive: true });
if (!fs.existsSync(imagesPath)) fs.mkdirSync(imagesPath, { recursive: true });

// Global Variables
let db = { products: [], kits: [], sales: [], finance: [], settings: { tags: ["CPU", "GPU"], units: [{label: "عدد", type: "int"}], theme: { primary: "#8b0000", accent: "#ff0000" }, backup: { interval: "none" }, storeInfo: {} } };
let dbTrash = { products: [], kits: [], sales: [], finance: [] };
let dbLog = []; 
let chartInstance=null, editingId=null, tempImagePath=null, localStream=null, storeLogoPath="";
let isImageRemoved = false; 
let currentFinanceHistory = [];

// ==========================================
// --- 2. Helper Functions ---
// ==========================================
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
    if(id === 'buyModal') {
        stopCamera();
        document.getElementById('fileInput').value = '';
    }
}

// ==========================================
// --- 3. Database & Logging System ---
// ==========================================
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
    dbLog.push({
        date: new Date().toISOString(),
        action: action, 
        collection: collection,
        oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : null,
        newData: newData ? JSON.parse(JSON.stringify(newData)) : null
    });
    fs.writeFileSync(logPath, JSON.stringify(dbLog, null, 2));
}

function moveToTrash(collection, item) {
    if(!dbTrash[collection]) dbTrash[collection] = [];
    dbTrash[collection].push({ ...item, deletedAt: new Date().toISOString() });
    fs.writeFileSync(trashPath, JSON.stringify(dbTrash, null, 2));
}

// ==========================================
// --- 4. Initialization & Navigation ---
// ==========================================
$(document).ready(() => {
    $('#reportDateFrom').persianDatepicker({ format: 'YYYY/MM/DD', autoClose: true, initialValue: false, onSelect: function(unix) { $('#reportDateFromUnix').val(unix); loadReports(); } });
    $('#reportDateTo').persianDatepicker({ format: 'YYYY/MM/DD', autoClose: true, initialValue: false, onSelect: function(unix) { $('#reportDateToUnix').val(unix); loadReports(); } });
    $('#chartDateFrom').persianDatepicker({ format: 'YYYY/MM/DD', autoClose: true, initialValue: false, onSelect: function(unix) { $('#chartDateFromUnix').val(unix); } });
    $('#chartDateTo').persianDatepicker({ format: 'YYYY/MM/DD', autoClose: true, initialValue: false, onSelect: function(unix) { $('#chartDateToUnix').val(unix); } });
});

function resetFilters() { $('#reportDateFrom,#reportDateTo,#reportDateFromUnix,#reportDateToUnix,#searchReport').val(''); loadReports(); }

function showPanel(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    if (id==='buyPanel') renderInventory();
    if (id==='sellPanel') loadSellItems();
    if (id==='home') { updateChart(); updateFinanceWidget(); }
    if (id==='reportsPanel') loadReports();
    if (id==='settingsPanel') loadSettingsUI();
    if (id==='invoicePanel') { showInvoiceTab('newInvoice'); if(!document.getElementById('invoiceRows').innerHTML) addInvoiceRow(); }
    if (id==='systemLogsPanel' && window.loadSystemLogs) loadSystemLogs();
}

// ==========================================
// --- 5. Finance Module ---
// ==========================================
function calculateInstallment() {
    const amount = parseCurrency(document.getElementById('calcAmount').value);
    const pct = parseFloat(document.getElementById('calcPercent').value);
    const mon = parseInt(document.getElementById('calcMonth').value);
    if(!amount || !pct || !mon) return;
    const profit = amount * (pct / 100) * mon;
    const total = amount + profit;
    const monthly = total / mon;
    const res = document.getElementById('calcResult');
    res.style.display = 'block';
    res.innerHTML = `کل: ${total.toLocaleString()} ت<br>سود: ${profit.toLocaleString()} ت<br>ماهانه: ${Math.round(monthly).toLocaleString()} ت`;
}

function updateFinanceWidget() {
    const c = db.finance.filter(x => x.type === 'credit').reduce((s,i) => s + i.amount, 0);
    const d = db.finance.filter(x => x.type === 'debt').reduce((s,i) => s + i.amount, 0);
    document.getElementById('totalCreditDisplay').innerText = c.toLocaleString();
    document.getElementById('totalDebtDisplay').innerText = d.toLocaleString();
}

function openFinanceModal(type, editObj = null) {
    const historyBox = document.getElementById('financeHistoryBox');
    
    if(editObj) {
        document.getElementById('financeTitle').innerText = (editObj.type === 'credit' ? '🟢 جزئیات طلب' : '🔴 جزئیات بدهی');
        document.getElementById('financeTitle').style.color = (editObj.type === 'credit' ? '#00ff00' : '#ff3333');
        document.getElementById('financeEditId').value = editObj.id;
        document.getElementById('financeType').value = editObj.type;
        document.getElementById('financePerson').value = editObj.person;
        document.getElementById('financeAmount').value = editObj.amount.toLocaleString();
        document.getElementById('financeReason').value = editObj.reason;
        
        currentFinanceHistory = editObj.history ? JSON.parse(JSON.stringify(editObj.history)) : [];
        renderFinanceHistory();

        historyBox.style.display = 'block';
        document.getElementById('settleAmount').value = '';
        document.getElementById('settleReason').value = '';
    } else {
        document.getElementById('financeTitle').innerText = type === 'credit' ? '🟢 ثبت طلب جدید' : '🔴 ثبت بدهی جدید';
        document.getElementById('financeTitle').style.color = '';
        document.getElementById('financeEditId').value = "";
        document.getElementById('financeType').value = type;
        document.getElementById('financePerson').value = "";
        document.getElementById('financeAmount').value = "";
        document.getElementById('financeReason').value = "";
        
        currentFinanceHistory = [];
        historyBox.style.display = 'none';
    }
    document.getElementById('financeModal').style.display = 'flex';
}

function renderFinanceHistory() {
    const listDiv = document.getElementById('financeHistoryList');
    listDiv.innerHTML = '';
    
    if (currentFinanceHistory.length === 0) {
        listDiv.innerHTML = '<div style="color:#666; text-align:center;">هنوز هیچ تراکنشی ثبت نشده است.</div>';
        return;
    }

    currentFinanceHistory.forEach(item => {
        const color = item.action === 'receive' ? '#00ff00' : '#ff4d4d';
        const icon = item.action === 'receive' ? '⬇️ دریافت' : '⬆️ پرداخت';
        listDiv.innerHTML += `
            <div style="display:flex; justify-content:space-between; border-bottom:1px solid #444; padding:4px 0;">
                <div>
                    <span style="color:${color}; font-weight:bold; margin-left:5px;">${icon}</span>
                    <span style="color:#ddd;">${item.amount.toLocaleString()} تومان</span>
                    <span style="color:#888; font-size:10px; margin-right:5px;">(${item.reason || 'بدون شرح'})</span>
                </div>
                <div style="color:#777; font-size:10px;">${new Date(item.date).toLocaleDateString('fa-IR')}</div>
            </div>`;
    });
    listDiv.scrollTop = listDiv.scrollHeight;
}

window.applySettlement = (action) => {
    let currentAmount = parseCurrency(document.getElementById('financeAmount').value);
    let currentType = document.getElementById('financeType').value; 
    const settleAmount = parseCurrency(document.getElementById('settleAmount').value);
    const settleReason = document.getElementById('settleReason').value;

    if (settleAmount <= 0) return showMsg("خطا", "لطفا مبلغ تراکنش را وارد کنید.");

    if (action === 'receive') {
        if (currentType === 'credit') currentAmount -= settleAmount; else currentAmount += settleAmount; 
    } else if (action === 'pay') {
        if (currentType === 'debt') currentAmount -= settleAmount; else currentAmount += settleAmount; 
    }

    if (currentAmount < 0) {
        currentAmount = Math.abs(currentAmount); 
        currentType = (currentType === 'credit') ? 'debt' : 'credit'; 
    }

    currentFinanceHistory.push({ date: new Date().toISOString(), action: action, amount: settleAmount, reason: settleReason });

    document.getElementById('financeType').value = currentType;
    document.getElementById('financeTitle').innerText = (currentType === 'credit' ? '🟢 جزئیات طلب' : '🔴 جزئیات بدهی');
    document.getElementById('financeTitle').style.color = (currentType === 'credit' ? '#00ff00' : '#ff3333');
    document.getElementById('financeAmount').value = currentAmount.toLocaleString();
    
    document.getElementById('settleAmount').value = '';
    document.getElementById('settleReason').value = '';

    renderFinanceHistory();

    if (currentAmount === 0) showMsg("توجه", "این حساب صفر شد! با زدن دکمه ذخیره، رکورد حذف خواهد شد.");
};

function saveFinance() {
    const id = document.getElementById('financeEditId').value;
    const type = document.getElementById('financeType').value;
    const person = document.getElementById('financePerson').value;
    const amount = parseCurrency(document.getElementById('financeAmount').value);
    const reason = document.getElementById('financeReason').value;
    
    if(!person) return showMsg("!","نام طرف حساب الزامی است");
    
    if(id) {
        const i = db.finance.findIndex(x => x.id === id);
        if(i !== -1) {
            const oldData = JSON.parse(JSON.stringify(db.finance[i]));
            if (amount === 0) {
                const deletedRecord = { ...db.finance[i], type, person, amount, reason, history: currentFinanceHistory };
                moveToTrash("finance", deletedRecord);
                addLog("DELETE", "finance", oldData, null);
                db.finance.splice(i, 1);
                showMsg("تسویه کامل", "حساب صفر شد و از دفتر پاک گردید.");
            } else {
                db.finance[i] = { ...db.finance[i], type, person, amount, reason, history: currentFinanceHistory };
                addLog("UPDATE", "finance", oldData, db.finance[i]);
            }
        }
    } else {
        if(amount <= 0) return showMsg("!","مبلغ بدهی/طلب نمی‌تواند صفر باشد.");
        const newRecord = { id: uuidv4(), type, person, amount, reason, history: [], date: new Date().toISOString() };
        db.finance.push(newRecord);
        addLog("INSERT", "finance", null, newRecord);
    }
    
    saveDB(); closeModal('financeModal'); updateFinanceWidget(); loadReports();
}
window.editFinance = (id) => { const f = db.finance.find(x => x.id === id); if(f) openFinanceModal(f.type, f); };

// ==========================================
// --- 6. Inventory Module ---
// ==========================================
function openBuyModal(obj = null) {
    const sel = document.getElementById('tag'); sel.innerHTML = '';
    (db.settings.tags || []).forEach(t => sel.innerHTML += `<option>${t}</option>`);
    
    const uSel = document.getElementById('productUnit'); uSel.innerHTML = '';
    (db.settings.units || []).forEach(u => uSel.innerHTML += `<option value="${u.label}">${u.label}</option>`);

    const imgContainer = document.getElementById('imagePreviewContainer');
    const imgElement = document.getElementById('currentImagePreview');
    const textPreview = document.getElementById('imagePreviewText');
    const btnRemove = document.getElementById('btnRemoveImage');

    isImageRemoved = false; 

    if(obj) {
        editingId = obj.id;
        document.getElementById('modalTitle').innerText = "ویرایش";
        document.getElementById('tag').value = obj.tag;
        document.getElementById('productUnit').value = obj.unit || 'عدد';
        document.getElementById('desc').value = obj.desc;
        document.getElementById('count').value = obj.count || 0;
        document.getElementById('buyPrice').value = obj.buyPrice.toLocaleString();
        document.getElementById('sellerName').value = obj.seller || '';
        document.getElementById('extraDesc').value = obj.notes || '';
        
        if (obj.image && obj.image !== 'default.png') {
            imgElement.src = path.join(imagesPath, obj.image);
            imgContainer.style.display = 'flex';
            btnRemove.style.display = 'inline-block';
            textPreview.innerText = "عکس فعلی ذخیره شده";
        } else {
            imgContainer.style.display = 'none';
            btnRemove.style.display = 'none';
        }
    } else {
        editingId = null;
        document.getElementById('modalTitle').innerText = "جدید";
        document.getElementById('desc').value = '';
        document.getElementById('count').value = '1';
        document.getElementById('buyPrice').value = '';
        document.getElementById('sellerName').value = '';
        document.getElementById('extraDesc').value = '';
        
        imgContainer.style.display = 'none';
        btnRemove.style.display = 'none';
    }
    tempImagePath = null; 
    stopCamera(); 
    document.getElementById('buyModal').style.display = 'flex';
}

window.openEdit = (id) => { const p = db.products.find(x => x.id === id); if(p) openBuyModal(p); };

window.removeProductImage = () => {
    isImageRemoved = true; 
    tempImagePath = null;  
    stopCamera();
    document.getElementById('fileInput').value = '';
    document.getElementById('currentImagePreview').src = '';
    document.getElementById('imagePreviewContainer').style.display = 'none';
    document.getElementById('btnRemoveImage').style.display = 'none';
    showMsg("اطلاعیه", "عکس/دوربین حذف شد. برای نهایی شدن، دکمه ثبت را بزنید.");
};

document.getElementById('fileInput').addEventListener('change', e => { 
    if(e.target.files[0]) { 
        tempImagePath = e.target.files[0].path;
        isImageRemoved = false; 
        stopCamera();
        const imgContainer = document.getElementById('imagePreviewContainer');
        const imgElement = document.getElementById('currentImagePreview');
        const textPreview = document.getElementById('imagePreviewText');
        const btnRemove = document.getElementById('btnRemoveImage');

        imgElement.src = tempImagePath; 
        imgContainer.style.display = 'flex';
        btnRemove.style.display = 'inline-block';
        textPreview.innerText = "عکس انتخاب شده (ذخیره نشده)";
        textPreview.style.color = "#00ff00"; 
    } 
});

async function startCamera() { 
    isImageRemoved = false;
    tempImagePath = null; 
    document.getElementById('imagePreviewContainer').style.display = 'none';
    document.getElementById('btnRemoveImage').style.display = 'inline-block'; 

    const v = document.getElementById('webcam'); 
    v.style.display = 'block'; 
    try {
        localStream = await navigator.mediaDevices.getUserMedia({video:true}); 
        v.srcObject = localStream; 
    } catch(err) { showMsg("خطا", "دوربین یافت نشد یا دسترسی داده نشده است."); }
}

function stopCamera() {
    const v = document.getElementById('webcam');
    v.style.display = 'none';
    if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
}

function saveProduct() {
    const tag = document.getElementById('tag').value;
    const unitLabel = document.getElementById('productUnit').value || 'عدد'; 
    const desc = document.getElementById('desc').value;
    const selectedUnit = (db.settings.units || []).find(u => u.label === unitLabel) || {type: 'int'};
    let rawCount = parseFloat(document.getElementById('count').value) || 0;
    
    let count = selectedUnit.type === 'int' ? parseInt(rawCount) : parseFloat(rawCount.toFixed(2)); 

    const price = parseCurrency(document.getElementById('buyPrice').value);
    const seller = document.getElementById('sellerName').value;
    const notes = document.getElementById('extraDesc').value;
    
    if (!desc) return showMsg("خطا", "لطفا نام کالا را وارد کنید.");
    if (count < 0) return showMsg("خطا", "مقدار موجودی نمی‌تواند منفی باشد.");
    
    let img = editingId ? db.products.find(p=>p.id===editingId).image : 'default.png';
    
    if (isImageRemoved) {
        if (editingId) deleteImage(img); 
        img = 'default.png';
    } 
    else if((document.getElementById('webcam').style.display==='block' && localStream) || tempImagePath) {
        if(editingId) deleteImage(img);
        if(tempImagePath) {
            img = `up-${Date.now()}${path.extname(tempImagePath)}`;
            fs.copyFileSync(tempImagePath, path.join(imagesPath, img));
        } else {
            const c=document.getElementById('canvas'), v=document.getElementById('webcam'); 
            c.width=v.videoWidth; c.height=v.videoHeight; 
            c.getContext('2d').drawImage(v,0,0);
            img = `cam-${Date.now()}.png`;
            fs.writeFileSync(path.join(imagesPath, img), c.toDataURL().replace(/^data:image\/png;base64,/,""), 'base64');
        }
    }

    if (editingId) {
        const i = db.products.findIndex(p => p.id === editingId);
        if(i !== -1) {
            const newStatus = count > 0 ? 'in_stock' : 'sold';
            const updatedProduct = { ...db.products[i], tag, unit: unitLabel, desc, count, buyPrice: price, image: img, seller, notes, status: newStatus };
            addLog("UPDATE", "products", db.products[i], updatedProduct);
            db.products[i] = updatedProduct;
        }
    } else {
        const initialStatus = count > 0 ? 'in_stock' : 'sold';
        const newProduct = { id: uuidv4(), tag, unit: unitLabel, desc, count, buyPrice: price, image: img, status: initialStatus, seller, notes, date: new Date().toISOString() };
        db.products.push(newProduct);
        addLog("INSERT", "products", null, newProduct);
    }
    
    saveDB(); closeModal('buyModal'); renderInventory();
    if (document.getElementById('reportsPanel').classList.contains('active')) loadReports();
}

function renderInventory() {
    const c = document.getElementById('inventoryGrid'); c.innerHTML = '';
    const search = document.getElementById('searchBuy').value.toLowerCase();
    
    const validProds = db.products.filter(p => p.status === 'in_stock');
    let totalVal = validProds.reduce((acc, p) => acc + (p.buyPrice * (p.count||1)), 0);
    document.getElementById('totalInventoryValue').innerText = totalVal.toLocaleString();
    
    validProds.filter(p => p.tag.toLowerCase().includes(search) || p.desc.toLowerCase().includes(search)).forEach(p => {
        c.innerHTML += `<div class="card"><div class="card-badge">${p.count} ${p.unit || 'عدد'}</div><img src="${path.join(imagesPath, p.image)}" onerror="this.style.display='none'"><h3>${p.tag}</h3><p>${p.desc}</p><p>${p.buyPrice.toLocaleString()} ت</p><div style="margin-top:auto;display:flex;gap:5px"><button class="btn" onclick="deleteProduct('${p.id}')">حذف</button><button class="btn btn-primary" onclick='openEdit("${p.id}")'>ویرایش</button></div></div>`;
    });

    if(db.kits) {
        db.kits.filter(k => k.name.toLowerCase().includes(search)).forEach(k => {
            const maxAvailable = getKitMaxCount(k);
            c.innerHTML += `<div class="card" style="border-color:#00a8ff;"><div class="card-badge" style="background:#00a8ff; color:#fff; border:none;">موجودی قابل اسمبل: ${maxAvailable}</div><img src="${path.join(imagesPath, k.image)}" onerror="this.style.display='none'"><h3 style="color:#00a8ff;">📦 ${k.name}</h3><p style="font-size:11px; color:#aaa;">شامل ${k.items.length} نوع قطعه</p><p style="color:#e6b800;">خرید قطعات: ${k.totalBuyPrice.toLocaleString()} ت</p><div style="margin-top:auto;display:flex;gap:5px"><button class="btn" onclick="deleteKit('${k.id}')" style="width:100%;">حذف پکیج</button></div></div>`;
        });
    }
}

function deleteProduct(id) {
    showConfirm('آیا کالا حذف شود؟', () => {
        const p = db.products.find(x => x.id === id);
        if(p) { moveToTrash("products", p); addLog("DELETE", "products", p, null); }
        db.products = db.products.filter(x => x.id !== id);
        saveDB(); renderInventory();
    });
}

function deleteKit(id) {
    showConfirm('آیا پکیج حذف شود؟ (قطعات در انبار باقی می‌مانند)', () => {
        const k = db.kits.find(x => x.id === id);
        if(k) { moveToTrash("kits", k); addLog("DELETE", "kits", k, null); }
        db.kits = db.kits.filter(x => x.id !== id);
        saveDB(); renderInventory();
    });
}

// ==========================================
// --- 7. Bundle / Kits Module ---
// ==========================================
let currentKitItems = []; 
let tempKitImagePath = null;

function openKitModal() {
    document.getElementById('kitName').value = '';
    document.getElementById('kitProductCount').value = '1';
    document.getElementById('kitImagePreview').style.display = 'none';
    tempKitImagePath = null;
    currentKitItems = [];
    
    const sel = document.getElementById('kitProductSelect');
    sel.innerHTML = '';
    db.products.filter(p => p.status === 'in_stock').forEach(p => {
        sel.innerHTML += `<option value="${p.id}">${p.tag} - ${p.desc} (موجودی: ${p.count})</option>`;
    });

    renderKitItemsList();
    document.getElementById('kitModal').style.display = 'flex';
}

function previewKitImage(input) {
    if (input.files[0]) {
        tempKitImagePath = input.files[0].path;
        document.getElementById('kitImagePreview').src = tempKitImagePath;
        document.getElementById('kitImagePreview').style.display = 'block';
    }
}

function addKitItem() {
    const prodId = document.getElementById('kitProductSelect').value;
    const count = parseFloat(document.getElementById('kitProductCount').value);
    
    if (!prodId || count <= 0) return showMsg("خطا", "محصول و تعداد معتبر وارد کنید.");
    
    const product = db.products.find(p => p.id === prodId);
    if (!product) return;

    const existing = currentKitItems.find(i => i.productId === prodId);
    if (existing) existing.count += count;
    else currentKitItems.push({ productId: prodId, count: count, buyPrice: product.buyPrice });
    
    renderKitItemsList();
}

function removeKitItem(prodId) {
    currentKitItems = currentKitItems.filter(i => i.productId !== prodId);
    renderKitItemsList();
}

function renderKitItemsList() {
    const list = document.getElementById('kitItemsList');
    list.innerHTML = '';
    let totalBuy = 0;

    currentKitItems.forEach(item => {
        const p = db.products.find(x => x.id === item.productId);
        if (p) {
            const itemTotal = item.count * p.buyPrice;
            totalBuy += itemTotal;
            list.innerHTML += `
                <div style="display:flex; justify-content:space-between; border-bottom:1px solid #444; padding:5px 0;">
                    <span>${p.tag} - ${p.desc} <span style="color:#aaa;">(${item.count} ${p.unit||'عدد'})</span></span>
                    <div>
                        <span style="color:#e6b800; margin-right:10px;">${itemTotal.toLocaleString()} ت</span>
                        <span style="color:red; cursor:pointer;" onclick="removeKitItem('${item.productId}')">✖</span>
                    </div>
                </div>`;
        }
    });
    document.getElementById('kitTotalBuyPrice').innerText = totalBuy.toLocaleString();
}

function saveKit() {
    const name = document.getElementById('kitName').value;
    if (!name) return showMsg("خطا", "نام پکیج الزامی است.");
    if (currentKitItems.length < 2) return showMsg("خطا", "پکیج باید حداقل شامل ۲ قطعه باشد.");

    let img = 'default.png';
    if (tempKitImagePath) {
        img = `kit-${Date.now()}${path.extname(tempKitImagePath)}`;
        fs.copyFileSync(tempKitImagePath, path.join(imagesPath, img));
    }

    let totalBuyPrice = currentKitItems.reduce((sum, item) => sum + (item.count * item.buyPrice), 0);

    const newKit = { id: uuidv4(), type: 'kit', name: name, image: img, items: currentKitItems, totalBuyPrice: totalBuyPrice, date: new Date().toISOString() };

    if(!db.kits) db.kits = [];
    db.kits.push(newKit);
    addLog("INSERT", "kits", null, newKit);
    
    saveDB(); closeModal('kitModal'); showMsg("موفق", "پکیج با موفقیت ساخته شد."); renderInventory(); 
}

function getKitMaxCount(kit) {
    let max = Infinity;
    kit.items.forEach(ki => {
        const p = db.products.find(x => x.id === ki.productId);
        if (!p) { max = 0; return; }
        const possible = Math.floor(p.count / ki.count);
        if (possible < max) max = possible;
    });
    return max === Infinity ? 0 : max;
}

// ==========================================
// --- 8. Sales Module ---
// ==========================================
let selectedForSale = [];

function toggleSelect(id, c, type) { 
    if(c) selectedForSale.push({id, itemType: type}); 
    else selectedForSale = selectedForSale.filter(i => i.id !== id); 
}

function loadSellItems() {
    const container = document.getElementById('sellGrid');
    container.innerHTML = '';
    const search = document.getElementById('searchSell').value.toLowerCase();
    selectedForSale = []; 

    db.products.filter(p => p.status === 'in_stock' && (p.tag.toLowerCase().includes(search) || p.desc.toLowerCase().includes(search))).forEach(p => {
        container.innerHTML += `<div class="card"><div class="card-badge">${p.count} ${p.unit||'عدد'}</div><img src="${path.join(imagesPath, p.image)}"><h3>${p.tag}</h3><p>${p.desc}</p><p style="color: #e6b800; font-size: 13px;">خرید: ${p.buyPrice.toLocaleString()}</p><div style="margin-top:10px; padding:10px; background:#333; border-radius:5px; cursor:pointer;" onclick="this.querySelector('input').click()"><input type="checkbox" onchange="toggleSelect('${p.id}', this.checked, 'product')" onclick="event.stopPropagation()"> انتخاب</div></div>`;
    });

    if(db.kits) {
        db.kits.filter(k => k.name.toLowerCase().includes(search)).forEach(k => {
            const maxAvailable = getKitMaxCount(k);
            if (maxAvailable > 0) { 
                container.innerHTML += `<div class="card" style="border-color:#00a8ff;"><div class="card-badge" style="background:#00a8ff; color:#fff;">قابل اسمبل: ${maxAvailable}</div><img src="${path.join(imagesPath, k.image)}"><h3 style="color:#00a8ff;">📦 ${k.name}</h3><p style="color: #e6b800; font-size: 13px;">خرید کل: ${k.totalBuyPrice.toLocaleString()}</p><div style="margin-top:10px; padding:10px; background:#004085; border-radius:5px; cursor:pointer;" onclick="this.querySelector('input').click()"><input type="checkbox" onchange="toggleSelect('${k.id}', this.checked, 'kit')" onclick="event.stopPropagation()"> انتخاب پکیج</div></div>`;
            }
        });
    }
}

function goToPriceStep() {
    if (!selectedForSale.length) return showMsg("توجه", "لطفا حداقل یک مورد انتخاب کنید.");
    showPanel('pricingPanel');
    const container = document.getElementById('pricingList');
    container.innerHTML = '';
    document.getElementById('buyerNameInput').value = '';
    
    selectedForSale.forEach(sel => {
        let title = '', maxCount = 0, buyPrice = 0, unit = 'عدد';
        
        if (sel.itemType === 'product') {
            const p = db.products.find(x => x.id === sel.id);
            if(!p) return;
            title = `${p.tag} - ${p.desc}`; maxCount = p.count; buyPrice = p.buyPrice; unit = p.unit || 'عدد';
        } else {
            const k = db.kits.find(x => x.id === sel.id);
            if(!k) return;
            title = `📦 ${k.name} (شامل قطعات)`; maxCount = getKitMaxCount(k); buyPrice = k.totalBuyPrice; unit = 'پکیج';
        }

        container.innerHTML += `
            <div class="pricing-item" style="display:flex; gap:15px; align-items:center; background:#1e1e1e; padding:15px; border-radius:8px; border:1px solid #444; margin-bottom:10px;">
                <div style="flex: 2;">
                    <span style="font-weight:bold; font-size:15px; color:${sel.itemType==='kit'?'#00a8ff':'var(--accent-color)'};">${title}</span><br>
                    <span style="font-size:12px; color:#aaa;">موجودی: ${maxCount} ${unit} | <span style="color:#e6b800;">خرید: ${buyPrice.toLocaleString()}</span></span>
                </div>
                <div style="text-align:center;">
                    <label style="font-size:11px; color:#888;">تعداد</label>
                    <input type="number" class="sell-count" data-id="${sel.id}" data-type="${sel.itemType}" value="1" min="0.01" step="any" style="width:80px; text-align:center; margin:0;" 
                           oninput="if(parseFloat(this.value) > ${maxCount}){ this.value=${maxCount}; showMsg('خطا', 'موجودی کافی نیست!'); } calcTotal()">
                </div>
                <div style="flex: 1;">
                    <label style="font-size:11px; color:#888;">قیمت فروش (کل)</label>
                    <input type="text" class="sell-input" data-id="${sel.id}" data-type="${sel.itemType}" data-buy="${buyPrice}" onkeyup="formatCurrency(this); calcTotal();" placeholder="قیمت فروش..." style="margin:0;">
                </div>
            </div>`;
    });
    calcTotal();
}

function calcTotal() {
    let tp = 0, tb = 0, ts = 0; 
    document.querySelectorAll('.sell-input').forEach(i => {
        const id = i.getAttribute('data-id');
        const count = parseFloat(document.querySelector(`.sell-count[data-id="${id}"]`).value) || 0;
        const s = parseCurrency(i.value);
        const b = parseInt(i.getAttribute('data-buy'));
        
        if (s > 0 && count > 0) { tp += ((s - b) * count); tb += (b * count); ts += (s * count); }
    });
    
    document.getElementById('totalProfitDisplay').innerText = tp.toLocaleString();
    document.getElementById('totalSellAmountDisplay').innerText = ts.toLocaleString(); 
    const pct = tb > 0 ? ((tp / tb) * 100).toFixed(1) : 0;
    document.getElementById('percentDisplay').innerText = `(${pct}%)`;
}

function submitSale() {
    const buyer = document.getElementById('buyerNameInput').value;
    if(!buyer) return showMsg("!","نام خریدار؟");
    const items = []; let tp = 0;
    const inputs = document.querySelectorAll('.sell-input');
    
    for(let inp of inputs) {
        if(!inp.value) return showMsg("!","قیمت‌ها را وارد کنید.");
        const id = inp.getAttribute('data-id');
        const itemType = inp.getAttribute('data-type');
        const count = parseFloat(document.querySelector(`.sell-count[data-id="${id}"]`).value) || 0;
        
        if (count <= 0) return showMsg("خطا", "تعداد فروش نمی‌تواند صفر باشد.");

        const b = parseInt(inp.getAttribute('data-buy'));
        const s = parseCurrency(inp.value);

        if (itemType === 'product') {
            const p = db.products.find(x => x.id === id);
            if(!p || count > p.count) return showMsg("خطای موجودی!", "موجودی کافی نیست.");
            p.count = parseFloat((p.count - count).toFixed(2)); 
            if(p.count <= 0) { p.count = 0; p.status = 'sold'; }
            items.push({ productId: id, itemType: 'product', count, buyPrice: b, sellPrice: s, profit: (s-b)*count, unit: p.unit||'عدد' });
        } 
        else if (itemType === 'kit') {
            const k = db.kits.find(x => x.id === id);
            if(!k || count > getKitMaxCount(k)) return showMsg("خطای موجودی!", "قطعات کافی برای اسمبل این پکیج وجود ندارد.");
            k.items.forEach(ki => {
                const targetP = db.products.find(x => x.id === ki.productId);
                if (targetP) {
                    const deductAmount = parseFloat((ki.count * count).toFixed(2));
                    targetP.count = parseFloat((targetP.count - deductAmount).toFixed(2));
                    if(targetP.count <= 0) { targetP.count = 0; targetP.status = 'sold'; }
                }
            });
            items.push({ productId: id, itemType: 'kit', count, buyPrice: b, sellPrice: s, profit: (s-b)*count, unit: 'پکیج' });
        }
        tp += (s-b)*count;
    }
    
    const newSale = { id: uuidv4(), date: new Date().toISOString(), buyer, items, totalProfit: tp };
    db.sales.push(newSale);
    addLog("INSERT", "sales", null, newSale);
    saveDB(); showMsg("موفق","ثبت شد"); showPanel('home'); selectedForSale = [];
}

window.returnSaleItem = (saleId, productId) => {
    showConfirm("آیا از مرجوع کردن این مورد اطمینان دارید؟", () => {
        const saleIndex = db.sales.findIndex(s => s.id === saleId);
        if (saleIndex === -1) return;
        const sale = db.sales[saleIndex];
        const oldSaleState = JSON.parse(JSON.stringify(sale));
        const itemIndex = sale.items.findIndex(i => i.productId === productId);
        if (itemIndex === -1) return;

        const item = sale.items[itemIndex];

        if (item.itemType === 'product') {
            const p = db.products.find(x => x.id === productId);
            if (p) {
                p.count = parseFloat((p.count + item.count).toFixed(2));
                if (p.count > 0) p.status = 'in_stock';
            }
        } else if (item.itemType === 'kit') {
            const k = db.kits.find(x => x.id === productId);
            if (k) {
                k.items.forEach(ki => {
                    const targetP = db.products.find(x => x.id === ki.productId);
                    if (targetP) {
                        const addAmount = parseFloat((ki.count * item.count).toFixed(2));
                        targetP.count = parseFloat((targetP.count + addAmount).toFixed(2));
                        if (targetP.count > 0) targetP.status = 'in_stock';
                    }
                });
            }
        }

        sale.totalProfit -= item.profit;
        sale.items.splice(itemIndex, 1);

        if (sale.items.length === 0) {
            const deletedSale = db.sales.splice(saleIndex, 1)[0];
            moveToTrash("sales", deletedSale); addLog("DELETE", "sales", deletedSale, null); 
            closeModal('saleDetailsModal'); showMsg("اطلاعیه", "تمامی اقلام مرجوع شدند.");
        } else {
            addLog("UPDATE", "sales", oldSaleState, sale);
            viewSaleDetails(saleId); showMsg("موفق", "مورد مرجوع و به انبار اضافه شد.");
        }
        saveDB(); loadReports(); updateChart();
    });
};

window.viewSaleDetails = (id) => {
    const sale = db.sales.find(s => s.id === id);
    if (!sale) return;

    document.getElementById('editSaleId').value = sale.id;
    document.getElementById('detailBuyerName').value = sale.buyer;
    document.getElementById('detailDate').value = toPersianDate(sale.date);
    document.getElementById('detailTotalProfit').innerText = sale.totalProfit.toLocaleString();

    let totalSaleAmount = 0; sale.items.forEach(item => totalSaleAmount += (item.sellPrice * (item.count || 1)));
    document.getElementById('detailTotalAmount').innerText = totalSaleAmount.toLocaleString();

    const tbody = document.getElementById('saleDetailsBody');
    tbody.innerHTML = '';

    sale.items.forEach(item => {
        let name = 'کالای حذف شده';
        if (item.itemType === 'product') {
            const p = db.products.find(x => x.id === item.productId);
            if (p) name = `${p.tag} - ${p.desc}`;
        } else {
            const k = db.kits.find(x => x.id === item.productId);
            if (k) name = `📦 پکیج: ${k.name}`;
        }

        const itemTotalProfit = (item.sellPrice - item.buyPrice) * (item.count || 1);
        tbody.innerHTML += `
            <tr>
                <td>${name}</td>
                <td style="font-weight:bold; color:#fff;">${item.count} ${item.unit}</td>
                <td>${item.buyPrice.toLocaleString()}</td>
                <td>${item.sellPrice.toLocaleString()}</td>
                <td style="color:#00ff00">${itemTotalProfit.toLocaleString()}</td>
                <td><button class="btn" style="background:#ff9800; border-color:#e68a00; font-size:11px; padding:4px 8px; color:white;" onclick="returnSaleItem('${sale.id}', '${item.productId}')">🔄 مرجوع</button></td>
            </tr>`;
    });
    document.getElementById('saleDetailsModal').style.display = 'flex';
};

window.saveSaleDetails = () => {
    const id = document.getElementById('editSaleId').value;
    const newName = document.getElementById('detailBuyerName').value;

    if (!newName) return showMsg("خطا", "نام خریدار نمی‌تواند خالی باشد.");

    const index = db.sales.findIndex(s => s.id === id);
    if (index !== -1) {
        const oldSale = JSON.parse(JSON.stringify(db.sales[index]));
        db.sales[index].buyer = newName;
        addLog("UPDATE", "sales", oldSale, db.sales[index]);
        saveDB(); loadReports(); closeModal('saleDetailsModal'); showMsg("موفق", "تغییرات ذخیره شد.");
    }
};

// ==========================================
// --- 9. Invoice System ---
// ==========================================
function showInvoiceTab(id) {
    document.getElementById('newInvoice').style.display = 'none'; 
    document.getElementById('invoiceSettings').style.display = 'none';
    document.getElementById(id).style.display = 'block';
    
    if (id === 'invoiceSettings') {
        loadStoreSettings();
    } else if (id === 'newInvoice') {
        document.getElementById('invCustName').value = '';
        document.getElementById('invCustPhone').value = '';
        document.getElementById('invCustType').value = 'حقیقی';
        document.getElementById('invCustAddress').value = '';
        document.getElementById('invCustDesc').value = '';
        
        document.getElementById('invoiceRows').innerHTML = '';
        
        document.getElementById('invSubTotal').innerText = '0';
        document.getElementById('invDiscountTotal').innerText = '0';
        document.getElementById('invTaxTotal').innerText = '0';
        document.getElementById('invFinalTotal').innerText = '0';
        addInvoiceRow();
    }
}

function loadStoreSettings() {
    const s = db.settings.storeInfo;
    ['storeName','storeOwner','storePhone','storeMobile','storeWeb','storeInsta','storeAddress'].forEach(k => document.getElementById(k).value = s[k.replace('store','').toLowerCase()] || '');
    document.getElementById('storeDesc').value = s.desc||'';
    if(s.logo) { storeLogoPath=s.logo; document.getElementById('logoPreview').src=path.join(imagesPath,s.logo); document.getElementById('logoPreview').style.display='block'; }
}

document.getElementById('logoInput').addEventListener('change', e=>{ 
    if(e.target.files[0]){ 
        const f=e.target.files[0], n=`logo-${Date.now()}${path.extname(f.path)}`; 
        fs.copyFileSync(f.path, path.join(imagesPath,n)); 
        storeLogoPath=n; document.getElementById('logoPreview').src=path.join(imagesPath,n); document.getElementById('logoPreview').style.display='block'; 
    } 
});

function removeLogo() { storeLogoPath=""; document.getElementById('logoPreview').style.display='none'; }

function saveStoreInfo() {
    const s = { logo: storeLogoPath, desc: document.getElementById('storeDesc').value };
    ['storeName','storeOwner','storePhone','storeMobile','storeWeb','storeInsta','storeAddress'].forEach(k => { s[k.replace('store','').toLowerCase()] = document.getElementById(k).value; });
    if(!s.name) return showMsg("!","نام فروشگاه؟");
    db.settings.storeInfo = s; saveDB(); showMsg("موفق","ذخیره شد");
}

let autocompleteBox = document.createElement('div');
autocompleteBox.setAttribute('class', 'autocomplete-box');
document.body.appendChild(autocompleteBox);

let currentFocus = -1;
let activeInput = null;

document.addEventListener('click', function (e) {
    if (e.target !== activeInput) autocompleteBox.style.display = 'none';
});

function addInvoiceRow() {
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><input type="text" class="inv-item-search" placeholder="جستجوی کالا..."></td>
        <td><input type="number" value="1" step="any" oninput="calcInvRow(this)"></td>
        <td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td>
        <td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td>
        <td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td>
        <td><input readonly></td>
        <td style="cursor:pointer; color:red; font-size:18px;" onclick="this.parentElement.remove();calcInvTotal()">×</td>
    `;
    document.getElementById('invoiceRows').appendChild(tr);
    setupAutocomplete(tr.querySelector('.inv-item-search'));
}

function setupAutocomplete(input) {
    input.addEventListener('input', function() {
        const val = this.value;
        autocompleteBox.innerHTML = '';
        currentFocus = -1;

        if (!val) { autocompleteBox.style.display = 'none'; return; }
        activeInput = this;
        
        const rect = this.getBoundingClientRect();
        autocompleteBox.style.left = rect.left + window.scrollX + 'px';
        autocompleteBox.style.top = (rect.bottom + window.scrollY) + 'px';
        autocompleteBox.style.width = rect.width + 'px';

        const matches = db.products.filter(p => p.status === 'in_stock' && (p.tag.toLowerCase().includes(val.toLowerCase()) || p.desc.toLowerCase().includes(val.toLowerCase())));
        if (matches.length === 0) { autocompleteBox.style.display = 'none'; return; }

        matches.forEach(p => {
            const div = document.createElement('div');
            div.className = 'autocomplete-item';
            div.innerHTML = `<strong>${p.tag}</strong> - ${p.desc} <span style="font-size:11px; color:#aaa; float:left;">(${p.count} ${p.unit||'عدد'})</span>`;
            div.addEventListener('click', function() {
                input.value = `${p.tag} - ${p.desc}`;
                autocompleteBox.style.display = 'none';
            });
            autocompleteBox.appendChild(div);
        });
        autocompleteBox.style.display = 'block';
    });

    input.addEventListener('keydown', function(e) {
        let items = autocompleteBox.querySelectorAll('.autocomplete-item');
        if (items.length === 0 || autocompleteBox.style.display === 'none') return;
        if (e.key === 'ArrowDown') { e.preventDefault(); currentFocus++; addActive(items); } 
        else if (e.key === 'ArrowUp') { e.preventDefault(); currentFocus--; addActive(items); } 
        else if (e.key === 'Enter') {
            e.preventDefault();
            if (currentFocus > -1) items[currentFocus].click();
            else if (items.length === 1) items[0].click();
        }
    });
}

function addActive(items) {
    if (!items) return false;
    items.forEach(item => item.classList.remove('active'));
    if (currentFocus >= items.length) currentFocus = 0;
    if (currentFocus < 0) currentFocus = (items.length - 1);
    items[currentFocus].classList.add('active');
    items[currentFocus].scrollIntoView({ block: 'nearest' });
}

window.calcInvRow = (inp) => {
    const row = inp.parentElement.parentElement, inps = row.querySelectorAll('input');
    const q=parseFloat(inps[1].value)||0, p=parseCurrency(inps[2].value), d=parseCurrency(inps[3].value), t=parseCurrency(inps[4].value);
    inps[5].value = ((q*p)-d+t).toLocaleString(); calcInvTotal();
};

function calcInvTotal() {
    let sub=0, dis=0, tax=0, fin=0;
    document.querySelectorAll('#invoiceRows tr').forEach(r => {
        const i=r.querySelectorAll('input'), q=parseFloat(i[1].value)||0, p=parseCurrency(i[2].value), d=parseCurrency(i[3].value), t=parseCurrency(i[4].value);
        sub+=q*p; dis+=d; tax+=t; fin+=((q*p)-d+t);
    });
    document.getElementById('invSubTotal').innerText = sub.toLocaleString();
    document.getElementById('invDiscountTotal').innerText = dis.toLocaleString();
    document.getElementById('invTaxTotal').innerText = tax.toLocaleString();
    document.getElementById('invFinalTotal').innerText = fin.toLocaleString();
}

function fillInvoiceData() {
    const s = db.settings.storeInfo;
    const custName = document.getElementById('invCustName').value;
    
    if (!s || !s.name) { showMsg("خطا", "لطفا ابتدا مشخصات فروشگاه را در بخش تنظیمات تکمیل کنید."); return false; }
    if (!custName) { showMsg("خطا", "نام خریدار الزامی است."); return false; }
    
    const rows = document.querySelectorAll('#invoiceRows tr');
    let hasItem = false;
    rows.forEach(row => { if(row.querySelectorAll('input')[0].value) hasItem = true; });
    if(!hasItem) { showMsg("خطا", "فاکتور خالی است. لطفا حداقل یک کالا وارد کنید."); return false; }

    document.getElementById('pdfStoreName').innerText = s.name;
    document.getElementById('pdfStoreDesc').innerText = s.desc || ''; 
    const logoEl = document.getElementById('pdfLogoImg');
    if (s.logo) { logoEl.src = path.join(imagesPath, s.logo); logoEl.style.display = 'block'; } 
    else { logoEl.style.display = 'none'; }
    
    const setInfo = (idWrap, idVal, val) => {
        const el = document.getElementById(idVal), wrap = document.getElementById(idWrap);
        if(val) { el.innerText = val; wrap.style.display = 'inline-block'; } else { wrap.style.display = 'none'; }
    };
    
    setInfo('pdfPhoneWrap', 'pdfPhone', s.phone); setInfo('pdfMobileWrap', 'pdfMobile', s.mobile);
    setInfo('pdfWebWrap', 'pdfWeb', s.web); setInfo('pdfInstaWrap', 'pdfInsta', s.insta); setInfo('pdfAddressWrap', 'pdfAddress', s.address);

    document.getElementById('pdfDate').innerText = new Date().toLocaleDateString('fa-IR');
    document.getElementById('pdfInvNum').innerText = Math.floor(1000 + Math.random() * 9000);
    document.getElementById('pdfCustName').innerText = custName;
    document.getElementById('pdfCustPhone').innerText = document.getElementById('invCustPhone').value;
    document.getElementById('pdfCustType').innerText = document.getElementById('invCustType').value;
    document.getElementById('pdfCustAddress').innerText = document.getElementById('invCustAddress').value;
    document.getElementById('pdfCustDesc').innerText = document.getElementById('invCustDesc').value;

    const pdfBody = document.getElementById('pdfRows'); pdfBody.innerHTML = '';
    
    rows.forEach((row, index) => {
        const inputs = row.querySelectorAll('input');
        const name = inputs[0].value, qty = inputs[1].value, price = inputs[2].value, total = inputs[5].value;
        if (name) pdfBody.innerHTML += `<tr><td>${index + 1}</td><td>${name}</td><td>${qty}</td><td>${price}</td><td>${total}</td></tr>`;
    });

    document.getElementById('pdfSubTotal').innerText = document.getElementById('invSubTotal').innerText;
    document.getElementById('pdfDiscount').innerText = document.getElementById('invDiscountTotal').innerText;
    document.getElementById('pdfTax').innerText = document.getElementById('invTaxTotal').innerText;
    document.getElementById('pdfFinal').innerText = document.getElementById('invFinalTotal').innerText;
    
    return true; 
}

function previewInvoice() {
    document.getElementById('previewArea').innerHTML = '';
    if (!fillInvoiceData()) return;
    document.getElementById('previewArea').innerHTML = document.getElementById('invoiceTemplate').innerHTML;
    document.getElementById('previewModal').style.display = 'flex';
}

async function downloadPDF() {
    document.getElementById('previewArea').innerHTML = '';
    if(!fillInvoiceData()) return;

    const el = document.getElementById('invoiceTemplate');
    el.style.display = 'block';

    const opt = { margin: 0, filename: `Inv.pdf`, image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } };

    try {
        const defaultName = `Factor_${document.getElementById('invCustName').value}.pdf`;
        const filePath = await ipcRenderer.invoke('dialog:savePdf', defaultName);

        if (filePath) {
            const pdfBuffer = await html2pdf().set(opt).from(el).outputPdf('arraybuffer');
            fs.writeFileSync(filePath, Buffer.from(pdfBuffer));
            showMsg("موفق", "فاکتور ذخیره شد."); shell.showItemInFolder(filePath);
        }
    } catch (err) { console.error(err); showMsg("خطا", "مشکل در ساخت PDF: " + err.message); } 
    finally { el.style.display = 'none'; }
}

// ==========================================
// --- 10. Reports Module ---
// ==========================================
function loadReports() {
    const type = document.getElementById('reportType').value;
    let tsFrom = parseInt(document.getElementById('reportDateFromUnix').value);
    let tsTo = parseInt(document.getElementById('reportDateToUnix').value);
    const search = document.getElementById('searchReport').value.toLowerCase();

    if (!tsFrom || isNaN(tsFrom)) tsFrom = 0;
    if (!tsTo || isNaN(tsTo)) tsTo = 9999999999999; else tsTo += 86400000; 

    const body = document.getElementById('reportBody'), head = document.getElementById('reportHead');
    body.innerHTML = ''; head.innerHTML = '';

    const filter = (item, dateField, searchFields) => {
        const itemTime = new Date(item[dateField]).getTime();
        const dateMatch = itemTime >= tsFrom && itemTime < tsTo;
        let textMatch = true;
        if (search) textMatch = searchFields.some(field => { const val = item[field]; return val && val.toString().toLowerCase().includes(search); });
        return dateMatch && textMatch;
    };

    if (type === 'sales') {
        head.innerHTML = `<tr><th>تاریخ</th><th>خریدار</th><th>سود</th><th>تعداد اقلام</th><th>عملیات</th></tr>`;
        db.sales.filter(s => filter(s, 'date', ['buyer'])).forEach(s => {
            body.innerHTML += `<tr><td>${toPersianDate(s.date)}</td><td>${s.buyer}</td><td style="color:#00ff00">${s.totalProfit.toLocaleString()}</td><td>${s.items.length}</td><td><button class="btn" onclick="viewSaleDetails('${s.id}')">👁️</button> <button class="btn" style="color:red;" onclick="delRep('sales','${s.id}')">×</button></td></tr>`;
        });
    } else if (type === 'buys') {
        head.innerHTML = `<tr><th>تاریخ</th><th>کالا</th><th>تعداد</th><th>فروشنده</th><th>وضعیت</th><th>ویرایش</th></tr>`;
        db.products.filter(p => filter(p, 'date', ['tag', 'desc', 'seller'])).forEach(p => {
            const st = p.status === 'sold' ? '<span style="color:orange">تمام</span>' : '<span style="color:#00ff00">موجود</span>';
            body.innerHTML += `<tr><td>${toPersianDate(p.date)}</td><td>${p.tag}-${p.desc}</td><td>${p.count}</td><td>${p.seller||'-'}</td><td>${st}</td><td><button class="btn" onclick='openEdit("${p.id}")'>✎</button></td></tr>`;
        });
    } else {
        head.innerHTML = `<tr><th>تاریخ</th><th>نوع</th><th>طرف حساب</th><th>مبلغ</th><th>بابت</th><th>عملیات</th></tr>`;
        db.finance.filter(f => filter(f, 'date', ['person', 'reason'])).forEach(f => {
            const t = f.type === 'credit' ? '<span style="color:#00ff00">طلب</span>' : '<span style="color:red">بدهی</span>';
            body.innerHTML += `<tr><td>${toPersianDate(f.date)}</td><td>${t}</td><td>${f.person}</td><td>${f.amount.toLocaleString()}</td><td>${f.reason}</td><td><button class="btn" onclick='editFinance("${f.id}")'>✎</button> <button class="btn" onclick="delRep('finance','${f.id}')">×</button></td></tr>`;
        });
    }
}

function delRep(t, id) { 
    showConfirm('آیا حذف شود؟', () => { 
        if(t==='finance') {
            const f = db.finance.find(x=>x.id===id);
            if(f) { moveToTrash("finance", f); addLog("DELETE", "finance", f, null); }
            db.finance=db.finance.filter(x=>x.id!==id); 
        }
        if(t==='sales') {
            const s = db.sales.find(x=>x.id===id);
            if(s) { moveToTrash("sales", s); addLog("DELETE", "sales", s, null); }
            db.sales=db.sales.filter(x=>x.id!==id); 
        }
        saveDB(); loadReports(); updateFinanceWidget(); 
    }); 
}

// ==========================================
// --- 11. Settings & Backup ---
// ==========================================
function loadSettingsUI() {
    const list = document.getElementById('tagsList'); list.innerHTML = '';
    if(!db.settings.tags) db.settings.tags=[];
    db.settings.tags.forEach(t => list.innerHTML += `<span class="tag-item"><span class="tag-delete" onclick="removeTag('${t}')">×</span> ${t}</span>`);
    
    const unitList = document.getElementById('unitsList'); unitList.innerHTML = '';
    if(!db.settings.units) db.settings.units = [{label: "عدد", type: "int"}];
    db.settings.units.forEach(u => {
        const tName = u.type === 'int' ? 'صحیح' : 'اعشاری';
        unitList.innerHTML += `<span class="tag-item"><span class="tag-delete" onclick="removeUnit('${u.label}')">×</span> ${u.label} (${tName})</span>`;
    });

    document.getElementById('colorPickerMain').value = db.settings.theme.primary;
    document.getElementById('colorPickerAccent').value = db.settings.theme.accent;
    document.getElementById('backupInterval').value = db.settings.backup.interval || 'none';
    document.getElementById('backupPathDisplay').value = db.settings.backup.path || '';
}

function updateTheme() { db.settings.theme.primary = document.getElementById('colorPickerMain').value; db.settings.theme.accent = document.getElementById('colorPickerAccent').value; saveDB(); applyTheme(); }
function applyTheme() { const r = document.documentElement; r.style.setProperty('--primary-color', db.settings.theme.primary); r.style.setProperty('--accent-color', db.settings.theme.accent); if(db.settings.theme.bgImage) document.body.style.backgroundImage = `url('${db.settings.theme.bgImage.replace(/\\/g,'/')}')`; else document.body.style.backgroundImage = 'none'; }
function selectBackground() { const i = document.createElement('input'); i.type='file'; i.accept='image/*'; i.onchange=e=>{ if(e.target.files[0]) { db.settings.theme.bgImage = e.target.files[0].path; saveDB(); applyTheme(); } }; i.click(); }
function clearBackground() { db.settings.theme.bgImage = ""; saveDB(); applyTheme(); }
async function selectBackupFolder() { const p = await ipcRenderer.invoke('dialog:openDirectory'); if(p) document.getElementById('backupPathDisplay').value = p; }
function saveBackupSettings() { const i = document.getElementById('backupInterval').value, p = document.getElementById('backupPathDisplay').value; if(i!=='none' && !p) return showMsg("!","مسیر؟"); db.settings.backup = { interval:i, path:p, lastBackup:db.settings.backup.lastBackup }; saveDB(); checkAutoBackup(); showMsg("موفق","ذخیره شد"); }

function checkAutoBackup() {
    const { interval, path: bp, lastBackup } = db.settings.backup;
    if(interval === 'none' || !bp) return;
    const now = Date.now(), last = lastBackup || 0, day = 86400000;
    if((interval === 'daily' && now - last > day) || (interval === 'weekly' && now - last > 7 * day)) {
        try {
            const z = new AdmZip(); 
            if(fs.existsSync(dbPath)) z.addFile("db.json", fs.readFileSync(dbPath)); 
            if(fs.existsSync(logPath)) z.addFile("log.json", fs.readFileSync(logPath));     
            if(fs.existsSync(trashPath)) z.addFile("trash.json", fs.readFileSync(trashPath)); 
            if(fs.existsSync(imagesPath)) z.addLocalFolder(imagesPath, "images"); 
            z.writeZip(path.join(bp, `Auto_${new Date().toISOString().slice(0,10)}.zip`));  
        } catch(e){}
    }
}

function exportCurrentReport() {
    const type = document.getElementById('reportType').value; let csv = "\uFEFF";
    if(type==='sales') { csv+="Date,Buyer,Profit\n"; db.sales.forEach(s=>csv+=`${toPersianDate(s.date)},${s.buyer},${s.totalProfit}\n`); }
    else if(type==='buys') { csv+="Date,Item,Seller,Price\n"; db.products.forEach(p=>csv+=`${toPersianDate(p.date)},${p.tag}-${p.desc},${p.seller||''},${p.buyPrice}\n`); }
    else { csv+="Date,Type,Person,Amount,Reason\n"; db.finance.forEach(f=>csv+=`${toPersianDate(f.date)},${f.type},${f.person},${f.amount},${f.reason}\n`); }
    try { fs.writeFileSync(path.join(require('os').homedir(),'Desktop',`Rep_${type}_${Date.now()}.csv`), csv); showMsg("موفق","ذخیره شد"); } catch(e){ showMsg("خطا",e.message); }
}

function createBackup() { 
    try { 
        const z = new AdmZip(); 
        if(fs.existsSync(dbPath)) z.addFile("db.json", fs.readFileSync(dbPath)); 
        if(fs.existsSync(logPath)) z.addFile("log.json", fs.readFileSync(logPath)); 
        if(fs.existsSync(trashPath)) z.addFile("trash.json", fs.readFileSync(trashPath)); 
        if(fs.existsSync(imagesPath)) z.addLocalFolder(imagesPath, "images"); 
        z.writeZip(path.join(require('os').homedir(),'Desktop',`Backup_${Date.now()}.zip`)); 
        showMsg("موفق","بکاپ در دسکتاپ ذخیره شد"); 
    } catch(e){ showMsg("خطا",e.message); } 
}

function restoreBackup() {
    const i = document.createElement('input'); i.type='file'; i.accept='.zip'; 
    i.onchange = e => { 
        if(!e.target.files[0]) return; 
        const r = new FileReader(); 
        r.onload = function() { 
            try { 
                const z = new AdmZip(Buffer.from(r.result)); 
                const ents = z.getEntries(); 
                ['db.json', 'log.json', 'trash.json'].forEach(fileName => {
                    const entry = ents.find(x => x.entryName.match(new RegExp(`${fileName.replace('.','\\.')}$`, 'i')));
                    if(entry) {
                        const targetPath = path.join(userDataPath, fileName);
                        if(fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
                        fs.writeFileSync(targetPath, z.readAsText(entry));
                    }
                });
                ents.forEach(x => { 
                    if(x.entryName.match(/images\/.*|.*\.(jpg|png)$/i) && !x.isDirectory) 
                        fs.writeFileSync(path.join(imagesPath, path.basename(x.entryName)), z.readFile(x)); 
                }); 
                showMsg("موفق","در حال بارگذاری مجدد..."); setTimeout(()=>location.reload(),1500); 
            } catch(err){ showMsg("خطا",err.message); } 
        }; 
        r.readAsArrayBuffer(e.target.files[0]); 
    }; i.click();
}

// ==========================================
// --- 12. Chart Module ---
// ==========================================
function updateChart() {
    const ctx = document.getElementById('financeChart').getContext('2d');
    let startTs = parseInt(document.getElementById('chartDateFromUnix').value);
    let endTs = parseInt(document.getElementById('chartDateToUnix').value);

    if (!startTs || isNaN(startTs)) startTs = 0;
    if (!endTs || isNaN(endTs)) endTs = 9999999999999; else endTs += 86400000; 

    const timeFilter = (dateStr) => {
        if (!dateStr) return false;
        const itemTime = new Date(dateStr).getTime();
        return itemTime >= startTs && itemTime < endTs;
    };

    const sales = db.sales.filter(s => timeFilter(s.date));
    const credits = db.finance.filter(f => f.type === 'credit' && timeFilter(f.date));
    const debts = db.finance.filter(f => f.type === 'debt' && timeFilter(f.date));

    const totalRev = sales.reduce((acc, curr) => acc + curr.items.reduce((sum, item) => sum + (item.sellPrice * (item.count || 1)), 0), 0);
    const totalProf = sales.reduce((acc, curr) => acc + curr.totalProfit, 0);
    const totalCred = credits.reduce((acc, curr) => acc + curr.amount, 0);
    const totalDeb = debts.reduce((acc, curr) => acc + curr.amount, 0);

    if (chartInstance) chartInstance.destroy();
    
    chartInstance = new Chart(ctx, { 
        type: 'bar', 
        data: { 
            labels: ['فروش کل', 'سود خالص', 'طلب (ثبت شده)', 'بدهی (ثبت شده)'], 
            datasets: [{ label: 'مبلغ (تومان)', data: [totalRev, totalProf, totalCred, totalDeb], backgroundColor: ['#36a2eb','#4bc0c0','#00ff00','#ff3333'], borderWidth: 1 }] 
        }, 
        options: { 
            responsive: true, 
            plugins: { legend: { display: false }, tooltip: { callbacks: { label: function(context) { return ' ' + context.raw.toLocaleString() + ' تومان'; } } } },
            scales: { y: { beginAtZero: true, ticks: { color: "#ccc", callback: function(value) { return value.toLocaleString(); } } }, x: { ticks: { color: "#ccc" } } } 
        } 
    });
}
function resetChartFilter() { $('#chartDateFrom, #chartDateTo, #chartDateFromUnix, #chartDateToUnix').val(''); updateChart(); }

// ==========================================
// --- Execute App ---
// ==========================================
loadDB();