/*
 * نرم‌افزار «محمد فاکتور»
 * توسعه‌دهنده: محمد رضا فکور | GitHub: https://github.com/mamadfk
 */
let officialInvoiceRows = [];

function initOfficialInvoice() {
    loadOfficialSellerSettings();
    const today = new Date().toLocaleDateString('fa-IR');
    const dateInput = document.getElementById('offInvDate');
    if (dateInput && !dateInput.value) {
        dateInput.value = today;
    }
    const numInput = document.getElementById('offInvNumber');
    if (numInput && !numInput.value) {
        numInput.value = Math.floor(1000 + Math.random() * 9000);
    }

    const tbody = document.getElementById('officialInvoiceRows');
    if (tbody && tbody.children.length === 0) {
        addOfficialInvoiceRow();
    }
}
window.initOfficialInvoice = initOfficialInvoice;

function loadOfficialSellerSettings() {
    const s = db.settings.officialSellerInfo || {};
    const fields = [
        'offSellerName', 'offSellerNationalCode', 'offSellerRegNum',
        'offSellerProvince', 'offSellerCity', 'offSellerTown',
        'offSellerPostalCode', 'offSellerPhone', 'offSellerAddress'
    ];
    fields.forEach(f => {
        const el = document.getElementById(f);
        if (el) el.value = s[f] || '';
    });
}
window.loadOfficialSellerSettings = loadOfficialSellerSettings;

function saveOfficialSellerSettings() {
    const s = {
        offSellerName: document.getElementById('offSellerName').value.trim(),
        offSellerNationalCode: document.getElementById('offSellerNationalCode').value.trim(),
        offSellerRegNum: document.getElementById('offSellerRegNum').value.trim(),
        offSellerProvince: document.getElementById('offSellerProvince').value.trim(),
        offSellerCity: document.getElementById('offSellerCity').value.trim(),
        offSellerTown: document.getElementById('offSellerTown').value.trim(),
        offSellerPostalCode: document.getElementById('offSellerPostalCode').value.trim(),
        offSellerPhone: document.getElementById('offSellerPhone').value.trim(),
        offSellerAddress: document.getElementById('offSellerAddress').value.trim()
    };
    if (!db.settings.officialSellerInfo) db.settings.officialSellerInfo = {};
    db.settings.officialSellerInfo = s;
    saveDB();
    showMsg("موفق", "مشخصات فروشنده ذخیره شد و در فاکتورهای بعدی خودکار بارگذاری خواهد شد.");
}
window.saveOfficialSellerSettings = saveOfficialSellerSettings;

