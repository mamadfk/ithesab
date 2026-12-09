/*
 * نرم‌افزار «محمد فاکتور»
 * توسعه‌دهنده: محمد رضا فکور | GitHub: https://github.com/mamadfk
 */
var editingId = null;
var tempImagePath = null;
var localStream = null;
var isImageRemoved = false; 

function openBuyModal(obj = null) {
    const sel = document.getElementById('tag'); sel.innerHTML = '';
    (db.settings.tags || []).forEach(t => sel.innerHTML += `<option>${t}</option>`);
    const uSel = document.getElementById('productUnit'); uSel.innerHTML = '';
    (db.settings.units || []).forEach(u => uSel.innerHTML += `<option value="${u.label}">${u.label}</option>`);

    const imgContainer = document.getElementById('imagePreviewContainer');
    const imgElement = document.getElementById('currentImagePreview');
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
            imgContainer.style.display = 'flex'; btnRemove.style.display = 'inline-block';
        } else { imgContainer.style.display = 'none'; btnRemove.style.display = 'none'; }
    } else {
        editingId = null;
        document.getElementById('modalTitle').innerText = "جدید";
        document.getElementById('desc').value = ''; document.getElementById('count').value = '1';
        document.getElementById('buyPrice').value = ''; document.getElementById('sellerName').value = ''; document.getElementById('extraDesc').value = '';
        imgContainer.style.display = 'none'; btnRemove.style.display = 'none';
    }
    tempImagePath = null; stopCamera(); document.getElementById('buyModal').style.display = 'flex';
}
window.openEdit = (id) => { const p = db.products.find(x => x.id === id); if(p) openBuyModal(p); };

window.removeProductImage = () => {
    isImageRemoved = true; tempImagePath = null; stopCamera();
    document.getElementById('fileInput').value = ''; document.getElementById('currentImagePreview').src = '';
    document.getElementById('imagePreviewContainer').style.display = 'none'; document.getElementById('btnRemoveImage').style.display = 'none';
};

document.getElementById('fileInput').addEventListener('change', e => { 
    if(e.target.files[0]) { 
        tempImagePath = e.target.files[0].path; isImageRemoved = false; stopCamera();
        document.getElementById('currentImagePreview').src = tempImagePath; 
        document.getElementById('imagePreviewContainer').style.display = 'flex';
        document.getElementById('btnRemoveImage').style.display = 'inline-block';
    } 
});

async function startCamera() { 
    isImageRemoved = false; tempImagePath = null; 
    document.getElementById('imagePreviewContainer').style.display = 'none';
    document.getElementById('btnRemoveImage').style.display = 'inline-block'; 
    const v = document.getElementById('webcam'); v.style.display = 'block'; 
    try { localStream = await navigator.mediaDevices.getUserMedia({video:true}); v.srcObject = localStream; } catch(err) { showMsg("خطا", "دوربین یافت نشد."); }
}
function stopCamera() { const v = document.getElementById('webcam'); v.style.display = 'none'; if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; } }

