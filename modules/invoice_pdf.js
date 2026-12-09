/*
 * نرم‌افزار «محمد فاکتور»
 * توسعه‌دهنده: محمد رضا فکور | GitHub: https://github.com/mamadfk
 */
function showInvoiceTab(id) {
    document.getElementById('newInvoice').style.display = 'none'; 
    document.getElementById('invoiceSettings').style.display = 'none'; 
    document.getElementById(id).style.display = 'block';
    if (id === 'invoiceSettings') loadStoreSettings();
    else if (id === 'newInvoice') {
        document.getElementById('invCustName').value = ''; 
        document.getElementById('invCustPhone').value = ''; 
        document.getElementById('invCustType').value = 'حقیقی'; 
        document.getElementById('invCustAddress').value = ''; 
        document.getElementById('invCustDesc').value = '';
        if (document.getElementById('invCustomNumber')) document.getElementById('invCustomNumber').value = '';
        document.getElementById('invoiceRows').innerHTML = ''; 
        document.getElementById('invSubTotal').innerText = '0'; 
        document.getElementById('invDiscountTotal').innerText = '0'; 
        document.getElementById('invTaxTotal').innerText = '0'; 
        document.getElementById('invFinalTotal').innerText = '0';
        addInvoiceRow();
    }
}
window.showInvoiceTab = showInvoiceTab;

function loadStoreSettings() {
    const s = db.settings.storeInfo || {};
    ['storeName','storeOwner','storePhone','storeMobile','storeWeb','storeInsta','storeAddress'].forEach(k => {
        const el = document.getElementById(k);
        if (el) el.value = s[k.replace('store','').toLowerCase()] || '';
    });
    const descEl = document.getElementById('storeDesc');
    if (descEl) descEl.value = s.desc || '';
    if (s.logo) { 
        storeLogoPath = s.logo; 
        const prev = document.getElementById('logoPreview');
        if (prev) {
            prev.src = path.join(imagesPath, s.logo); 
            prev.style.display = 'block'; 
        }
    }
}
window.loadStoreSettings = loadStoreSettings;

let storeLogoPath = "";
document.addEventListener('DOMContentLoaded', () => {
    const logoInput = document.getElementById('logoInput');
    if (logoInput) {
        logoInput.addEventListener('change', e => { 
            if (e.target.files[0]) { 
                const f = e.target.files[0], n = `logo-${Date.now()}${path.extname(f.path)}`; 
                fs.copyFileSync(f.path, path.join(imagesPath, n)); 
                storeLogoPath = n; 
                document.getElementById('logoPreview').src = path.join(imagesPath, n); 
                document.getElementById('logoPreview').style.display = 'block'; 
            } 
        });
    }
});

function removeLogo() { 
    storeLogoPath = ""; 
    const prev = document.getElementById('logoPreview');
    if (prev) prev.style.display = 'none'; 
}
window.removeLogo = removeLogo;

function saveStoreInfo() {
    const s = { logo: storeLogoPath, desc: document.getElementById('storeDesc').value };
    ['storeName','storeOwner','storePhone','storeMobile','storeWeb','storeInsta','storeAddress'].forEach(k => { 
        s[k.replace('store','').toLowerCase()] = document.getElementById(k).value; 
    });
    if (!s.name) return showMsg("!", "نام فروشگاه الزامی است."); 
    db.settings.storeInfo = s; 
    saveDB(); 
    showMsg("موفق", "مشخصات فروشگاه ذخیره شد.");
}
window.saveStoreInfo = saveStoreInfo;

var autocompleteBox = document.createElement('div'); 
autocompleteBox.setAttribute('class', 'autocomplete-box'); 
document.body.appendChild(autocompleteBox);
window.autocompleteBox = autocompleteBox;

let currentFocus = -1; 
let activeInput = null;
document.addEventListener('click', function (e) { 
    if (e.target !== activeInput && autocompleteBox) autocompleteBox.style.display = 'none'; 
});

