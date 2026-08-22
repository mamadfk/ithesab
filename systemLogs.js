// === systemLogs.js ===
// ماژول مستقل برای نمایش لاگ‌ها و سطل زباله به صورت فارسی و کاربرپسند

const fsLogs = require('fs');
const pathLogs = require('path');

const userDataPathLogs = (process.env.APPDATA || (process.platform == 'darwin' ? process.env.HOME + '/Library/Preferences' : process.env.HOME + "/.local/share")) + "/IT-Accounting-Data";
const logFilePath = pathLogs.join(userDataPathLogs, 'log.json');
const trashFilePath = pathLogs.join(userDataPathLogs, 'trash.json');

function initSystemLogsUI() {
    const container = document.getElementById('systemLogsPanel');
    if (!container) return;

    container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 20px;">
            <h2>🛡️ سوابق سیستم و زباله‌دان</h2>
            <div style="display:flex; gap:10px;">
                <button class="btn btn-primary" id="btnShowLogs" onclick="renderLogTable()">گزارش تغییرات (Log)</button>
                <button class="btn" id="btnShowTrash" onclick="renderTrashTable()">سطل زباله (Trash)</button>
            </div>
        </div>
        <div class="report-table-container">
            <table class="report-table" style="font-size: 13px;">
                <thead id="logsHead"></thead>
                <tbody id="logsBody"></tbody>
            </table>
        </div>
    `;
}

function readJsonFile(filePath) {
    if (fsLogs.existsSync(filePath)) {
        try { return JSON.parse(fsLogs.readFileSync(filePath, 'utf-8')); } catch (e) { return null; }
    }
    return null;
}

const dictionary = {
    id: "شناسه سیستم", date: "تاریخ ثبت", deletedAt: "تاریخ حذف", type: "نوع رکورد",
    tag: "دسته‌بندی", desc: "نام/توضیحات", count: "تعداد/مقدار", unit: "واحد کالا",
    buyPrice: "قیمت خرید", seller: "فروشنده", notes: "یادداشت", image: "عکس کالا",
    status: "وضعیت", in_stock: "موجود در انبار", sold: "تمام شده",
    name: "نام پکیج", totalBuyPrice: "ارزش خرید کل", kitDetails: "جزئیات قطعات کسر شده",
    buyer: "نام خریدار", items: "اقلام فاکتور/پکیج", totalProfit: "سود کل",
    productId: "شناسه کالا", sellPrice: "قیمت فروش", profit: "سود قلم",
    qtyUsed: "مقدار کسر شده",
    credit: "طلبکار (مثبت)", debt: "بدهکار (منفی)", person: "طرف حساب",
    amount: "مبلغ نهایی/مانده", reason: "بابت/توضیحات", history: "ریز تراکنش‌های مالی",
    action: "عملیات", receive: "دریافت شده ⬇️", pay: "پرداخت شده ⬆️"
};

function formatValue(key, val) {
    if (val === null || val === undefined || val === '') return '<span style="color:#888;">(خالی)</span>';
    if (dictionary[val]) return `<span style="color:#00ff00;">${dictionary[val]}</span>`;
    if (key === 'date' || key === 'deletedAt') return new Date(val).toLocaleString('fa-IR');
    if (['buyPrice', 'sellPrice', 'amount', 'profit', 'totalProfit', 'totalBuyPrice'].includes(key)) {
        return `<span style="color:#ffd700; font-weight:bold;">${Number(val).toLocaleString()} تومان</span>`;
    }
    
    // --- 🚀 بخش ویژه برای نمایش آرایه‌ها و لیست‌ها به صورت حرفه‌ای ---
    if (Array.isArray(val)) {
        if (val.length === 0) return '<span style="color:#888;">بدون داده/تراکنش</span>';
        
        // 1. نمایش تاریخچه تراکنش‌های دفتر حساب (مالی)
        if (key === 'history') {
            let hHtml = `<div style="background:#1a1a1a; padding:8px; border-radius:5px; border:1px solid #444; margin-top:5px;">`;
            val.forEach(t => {
                let actColor = t.action === 'receive' ? '#00ff00' : '#ff4d4d';
                let actText = t.action === 'receive' ? '⬇️ دریافت مبلغ' : '⬆️ پرداخت مبلغ';
                hHtml += `
                    <div style="display:flex; justify-content:space-between; border-bottom:1px solid #333; padding:4px 0; font-size:11px;">
                        <div>
                            <span style="color:${actColor}; font-weight:bold;">${actText}</span>: 
                            <span style="color:#fff;">${Number(t.amount).toLocaleString()} تومان</span> 
                            <span style="color:#aaa; margin-right:5px;">(${t.reason || 'بدون شرح'})</span>
                        </div>
                        <div style="color:#777;">${new Date(t.date).toLocaleString('fa-IR')}</div>
                    </div>`;
            });
            hHtml += `</div>`;
            return hHtml;
        }

        // 2. نمایش اقلام فاکتور فروش یا قطعات پکیج‌ها
        if (key === 'items') {
            let iHtml = `<ul style="margin:5px 0; padding-right:20px; color:#ddd; font-size:11px;">`;
            val.forEach(item => {
                // اگر آیتم فاکتور فروش است
                if (item.sellPrice !== undefined) {
                    let itemName = item.itemType === 'kit' ? '📦 پکیج' : 'کالا';
                    iHtml += `<li style="margin-bottom:3px;">
                        ${itemName} (${item.count} ${item.unit || 'عدد'}) 
                        | فروش: <span style="color:#ffd700;">${Number(item.sellPrice).toLocaleString()} ت</span> 
                        | سود: <span style="color:#00ff00;">${Number(item.profit).toLocaleString()} ت</span>
                    </li>`;
                } 
                // اگر قطعه‌ی داخل پکیج در انبار است
                else if (item.productId && item.buyPrice !== undefined) {
                    iHtml += `<li>شناسه قطعه: <span style="color:#00a8ff">${item.productId.slice(0,6)}...</span> | تعداد: ${item.count}</li>`;
                } else {
                    iHtml += `<li>${JSON.stringify(item)}</li>`;
                }
            });
            iHtml += `</ul>`;
            return iHtml;
        }

        // 3. نمایش قطعات کسر شده پکیج داخل فاکتور فروش
        if (key === 'kitDetails') {
            let kHtml = `<ul style="margin:5px 0; padding-right:20px; color:#00a8ff; font-size:11px;">`;
            val.forEach(c => {
                kHtml += `<li>کسر از انبار: ${c.qtyUsed} ${c.unit} (${c.name})</li>`;
            });
            kHtml += `</ul>`;
            return kHtml;
        }
    }

    return val;
}

function buildDetailsHtml(dataObj) {
    if (!dataObj) return '';
    let html = `<table style="width:100%; text-align:right; border-collapse: collapse; background:transparent;">`;
    for (const key in dataObj) {
        if (key === 'id') continue; 
        const faKey = dictionary[key] || key;
        const formattedVal = formatValue(key, dataObj[key]);
        html += `<tr style="border-bottom: 1px dashed #555;">
                    <td style="padding: 6px 4px; color:#aaa; width:30%; vertical-align: top;">${faKey}:</td>
                    <td style="padding: 6px 4px; color:#fff; vertical-align: top;">${formattedVal}</td>
                 </tr>`;
    }
    html += `</table>`;
    return html;
}

window.renderLogTable = () => {
    document.getElementById('btnShowLogs').classList.add('btn-primary');
    document.getElementById('btnShowTrash').classList.remove('btn-primary');

    const logs = readJsonFile(logFilePath) || [];
    const head = document.getElementById('logsHead');
    const body = document.getElementById('logsBody');

    head.innerHTML = `<tr><th width="15%">تاریخ و ساعت</th><th width="10%">عملیات</th><th width="15%">بخش</th><th width="60%">جزئیات تغییرات</th></tr>`;
    body.innerHTML = '';

    if (logs.length === 0) {
        body.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#888;">هیچ سابقه‌ای یافت نشد.</td></tr>`;
        return;
    }

    const colNames = { products: '📦 انبار کالا', kits: '⚙️ پکیج (Bundle)', sales: '🧾 فاکتور فروش', finance: '💰 دفتر حساب' };

    logs.slice().reverse().forEach(log => {
        let actionColor = log.action === 'INSERT' ? '#00ff00' : (log.action === 'UPDATE' ? '#ffa500' : '#ff4d4d');
        let actionText = log.action === 'INSERT' ? 'ثبت جدید' : (log.action === 'UPDATE' ? 'ویرایش' : 'حذف');

        let detailsHtml = '';
        if (log.action === 'UPDATE') {
            detailsHtml = `
                <div style="display:flex; gap:15px; text-align:right;">
                    <div style="flex:1; background:#2a2a2a; padding:10px; border-radius:6px; border:1px solid #444;">
                        <div style="color:#ff9999; font-weight:bold; margin-bottom:5px; border-bottom:1px solid #555;">❌ اطلاعات قبل:</div>
                        ${buildDetailsHtml(log.oldData)}
                    </div>
                    <div style="flex:1; background:#2a2a2a; padding:10px; border-radius:6px; border:1px solid #444;">
                        <div style="color:#99ff99; font-weight:bold; margin-bottom:5px; border-bottom:1px solid #555;">✅ اطلاعات جدید:</div>
                        ${buildDetailsHtml(log.newData)}
                    </div>
                </div>`;
        } else {
            const dataToShow = log.newData || log.oldData;
            detailsHtml = `
                <div style="background:#2a2a2a; padding:10px; border-radius:6px; border:1px solid #444; width: 95%;">
                    ${buildDetailsHtml(dataToShow)}
                </div>`;
        }

        body.innerHTML += `
            <tr>
                <td style="font-size:12px; vertical-align: top;">${new Date(log.date).toLocaleString('fa-IR')}</td>
                <td style="color:${actionColor}; font-weight:bold; vertical-align: top;">${actionText}</td>
                <td style="vertical-align: top; font-weight:bold; color:#00a8ff;">${colNames[log.collection] || log.collection}</td>
                <td>${detailsHtml}</td>
            </tr>
        `;
    });
};

