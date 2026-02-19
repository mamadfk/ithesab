const { ipcRenderer, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const AdmZip = require('adm-zip');

// --- Load Libraries ---
try {
    const $ = require('jquery');
    window.$ = window.jQuery = $;
    window.persianDate = require('persian-date');
    require(path.join(__dirname, 'node_modules/persian-datepicker/dist/js/persian-datepicker.min.js'));
} catch (e) { console.error("Error loading libs:", e); }

// --- Paths & DB ---
const userDataPath = (process.env.APPDATA || (process.platform == 'darwin' ? process.env.HOME + '/Library/Preferences' : process.env.HOME + "/.local/share")) + "/IT-Accounting-Data";
const dbPath = path.join(userDataPath, 'db.json');
const imagesPath = path.join(userDataPath, 'images');

if (!fs.existsSync(userDataPath)) fs.mkdirSync(userDataPath, { recursive: true });
if (!fs.existsSync(imagesPath)) fs.mkdirSync(imagesPath, { recursive: true });

let db = { products: [], sales: [], finance: [], settings: { tags: ["CPU", "GPU"], theme: { primary: "#8b0000", accent: "#ff0000" }, backup: { interval: "none" }, storeInfo: {} } };
let chartInstance=null, editingId=null, tempImagePath=null, localStream=null, storeLogoPath="";

// --- Helper Functions ---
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
function closeModal(id) { document.getElementById(id).style.display = 'none'; if(id==='buyModal'&&localStream) localStream.getTracks().forEach(t=>t.stop()); }

// --- Init & Navigation ---
// --- Init & Navigation ---
$(document).ready(() => {
    // 1. تنظیمات برای گزارشات (با اجرای خودکار loadReports)
    const confReport = {
        format: 'YYYY/MM/DD',
        autoClose: true,
        initialValue: false,
        onSelect: function(unix) {
            // اول مقدار را ذخیره کن
            // نکته: this.model.options.altField آی‌دی فیلد مخفی است
            // اما برای سادگی دستی هندل می‌کنیم:
            // این کتابخانه کمی در onSelect و altField باگ دارد، پس دستی ست میکنیم:
            
            // ما از input اصلی آی‌دی altField را پیدا میکنیم
            // ولی چون دسترسی سخت است، برای هر کدام جدا مینویسیم:
        }
    };

    // روش ساده و مطمئن: تعریف جداگانه برای هر کدام
    
    // گزارش - از تاریخ
    $('#reportDateFrom').persianDatepicker({
        format: 'YYYY/MM/DD', autoClose: true, initialValue: false,
        onSelect: function(unix) {
            $('#reportDateFromUnix').val(unix);
            loadReports(); // <--- اجرا بلافاصله بعد از انتخاب
        }
    });
    // گزارش - تا تاریخ
    $('#reportDateTo').persianDatepicker({
        format: 'YYYY/MM/DD', autoClose: true, initialValue: false,
        onSelect: function(unix) {
            $('#reportDateToUnix').val(unix);
            loadReports(); // <--- اجرا بلافاصله بعد از انتخاب
        }
    });

    // چارت - از تاریخ
    $('#chartDateFrom').persianDatepicker({
        format: 'YYYY/MM/DD', autoClose: true, initialValue: false,
        onSelect: function(unix) {
            $('#chartDateFromUnix').val(unix);
            // برای چارت معمولا دکمه "نمایش" داریم، اما میتوانیم اتوماتیک هم بکنیم
            // updateChart(); 
        }
    });
    // چارت - تا تاریخ
    $('#chartDateTo').persianDatepicker({
        format: 'YYYY/MM/DD', autoClose: true, initialValue: false,
        onSelect: function(unix) {
            $('#chartDateToUnix').val(unix);
        }
    });
});
function resetFilters() { $('#reportDateFrom,#reportDateTo,#reportDateFromUnix,#reportDateToUnix,#searchReport').val(''); loadReports(); }

function loadDB() {
    if (fs.existsSync(dbPath)) { try { const t = JSON.parse(fs.readFileSync(dbPath)); db = { ...db, ...t }; } catch (e) {} } else saveDB();
    if(!db.settings.storeInfo) db.settings.storeInfo = {};
    if(!db.settings.tags) db.settings.tags = ["CPU", "GPU"];
    applyTheme(); checkAutoBackup(); updateFinanceWidget();
}
function saveDB() { fs.writeFileSync(dbPath, JSON.stringify(db, null, 2)); }

function showPanel(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    if (id==='buyPanel') renderInventory();
    if (id==='sellPanel') loadSellItems();
    if (id==='home') { updateChart(); updateFinanceWidget(); }
    if (id==='reportsPanel') loadReports();
    if (id==='settingsPanel') loadSettingsUI();
    if (id==='invoicePanel') { showInvoiceTab('newInvoice'); if(!document.getElementById('invoiceRows').innerHTML) addInvoiceRow(); }
}

// --- Finance & Installment ---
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
    if(editObj) {
        document.getElementById('financeTitle').innerText = "ویرایش";
        document.getElementById('financeEditId').value = editObj.id;
        document.getElementById('financeType').value = editObj.type;
        document.getElementById('financePerson').value = editObj.person;
        document.getElementById('financeAmount').value = editObj.amount.toLocaleString();
        document.getElementById('financeReason').value = editObj.reason;
    } else {
        document.getElementById('financeTitle').innerText = type==='credit'?'ثبت طلب':'ثبت بدهی';
        document.getElementById('financeEditId').value = "";
        document.getElementById('financeType').value = type;
        document.getElementById('financePerson').value = "";
        document.getElementById('financeAmount').value = "";
        document.getElementById('financeReason').value = "";
    }
    document.getElementById('financeModal').style.display = 'flex';
}
function saveFinance() {
    const id = document.getElementById('financeEditId').value;
    const type = document.getElementById('financeType').value;
    const person = document.getElementById('financePerson').value;
    const amount = parseCurrency(document.getElementById('financeAmount').value);
    const reason = document.getElementById('financeReason').value;
    if(!person || !amount) return showMsg("!","نام و مبلغ؟");
    if(id) {
        const i = db.finance.findIndex(x => x.id === id);
        if(i !== -1) db.finance[i] = { ...db.finance[i], person, amount, reason };
    } else {
        db.finance.push({ id: uuidv4(), type, person, amount, reason, date: new Date().toISOString() });
    }
    saveDB(); closeModal('financeModal'); updateFinanceWidget(); loadReports();
}