function addOfficialInvoiceRow(data = {}) {
    const tbody = document.getElementById('officialInvoiceRows');
    if (!tbody) return;

    const rowId = 'offRow_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
    const tr = document.createElement('tr');
    tr.id = rowId;

    tr.innerHTML = `
        <td class="off-row-idx" style="text-align:center; font-weight:bold;">${tbody.children.length + 1}</td>
        <td><input type="text" class="off-item-code" value="${data.code || ''}" placeholder="کد کالا" style="margin:0; padding:4px; font-size:12px;"></td>
        <td>
            <input type="text" class="off-item-desc" value="${data.desc || ''}" placeholder="شرح کالا یا خدمات..." style="margin:0; padding:4px; font-size:12px;">
        </td>
        <td><input type="number" class="off-item-qty" value="${data.qty || 1}" step="any" min="0" oninput="calcOfficialRow('${rowId}')" style="margin:0; padding:4px; text-align:center; font-size:12px;"></td>
        <td><input type="text" class="off-item-unit" value="${data.unit || 'عدد'}" style="margin:0; padding:4px; text-align:center; font-size:12px;"></td>
        <td><input type="text" class="off-item-price" value="${data.price ? data.price.toLocaleString() : ''}" onkeyup="formatCurrency(this); calcOfficialRow('${rowId}')" placeholder="مبلغ واحد" style="margin:0; padding:4px; text-align:left; direction:ltr; font-size:12px;"></td>
        <td><input type="text" class="off-item-total" readonly style="margin:0; padding:4px; background:#222; text-align:left; direction:ltr; font-size:12px;"></td>
        <td><input type="text" class="off-item-discount" value="${data.discount ? data.discount.toLocaleString() : '0'}" onkeyup="formatCurrency(this); calcOfficialRow('${rowId}')" placeholder="تخفیف" style="margin:0; padding:4px; text-align:left; direction:ltr; font-size:12px;"></td>
        <td><input type="text" class="off-item-after-discount" readonly style="margin:0; padding:4px; background:#222; text-align:left; direction:ltr; font-size:12px;"></td>
        <td><input type="text" class="off-item-tax" value="${data.tax ? data.tax.toLocaleString() : '0'}" onkeyup="formatCurrency(this); calcOfficialRow('${rowId}')" placeholder="مالیات" style="margin:0; padding:4px; text-align:left; direction:ltr; font-size:12px;"></td>
        <td><input type="text" class="off-item-final" readonly style="margin:0; padding:4px; background:#1b2d1b; font-weight:bold; color:#00ff00; text-align:left; direction:ltr; font-size:12px;"></td>
        <td style="text-align:center;"><button class="btn" style="color:red; padding:2px 8px;" onclick="removeOfficialRow('${rowId}')">×</button></td>
    `;

    tbody.appendChild(tr);
    setupOfficialAutocomplete(tr.querySelector('.off-item-desc'), rowId);
    calcOfficialRow(rowId);
}
window.addOfficialInvoiceRow = addOfficialInvoiceRow;

function removeOfficialRow(rowId) {
    const row = document.getElementById(rowId);
    if (row) {
        row.remove();
        reindexOfficialRows();
        calcOfficialTotals();
    }
}
window.removeOfficialRow = removeOfficialRow;

function reindexOfficialRows() {
    const tbody = document.getElementById('officialInvoiceRows');
    if (!tbody) return;
    Array.from(tbody.children).forEach((tr, idx) => {
        const td = tr.querySelector('.off-row-idx');
        if (td) td.innerText = idx + 1;
    });
}

function setupOfficialAutocomplete(input, rowId) {
    input.addEventListener('input', function() {
        const val = this.value;
        if (!autocompleteBox) return;
        autocompleteBox.innerHTML = '';
        if (!val) { autocompleteBox.style.display = 'none'; return; }
        
        activeInput = this;
        const rect = this.getBoundingClientRect();
        autocompleteBox.style.left = rect.left + window.scrollX + 'px';
        autocompleteBox.style.top = (rect.bottom + window.scrollY) + 'px';
        autocompleteBox.style.width = rect.width + 'px';

        const matches = (db.products || []).filter(p => 
            p.status === 'in_stock' && (p.tag.toLowerCase().includes(val.toLowerCase()) || p.desc.toLowerCase().includes(val.toLowerCase()))
        );

        if (matches.length === 0) { autocompleteBox.style.display = 'none'; return; }

        matches.forEach(p => {
            const div = document.createElement('div');
            div.className = 'autocomplete-item';
            div.innerHTML = `<strong>${p.tag}</strong> - ${p.desc} <span style="font-size:11px; color:#aaa; float:left;">(${p.count} ${p.unit||'عدد'})</span>`;
            div.addEventListener('click', () => {
                input.value = `${p.tag} - ${p.desc}`;
                const row = document.getElementById(rowId);
                if (row) {
                    const priceInp = row.querySelector('.off-item-price');
                    const unitInp = row.querySelector('.off-item-unit');
                    if (unitInp) unitInp.value = p.unit || 'عدد';
                    if (priceInp && (!priceInp.value || priceInp.value === '0')) {
                        priceInp.value = (p.buyPrice || 0).toLocaleString();
                    }
                    calcOfficialRow(rowId);
                }
                autocompleteBox.style.display = 'none';
            });
            autocompleteBox.appendChild(div);
        });
        autocompleteBox.style.display = 'block';
    });
}

