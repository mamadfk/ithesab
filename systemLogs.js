// === systemLogs.js ===
// نرم‌افزار «محمد فاکتور» | توسعه‌دهنده: محمد رضا فکور (https://github.com/mamadfk)
// ماژول بهینه‌سازی شده و غیرهمگام برای نمایش لاگ‌ها و سطل زباله

const fsLogs = require('fs');
const pathLogs = require('path');

const userDataPathLogs = (process.env.APPDATA || (process.platform == 'darwin' ? process.env.HOME + '/Library/Preferences' : process.env.HOME + "/.local/share")) + "/IT-Accounting-Data";
const logFilePath = pathLogs.join(userDataPathLogs, 'log.json');
const trashFilePath = pathLogs.join(userDataPathLogs, 'trash.json');

let currentLogTab = 'logs';
let cachedLogs = [];
let cachedTrash = [];
let currentPage = 1;
const PAGE_SIZE = 40;

function initSystemLogsUI() {
    const container = document.getElementById('systemLogsPanel');
    if (!container) return;

    container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 15px; flex-wrap:wrap; gap:10px;">
            <h2>🛡️ سوابق سیستم و زباله‌دان</h2>
            <div style="display:flex; gap:8px; align-items:center;">
                <input type="text" id="searchLogsInput" onkeyup="filterLogsDebounced()" placeholder="🔍 جستجو در جزئیات..." style="width:200px; margin:0; padding:6px 10px; font-size:12px;">
                <button class="btn btn-primary" id="btnShowLogs" onclick="switchLogTab('logs')">گزارش تغییرات (Log)</button>
                <button class="btn" id="btnShowTrash" onclick="switchLogTab('trash')">سطل زباله (Trash)</button>
                <button class="btn" onclick="refreshCurrentLogs()" title="بارگذاری مجدد">🔄</button>
            </div>
        </div>

        <div id="logsLoadingIndicator" style="display:none; text-align:center; padding:40px; font-size:15px; color:#00a8ff; background:#1e1e1e; border-radius:8px; border:1px dashed #444; margin-bottom:15px;">
            ⏳ در حال پردازش و بارگذاری سوابق... لطفاً شکیبا باشید.
        </div>

        <div class="report-table-container" id="logsTableContainer">
            <table class="report-table" style="font-size: 13px;">
                <thead id="logsHead"></thead>
                <tbody id="logsBody"></tbody>
            </table>
        </div>

        <div id="logsPagination" style="display:flex; justify-content:space-between; align-items:center; margin-top:15px; background:#252525; padding:10px 15px; border-radius:8px;">
            <div id="logsCountInfo" style="font-size:12px; color:#aaa;"></div>
            <div style="display:flex; gap:8px;">
                <button class="btn" id="btnPrevLogPage" onclick="changeLogPage(-1)">◀ صفحه قبل</button>
                <span id="logPageNumber" style="padding:6px 12px; font-weight:bold; color:#00ff00; font-size:13px;">۱</span>
                <button class="btn" id="btnNextLogPage" onclick="changeLogPage(1)">صفحه بعد ▶</button>
            </div>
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
    id: "شناسه", date: "تاریخ ثبت", deletedAt: "تاریخ حذف", type: "نوع رکورد",
    tag: "دسته", desc: "نام/مدل", count: "تعداد", unit: "واحد",
    buyPrice: "قیمت خرید", seller: "فروشنده", notes: "توضیحات", image: "عکس",
    status: "وضعیت", in_stock: "موجود", sold: "تمام شده",
    name: "نام پکیج", totalBuyPrice: "ارزش کل قطعات", kitDetails: "ریز قطعات کسر شده",
    buyer: "خریدار", items: "اقلام", totalProfit: "سود کل",
    productId: "شناسه کالا", sellPrice: "قیمت فروش", profit: "سود قلم",
    qtyUsed: "کسر شده", credit: "طلبکار", debt: "بدهکار", person: "طرف حساب",
    amount: "مبلغ نهایی", reason: "بابت", history: "ریز تراکنش‌ها",
 action: "عملیات", receive: "دریافت ⬇️", pay: "پرداخت ⬆️", initial: "ثبت اولیه 📌", initialAmount: "مبلغ اولیه ثبت شده"
};

