// === modules/sales.js ===
// نرم‌افزار «محمد فاکتور» | توسعه‌دهنده: محمد رضا فکور (https://github.com/mamadfk)

var selectedForSale = [];
function toggleSelect(id, c, type) { if(c) selectedForSale.push({id, itemType: type}); else selectedForSale = selectedForSale.filter(i => i.id !== id); }

function loadSellItems() {
    const container = document.getElementById('sellGrid'); 
    container.innerHTML = '';
    const search = document.getElementById('searchSell').value.toLowerCase(); 
    
    // 🐛 باگ رفع شد: خط selectedForSale = []; از اینجا حذف شد تا سبد خرید با سرچ کردن پاک نشود!

    // رندر محصولات عادی برای فروش
    db.products.filter(p => p.status === 'in_stock' && (p.tag.toLowerCase().includes(search) || p.desc.toLowerCase().includes(search))).forEach(p => {
        // بررسی اینکه آیا این کالا قبلاً انتخاب شده بوده یا نه
        const isChecked = selectedForSale.some(sel => sel.id === p.id) ? 'checked' : '';
        
        container.innerHTML += `
        <div class="card">
            <div class="card-badge">${p.count} ${p.unit||'عدد'}</div>
            <img src="${path.join(imagesPath, p.image)}" onerror="this.style.display='none'">
            <h3>${p.tag}</h3>
            <p>${p.desc}</p>
            <p style="color: #e6b800; font-size: 13px;">خرید: ${p.buyPrice.toLocaleString()}</p>
            <div style="margin-top:10px; padding:10px; background:#333; border-radius:5px; cursor:pointer;" onclick="this.querySelector('input').click()">
                <input type="checkbox" onchange="toggleSelect('${p.id}', this.checked, 'product')" onclick="event.stopPropagation()" ${isChecked}> انتخاب
            </div>
        </div>`;
    });

  if(db.kits) db.kits.filter(k => k.name.toLowerCase().includes(search)).forEach(k => {
        const status = getKitStockStatus(k);
        const maxAvailable = status.maxAvailable;
        const isChecked = selectedForSale.some(sel => sel.id === k.id) ? 'checked' : '';

        if (maxAvailable > 0) {
            container.innerHTML += `
            <div class="card" style="border-color:#00a8ff;">
                <div class="card-badge" style="background:#00a8ff; color:#fff;">قابل اسمبل: ${maxAvailable}</div>
                <img src="${path.join(imagesPath, k.image)}" onerror="this.style.display='none'">
                <h3 style="color:#00a8ff;">📦 ${k.name}</h3>
                <p style="color: #e6b800; font-size: 13px;">خرید کل: ${k.totalBuyPrice.toLocaleString()} ت</p>
                <div style="margin-top:10px; padding:10px; background:#004085; border-radius:5px; cursor:pointer;" onclick="this.querySelector('input').click()">
                    <input type="checkbox" onchange="toggleSelect('${k.id}', this.checked, 'kit')" onclick="event.stopPropagation()" ${isChecked}> انتخاب پکیج
                </div>
            </div>`;
        } else {
            const missingHtml = status.missingItems.map(m => `• ${m}`).join('<br>');
            container.innerHTML += `
            <div class="card" style="border-color:#d63031; opacity:0.9; background:#1c1414;">
                <div class="card-badge" style="background:#d63031; color:#fff; border-color:#ff7675;">🚫 کسری قطعه</div>
                <img src="${path.join(imagesPath, k.image)}" onerror="this.style.display='none'" style="filter:grayscale(60%);">
                <h3 style="color:#ff7675;">📦 ${k.name}</h3>
                <div style="background:#2b1b1b; padding:8px; border-radius:6px; border:1px dashed #e17055; margin-top:5px; font-size:11px; color:#fab1a0; line-height:1.6; text-align:right;">
                    <b style="color:#ff7675;">❌ قطعات ناموجود / کسری:</b><br>
                    ${missingHtml}
                </div>
                <div style="margin-top:auto; padding:8px; background:#333; color:#888; border-radius:5px; text-align:center; font-size:12px; margin-top:10px;">
                    غیرقابل فروش (موجودی ناکافی)
                </div>
            </div>`;
        }
    });
}

