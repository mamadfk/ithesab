/*
 * نرم‌افزار «محمد فاکتور»
 * توسعه‌دهنده: محمد رضا فکور | GitHub: https://github.com/mamadfk
 */
var currentFinanceHistory = [];
var reportSortOrder = 'desc';
window.reportSortOrder = reportSortOrder;

function initAllDatepickers() {
    if (!window.$ || !$.fn || !$.fn.persianDatepicker) return;
    const cfg = { format: 'YYYY/MM/DD', autoClose: true, initialValue: false, observer: true };
    $('#reportDateFrom').persianDatepicker({ ...cfg, onSelect: function(unix) { $('#reportDateFromUnix').val(unix); loadReports(); } });
    $('#reportDateTo').persianDatepicker({ ...cfg, onSelect: function(unix) { $('#reportDateToUnix').val(unix); loadReports(); } });
    $('#chartDateFrom').persianDatepicker({ ...cfg, onSelect: function(unix) { $('#chartDateFromUnix').val(unix); } });
    $('#chartDateTo').persianDatepicker({ ...cfg, onSelect: function(unix) { $('#chartDateToUnix').val(unix); } });
}
window.initAllDatepickers = initAllDatepickers;

$(document).ready(() => {
    initAllDatepickers();
});

function calculateInstallment() {
    const amount = parseCurrency(document.getElementById('calcAmount').value), pct = parseFloat(document.getElementById('calcPercent').value), mon = parseInt(document.getElementById('calcMonth').value);
    if(!amount || !pct || !mon) return; const profit = amount * (pct / 100) * mon, total = amount + profit;
    const res = document.getElementById('calcResult'); res.style.display = 'block'; res.innerHTML = `کل: ${total.toLocaleString()} ت<br>سود: ${profit.toLocaleString()} ت<br>ماهانه: ${Math.round(total / mon).toLocaleString()} ت`;
}
window.calculateInstallment = calculateInstallment;

function updateFinanceWidget() {
    document.getElementById('totalCreditDisplay').innerText = db.finance.filter(x => x.type === 'credit').reduce((s,i) => s + i.amount, 0).toLocaleString();
    document.getElementById('totalDebtDisplay').innerText = db.finance.filter(x => x.type === 'debt').reduce((s,i) => s + i.amount, 0).toLocaleString();
}
window.updateFinanceWidget = updateFinanceWidget;

function openFinanceModal(type, editObj = null) {
    const historyBox = document.getElementById('financeHistoryBox');
    if(editObj) {
        document.getElementById('financeTitle').innerText = (editObj.type === 'credit' ? '🟢 جزئیات طلب' : '🔴 جزئیات بدهی');
        document.getElementById('financeTitle').style.color = (editObj.type === 'credit' ? '#00ff00' : '#ff3333');
        document.getElementById('financeEditId').value = editObj.id; document.getElementById('financeType').value = editObj.type; document.getElementById('financePerson').value = editObj.person; document.getElementById('financeAmount').value = editObj.amount.toLocaleString(); document.getElementById('financeReason').value = editObj.reason;
        currentFinanceHistory = editObj.history ? JSON.parse(JSON.stringify(editObj.history)) : []; renderFinanceHistory();
        historyBox.style.display = 'block'; document.getElementById('settleAmount').value = ''; document.getElementById('settleReason').value = '';
    } else {
        document.getElementById('financeTitle').innerText = type === 'credit' ? '🟢 ثبت طلب جدید' : '🔴 ثبت بدهی جدید'; document.getElementById('financeTitle').style.color = '';
        document.getElementById('financeEditId').value = ""; document.getElementById('financeType').value = type; document.getElementById('financePerson').value = ""; document.getElementById('financeAmount').value = ""; document.getElementById('financeReason').value = "";
        currentFinanceHistory = []; historyBox.style.display = 'none';
    }
    document.getElementById('financeModal').style.display = 'flex';
}
window.openFinanceModal = openFinanceModal;