// --- Inventory ---
function openBuyModal(obj = null) {
    const sel = document.getElementById('tag'); sel.innerHTML = '';
    (db.settings.tags || []).forEach(t => sel.innerHTML += `<option>${t}</option>`);
    if(obj) {
        editingId = obj.id;
        document.getElementById('modalTitle').innerText = "ویرایش";
        document.getElementById('tag').value = obj.tag;
        document.getElementById('desc').value = obj.desc;
        document.getElementById('count').value = obj.count || 0;
        document.getElementById('buyPrice').value = obj.buyPrice.toLocaleString();
        document.getElementById('sellerName').value = obj.seller || '';
        document.getElementById('extraDesc').value = obj.notes || '';
        document.getElementById('imagePreview').innerText = "عکس فعلی";
    } else {
        editingId = null;
        document.getElementById('modalTitle').innerText = "جدید";
        document.getElementById('desc').value = '';
        document.getElementById('count').value = '1';
        document.getElementById('buyPrice').value = '';
        document.getElementById('sellerName').value = '';
        document.getElementById('extraDesc').value = '';
        document.getElementById('imagePreview').innerText = "";
    }
    tempImagePath = null; document.getElementById('buyModal').style.display = 'flex';
}
window.openEdit = (id) => { const p = db.products.find(x => x.id === id); if(p) openBuyModal(p); };
document.getElementById('fileInput').addEventListener('change', e => { if(e.target.files[0]) tempImagePath = e.target.files[0].path; });
async function startCamera() { const v=document.getElementById('webcam'); v.style.display='block'; localStream=await navigator.mediaDevices.getUserMedia({video:true}); v.srcObject=localStream; }

function saveProduct() {
    const tag = document.getElementById('tag').value;
    const desc = document.getElementById('desc').value;
    const count = parseInt(document.getElementById('count').value) || 0;
    const price = parseCurrency(document.getElementById('buyPrice').value);
    const seller = document.getElementById('sellerName').value;
    const notes = document.getElementById('extraDesc').value;
    if (!desc) return showMsg("!","نام کالا؟");
    
    let img = editingId ? db.products.find(p=>p.id===editingId).image : 'default.png';
    if((document.getElementById('webcam').style.display==='block' && localStream) || tempImagePath) {
        if(editingId) deleteImage(img);
        if(tempImagePath) {
            img = `up-${Date.now()}${path.extname(tempImagePath)}`;
            fs.copyFileSync(tempImagePath, path.join(imagesPath, img));
        } else {
            const c=document.getElementById('canvas'), v=document.getElementById('webcam'); c.width=v.videoWidth; c.height=v.videoHeight; c.getContext('2d').drawImage(v,0,0);
            img = `cam-${Date.now()}.png`;
            fs.writeFileSync(path.join(imagesPath, img), c.toDataURL().replace(/^data:image\/png;base64,/,""), 'base64');
        }
    }
    if (editingId) {
        const i = db.products.findIndex(p => p.id === editingId);
        if(i!==-1) db.products[i] = { ...db.products[i], tag, desc, count, buyPrice: price, image: img, seller, notes };
    } else {
        db.products.push({ id: uuidv4(), tag, desc, count, buyPrice: price, image: img, status: 'in_stock', seller, notes, date: new Date().toISOString() });
    }
    saveDB(); closeModal('buyModal'); renderInventory();
}