function saveProduct() {
    const tag = document.getElementById('tag').value;
    const unitLabel = document.getElementById('productUnit').value || 'عدد'; 
    const desc = document.getElementById('desc').value;
    const selectedUnit = (db.settings.units || []).find(u => u.label === unitLabel) || {type: 'int'};
    let rawCount = parseFloat(document.getElementById('count').value) || 0;
    let count = selectedUnit.type === 'int' ? parseInt(rawCount) : parseFloat(rawCount.toFixed(2)); 
    const price = parseCurrency(document.getElementById('buyPrice').value);
    
    if (!desc) return showMsg("خطا", "لطفا نام کالا را وارد کنید.");
    
    let img = editingId ? db.products.find(p=>p.id===editingId).image : 'default.png';
    if (isImageRemoved) { if (editingId) deleteImage(img); img = 'default.png'; } 
    else if((document.getElementById('webcam').style.display==='block' && localStream) || tempImagePath) {
        if(editingId) deleteImage(img);
        if(tempImagePath) { img = `up-${Date.now()}${path.extname(tempImagePath)}`; fs.copyFileSync(tempImagePath, path.join(imagesPath, img)); } 
        else { const c=document.getElementById('canvas'), v=document.getElementById('webcam'); c.width=v.videoWidth; c.height=v.videoHeight; c.getContext('2d').drawImage(v,0,0); img = `cam-${Date.now()}.png`; fs.writeFileSync(path.join(imagesPath, img), c.toDataURL().replace(/^data:image\/png;base64,/,""), 'base64'); }
    }

    if (editingId) {
        const i = db.products.findIndex(p => p.id === editingId);
        if(i !== -1) {
            const newStatus = count > 0 ? 'in_stock' : 'sold';
            const updatedProduct = { ...db.products[i], tag, unit: unitLabel, desc, count, buyPrice: price, image: img, seller: document.getElementById('sellerName').value, notes: document.getElementById('extraDesc').value, status: newStatus };
            addLog("UPDATE", "products", db.products[i], updatedProduct); db.products[i] = updatedProduct;
        }
    } else {
        const newProduct = { id: uuidv4(), tag, unit: unitLabel, desc, count, buyPrice: price, image: img, status: count > 0 ? 'in_stock' : 'sold', seller: document.getElementById('sellerName').value, notes: document.getElementById('extraDesc').value, date: new Date().toISOString() };
        db.products.push(newProduct); addLog("INSERT", "products", null, newProduct);
    }
    saveDB(); closeModal('buyModal'); renderInventory();
}

function renderInventory() {
    const c = document.getElementById('inventoryGrid'); c.innerHTML = '';
    const search = document.getElementById('searchBuy').value.toLowerCase();
    
    const validProds = db.products.filter(p => p.status === 'in_stock');
    document.getElementById('totalInventoryValue').innerText = validProds.reduce((acc, p) => acc + (p.buyPrice * (p.count||1)), 0).toLocaleString();
    
    validProds.filter(p => p.tag.toLowerCase().includes(search) || p.desc.toLowerCase().includes(search)).forEach(p => {
        c.innerHTML += `<div class="card"><div class="card-badge">${p.count} ${p.unit || 'عدد'}</div><img src="${path.join(imagesPath, p.image)}" onerror="this.style.display='none'"><h3>${p.tag}</h3><p>${p.desc}</p><p>${p.buyPrice.toLocaleString()} ت</p><div style="margin-top:auto;display:flex;gap:5px"><button class="btn" onclick="deleteProduct('${p.id}')">حذف</button><button class="btn btn-primary" onclick='openEdit("${p.id}")'>ویرایش</button></div></div>`;
    });

 // رندر پکیج‌ها (در تابع renderInventory)
    if(db.kits) db.kits.filter(k => k.name.toLowerCase().includes(search)).forEach(k => {
        c.innerHTML += `
        <div class="card" style="border-color:#00a8ff;">
            <div class="card-badge" style="background:#00a8ff; color:#fff; border:none;">موجودی قابل اسمبل: ${getKitMaxCount(k)}</div>
            <img src="${path.join(imagesPath, k.image)}" onerror="this.style.display='none'">
            <h3 style="color:#00a8ff;">📦 ${k.name}</h3>
            <p style="font-size:11px; color:#aaa;">شامل ${k.items.length} نوع قطعه</p>
            <p style="color:#e6b800;">خرید قطعات: ${k.totalBuyPrice.toLocaleString()} ت</p>
            <div style="margin-top:auto;display:flex;gap:5px">
                <button class="btn" onclick="deleteKit('${k.id}')">حذف</button>
                <button class="btn btn-primary" style="background:#0056b3; border-color:#004085;" onclick="openEditKit('${k.id}')">ویرایش پکیج</button>
            </div>
        </div>`;
    });
}