function renderFinanceHistory() {
    const listDiv = document.getElementById('financeHistoryList'); listDiv.innerHTML = '';
    if (currentFinanceHistory.length === 0) { listDiv.innerHTML = '<div style="color:#666; text-align:center;">هنوز هیچ تراکنشی ثبت نشده است.</div>'; return; }
    currentFinanceHistory.forEach(item => {
        let color = '#ff4d4d', icon = '⬆️ پرداخت';
        if (item.action === 'receive') { color = '#00ff00'; icon = '⬇️ دریافت'; }
        else if (item.action === 'initial') { color = '#00a8ff'; icon = '📌 ثبت اولیه'; }
        
        listDiv.innerHTML += `<div style="display:flex; justify-content:space-between; border-bottom:1px solid #444; padding:4px 0;"><div><span style="color:${color}; font-weight:bold; margin-left:5px;">${icon}</span><span style="color:#ddd;">${item.amount.toLocaleString()} تومان</span><span style="color:#888; font-size:10px; margin-right:5px;">(${item.reason || 'بدون شرح'})</span></div><div style="color:#777; font-size:10px;">${new Date(item.date).toLocaleDateString('fa-IR')}</div></div>`;
    });
    listDiv.scrollTop = listDiv.scrollHeight;
}

window.applySettlement = (action) => {
    let currentAmount = parseCurrency(document.getElementById('financeAmount').value), currentType = document.getElementById('financeType').value; 
    const settleAmount = parseCurrency(document.getElementById('settleAmount').value), settleReason = document.getElementById('settleReason').value;
    if (settleAmount <= 0) return showMsg("خطا", "مبلغ تراکنش را وارد کنید.");
    if (action === 'receive') { if (currentType === 'credit') currentAmount -= settleAmount; else currentAmount += settleAmount; } else if (action === 'pay') { if (currentType === 'debt') currentAmount -= settleAmount; else currentAmount += settleAmount; }
    if (currentAmount < 0) { currentAmount = Math.abs(currentAmount); currentType = (currentType === 'credit') ? 'debt' : 'credit'; }
    currentFinanceHistory.push({ date: new Date().toISOString(), action: action, amount: settleAmount, reason: settleReason });
    document.getElementById('financeType').value = currentType; document.getElementById('financeTitle').innerText = (currentType === 'credit' ? '🟢 جزئیات طلب' : '🔴 جزئیات بدهی'); document.getElementById('financeTitle').style.color = (currentType === 'credit' ? '#00ff00' : '#ff3333'); document.getElementById('financeAmount').value = currentAmount.toLocaleString();
    document.getElementById('settleAmount').value = ''; document.getElementById('settleReason').value = ''; renderFinanceHistory();
    if (currentAmount === 0) showMsg("توجه", "این حساب صفر شد! با زدن دکمه ذخیره، رکورد حذف خواهد شد.");
};

function saveFinance() {
    const id = document.getElementById('financeEditId').value, type = document.getElementById('financeType').value, person = document.getElementById('financePerson').value, amount = parseCurrency(document.getElementById('financeAmount').value), reason = document.getElementById('financeReason').value;
    if(!person) return showMsg("!","نام طرف حساب الزامی است");
    if(id) {
        const i = db.finance.findIndex(x => x.id === id);
        if(i !== -1) {
            const oldData = JSON.parse(JSON.stringify(db.finance[i]));
            if (amount === 0) { moveToTrash("finance", { ...db.finance[i], type, person, amount, reason, history: currentFinanceHistory }); addLog("DELETE", "finance", oldData, null); db.finance.splice(i, 1); } 
            else { db.finance[i] = { ...db.finance[i], type, person, amount, reason, history: currentFinanceHistory }; addLog("UPDATE", "finance", oldData, db.finance[i]); }
        }
    } else {
        if(amount <= 0) return showMsg("!","مبلغ بدهی/طلب نمی‌تواند صفر باشد.");
        const initialTransaction = { date: new Date().toISOString(), action: 'initial', amount: amount, reason: reason ? `ثبت اولیه (${reason})` : 'مبلغ اولیه حساب' };
        const newRecord = { id: uuidv4(), type, person, amount, initialAmount: amount, reason, history: [initialTransaction], date: new Date().toISOString() }; 
        db.finance.push(newRecord); 
        addLog("INSERT", "finance", null, newRecord);
    }
    saveDB(); closeModal('financeModal'); updateFinanceWidget(); loadReports();
}
window.saveFinance = saveFinance;