function renderInventory() {
    const c = document.getElementById('inventoryGrid'); c.innerHTML = '';
    const search = document.getElementById('searchBuy').value.toLowerCase();
    const validProds = db.products.filter(p => p.status === 'in_stock');
    const totalVal = validProds.reduce((acc, p) => acc + (p.buyPrice * (p.count||1)), 0);
    document.getElementById('totalInventoryValue').innerText = totalVal.toLocaleString();
    const items = validProds.filter(p => p.tag.toLowerCase().includes(search) || p.desc.toLowerCase().includes(search) || (p.seller && p.seller.toLowerCase().includes(search)));
    items.forEach(p => {
        c.innerHTML += `<div class="card"><div class="card-badge">${p.count} عدد</div><img src="${path.join(imagesPath, p.image)}" onerror="this.style.display='none'"><h3>${p.tag}</h3><p>${p.desc}</p><p style="font-size:12px;color:#aaa">${p.seller||''}</p><p>${p.buyPrice.toLocaleString()} ت</p><div style="margin-top:auto;display:flex;gap:5px"><button class="btn" onclick="deleteProduct('${p.id}')">حذف</button><button class="btn btn-primary" onclick='openEdit("${p.id}")'>ویرایش</button></div></div>`;
    });
}
function deleteProduct(id) {
    showConfirm('آیا کالا حذف شود؟', () => {
        const p = db.products.find(x => x.id === id);
        if(p) deleteImage(p.image);
        db.products = db.products.filter(x => x.id !== id);
        saveDB(); renderInventory();
    });
}

// --- Sales ---
let selectedForSale = [];

// نمایش لیست کالاها برای فروش (با نمایش قیمت خرید)
function loadSellItems() {
    const container = document.getElementById('sellGrid');
    container.innerHTML = '';
    
    // فیلتر جستجو
    const search = document.getElementById('searchSell').value.toLowerCase();
    
    // فقط کالاهای موجود و مطابق جستجو
    const items = db.products.filter(p => p.status === 'in_stock' && (p.tag.toLowerCase().includes(search) || p.desc.toLowerCase().includes(search)));
    
    if (items.length === 0) {
        container.innerHTML = '<p style="text-align:center; color:#666; width:100%;">موردی یافت نشد</p>';
        return;
    }

    items.forEach(p => {
        const isChecked = selectedForSale.includes(p.id) ? 'checked' : '';
        const imgPath = path.join(imagesPath, p.image);

        container.innerHTML += `
            <div class="card">
                <div class="card-badge">${p.count} عدد</div>
                <img src="${imgPath}" onerror="this.style.display='none'">
                <h3>${p.tag}</h3>
                <p>${p.desc}</p>
                
                <!-- اضافه شدن قیمت خرید -->
                <p style="color: #e6b800; font-size: 13px; margin: 5px 0;">
                    خرید: ${p.buyPrice.toLocaleString()} تومان
                </p>

                <div style="margin-top:10px; padding:10px; background:#333; border-radius:5px; cursor:pointer;" onclick="this.querySelector('input').click()">
                    <input type="checkbox" onchange="toggleSelect('${p.id}', this.checked)" ${isChecked} onclick="event.stopPropagation()"> انتخاب
                </div>
            </div>`;
    });
}


function toggleSelect(id, c) { if(c) selectedForSale.push(id); else selectedForSale=selectedForSale.filter(i=>i!==id); }

// مرحله قیمت‌گذاری (با نمایش قیمت خرید)
function goToPriceStep() {
    if (!selectedForSale.length) return showMsg("توجه", "لطفا حداقل یک کالا انتخاب کنید.");
    
    showPanel('pricingPanel');
    const container = document.getElementById('pricingList');
    container.innerHTML = '';
    document.getElementById('buyerNameInput').value = '';
    
    selectedForSale.forEach(id => {
        const p = db.products.find(x => x.id === id);
        
        container.innerHTML += `
            <div class="pricing-item" style="display:flex; gap:15px; align-items:center; background:#1e1e1e; padding:15px; border-radius:8px; border:1px solid #444; margin-bottom:10px;">
                
                <!-- اطلاعات کالا -->
                <div style="flex: 2;">
                    <span style="font-weight:bold; font-size:15px; color:var(--accent-color);">${p.tag} - ${p.desc}</span>
                    <br>
                    <span style="font-size:12px; color:#aaa;">
                        موجودی انبار: ${p.count} | 
                        <span style="color:#e6b800;">قیمت خرید: ${p.buyPrice.toLocaleString()}</span>
                    </span>
                </div>

                <!-- ورودی تعداد فروش -->
                <div style="text-align:center;">
                    <label style="font-size:11px; display:block; color:#888;">تعداد</label>
                    <input type="number" class="sell-count" data-id="${p.id}" value="1" min="1" max="${p.count}" 
                           style="width:60px; text-align:center; margin:0;" onchange="calcTotal()">
                </div>

                <!-- ورودی قیمت فروش -->
                <div style="flex: 1;">
                    <label style="font-size:11px; display:block; color:#888;">قیمت فروش (تومان)</label>
                    <input type="text" class="sell-input" data-id="${p.id}" data-buy="${p.buyPrice}" 
                           onkeyup="formatCurrency(this); calcTotal();" 
                           placeholder="قیمت فروش..." style="margin:0;">
                </div>
            </div>`;
    });
    
    calcTotal();
}