function formatValue(key, val) {
    if (val === null || val === undefined || val === '') return '<span style="color:#888;">-</span>';
    if (dictionary[val]) return `<span style="color:#00ff00;">${dictionary[val]}</span>`;
    if (key === 'date' || key === 'deletedAt') return new Date(val).toLocaleString('fa-IR');
    if (['buyPrice', 'sellPrice', 'amount', 'initialAmount', 'profit', 'totalProfit', 'totalBuyPrice'].includes(key)) {
        return `<span style="color:#ffd700; font-weight:bold;">${Number(val).toLocaleString()} تومان</span>`;
    }

    if (Array.isArray(val)) {
        if (val.length === 0) return '<span style="color:#888;">بدون رکورد</span>';

        if (key === 'history') {
            let hHtml = `<div style="background:#1a1a1a; padding:6px; border-radius:5px; border:1px solid #444; margin-top:3px;">`;
            val.forEach(t => {
                let actColor = t.action === 'receive' ? '#00ff00' : (t.action === 'initial' ? '#00a8ff' : '#ff4d4d');
                let actText = t.action === 'receive' ? '⬇️ دریافت' : (t.action === 'initial' ? '📌 ثبت اولیه' : '⬆️ پرداخت');
                hHtml += `
                    <div style="display:flex; justify-content:space-between; border-bottom:1px solid #333; padding:2px 0; font-size:11px;">
                        <span><b style="color:${actColor};">${actText}</b>: ${Number(t.amount).toLocaleString()} ت <small style="color:#aaa;">(${t.reason||''})</small></span>
                        <span style="color:#777;">${new Date(t.date).toLocaleDateString('fa-IR')}</span>
                    </div>`;
            });
            hHtml += `</div>`;
            return hHtml;
        }

        if (key === 'items') {
            let iHtml = `<ul style="margin:2px 0; padding-right:15px; color:#ddd; font-size:11px;">`;
            val.forEach(item => {
                if (item.sellPrice !== undefined) {
                    let itemName = item.itemType === 'kit' ? '📦 پکیج' : 'کالا';
                    iHtml += `<li>${itemName} (${item.count} ${item.unit||'عدد'}) | فروش: ${Number(item.sellPrice).toLocaleString()} ت</li>`;
                } else if (item.productId && item.buyPrice !== undefined) {
                    iHtml += `<li>قطعه: ${item.productId.slice(0,6)}... | تعداد: ${item.count}</li>`;
                }
            });
            iHtml += `</ul>`;
            return iHtml;
        }

        if (key === 'kitDetails') {
            let kHtml = `<ul style="margin:2px 0; padding-right:15px; color:#00a8ff; font-size:11px;">`;
            val.forEach(c => { kHtml += `<li>کسر: ${c.qtyUsed} ${c.unit} (${c.name})</li>`; });
            kHtml += `</ul>`;
            return kHtml;
        }
    }
    return val;
}

function buildDetailsHtml(dataObj) {
    if (!dataObj) return '';
    let html = `<table style="width:100%; text-align:right; border-collapse: collapse; background:transparent; font-size:11px;">`;
    for (const key in dataObj) {
        if (key === 'id') continue; 
        const faKey = dictionary[key] || key;
        const formattedVal = formatValue(key, dataObj[key]);
        html += `<tr style="border-bottom: 1px dashed #444;">
                    <td style="padding: 4px; color:#aaa; width:28%; vertical-align: top;">${faKey}:</td>
                    <td style="padding: 4px; color:#fff; vertical-align: top;">${formattedVal}</td>
                 </tr>`;
    }
    html += `</table>`;
    return html;
}