window.editFinance = (id) => { 
    const f = db.finance.find(x => x.id === id); 
    if(f) openFinanceModal(f.type, f); 
};

window.toggleReportSort = () => {
    window.reportSortOrder = window.reportSortOrder === 'desc' ? 'asc' : 'desc';
    loadReports(); 
};

function loadReports() {
    const type = document.getElementById('reportType').value;
    let tsFrom = parseInt(document.getElementById('reportDateFromUnix').value);
    let tsTo = parseInt(document.getElementById('reportDateToUnix').value);
    const search = document.getElementById('searchReport').value.toLowerCase();

    if (!tsFrom || isNaN(tsFrom)) tsFrom = 0;
    if (!tsTo || isNaN(tsTo)) tsTo = 9999999999999;
    else tsTo += 86400000; 

    const body = document.getElementById('reportBody'), head = document.getElementById('reportHead');
    body.innerHTML = ''; head.innerHTML = '';

    const filter = (item, dateField, searchFields) => {
        const itemTime = new Date(item[dateField]).getTime();
        const dateMatch = itemTime >= tsFrom && itemTime < tsTo;
        let textMatch = true;
        if (search) textMatch = searchFields.some(field => {
            const val = item[field];
            return val && val.toString().toLowerCase().includes(search);
        });
        return dateMatch && textMatch;
    };

    const sortOrder = window.reportSortOrder || 'desc';
    const sortArray = (arr) => {
        return arr.sort((a, b) => {
            const dateA = new Date(a.date).getTime();
            const dateB = new Date(b.date).getTime();
            return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
        });
    };

    const sortIcon = sortOrder === 'desc' ? '🔽' : '🔼';
    const dateHeaderHtml = `<th style="cursor:pointer; color:#00a8ff; user-select:none; transition:0.2s;" onclick="toggleReportSort()" title="مرتب‌سازی بر اساس تاریخ">تاریخ ${sortIcon}</th>`;

    if (type === 'sales') {
        head.innerHTML = `<tr>${dateHeaderHtml}<th>خریدار</th><th>سود</th><th>تعداد اقلام</th><th>عملیات</th></tr>`;
        let filteredData = db.sales.filter(s => filter(s, 'date', ['buyer']));
        
        sortArray(filteredData).forEach(s => {
            body.innerHTML += `<tr><td>${toPersianDate(s.date)}</td><td>${s.buyer}</td><td style="color:#00ff00">${s.totalProfit.toLocaleString()}</td><td>${s.items.length}</td><td><button class="btn" onclick="viewSaleDetails('${s.id}')">👁️</button> <button class="btn" style="color:red;" onclick="delRep('sales','${s.id}')">×</button></td></tr>`;
        });
        
    } else if (type === 'buys') {
        head.innerHTML = `<tr>${dateHeaderHtml}<th>کالا</th><th>تعداد</th><th>فروشنده</th><th>وضعیت</th><th>ویرایش</th></tr>`;
        let filteredData = db.products.filter(p => filter(p, 'date', ['tag', 'desc', 'seller']));
        
        sortArray(filteredData).forEach(p => {
            const st = p.status === 'sold' ? '<span style="color:orange">تمام</span>' : '<span style="color:#00ff00">موجود</span>';
            body.innerHTML += `<tr><td>${toPersianDate(p.date)}</td><td>${p.tag}-${p.desc}</td><td>${p.count}</td><td>${p.seller||'-'}</td><td>${st}</td><td><button class="btn" onclick='openEdit("${p.id}")'>✎</button></td></tr>`;
        });
        
    } else {
        head.innerHTML = `<tr>${dateHeaderHtml}<th>نوع</th><th>طرف حساب</th><th>مبلغ</th><th>بابت</th><th>عملیات</th></tr>`;
        let filteredData = db.finance.filter(f => filter(f, 'date', ['person', 'reason']));
        
        sortArray(filteredData).forEach(f => {
            const t = f.type === 'credit' ? '<span style="color:#00ff00">طلب</span>' : '<span style="color:red">بدهی</span>';
            body.innerHTML += `<tr><td>${toPersianDate(f.date)}</td><td>${t}</td><td>${f.person}</td><td>${f.amount.toLocaleString()}</td><td>${f.reason}</td><td><button class="btn" onclick='editFinance("${f.id}")'>✎</button> <button class="btn" onclick="delRep('finance','${f.id}')">×</button></td></tr>`;
        });
    }
}
window.loadReports = loadReports;