function goToPriceStep() {
    if (!selectedForSale.length) return showMsg("توجه", "لطفا حداقل یک مورد انتخاب کنید.");
    showPanel('pricingPanel'); const container = document.getElementById('pricingList'); container.innerHTML = ''; document.getElementById('buyerNameInput').value = '';
    
    selectedForSale.forEach(sel => {
        let title = '', maxCount = 0, buyPrice = 0, unit = 'عدد';
        let subText = ''; // 🚀 برای نمایش قطعات زیر پکیج

        if (sel.itemType === 'product') { 
            const p = db.products.find(x => x.id === sel.id); if(!p) return; 
            title = `${p.tag} - ${p.desc}`; maxCount = p.count; buyPrice = p.buyPrice; unit = p.unit || 'عدد'; 
        } 
        else { 
            const k = db.kits.find(x => x.id === sel.id); if(!k) return; 
            title = `📦 ${k.name}`; maxCount = getKitMaxCount(k); buyPrice = k.totalBuyPrice; unit = 'پکیج'; 
            
            // 🚀 ساخت متن ریز قطعات
            let compNames = [];
            k.items.forEach(ki => {
                let p = db.products.find(x => x.id === ki.productId);
                if(p) compNames.push(`${ki.count} عدد ${p.tag}`);
            });
            subText = `<br><span style="font-size:11px; color:#00a8ff;">شامل: ${compNames.join(' + ')}</span>`;
        }

        container.innerHTML += `
            <div class="pricing-item" style="display:flex; gap:15px; align-items:center; background:#1e1e1e; padding:15px; border-radius:8px; border:1px solid #444; margin-bottom:10px;">
                <div style="flex: 2;">
                    <span style="font-weight:bold; font-size:15px; color:${sel.itemType==='kit'?'#00a8ff':'var(--accent-color)'};">${title}</span>
                    ${subText} <!-- 🚀 اضافه شدن قطعات اینجا -->
                    <br>
                    <span style="font-size:12px; color:#aaa;">موجودی: ${maxCount} ${unit} | <span style="color:#e6b800;">خرید: ${buyPrice.toLocaleString()}</span></span>
                </div>
                <div style="text-align:center;">
                    <label style="font-size:11px; color:#888;">تعداد</label>
                    <input type="number" class="sell-count" data-id="${sel.id}" data-type="${sel.itemType}" value="1" min="0.01" step="any" style="width:80px; text-align:center; margin:0;" oninput="if(parseFloat(this.value) > ${maxCount}){ this.value=${maxCount}; showMsg('خطا', 'موجودی کافی نیست!'); } calcTotal()">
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
        const count = parseFloat(document.querySelector(`.sell-count[data-id="${i.getAttribute('data-id')}"]`).value) || 0;
        const s = parseCurrency(i.value), b = parseInt(i.getAttribute('data-buy'));
        if (s > 0 && count > 0) { tp += ((s - b) * count); tb += (b * count); ts += (s * count); }
    });
    document.getElementById('totalProfitDisplay').innerText = tp.toLocaleString();
    document.getElementById('totalSellAmountDisplay').innerText = ts.toLocaleString(); 
    document.getElementById('percentDisplay').innerText = `(${tb > 0 ? ((tp / tb) * 100).toFixed(1) : 0}%)`;
}

function submitSale() {
    const buyer = document.getElementById('buyerNameInput').value;
    if(!buyer) return showMsg("!","نام خریدار؟");
    const items = []; let tp = 0;
    
    for(let inp of document.querySelectorAll('.sell-input')) {
        if(!inp.value) return showMsg("!","قیمت‌ها را وارد کنید.");
        const id = inp.getAttribute('data-id'), itemType = inp.getAttribute('data-type');
        const count = parseFloat(document.querySelector(`.sell-count[data-id="${id}"]`).value) || 0;
        const b = parseInt(inp.getAttribute('data-buy')), s = parseCurrency(inp.value);

        if (itemType === 'product') {
            const p = db.products.find(x => x.id === id);
            p.count = parseFloat((p.count - count).toFixed(2)); if(p.count <= 0) { p.count = 0; p.status = 'sold'; }
            items.push({ productId: id, itemType: 'product', count, buyPrice: b, sellPrice: s, profit: (s-b)*count, unit: p.unit||'عدد' });
        } else if (itemType === 'kit') {
            const k = db.kits.find(x => x.id === id);
            let kitSnapshot = []; // 🚀 ذخیره قطعات داخل فاکتور

            k.items.forEach(ki => {
                const targetP = db.products.find(x => x.id === ki.productId);
                if (targetP) { 
                    const usedQty = parseFloat((ki.count * count).toFixed(2));
                    targetP.count = parseFloat((targetP.count - usedQty).toFixed(2)); 
                    if(targetP.count <= 0) { targetP.count = 0; targetP.status = 'sold'; }
                    
                    // اضافه کردن به اسنپ‌شات
                    kitSnapshot.push({ name: `${targetP.tag} - ${targetP.desc}`, qtyUsed: usedQty, unit: targetP.unit || 'عدد' });
                }
            });
            items.push({ productId: id, itemType: 'kit', count, buyPrice: b, sellPrice: s, profit: (s-b)*count, unit: 'پکیج', kitDetails: kitSnapshot });
        }
        tp += (s-b)*count;
    }
    
    const newSale = { id: uuidv4(), date: new Date().toISOString(), buyer, items, totalProfit: tp };
    db.sales.push(newSale); addLog("INSERT", "sales", null, newSale);
    saveDB(); showMsg("موفق","ثبت شد"); showPanel('home'); selectedForSale = [];
}

window.viewSaleDetails = (id) => {
    const sale = db.sales.find(s => s.id === id); if (!sale) return;
    document.getElementById('editSaleId').value = sale.id; document.getElementById('detailBuyerName').value = sale.buyer; document.getElementById('detailDate').value = toPersianDate(sale.date);
    document.getElementById('detailTotalProfit').innerText = sale.totalProfit.toLocaleString();
    let totalSaleAmount = 0; sale.items.forEach(item => totalSaleAmount += (item.sellPrice * (item.count || 1))); document.getElementById('detailTotalAmount').innerText = totalSaleAmount.toLocaleString();

    const tbody = document.getElementById('saleDetailsBody'); tbody.innerHTML = '';
    
    sale.items.forEach(item => {
        let name = '';
        let subRows = ''; 
        
        // 🐛 رفع باگ: اگر فاکتوری از قبل ثبت شده بود و itemType نداشت، آن را کالای عادی در نظر بگیر
        const typeOfItem = item.itemType || 'product';

        if (typeOfItem === 'product') { 
            const p = db.products.find(x => x.id === item.productId); 
            if (p) {
                name = `${p.tag} - ${p.desc}`; 
            } else {
                name = `<span style="color:#ff4d4d;">(کالای حذف شده از انبار)</span>`;
            }
        } 
        else if (typeOfItem === 'kit') { 
            const k = db.kits.find(x => x.id === item.productId); 
            if (k) {
                name = `📦 پکیج: ${k.name}`; 
            } else {
                name = `<span style="color:#ff4d4d;">📦 (پکیج حذف شده)</span>`;
            }

            if (item.kitDetails && item.kitDetails.length > 0) {
                let compHtml = item.kitDetails.map(c => `<span style="color:#00a8ff;">${c.qtyUsed} ${c.unit}</span> ${c.name}`).join(' &nbsp;|&nbsp; ');
                subRows = `<tr style="background:#222;"><td colspan="6" style="font-size:11px; color:#aaa; text-align:right; padding:6px 10px;">⚙️ <b>ریز قطعات کسر شده:</b> ${compHtml}</td></tr>`;
            }
        }

        const itemTotalProfit = (item.sellPrice - item.buyPrice) * (item.count || 1);
        
        tbody.innerHTML += `
            <tr>
                <td>${name}</td>
                <td style="font-weight:bold; color:#fff;">${item.count} ${item.unit||'عدد'}</td>
                <td>${item.buyPrice.toLocaleString()}</td>
                <td>${item.sellPrice.toLocaleString()}</td>
                <td style="color:#00ff00">${itemTotalProfit.toLocaleString()}</td>
                <td><button class="btn" style="background:#ff9800; border-color:#e68a00; font-size:11px; padding:4px 8px; color:white;" onclick="returnSaleItem('${sale.id}', '${item.productId}')">🔄 مرجوع</button></td>
            </tr>` + subRows;
    });
    document.getElementById('saleDetailsModal').style.display = 'flex';
};

window.returnSaleItem = (saleId, productId) => {
    showConfirm("آیا از مرجوع کردن این مورد اطمینان دارید؟", () => {
        const saleIndex = db.sales.findIndex(s => s.id === saleId); if (saleIndex === -1) return;
        const sale = db.sales[saleIndex]; const oldSaleState = JSON.parse(JSON.stringify(sale));
        const itemIndex = sale.items.findIndex(i => i.productId === productId); if (itemIndex === -1) return;
        const item = sale.items[itemIndex];

        if (item.itemType === 'product') {
            const p = db.products.find(x => x.id === productId); if (p) { p.count = parseFloat((p.count + item.count).toFixed(2)); if (p.count > 0) p.status = 'in_stock'; }
        } else if (item.itemType === 'kit') {
            const k = db.kits.find(x => x.id === productId);
            if (k) k.items.forEach(ki => { const targetP = db.products.find(x => x.id === ki.productId); if (targetP) { targetP.count = parseFloat((targetP.count + (ki.count * item.count)).toFixed(2)); if (targetP.count > 0) targetP.status = 'in_stock'; } });
        }

        sale.totalProfit -= item.profit; sale.items.splice(itemIndex, 1);
        if (sale.items.length === 0) {
            const deletedSale = db.sales.splice(saleIndex, 1)[0]; moveToTrash("sales", deletedSale); addLog("DELETE", "sales", deletedSale, null); closeModal('saleDetailsModal'); showMsg("اطلاعیه", "تمامی اقلام مرجوع شدند.");
        } else { addLog("UPDATE", "sales", oldSaleState, sale); viewSaleDetails(saleId); showMsg("موفق", "مورد مرجوع و به انبار اضافه شد."); }
        saveDB(); loadReports(); updateChart();
    });
};

window.saveSaleDetails = () => {
    const id = document.getElementById('editSaleId').value; const newName = document.getElementById('detailBuyerName').value;
    if (!newName) return showMsg("خطا", "نام خریدار نمی‌تواند خالی باشد.");
    const index = db.sales.findIndex(s => s.id === id);
    if (index !== -1) { const oldSale = JSON.parse(JSON.stringify(db.sales[index])); db.sales[index].buyer = newName; addLog("UPDATE", "sales", oldSale, db.sales[index]); saveDB(); loadReports(); closeModal('saleDetailsModal'); showMsg("موفق", "تغییرات ذخیره شد."); }
};