function showLoading(show) {
    const loading = document.getElementById('logsLoadingIndicator');
    const table = document.getElementById('logsTableContainer');
    const pagination = document.getElementById('logsPagination');
    if (loading) loading.style.display = show ? 'block' : 'none';
    if (table) table.style.display = show ? 'none' : 'block';
    if (pagination) pagination.style.display = show ? 'none' : 'flex';
}

let filterTimeout = null;
function filterLogsDebounced() {
    clearTimeout(filterTimeout);
    filterTimeout = setTimeout(() => {
        currentPage = 1;
        renderActiveTab();
    }, 250);
}

function switchLogTab(tab) {
    currentLogTab = tab;
    currentPage = 1;
    document.getElementById('btnShowLogs').className = tab === 'logs' ? 'btn btn-primary' : 'btn';
    document.getElementById('btnShowTrash').className = tab === 'trash' ? 'btn btn-primary' : 'btn';
    renderActiveTab();
}

function refreshCurrentLogs() {
    cachedLogs = [];
    cachedTrash = [];
    renderActiveTab();
}

function renderActiveTab() {
    showLoading(true);
    setTimeout(() => {
        if (currentLogTab === 'logs') {
            renderLogTableSync();
        } else {
            renderTrashTableSync();
        }
        showLoading(false);
    }, 30);
}

function renderLogTableSync() {
    if (!cachedLogs || cachedLogs.length === 0) {
        cachedLogs = (readJsonFile(logFilePath) || []).reverse();
    }

    const searchQuery = (document.getElementById('searchLogsInput')?.value || '').trim().toLowerCase();
    let filteredLogs = cachedLogs;

    if (searchQuery) {
        filteredLogs = cachedLogs.filter(log => {
            const raw = JSON.stringify(log).toLowerCase();
            return raw.includes(searchQuery);
        });
    }

    const totalItems = filteredLogs.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const pagedLogs = filteredLogs.slice(startIdx, startIdx + PAGE_SIZE);

    const head = document.getElementById('logsHead');
    const body = document.getElementById('logsBody');
    head.innerHTML = `<tr><th width="15%">تاریخ و ساعت</th><th width="10%">عملیات</th><th width="15%">بخش</th><th width="60%">جزئیات تغییرات</th></tr>`;

    if (pagedLogs.length === 0) {
        body.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#888; padding:20px;">سابقه‌ای یافت نشد.</td></tr>`;
    } else {
        const colNames = { products: '📦 انبار کالا', kits: '⚙️ پکیج', sales: '🧾 فاکتور فروش', finance: '💰 دفتر حساب' };
        let rowsHtml = '';
        pagedLogs.forEach(log => {
            let actionColor = log.action === 'INSERT' ? '#00ff00' : (log.action === 'UPDATE' ? '#ffa500' : '#ff4d4d');
            let actionText = log.action === 'INSERT' ? 'ثبت جدید' : (log.action === 'UPDATE' ? 'ویرایش' : 'حذف');

            let detailsHtml = '';
            if (log.action === 'UPDATE') {
                detailsHtml = `
                    <div style="display:flex; gap:10px; text-align:right;">
                        <div style="flex:1; background:#241f1f; padding:8px; border-radius:5px; border:1px solid #553333;">
                            <div style="color:#ff7675; font-size:11px; font-weight:bold; margin-bottom:4px;">❌ قبل:</div>
                            ${buildDetailsHtml(log.oldData)}
                        </div>
                        <div style="flex:1; background:#1f241f; padding:8px; border-radius:5px; border:1px solid #335533;">
                            <div style="color:#55efc4; font-size:11px; font-weight:bold; margin-bottom:4px;">✅ بعد:</div>
                            ${buildDetailsHtml(log.newData)}
                        </div>
                    </div>`;
            } else {
                const dataToShow = log.newData || log.oldData;
                detailsHtml = `<div style="background:#2a2a2a; padding:8px; border-radius:5px; border:1px solid #444;">${buildDetailsHtml(dataToShow)}</div>`;
            }

            rowsHtml += `
                <tr>
                    <td style="font-size:11px; vertical-align: top;">${new Date(log.date).toLocaleString('fa-IR')}</td>
                    <td style="color:${actionColor}; font-weight:bold; vertical-align: top;">${actionText}</td>
                    <td style="vertical-align: top; font-weight:bold; color:#00a8ff;">${colNames[log.collection] || log.collection}</td>
                    <td>${detailsHtml}</td>
                </tr>
            `;
        });
        body.innerHTML = rowsHtml;
    }

    updatePaginationUI(totalItems, totalPages);
}