function addInvoiceRow() {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input type="text" class="inv-item-search" placeholder="جستجوی کالا..."></td><td><input type="number" value="1" step="any" oninput="calcInvRow(this)"></td><td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td><td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td><td><input onkeyup="formatCurrency(this);calcInvRow(this)"></td><td><input readonly></td><td style="cursor:pointer; color:red; font-size:18px;" onclick="this.parentElement.remove();calcInvTotal()">×</td>`;
    document.getElementById('invoiceRows').appendChild(tr); 
    setupAutocomplete(tr.querySelector('.inv-item-search'));
}
window.addInvoiceRow = addInvoiceRow;

function setupAutocomplete(input) {
    input.addEventListener('input', function() {
        const val = this.value; autocompleteBox.innerHTML = ''; currentFocus = -1;
        if (!val) { autocompleteBox.style.display = 'none'; return; }
        activeInput = this;
        const rect = this.getBoundingClientRect(); autocompleteBox.style.left = rect.left + window.scrollX + 'px'; autocompleteBox.style.top = (rect.bottom + window.scrollY) + 'px'; autocompleteBox.style.width = rect.width + 'px';
        const matches = db.products.filter(p => p.status === 'in_stock' && (p.tag.toLowerCase().includes(val.toLowerCase()) || p.desc.toLowerCase().includes(val.toLowerCase())));
        if (matches.length === 0) { autocompleteBox.style.display = 'none'; return; }
        matches.forEach(p => {
            const div = document.createElement('div'); div.className = 'autocomplete-item'; div.innerHTML = `<strong>${p.tag}</strong> - ${p.desc} <span style="font-size:11px; color:#aaa; float:left;">(${p.count} ${p.unit||'عدد'})</span>`;
            div.addEventListener('click', function() { input.value = `${p.tag} - ${p.desc}`; autocompleteBox.style.display = 'none'; });
            autocompleteBox.appendChild(div);
        });
        autocompleteBox.style.display = 'block';
    });
    input.addEventListener('keydown', function(e) {
        let items = autocompleteBox.querySelectorAll('.autocomplete-item'); if (items.length === 0 || autocompleteBox.style.display === 'none') return;
        if (e.key === 'ArrowDown') { e.preventDefault(); currentFocus++; addActive(items); } else if (e.key === 'ArrowUp') { e.preventDefault(); currentFocus--; addActive(items); } else if (e.key === 'Enter') { e.preventDefault(); if (currentFocus > -1) items[currentFocus].click(); else if (items.length === 1) items[0].click(); }
    });
}
function addActive(items) {
    if (!items) return false; items.forEach(item => item.classList.remove('active'));
    if (currentFocus >= items.length) currentFocus = 0; if (currentFocus < 0) currentFocus = (items.length - 1);
    items[currentFocus].classList.add('active'); items[currentFocus].scrollIntoView({ block: 'nearest' });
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
    document.getElementById('invSubTotal').innerText = sub.toLocaleString(); document.getElementById('invDiscountTotal').innerText = dis.toLocaleString(); document.getElementById('invTaxTotal').innerText = tax.toLocaleString(); document.getElementById('invFinalTotal').innerText = fin.toLocaleString();
}
window.calcInvTotal = calcInvTotal;

function fillInvoiceData() {
    const s = db.settings.storeInfo || {}, custName = document.getElementById('invCustName').value.trim();
    if (!s || !s.name) { showMsg("خطا", "لطفا ابتدا مشخصات فروشگاه را در بخش تنظیمات تکمیل کنید."); return false; }
    if (!custName) { showMsg("خطا", "نام خریدار الزامی است."); return false; }
    
    const rows = document.querySelectorAll('#invoiceRows tr'); 
    let hasItem = false; 
    rows.forEach(row => { if (row.querySelectorAll('input')[0].value.trim()) hasItem = true; });
    if (!hasItem) { showMsg("خطا", "فاکتور خالی است. لطفا حداقل یک کالا وارد کنید."); return false; }

    document.getElementById('pdfStoreName').innerText = s.name; 
    document.getElementById('pdfStoreDesc').innerText = s.desc || ''; 
    const logoEl = document.getElementById('pdfLogoImg'); 
    if (s.logo) { 
        logoEl.src = path.join(imagesPath, s.logo); 
        logoEl.style.display = 'block'; 
    } else { 
        logoEl.style.display = 'none'; 
        logoEl.removeAttribute('src');
    }
    
    const setInfo = (idWrap, idVal, val) => { 
        const el = document.getElementById(idVal), wrap = document.getElementById(idWrap); 
        if (val) { el.innerText = val; wrap.style.display = 'inline-block'; } 
        else { wrap.style.display = 'none'; } 
    };
    setInfo('pdfPhoneWrap', 'pdfPhone', s.phone); 
    setInfo('pdfMobileWrap', 'pdfMobile', s.mobile); 
    setInfo('pdfWebWrap', 'pdfWeb', s.web); 
    setInfo('pdfInstaWrap', 'pdfInsta', s.insta); 
    setInfo('pdfAddressWrap', 'pdfAddress', s.address);

    const customNum = (document.getElementById('invCustomNumber')?.value || '').trim();
    document.getElementById('pdfDate').innerText = new Date().toLocaleDateString('fa-IR'); 
    document.getElementById('pdfInvNum').innerText = customNum || Math.floor(1000 + Math.random() * 9000); 
    document.getElementById('pdfCustName').innerText = custName; 
    document.getElementById('pdfCustPhone').innerText = document.getElementById('invCustPhone').value; 
    document.getElementById('pdfCustType').innerText = document.getElementById('invCustType').value; 
    document.getElementById('pdfCustAddress').innerText = document.getElementById('invCustAddress').value; 
    document.getElementById('pdfCustDesc').innerText = document.getElementById('invCustDesc').value;

    const pdfBody = document.getElementById('pdfRows'); 
    pdfBody.innerHTML = '';
    let rowIdx = 1;
    rows.forEach(row => { 
        const inputs = row.querySelectorAll('input'); 
        const name = inputs[0].value.trim(), qty = inputs[1].value, price = inputs[2].value, total = inputs[5].value; 
        if (name) pdfBody.innerHTML += `<tr><td>${rowIdx++}</td><td>${name}</td><td>${qty}</td><td>${price}</td><td>${total}</td></tr>`; 
    });

    document.getElementById('pdfSubTotal').innerText = document.getElementById('invSubTotal').innerText; 
    document.getElementById('pdfDiscount').innerText = document.getElementById('invDiscountTotal').innerText; 
    document.getElementById('pdfTax').innerText = document.getElementById('invTaxTotal').innerText; 
    document.getElementById('pdfFinal').innerText = document.getElementById('invFinalTotal').innerText;
    return true; 
}
window.fillInvoiceData = fillInvoiceData;

function previewInvoice() { 
    document.getElementById('previewArea').innerHTML = ''; 
    if (!fillInvoiceData()) return; 
    document.getElementById('previewArea').innerHTML = document.getElementById('invoiceTemplate').innerHTML; 
    document.getElementById('previewModal').style.display = 'flex'; 
}
window.previewInvoice = previewInvoice;

async function downloadPDF() {
    document.getElementById('previewArea').innerHTML = ''; 
    if (!fillInvoiceData()) return;
    const el = document.getElementById('invoiceTemplate'); 
    el.style.display = 'block';
    
    const opt = { 
        margin: 0, 
        filename: `Inv.pdf`, 
        image: { type: 'jpeg', quality: 0.98 }, 
        html2canvas: { scale: 2, useCORS: true }, 
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } 
    };

    try {
        const defaultName = `Factor_${document.getElementById('invCustName').value.trim() || 'Customer'}.pdf`;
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
        el.style.display = 'none'; 
    }
}
window.downloadPDF = downloadPDF;