function calcOfficialRow(rowId) {
    const row = document.getElementById(rowId);
    if (!row) return;

    const qty = parseFloat(row.querySelector('.off-item-qty').value) || 0;
    const price = parseCurrency(row.querySelector('.off-item-price').value);
    const discount = parseCurrency(row.querySelector('.off-item-discount').value);
    
    const totalAmount = qty * price;
    const afterDiscount = Math.max(0, totalAmount - discount);

    const taxInput = row.querySelector('.off-item-tax');
    const autoTaxRate = parseFloat(document.getElementById('offAutoTaxRate')?.value || 0);
    let tax = parseCurrency(taxInput.value);

    if (document.getElementById('offAutoTaxCheck')?.checked) {
        tax = Math.round(afterDiscount * (autoTaxRate / 100));
        taxInput.value = tax.toLocaleString();
    }

    const finalAmount = afterDiscount + tax;

    row.querySelector('.off-item-total').value = totalAmount.toLocaleString();
    row.querySelector('.off-item-after-discount').value = afterDiscount.toLocaleString();
    row.querySelector('.off-item-final').value = finalAmount.toLocaleString();

    calcOfficialTotals();
}
window.calcOfficialRow = calcOfficialRow;

function applyTaxToAllRows() {
    const rows = document.querySelectorAll('#officialInvoiceRows tr');
    rows.forEach(r => calcOfficialRow(r.id));
}
window.applyTaxToAllRows = applyTaxToAllRows;

function calcOfficialTotals() {
    let sumTotal = 0;
    let sumDiscount = 0;
    let sumAfterDiscount = 0;
    let sumTax = 0;
    let sumFinal = 0;

    const rows = document.querySelectorAll('#officialInvoiceRows tr');
    rows.forEach(r => {
        const qty = parseFloat(r.querySelector('.off-item-qty').value) || 0;
        const price = parseCurrency(r.querySelector('.off-item-price').value);
        const discount = parseCurrency(r.querySelector('.off-item-discount').value);
        const tax = parseCurrency(r.querySelector('.off-item-tax').value);

        const total = qty * price;
        const afterDis = Math.max(0, total - discount);
        const finalAm = afterDis + tax;

        sumTotal += total;
        sumDiscount += discount;
        sumAfterDiscount += afterDis;
        sumTax += tax;
        sumFinal += finalAm;
    });

    document.getElementById('offSumTotal').innerText = sumTotal.toLocaleString();
    document.getElementById('offSumDiscount').innerText = sumDiscount.toLocaleString();
    document.getElementById('offSumAfterDiscount').innerText = sumAfterDiscount.toLocaleString();
    document.getElementById('offSumTax').innerText = sumTax.toLocaleString();
    document.getElementById('offSumFinal').innerText = sumFinal.toLocaleString();
}
window.calcOfficialTotals = calcOfficialTotals;

function generateDigitBoxesHtml(digitsStr, length) {
    const cleaned = (digitsStr || '').replace(/\D/g, '');
    let padded = cleaned;
    if (length && padded.length < length) {
        padded = padded.padStart(length, ' ');
    }
    const arr = padded.split('');
    let html = '<div class="digit-box-container">';
    arr.forEach(d => {
        html += `<span class="digit-box">${d === ' ' ? '&nbsp;' : d}</span>`;
    });
    html += '</div>';
    return html;
}

function generateDateBoxesHtml(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.replace(/[-_.]/g, '/').split('/');
    if (parts.length === 3) {
        const y = parts[0].padStart(4, '0');
        const m = parts[1].padStart(2, '0');
        const d = parts[2].padStart(2, '0');
        const combined = `${y}${m}${d}`.split('');
        let html = '<div class="digit-box-container">';
        combined.forEach(c => {
            html += `<span class="digit-box">${c}</span>`;
        });
        html += '</div>';
        return html;
    }
    return generateDigitBoxesHtml(dateStr);
}