function deleteProduct(id) { 
    showConfirm('آیا کالا حذف شود؟', () => { 
        const p = db.products.find(x => x.id === id); 
        if(p) { moveToTrash("products", p); addLog("DELETE", "products", p, null); } 
        db.products = db.products.filter(x => x.id !== id); 
        if (typeof syncKitsWithProducts === 'function') syncKitsWithProducts();
        saveDB(); 
        renderInventory(); 
    }); 
}
function deleteKit(id) { showConfirm('آیا پکیج حذف شود؟', () => { const k = db.kits.find(x => x.id === id); if(k) { moveToTrash("kits", k); addLog("DELETE", "kits", k, null); } db.kits = db.kits.filter(x => x.id !== id); saveDB(); renderInventory(); }); }

// --- سیستم پکیج‌ساز ---
var currentKitItems = []; var tempKitImagePath = null;
let editingKitId = null; // متغیر جدید برای ذخیره آیدی پکیج در حال ویرایش

function openKitModal(obj = null) { 
    // لود کردن محصولات موجود در دراپ‌داون
    const sel = document.getElementById('kitProductSelect'); 
    sel.innerHTML = ''; 
    db.products.filter(p => p.status === 'in_stock').forEach(p => sel.innerHTML += `<option value="${p.id}">${p.tag} - ${p.desc} (${p.count})</option>`); 
    
    if (obj) {
        // حالت ویرایش پکیج
        editingKitId = obj.id;
        document.getElementById('kitName').value = obj.name;
        document.getElementById('kitProductCount').value = '1';
        tempKitImagePath = null; 
        
        // کپی کردن عمیقِ آیتم‌ها برای جلوگیری از تغییر ناخواسته
        currentKitItems = JSON.parse(JSON.stringify(obj.items)); 
        
        const imgElement = document.getElementById('kitImagePreview');
        if (obj.image && obj.image !== 'default.png') {
            imgElement.src = path.join(imagesPath, obj.image);
            imgElement.style.display = 'block';
        } else {
            imgElement.style.display = 'none';
        }
    } else {
        // حالت ساخت پکیج جدید
        editingKitId = null;
        document.getElementById('kitName').value = ''; 
        document.getElementById('kitProductCount').value = '1'; 
        tempKitImagePath = null; 
        currentKitItems = []; 
        document.getElementById('kitImagePreview').style.display = 'none';
    }

    renderKitItemsList(); 
    document.getElementById('kitModal').style.display = 'flex'; 
}