function calcTotal() {
    let tp=0, tb=0;
    document.querySelectorAll('.sell-input').forEach(i => {
        const id = i.getAttribute('data-id');
        const count = parseInt(document.querySelector(`.sell-count[data-id="${id}"]`).value) || 1;
        const s = parseCurrency(i.value), b = parseInt(i.getAttribute('data-buy'));
        if(s>0) { tp += ((s - b) * count); tb += (b * count); }
    });
    document.getElementById('totalProfitDisplay').innerText = tp.toLocaleString();
    const pct = tb>0 ? ((tp/tb)*100).toFixed(1) : 0;
    document.getElementById('percentDisplay').innerText = `(${pct}%)`;
}
function submitSale() {
    const buyer = document.getElementById('buyerNameInput').value;
    if(!buyer) return showMsg("!","نام خریدار؟");
    const items = []; let tp=0;
    const inputs = document.querySelectorAll('.sell-input');
    for(let inp of inputs) {
        if(!inp.value) return showMsg("!","قیمت‌ها؟");
        const id = inp.getAttribute('data-id');
        const count = parseInt(document.querySelector(`.sell-count[data-id="${id}"]`).value);
        const b = parseInt(inp.getAttribute('data-buy')), s = parseCurrency(inp.value);
        items.push({ productId: id, count, buyPrice: b, sellPrice: s, profit: (s-b)*count });
        tp += (s-b)*count;
    }
    items.forEach(item => {
        const p = db.products.find(x => x.id === item.productId);
        if(p) { p.count -= item.count; if(p.count <= 0) p.status = 'sold'; }
    });
    db.sales.push({ id: uuidv4(), date: new Date().toISOString(), buyer, items, totalProfit: tp });
    saveDB(); showMsg("موفق","ثبت شد"); showPanel('home'); selectedForSale=[];
}