function fillOfficialInvoiceTemplate() {
    const invDate = document.getElementById('offInvDate').value.trim() || new Date().toLocaleDateString('fa-IR');
    const invNum = document.getElementById('offInvNumber').value.trim() || '1001';
    const currency = document.getElementById('offCurrencyUnit').value || 'ریال';

    document.getElementById('pdfOffDateBoxes').innerHTML = generateDateBoxesHtml(invDate);
    document.getElementById('pdfOffNumber').innerText = invNum;

    document.getElementById('pdfOffSellerName').innerText = document.getElementById('offSellerName').value.trim();
    document.getElementById('pdfOffSellerNationalCode').innerHTML = generateDigitBoxesHtml(document.getElementById('offSellerNationalCode').value, 10);
    document.getElementById('pdfOffSellerRegNum').innerHTML = generateDigitBoxesHtml(document.getElementById('offSellerRegNum').value, 6);
    document.getElementById('pdfOffSellerProvince').innerText = document.getElementById('offSellerProvince').value.trim();
    document.getElementById('pdfOffSellerCity').innerText = document.getElementById('offSellerCity').value.trim();
    document.getElementById('pdfOffSellerTown').innerText = document.getElementById('offSellerTown').value.trim();
    document.getElementById('pdfOffSellerPostalCode').innerHTML = generateDigitBoxesHtml(document.getElementById('offSellerPostalCode').value, 10);
    document.getElementById('pdfOffSellerPhone').innerText = document.getElementById('offSellerPhone').value.trim();
    document.getElementById('pdfOffSellerAddress').innerText = document.getElementById('offSellerAddress').value.trim();

    const buyerName = document.getElementById('offBuyerName').value.trim();
    if (!buyerName) {
        showMsg("خطا", "لطفاً نام شخص حقیقی یا حقوقی خریدار را وارد کنید.");
        return false;
    }
    document.getElementById('pdfOffBuyerName').innerText = buyerName;
    document.getElementById('pdfOffBuyerEcoCode').innerHTML = generateDigitBoxesHtml(document.getElementById('offBuyerEcoCode').value, 11);
    document.getElementById('pdfOffBuyerRegNum').innerHTML = generateDigitBoxesHtml(document.getElementById('offBuyerRegNum').value, 6);
    document.getElementById('pdfOffBuyerProvince').innerText = document.getElementById('offBuyerProvince').value.trim();
    document.getElementById('pdfOffBuyerCity').innerText = document.getElementById('offBuyerCity').value.trim();
    document.getElementById('pdfOffBuyerTown').innerText = document.getElementById('offBuyerTown').value.trim();
    document.getElementById('pdfOffBuyerPostalCode').innerHTML = generateDigitBoxesHtml(document.getElementById('offBuyerPostalCode').value, 10);
    document.getElementById('pdfOffBuyerPhone').innerText = document.getElementById('offBuyerPhone').value.trim();
    document.getElementById('pdfOffBuyerAddress').innerText = document.getElementById('offBuyerAddress').value.trim();

    document.querySelectorAll('.pdf-curr-label').forEach(el => el.innerText = `(${currency})`);

    const rows = document.querySelectorAll('#officialInvoiceRows tr');
    if (rows.length === 0) {
        showMsg("خطا", "حداقل یک ردیف کالا در فاکتور اضافه کنید.");
        return false;
    }

    const pdfTbody = document.getElementById('pdfOffItemsRows');
    pdfTbody.innerHTML = '';

    let sumTotal = 0, sumDis = 0, sumAfterDis = 0, sumTax = 0, sumFinal = 0;
    let hasItem = false;

    rows.forEach((r, idx) => {
        const desc = r.querySelector('.off-item-desc').value.trim();
        if (!desc) return;
        hasItem = true;

        const code = r.querySelector('.off-item-code').value.trim();
        const qty = parseFloat(r.querySelector('.off-item-qty').value) || 0;
        const unit = r.querySelector('.off-item-unit').value.trim() || 'عدد';
        const price = parseCurrency(r.querySelector('.off-item-price').value);
        const dis = parseCurrency(r.querySelector('.off-item-discount').value);
        const tax = parseCurrency(r.querySelector('.off-item-tax').value);

        const total = qty * price;
        const afterDis = Math.max(0, total - dis);
        const finalAm = afterDis + tax;

        sumTotal += total;
        sumDis += dis;
        sumAfterDis += afterDis;
        sumTax += tax;
        sumFinal += finalAm;

        pdfTbody.innerHTML += `
            <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td style="text-align:center;">${code || '-'}</td>
                <td style="text-align:right; font-weight:500;">${desc}</td>
                <td style="text-align:center;">${qty}</td>
                <td style="text-align:center;">${unit}</td>
                <td style="text-align:left; direction:ltr;">${price ? price.toLocaleString() : '0'}</td>
                <td style="text-align:left; direction:ltr;">${total.toLocaleString()}</td>
                <td style="text-align:left; direction:ltr;">${dis ? dis.toLocaleString() : '0'}</td>
                <td style="text-align:left; direction:ltr;">${afterDis.toLocaleString()}</td>
                <td style="text-align:left; direction:ltr;">${tax ? tax.toLocaleString() : '0'}</td>
                <td style="text-align:left; direction:ltr; font-weight:bold;">${finalAm.toLocaleString()}</td>
            </tr>
        `;
    });

    if (!hasItem) {
        showMsg("خطا", "شرح کالای حداقل یک ردیف باید تکمیل شود.");
        return false;
    }

    document.getElementById('pdfOffSumTotal').innerText = sumTotal.toLocaleString();
    document.getElementById('pdfOffSumDiscount').innerText = sumDis.toLocaleString();
    document.getElementById('pdfOffSumAfterDiscount').innerText = sumAfterDis.toLocaleString();
    document.getElementById('pdfOffSumTax').innerText = sumTax.toLocaleString();
    document.getElementById('pdfOffSumFinal').innerText = sumFinal.toLocaleString();

    const paymentMethod = document.querySelector('input[name="offPaymentType"]:checked')?.value || 'cash';
    document.getElementById('pdfOffPayCashCheck').innerText = paymentMethod === 'cash' ? '☑' : '☐';
    document.getElementById('pdfOffPayCreditCheck').innerText = paymentMethod === 'credit' ? '☑' : '☐';
    document.getElementById('pdfOffNotes').innerText = document.getElementById('offInvoiceNotes').value.trim() || 'فاقد توضیحات';

    return true;
}