function delRep(t, id) { 
    showConfirm('آیا حذف شود؟', () => { 
        if(t==='finance') { const f = db.finance.find(x=>x.id===id); if(f) { moveToTrash("finance", f); addLog("DELETE", "finance", f, null); } db.finance=db.finance.filter(x=>x.id!==id); }
        if(t==='sales') { const s = db.sales.find(x=>x.id===id); if(s) { moveToTrash("sales", s); addLog("DELETE", "sales", s, null); } db.sales=db.sales.filter(x=>x.id!==id); }
        saveDB(); loadReports(); updateFinanceWidget(); 
    }); 
}
window.delRep = delRep;

function exportCurrentReport() {
    const type = document.getElementById('reportType').value; let csv = "\uFEFF";
    if(type==='sales') { csv+="Date,Buyer,Profit\n"; db.sales.forEach(s=>csv+=`${toPersianDate(s.date)},${s.buyer},${s.totalProfit}\n`); }
    else if(type==='buys') { csv+="Date,Item,Seller,Price\n"; db.products.forEach(p=>csv+=`${toPersianDate(p.date)},${p.tag}-${p.desc},${p.seller||''},${p.buyPrice}\n`); }
    else { csv+="Date,Type,Person,Amount,Reason\n"; db.finance.forEach(f=>csv+=`${toPersianDate(f.date)},${f.type},${f.person},${f.amount},${f.reason}\n`); }
    try { fs.writeFileSync(path.join(require('os').homedir(),'Desktop',`Rep_${type}_${Date.now()}.csv`), csv); showMsg("موفق","ذخیره شد"); } catch(e){ showMsg("خطا",e.message); }
}
window.exportCurrentReport = exportCurrentReport;

window.resetFilters = () => { 
    $('#reportDateFrom, #reportDateTo, #reportDateFromUnix, #reportDateToUnix, #searchReport').val(''); 
    loadReports(); 
};

window.chartInstance = null;

window.updateChart = function() {
    const canvasElement = document.getElementById('financeChart');
    if (!canvasElement) return; 
    
    const ctx = canvasElement.getContext('2d');
    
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

    const totalRev = sales.reduce((acc, curr) => 
        acc + curr.items.reduce((sum, item) => sum + (item.sellPrice * (item.count || 1)), 0)
    , 0);
    const totalProf = sales.reduce((acc, curr) => acc + curr.totalProfit, 0);
    const totalCred = credits.reduce((acc, curr) => acc + curr.amount, 0);
    const totalDeb = debts.reduce((acc, curr) => acc + curr.amount, 0);

    if (window.chartInstance) {
        window.chartInstance.destroy();
    }
    
    window.chartInstance = new Chart(ctx, { 
        type: 'bar', 
        data: { 
            labels: ['فروش کل', 'سود خالص', 'طلب (ثبت شده)', 'بدهی (ثبت شده)'], 
            datasets: [{ 
                label: 'مبلغ (تومان)', 
                data: [totalRev, totalProf, totalCred, totalDeb], 
                backgroundColor: ['#36a2eb','#4bc0c0','#00ff00','#ff3333'], 
                borderWidth: 1 
            }] 
        }, 
        options: { 
            responsive: true, 
            plugins: { 
                legend: { display: false }, 
                tooltip: { 
                    callbacks: { 
                        label: function(context) { return ' ' + context.raw.toLocaleString() + ' تومان'; } 
                    } 
                } 
            }, 
            scales: { 
                y: { 
                    beginAtZero: true, 
                    ticks: { 
                        color: "#ccc", 
                        callback: function(value) { return value.toLocaleString(); } 
                    } 
                }, 
                x: { ticks: { color: "#ccc" } } 
            } 
        } 
    });
};

window.resetChartFilter = function() { 
    $('#chartDateFrom, #chartDateTo, #chartDateFromUnix, #chartDateToUnix').val(''); 
    window.updateChart(); 
};