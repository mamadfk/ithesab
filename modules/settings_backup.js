/*
 * نرم‌افزار «محمد فاکتور»
 * توسعه‌دهنده: محمد رضا فکور | GitHub: https://github.com/mamadfk
 */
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
        try {
            const AdmZip = require('adm-zip');
            const z = new AdmZip(); 
            if(fs.existsSync(dbPath)) z.addFile("db.json", fs.readFileSync(dbPath)); 
            if(fs.existsSync(logPath)) z.addFile("log.json", fs.readFileSync(logPath));     
            if(fs.existsSync(trashPath)) z.addFile("trash.json", fs.readFileSync(trashPath)); 
            if(fs.existsSync(imagesPath)) z.addLocalFolder(imagesPath, "images"); 
            z.writeZip(path.join(bp, `Auto_${new Date().toISOString().slice(0,10)}.zip`));  
        } catch(e){}
    }
}

function createBackup() { 
    try { 
        const AdmZip = require('adm-zip');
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
                const AdmZip = require('adm-zip');
                const z = new AdmZip(Buffer.from(r.result)); 
                const ents = z.getEntries(); 
                ['db.json', 'log.json', 'trash.json'].forEach(fileName => {
                    const entry = ents.find(x => x.entryName.match(new RegExp(`${fileName.replace('.','\\.')}$`, 'i')));
                    if(entry) { const targetPath = path.join(userDataPath, fileName); if(fs.existsSync(targetPath)) fs.unlinkSync(targetPath); fs.writeFileSync(targetPath, z.readAsText(entry)); }
                });
                ents.forEach(x => { if(x.entryName.match(/images\/.*|.*\.(jpg|png)$/i) && !x.isDirectory) fs.writeFileSync(path.join(imagesPath, path.basename(x.entryName)), z.readFile(x)); }); 
                showMsg("موفق","در حال بارگذاری مجدد..."); setTimeout(()=>location.reload(),1500); 
            } catch(err){ showMsg("خطا",err.message); } 
        }; 
        r.readAsArrayBuffer(e.target.files[0]); 
    }; i.click();
}