// --- Reports ---
function loadReports() {
    const type = document.getElementById('reportType').value;
    
    // خواندن مقادیر
    let tsFrom = parseInt(document.getElementById('reportDateFromUnix').value);
    let tsTo = parseInt(document.getElementById('reportDateToUnix').value);
    const search = document.getElementById('searchReport').value.toLowerCase();

    // تنظیم پیش‌فرض‌ها
    if (!tsFrom || isNaN(tsFrom)) tsFrom = 0;
    if (!tsTo || isNaN(tsTo)) tsTo = 9999999999999;
    else tsTo += 86400000; // تا آخر روز

    const body = document.getElementById('reportBody'), head = document.getElementById('reportHead');
    body.innerHTML = ''; head.innerHTML = '';

    // تابع فیلتر مرکزی
    const filter = (item, dateField, searchFields) => {
        // 1. بررسی تاریخ
        const itemTime = new Date(item[dateField]).getTime();
        const dateMatch = itemTime >= tsFrom && itemTime < tsTo;
        
        // 2. بررسی متن جستجو
        let textMatch = true;
        if (search) {
            textMatch = searchFields.some(field => {
                const val = item[field];
                return val && val.toString().toLowerCase().includes(search);
            });
        }
        
        return dateMatch && textMatch;
    };

    if (type === 'sales') {
        head.innerHTML = `<tr><th>تاریخ</th><th>خریدار</th><th>سود</th><th>تعداد</th><th>عملیات</th></tr>`;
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
window.editFinance = (id) => { const f = db.finance.find(x => x.id === id); if(f) openFinanceModal(f.type, f); };
function delRep(t, id) { showConfirm('آیا حذف شود؟', () => { if(t==='finance') db.finance=db.finance.filter(x=>x.id!==id); if(t==='sales') db.sales=db.sales.filter(x=>x.id!==id); saveDB(); loadReports(); updateFinanceWidget(); }); }

// --- Invoice ---
function showInvoiceTab(id) {
    document.getElementById('newInvoice').style.display = 'none'; document.getElementById('invoiceSettings').style.display = 'none';
    document.getElementById(id).style.display = 'block';
    if(id==='invoiceSettings') loadStoreSettings();
}
function loadStoreSettings() {
    const s = db.settings.storeInfo;
    ['storeName','storeOwner','storePhone','storeMobile','storeWeb','storeInsta','storeAddress'].forEach(k => document.getElementById(k).value = s[k.replace('store','').toLowerCase()] || '');
    document.getElementById('storeDesc').value = s.desc||'';
    if(s.logo) { storeLogoPath=s.logo; document.getElementById('logoPreview').src=path.join(imagesPath,s.logo); document.getElementById('logoPreview').style.display='block'; }
}
document.getElementById('logoInput').addEventListener('change', e=>{ if(e.target.files[0]){ const f=e.target.files[0], n=`logo-${Date.now()}${path.extname(f.path)}`; fs.copyFileSync(f.path, path.join(imagesPath,n)); storeLogoPath=n; document.getElementById('logoPreview').src=path.join(imagesPath,n); document.getElementById('logoPreview').style.display='block'; } });
function removeLogo() { storeLogoPath=""; document.getElementById('logoPreview').style.display='none'; }
function saveStoreInfo() {
    const s = { logo: storeLogoPath, desc: document.getElementById('storeDesc').value };
    ['storeName','storeOwner','storePhone','storeMobile','storeWeb','storeInsta','storeAddress'].forEach(k => { s[k.replace('store','').toLowerCase()] = document.getElementById(k).value; });
    if(!s.name) return showMsg("!","نام فروشگاه؟");
    db.settings.storeInfo = s; saveDB(); showMsg("موفق","ذخیره شد");
}
function addInvoiceRow() {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input type="text" placeholder="کالا"></td><td><input type="number" value="1" oninput="calcInvRow(this)"></td><td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td><td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td><td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td><td><input readonly></td><td onclick="this.parentElement.remove();calcInvTotal()">×</td>`;
    document.getElementById('invoiceRows').appendChild(tr);
}
window.calcInvRow = (inp) => {
    const row = inp.parentElement.parentElement, inps = row.querySelectorAll('input');
    const q=parseInt(inps[1].value)||0, p=parseCurrency(inps[2].value), d=parseCurrency(inps[3].value), t=parseCurrency(inps[4].value);
    inps[5].value = ((q*p)-d+t).toLocaleString(); calcInvTotal();
};
function calcInvTotal() {
    let sub=0, dis=0, tax=0, fin=0;
    document.querySelectorAll('#invoiceRows tr').forEach(r => {
        const i=r.querySelectorAll('input'), q=parseInt(i[1].value)||0, p=parseCurrency(i[2].value), d=parseCurrency(i[3].value), t=parseCurrency(i[4].value);
        sub+=q*p; dis+=d; tax+=t; fin+=((q*p)-d+t);
    });
    document.getElementById('invSubTotal').innerText = sub.toLocaleString();
    document.getElementById('invDiscountTotal').innerText = dis.toLocaleString();
    document.getElementById('invTaxTotal').innerText = tax.toLocaleString();
    document.getElementById('invFinalTotal').innerText = fin.toLocaleString();
}

function fillInvoiceData() {
    // 1. دریافت اطلاعات از تنظیمات و فرم
    const s = db.settings.storeInfo;
    const custName = document.getElementById('invCustName').value;
    
    // 2. اعتبارسنجی اولیه
    if (!s || !s.name) { 
        showMsg("خطا", "لطفا ابتدا مشخصات فروشگاه را در بخش تنظیمات تکمیل کنید."); 
        return false; 
    }
    if (!custName) { 
        showMsg("خطا", "نام خریدار الزامی است."); 
        return false; 
    }
    
    // بررسی خالی نبودن جدول کالاها
    const rows = document.querySelectorAll('#invoiceRows tr');
    let hasItem = false;
    rows.forEach(row => { 
        if(row.querySelectorAll('input')[0].value) hasItem = true; 
    });
    if(!hasItem) { 
        showMsg("خطا", "فاکتور خالی است. لطفا حداقل یک کالا وارد کنید."); 
        return false; 
    }

    // 3. پر کردن هدر فاکتور (اطلاعات فروشگاه)
    document.getElementById('pdfStoreName').innerText = s.name;
    document.getElementById('pdfStoreDesc').innerText = s.desc || ''; // توضیحات فروشگاه در بالا
    
    // نمایش لوگو
    const logoEl = document.getElementById('pdfLogoImg');
    if (s.logo) {
        logoEl.src = path.join(imagesPath, s.logo);
        logoEl.style.display = 'block';
    } else {
        logoEl.style.display = 'none';
    }
    
    // پر کردن اطلاعات تماس (با مخفی کردن فیلدهای خالی)
    const setInfo = (idWrap, idVal, val) => {
        const el = document.getElementById(idVal);
        const wrap = document.getElementById(idWrap);
        if(val) {
            el.innerText = val;
            wrap.style.display = 'inline-block';
        } else {
            wrap.style.display = 'none';
        }
    };
    setInfo('pdfPhoneWrap', 'pdfPhone', s.phone);
    setInfo('pdfMobileWrap', 'pdfMobile', s.mobile);
    setInfo('pdfWebWrap', 'pdfWeb', s.web);
    setInfo('pdfInstaWrap', 'pdfInsta', s.insta);
    setInfo('pdfAddressWrap', 'pdfAddress', s.address);

    // تاریخ و شماره فاکتور
    document.getElementById('pdfDate').innerText = new Date().toLocaleDateString('fa-IR');
    document.getElementById('pdfInvNum').innerText = Math.floor(1000 + Math.random() * 9000);

    // 4. پر کردن مشخصات خریدار
    document.getElementById('pdfCustName').innerText = custName;
    document.getElementById('pdfCustPhone').innerText = document.getElementById('invCustPhone').value;
    document.getElementById('pdfCustType').innerText = document.getElementById('invCustType').value;
    document.getElementById('pdfCustAddress').innerText = document.getElementById('invCustAddress').value;
    
    // توضیحات خریدار (پایین فاکتور)
    document.getElementById('pdfCustDesc').innerText = document.getElementById('invCustDesc').value;

    // 5. پر کردن جدول کالاها
    const pdfBody = document.getElementById('pdfRows');
    pdfBody.innerHTML = '';
    
    rows.forEach((row, index) => {
        const inputs = row.querySelectorAll('input');
        const name = inputs[0].value;
        const qty = inputs[1].value;
        const price = inputs[2].value;
        const total = inputs[5].value; // مبلغ کل ردیف (شامل کسر تخفیف و اضافه شدن مالیات)
        
        if (name) {
            pdfBody.innerHTML += `
                <tr>
                    <td>${index + 1}</td>
                    <td>${name}</td>
                    <td>${qty}</td>
                    <td>${price}</td>
                    <td>${total}</td>
                </tr>`;
        }
    });

    // 6. پر کردن بخش‌های مالی (فوتر)
    // انتقال مقادیر از فرم محاسبه شده به فاکتور نهایی
    document.getElementById('pdfSubTotal').innerText = document.getElementById('invSubTotal').innerText;
    document.getElementById('pdfDiscount').innerText = document.getElementById('invDiscountTotal').innerText;
    document.getElementById('pdfTax').innerText = document.getElementById('invTaxTotal').innerText;
    document.getElementById('pdfFinal').innerText = document.getElementById('invFinalTotal').innerText;
    
    // نام امضا کننده (فروشنده)
    // document.getElementById('pdfStoreOwner').innerText = s.owner || 'مدیریت'; // (اختیاری)

    return true; // موفقیت آمیز
}
function previewInvoice() {
    // 1. گام حیاتی: پاک کردن پیش‌نمایش قبلی
    // این کار باعث می‌شود IDهای تکراری از صفحه حذف شوند و fillInvoiceData گیج نشود
    document.getElementById('previewArea').innerHTML = '';

    // 2. پر کردن اطلاعات جدید
    if (!fillInvoiceData()) return;

    // 3. کپی کردن قالب آپدیت شده به داخل مدال
    document.getElementById('previewArea').innerHTML = document.getElementById('invoiceTemplate').innerHTML;
    
    // 4. نمایش مدال
    document.getElementById('previewModal').style.display = 'flex';
}
async function downloadPDF() {
    // اینجا هم محض اطمینان کپی‌های قبلی را پاک میکنیم
    document.getElementById('previewArea').innerHTML = '';

    if(!fillInvoiceData()) return;

    const el = document.getElementById('invoiceTemplate');
    // نمایش موقت برای رندر
    el.style.display = 'block';

    const opt = {
        margin:       0,
        filename:     `Inv.pdf`,
        image:        { type: 'jpeg', quality: 0.98 },
        html2canvas:  { scale: 2, useCORS: true },
        jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    try {
        const defaultName = `Factor_${document.getElementById('invCustName').value}.pdf`;
        const filePath = await ipcRenderer.invoke('dialog:savePdf', defaultName);

        if (filePath) {
            const pdfBuffer = await html2pdf().set(opt).from(el).outputPdf('arraybuffer');
            fs.writeFileSync(filePath, Buffer.from(pdfBuffer));
            
            showMsg("موفق", "فاکتور ذخیره شد.");
            shell.showItemInFolder(filePath);
        }
    } catch (err) {
        console.error(err);
        showMsg("خطا", "مشکل در ساخت PDF: " + err.message);
    } finally {
        // مخفی کردن قالب اصلی
        el.style.display = 'none';
    }
}
// --- Settings & Utils ---
function loadSettingsUI() {
    const list = document.getElementById('tagsList'); list.innerHTML = '';
    if(!db.settings.tags) db.settings.tags=[];
    db.settings.tags.forEach(t => list.innerHTML += `<span class="tag-item"><span class="tag-delete" onclick="removeTag('${t}')">×</span> ${t}</span>`);
    document.getElementById('colorPickerMain').value = db.settings.theme.primary;
    document.getElementById('colorPickerAccent').value = db.settings.theme.accent;
    document.getElementById('backupInterval').value = db.settings.backup.interval || 'none';
    document.getElementById('backupPathDisplay').value = db.settings.backup.path || '';
}
function addNewTag() { const v = document.getElementById('newTagInput').value.trim(); if(v && !db.settings.tags.includes(v)) { db.settings.tags.push(v); document.getElementById('newTagInput').value=''; saveDB(); loadSettingsUI(); } }
function removeTag(tag) { showConfirm(`حذف "${tag}"؟`, () => { db.settings.tags = db.settings.tags.filter(t => t !== tag); saveDB(); loadSettingsUI(); }); }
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
        try { const z = new AdmZip(); if(fs.existsSync(dbPath)) z.addFile("db.json", fs.readFileSync(dbPath)); if(fs.existsSync(imagesPath)) z.addLocalFolder(imagesPath, "images"); z.writeZip(path.join(bp, `Auto_${new Date().toISOString().slice(0,10)}.zip`)); db.settings.backup.lastBackup = now; saveDB(); } catch(e){}
    }
}

function updateChart() {
    const ctx = document.getElementById('financeChart').getContext('2d');
    
    // 1. خواندن مقادیر
    let startTs = parseInt(document.getElementById('chartDateFromUnix').value);
    let endTs = parseInt(document.getElementById('chartDateToUnix').value);

    // 2. چاپ مقادیر برای دیباگ (حتما کنسول را چک کنید)
    console.log("Chart Filter:", { startTs, endTs });

    // 3. تنظیم پیش‌فرض‌ها اگر انتخاب نشده باشند
    if (!startTs || isNaN(startTs)) startTs = 0;
    
    if (!endTs || isNaN(endTs)) {
        endTs = 9999999999999;
    } else {
        // افزودن 24 ساعت به تاریخ پایان تا شامل کل آن روز شود
        // مثال: اگر کاربر 1 فروردین را انتخاب کرد، ما تا آخرِ 1 فروردین را میخواهیم
        endTs += 86400000; 
    }

    // 4. تابع فیلتر (قلب تپنده)
    const timeFilter = (dateStr) => {
        if (!dateStr) return false;
        // تبدیل تاریخ ذخیره شده در دیتابیس (مثلا "2023-10-25T14:30:00.000Z") به میلی‌ثانیه
        const itemTime = new Date(dateStr).getTime();
        
        // مقایسه
        return itemTime >= startTs && itemTime < endTs;
    };

    // 5. اعمال فیلتر روی داده‌ها
    const sales = db.sales.filter(s => timeFilter(s.date));
    
    // فیلتر بدهی و طلب (فقط آنهایی که تاریخ دارند)
    const credits = db.finance.filter(f => f.type === 'credit' && timeFilter(f.date));
    const debts = db.finance.filter(f => f.type === 'debt' && timeFilter(f.date));

    console.log("Filtered Sales Count:", sales.length); // ببینید چند تا پیدا کرد

    // 6. محاسبات
    const totalRev = sales.reduce((acc, curr) => acc + curr.items.reduce((s, i) => s + i.sellPrice, 0), 0);
    const totalProf = sales.reduce((acc, curr) => acc + curr.totalProfit, 0);
    const totalCred = credits.reduce((acc, curr) => acc + curr.amount, 0);
    const totalDeb = debts.reduce((acc, curr) => acc + curr.amount, 0);

    // 7. رسم
    if (chartInstance) chartInstance.destroy();
    
    chartInstance = new Chart(ctx, { 
        type: 'bar', 
        data: { 
            labels: ['فروش کل', 'سود خالص', 'طلب (ثبت شده)', 'بدهی (ثبت شده)'], 
            datasets: [{ 
                data: [totalRev, totalProf, totalCred, totalDeb], 
                backgroundColor: ['#36a2eb','#4bc0c0','#00ff00','#ff3333'],
                borderWidth: 1
            }] 
        }, 
        options: { 
            responsive: true, 
            scales: { y: { beginAtZero: true, ticks: { color: "#ccc" } }, x: { ticks: { color: "#ccc" } } } 
        } 
    });
}

// دکمه پاک کردن فیلتر چارت
function resetChartFilter() {
    $('#chartDateFrom').val('');
    $('#chartDateTo').val('');
    $('#chartDateFromUnix').val('');
    $('#chartDateToUnix').val('');
    updateChart(); // نمایش مجدد کل داده‌ها
}

function exportCurrentReport() {
    const type = document.getElementById('reportType').value; let csv = "\uFEFF";
    if(type==='sales') { csv+="Date,Buyer,Profit\n"; db.sales.forEach(s=>csv+=`${toPersianDate(s.date)},${s.buyer},${s.totalProfit}\n`); }
    else if(type==='buys') { csv+="Date,Item,Seller,Price\n"; db.products.forEach(p=>csv+=`${toPersianDate(p.date)},${p.tag}-${p.desc},${p.seller||''},${p.buyPrice}\n`); }
    else { csv+="Date,Type,Person,Amount,Reason\n"; db.finance.forEach(f=>csv+=`${toPersianDate(f.date)},${f.type},${f.person},${f.amount},${f.reason}\n`); }
    try { fs.writeFileSync(path.join(require('os').homedir(),'Desktop',`Rep_${type}_${Date.now()}.csv`), csv); showMsg("موفق","ذخیره شد"); } catch(e){ showMsg("خطا",e.message); }
}
function createBackup() { try { const z = new AdmZip(); if(fs.existsSync(dbPath)) z.addFile("db.json", fs.readFileSync(dbPath)); if(fs.existsSync(imagesPath)) z.addLocalFolder(imagesPath, "images"); z.writeZip(path.join(require('os').homedir(),'Desktop',`Backup_${Date.now()}.zip`)); showMsg("موفق","دسکتاپ"); } catch(e){ showMsg("خطا",e.message); } }
function restoreBackup() {
    const i = document.createElement('input'); i.type='file'; i.accept='.zip'; i.onchange = e => { if(!e.target.files[0]) return; const r = new FileReader(); r.onload = function() { try { const z = new AdmZip(Buffer.from(r.result)); const ents = z.getEntries(); const dbE = ents.find(x=>x.entryName.match(/db\.json$/i)); if(!dbE) return showMsg("!","db.json?"); if(fs.existsSync(dbPath)) fs.unlinkSync(dbPath); fs.writeFileSync(dbPath, z.readAsText(dbE)); ents.forEach(x=>{ if(x.entryName.match(/images\/.*|.*\.(jpg|png)$/i) && !x.isDirectory) fs.writeFileSync(path.join(imagesPath, path.basename(x.entryName)), z.readFile(x)); }); showMsg("موفق","رفرش..."); setTimeout(()=>location.reload(),1500); } catch(err){ showMsg("خطا",err.message); } }; r.readAsArrayBuffer(e.target.files[0]); }; i.click();
}

// --- نمایش جزئیات فروش ---
window.viewSaleDetails = (id) => {
    const sale = db.sales.find(s => s.id === id);
    if (!sale) return;

    // پر کردن اطلاعات کلی
    document.getElementById('editSaleId').value = sale.id;
    document.getElementById('detailBuyerName').value = sale.buyer;
    document.getElementById('detailDate').value = toPersianDate(sale.date);
    document.getElementById('detailTotalProfit').innerText = sale.totalProfit.toLocaleString();

    // پر کردن جدول کالاها
    const tbody = document.getElementById('saleDetailsBody');
    tbody.innerHTML = '';

    sale.items.forEach(item => {
        // پیدا کردن اسم کالا از دیتابیس محصولات (حتی اگر فروخته شده باشد هنوز در آرایه هست)
        const product = db.products.find(p => p.id === item.productId);
        const productName = product ? `${product.tag} - ${product.desc}` : 'کالای حذف شده';
        
        // محاسبه سود این قلم خاص
        const itemTotalProfit = (item.sellPrice - item.buyPrice) * (item.count || 1);

        tbody.innerHTML += `
            <tr>
                <td>${productName}</td>
                <td>${item.count || 1}</td>
                <td>${item.buyPrice.toLocaleString()}</td>
                <td>${item.sellPrice.toLocaleString()}</td>
                <td style="color:#00ff00">${itemTotalProfit.toLocaleString()}</td>
            </tr>
        `;
    });

    document.getElementById('saleDetailsModal').style.display = 'flex';
};

// --- ذخیره تغییرات (مثلا نام خریدار) ---
window.saveSaleDetails = () => {
    const id = document.getElementById('editSaleId').value;
    const newName = document.getElementById('detailBuyerName').value;

    if (!newName) return showMsg("خطا", "نام خریدار نمی‌تواند خالی باشد.");

    const index = db.sales.findIndex(s => s.id === id);
    if (index !== -1) {
        db.sales[index].buyer = newName;
        saveDB();
        loadReports(); // رفرش جدول اصلی
        closeModal('saleDetailsModal');
        showMsg("موفق", "تغییرات ذخیره شد.");
    }
};

loadDB();