window.renderTrashTable = () => {
    document.getElementById('btnShowTrash').classList.add('btn-primary');
    document.getElementById('btnShowLogs').classList.remove('btn-primary');

    const trash = readJsonFile(trashFilePath) || {};
    const head = document.getElementById('logsHead');
    const body = document.getElementById('logsBody');

    head.innerHTML = `<tr><th width="15%">تاریخ حذف</th><th width="15%">بخش مربوطه</th><th width="70%">اطلاعات کامل رکورد حذف شده</th></tr>`;
    body.innerHTML = '';

    let allDeletedItems = [];
    for (const key in trash) {
        if (Array.isArray(trash[key])) {
            trash[key].forEach(item => {
                allDeletedItems.push({ collection: key, data: item, deletedAt: item.deletedAt });
            });
        }
    }

    if (allDeletedItems.length === 0) {
        body.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#888;">سطل زباله خالی است.</td></tr>`;
        return;
    }

    allDeletedItems.sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));

    const colNames = { products: '📦 انبار کالا', kits: '⚙️ پکیج (Bundle)', sales: '🧾 فاکتور فروش', finance: '💰 دفتر حساب' };

    allDeletedItems.forEach(item => {
        body.innerHTML += `
            <tr>
                <td style="font-size:12px; color:#ff4d4d; vertical-align: top;">${new Date(item.deletedAt).toLocaleString('fa-IR')}</td>
                <td style="vertical-align: top; font-weight:bold; color:#00a8ff;">${colNames[item.collection] || item.collection}</td>
                <td>
                    <div style="background:#2a2a2a; padding:10px; border-radius:6px; border:1px solid #444; width: 95%;">
                        ${buildDetailsHtml(item.data)}
                    </div>
                </td>
            </tr>
        `;
    });
};

window.loadSystemLogs = () => {
    initSystemLogsUI();
    renderLogTable(); 
};