// === invoiceManager.js ===
// نرم‌افزار «محمد فاکتور» | توسعه‌دهنده: محمد رضا فکور (https://github.com/mamadfk)
// این فایل منحصراً برای مدیریت ذخیره و بازیابی فاکتورهای قابل ویرایش طراحی شده است.

const fsInvoice = require('fs');
const { ipcRenderer: ipcInvoice } = require('electron');

// 1. ذخیره فاکتور با فرمت .itinv
async function saveEditableInvoice() {
    // گرفتن اطلاعات خریدار
    const customerData = {
        name: document.getElementById('invCustName').value.trim(),
        phone: document.getElementById('invCustPhone').value.trim(),
        type: document.getElementById('invCustType').value,
        address: document.getElementById('invCustAddress').value.trim(),
        desc: document.getElementById('invCustDesc').value.trim(),
        customNumber: document.getElementById('invCustomNumber')?.value.trim() || ''
    };

    if (!customerData.name) return showMsg("خطا", "لطفا حداقل نام خریدار را وارد کنید.");

    // گرفتن اطلاعات اقلام فاکتور
    const itemsData = [];
    const rows = document.querySelectorAll('#invoiceRows tr');

    rows.forEach(row => {
        const inputs = row.querySelectorAll('input');
        if (inputs[0].value.trim() !== '') {
            itemsData.push({
                name: inputs[0].value.trim(),
                qty: inputs[1].value,
                price: inputs[2].value,
                discount: inputs[3].value,
                tax: inputs[4].value
            });
        }
    });

    if (itemsData.length === 0) return showMsg("خطا", "فاکتور خالی است!");

    // ساخت شیء نهایی برای ذخیره
    const invoiceFileContent = {
        appVersion: "1.0",
        dateSaved: new Date().toISOString(),
        customer: customerData,
        items: itemsData
    };

    try {
        const defaultName = `Draft_${customerData.name.replace(/\s+/g, '_')}.itinv`;
        const filePath = await ipcInvoice.invoke('dialog:saveEditableInvoice', defaultName);

        if (filePath) {
            fsInvoice.writeFileSync(filePath, JSON.stringify(invoiceFileContent, null, 2), 'utf-8');
            showMsg("موفق", "فاکتور با موفقیت ذخیره شد. بعداً می‌توانید آن را ویرایش کنید.");
        }
    } catch (error) {
        showMsg("خطا", "مشکل در ذخیره فایل:\n" + error.message);
    }
}
window.saveEditableInvoice = saveEditableInvoice;

// 2. مدیریت Drag & Drop برای بارگذاری فاکتور
document.addEventListener('DOMContentLoaded', () => {
    const dropZone = document.getElementById('invoiceDropZone');
    if (!dropZone) return;

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.add('dragover');
        dropZone.innerText = "فایل را رها کنید...";
    });

    dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('dragover');
        dropZone.innerText = "📥 برای بارگذاری فاکتور ذخیره شده، فایل (.itinv) را اینجا رها کنید";
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('dragover');
        dropZone.innerText = "📥 برای بارگذاری فاکتور ذخیره شده، فایل (.itinv) را اینجا رها کنید";

        const files = e.dataTransfer.files;
        if (files.length === 0) return;

        const file = files[0];
        if (!file.name.toLowerCase().endsWith('.itinv')) {
            return showMsg("خطای فرمت", "لطفاً فقط فایل‌های مخصوص فاکتور (.itinv) را وارد کنید.");
        }

        try {
            const fileContent = fsInvoice.readFileSync(file.path, 'utf-8');
            const invoiceData = JSON.parse(fileContent);
            loadInvoiceDataIntoForm(invoiceData);
        } catch (error) {
            showMsg("خطا در بارگذاری", "فایل آسیب دیده یا نامعتبر است.\n" + error.message);
        }
    });
});

// 3. تزریق داده‌های خوانده شده به فرم فاکتور
function loadInvoiceDataIntoForm(data) {
    if (!data.customer || !data.items) {
        return showMsg("خطا", "ساختار فایل فاکتور نامعتبر است.");
    }

    document.getElementById('invCustName').value = data.customer.name || '';
    document.getElementById('invCustPhone').value = data.customer.phone || '';
    document.getElementById('invCustType').value = data.customer.type || 'حقیقی';
    document.getElementById('invCustAddress').value = data.customer.address || '';
    document.getElementById('invCustDesc').value = data.customer.desc || '';
    if (document.getElementById('invCustomNumber')) {
        document.getElementById('invCustomNumber').value = data.customer.customNumber || data.invoiceNumber || '';
    }

    const tbody = document.getElementById('invoiceRows');
    tbody.innerHTML = '';

    data.items.forEach(item => {
        addInvoiceRow();
        const lastRow = tbody.lastElementChild;
        const inputs = lastRow.querySelectorAll('input');

        inputs[0].value = item.name || '';
        inputs[1].value = item.qty || '1';
        inputs[2].value = item.price || '';
        inputs[3].value = item.discount || '';
        inputs[4].value = item.tax || '';

        calcInvRow(inputs[0]);
    });

    showMsg("موفق", "فاکتور با موفقیت بارگذاری شد.");
}
window.loadInvoiceDataIntoForm = loadInvoiceDataIntoForm;