function renderTrashTableSync() {
    if (!cachedTrash || cachedTrash.length === 0) {
        const trash = readJsonFile(trashFilePath) || {};
        let allDeleted = [];
        for (const key in trash) {
            if (Array.isArray(trash[key])) {
                trash[key].forEach(item => {
                    allDeleted.push({ collection: key, data: item, deletedAt: item.deletedAt });
                });
            }
        }
        allDeleted.sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));
        cachedTrash = allDeleted;
    }

    const searchQuery = (document.getElementById('searchLogsInput')?.value || '').trim().toLowerCase();
    let filteredTrash = cachedTrash;

    if (searchQuery) {
        filteredTrash = cachedTrash.filter(item => {
            const raw = JSON.stringify(item).toLowerCase();
            return raw.includes(searchQuery);
        });
    }

    const totalItems = filteredTrash.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const pagedTrash = filteredTrash.slice(startIdx, startIdx + PAGE_SIZE);

    const head = document.getElementById('logsHead');
    const body = document.getElementById('logsBody');
    head.innerHTML = `<tr><th width="15%">تاریخ حذف</th><th width="15%">بخش مربوطه</th><th width="70%">اطلاعات کامل رکورد حذف شده</th></tr>`;

    if (pagedTrash.length === 0) {
        body.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#888; padding:20px;">سطل زباله خالی است.</td></tr>`;
    } else {
        const colNames = { products: '📦 انبار کالا', kits: '⚙️ پکیج', sales: '🧾 فاکتور فروش', finance: '💰 دفتر حساب' };
        let rowsHtml = '';
        pagedTrash.forEach(item => {
            rowsHtml += `
                <tr>
                    <td style="font-size:11px; color:#ff4d4d; vertical-align: top;">${new Date(item.deletedAt).toLocaleString('fa-IR')}</td>
                    <td style="vertical-align: top; font-weight:bold; color:#00a8ff;">${colNames[item.collection] || item.collection}</td>
                    <td>
                        <div style="background:#2a2a2a; padding:8px; border-radius:5px; border:1px solid #444;">
                            ${buildDetailsHtml(item.data)}
                        </div>
                    </td>
                </tr>
            `;
        });
        body.innerHTML = rowsHtml;
    }

    updatePaginationUI(totalItems, totalPages);
}

function updatePaginationUI(totalItems, totalPages) {
    const pageNumEl = document.getElementById('logPageNumber');
    const countInfoEl = document.getElementById('logsCountInfo');
    const btnPrev = document.getElementById('btnPrevLogPage');
    const btnNext = document.getElementById('btnNextLogPage');

    if (pageNumEl) pageNumEl.innerText = `صفحه ${currentPage} از ${totalPages}`;
    if (countInfoEl) countInfoEl.innerText = `تعداد کل سوابق: ${totalItems.toLocaleString()} مورد`;

    if (btnPrev) btnPrev.disabled = currentPage <= 1;
    if (btnNext) btnNext.disabled = currentPage >= totalPages;
}

function changeLogPage(delta) {
    currentPage += delta;
    renderActiveTab();
}

window.loadSystemLogs = () => {
    initSystemLogsUI();
    switchLogTab('logs');
};

window.renderLogTable = () => switchLogTab('logs');
window.renderTrashTable = () => switchLogTab('trash');