// تابع کمکی برای فراخوانی ویرایش با آیدی
window.openEditKit = (id) => { 
    const k = db.kits.find(x => x.id === id); 
    if(k) openKitModal(k); 
};
function previewKitImage(input) { if (input.files[0]) { tempKitImagePath = input.files[0].path; document.getElementById('kitImagePreview').src = tempKitImagePath; document.getElementById('kitImagePreview').style.display = 'block'; } }
function addKitItem() { const prodId = document.getElementById('kitProductSelect').value; const count = parseFloat(document.getElementById('kitProductCount').value); if (!prodId || count <= 0) return; const product = db.products.find(p => p.id === prodId); if (!product) return; const existing = currentKitItems.find(i => i.productId === prodId); if (existing) existing.count += count; else currentKitItems.push({ productId: prodId, count: count, buyPrice: product.buyPrice }); renderKitItemsList(); }
function removeKitItem(prodId) { currentKitItems = currentKitItems.filter(i => i.productId !== prodId); renderKitItemsList(); }
function renderKitItemsList() { const list = document.getElementById('kitItemsList'); list.innerHTML = ''; let totalBuy = 0; currentKitItems.forEach(item => { const p = db.products.find(x => x.id === item.productId); if (p) { const itemTotal = item.count * p.buyPrice; totalBuy += itemTotal; list.innerHTML += `<div style="display:flex; justify-content:space-between; border-bottom:1px solid #444; padding:5px 0;"><span>${p.tag} - ${p.desc} (${item.count})</span><div><span style="color:#e6b800; margin-right:10px;">${itemTotal.toLocaleString()} ت</span><span style="color:red; cursor:pointer;" onclick="removeKitItem('${item.productId}')">✖</span></div></div>`; } }); document.getElementById('kitTotalBuyPrice').innerText = totalBuy.toLocaleString(); }
function saveKit() { 
    const name = document.getElementById('kitName').value; 
    if (!name || currentKitItems.length < 2) return showMsg("خطا", "نام پکیج و حداقل ۲ قطعه الزامیست."); 
    
    // مدیریت عکس
    let img = editingKitId ? db.kits.find(k => k.id === editingKitId).image : 'default.png'; 
    if (tempKitImagePath) { 
        if (editingKitId) deleteImage(img); // پاک کردن عکس قبلی از هارد
        img = `kit-${Date.now()}${path.extname(tempKitImagePath)}`; 
        fs.copyFileSync(tempKitImagePath, path.join(imagesPath, img)); 
    } 
    
    // محاسبه مجموع قیمت خرید جدید قطعات
    let totalBuyPrice = currentKitItems.reduce((sum, item) => sum + (item.count * item.buyPrice), 0); 
    
    if(!db.kits) db.kits = [];
    
    if (editingKitId) {
        // حالت ویرایش (Update)
        const i = db.kits.findIndex(k => k.id === editingKitId);
        if (i !== -1) {
            const updatedKit = { ...db.kits[i], name: name, image: img, items: currentKitItems, totalBuyPrice: totalBuyPrice };
            addLog("UPDATE", "kits", db.kits[i], updatedKit);
            db.kits[i] = updatedKit;
        }
    } else {
        // حالت ثبت جدید (Insert)
        const newKit = { id: uuidv4(), type: 'kit', name: name, image: img, items: currentKitItems, totalBuyPrice: totalBuyPrice, date: new Date().toISOString() }; 
        db.kits.push(newKit); 
        addLog("INSERT", "kits", null, newKit); 
    }

    saveDB(); 
    closeModal('kitModal'); 
    showMsg("موفق", "پکیج با موفقیت ذخیره شد."); 
    renderInventory(); 
}

function getKitStockStatus(kit) {
    if (!kit.items || kit.items.length === 0) {
        return { maxAvailable: 0, missingItems: ['پکیج فاقد هرگونه قطعه است'] };
    }
    let max = Infinity;
    let missing = [];

    kit.items.forEach(ki => {
        const p = db.products.find(x => x.id === ki.productId);
        if (!p || p.status !== 'in_stock' || p.count <= 0) {
            max = 0;
            const name = p ? `${p.tag} - ${p.desc}` : 'قطعه حذف شده از انبار';
            missing.push(`${name} (موجودی: ${p ? p.count : 0} | نیاز: ${ki.count})`);
        } else {
            const possible = Math.floor(p.count / ki.count);
            if (possible < max) max = possible;
            if (p.count < ki.count) {
                const deficit = parseFloat((ki.count - p.count).toFixed(2));
                missing.push(`${p.tag} - ${p.desc} (کسری: ${deficit} ${p.unit || 'عدد'} | موجود: ${p.count})`);
            }
        }
    });

    if (max === Infinity) max = 0;
    return { maxAvailable: max, missingItems: missing };
}
window.getKitStockStatus = getKitStockStatus;

function getKitMaxCount(kit) { 
    return getKitStockStatus(kit).maxAvailable;
}
window.getKitMaxCount = getKitMaxCount;

window.syncAndRefreshKits = () => {
    const updated = typeof syncKitsWithProducts === 'function' ? syncKitsWithProducts() : false;
    if (updated) saveDB();
    if (typeof loadSellItems === 'function') loadSellItems();
    if (typeof renderInventory === 'function') renderInventory();
    showMsg("بروزرسانی پکیج‌ها", "وضعیت قطعات پکیج‌ها با موجودی فعلی انبار همگام شد.");
};