function previewOfficialInvoice() {
    if (!fillOfficialInvoiceTemplate()) return;
    document.getElementById('previewArea').innerHTML = document.getElementById('officialInvoiceTemplate').innerHTML;
    document.getElementById('previewModal').style.display = 'flex';
}
window.previewOfficialInvoice = previewOfficialInvoice;

async function downloadOfficialInvoicePDF() {
    if (!fillOfficialInvoiceTemplate()) return;
    const el = document.getElementById('officialInvoiceTemplate');
    el.style.display = 'block';

    const buyer = document.getElementById('offBuyerName').value.trim() || 'Buyer';
    const invNum = document.getElementById('offInvNumber').value.trim() || '1001';
    const defaultName = `Official_Invoice_${invNum}_${buyer.replace(/\s+/g, '_')}.pdf`;

    const opt = {
        margin: [5, 5, 5, 5],
        filename: defaultName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2.2, useCORS: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }
    };

    try {
        const filePath = await ipcRenderer.invoke('dialog:savePdf', defaultName);
        if (filePath) {
            const pdfBuffer = await html2pdf().set(opt).from(el).outputPdf('arraybuffer');
            fs.writeFileSync(filePath, Buffer.from(pdfBuffer));
            showMsg("موفق", "صورتحساب رسمی با موفقیت ذخیره گردید.");
            shell.showItemInFolder(filePath);
        }
    } catch (err) {
        showMsg("خطا", "مشکل در صدور PDF صورتحساب رسمی: " + err.message);
    } finally {
        el.style.display = 'none';
    }
}
window.downloadOfficialInvoicePDF = downloadOfficialInvoicePDF;