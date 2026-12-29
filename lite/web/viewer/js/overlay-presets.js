// ============================================================
// 叠加预设管理：把当前多 track 叠加方案存/取。
// 方案 = { track0: name, layers: [{track, name, loop, alpha}] , skin }
// 存 localStorage，可命名/加载/删除/导出导入 JSON。
// ============================================================
(function () {
    'use strict';

    var STORE_KEY = 'bd2_overlay_presets_v2';
    var AUTO_KEY = 'bd2_overlay_autosave_v2';

    function $(id) { return document.getElementById(id); }
    function h(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function loadStore() {
        try { return JSON.parse(bd2Store.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
    }
    function saveStore(o) { try { bd2Store.setItem(STORE_KEY, JSON.stringify(o)); } catch (e) { } }

    // 当前加载的骨架文件名（不含扩展名），读取 renderer.js 的全局 currentStem。
    // 注意：本函数不能命名为 currentStem，否则函数声明提升会遮蔽全局变量。
    // 预设按此隔离：同名文件（A1/A2 同 stem）共享预设，不同名互不可见。
    function curStem() {
        try { return (typeof currentStem !== 'undefined' && currentStem) ? String(currentStem) : ''; }
        catch (e) { return ''; }
    }
    // 取当前 stem 的预设组（{ 预设名: 方案 }），不存在则返回空对象（不写入）
    function stemBucket(store) {
        var s = curStem();
        return (s && store[s] && typeof store[s] === 'object') ? store[s] : {};
    }

    // ---- 抓取当前叠加状态 ----
    function captureCurrent() {
        var preset = { skin: null, layers: [] };
        try { preset.skin = typeof currentSkin !== 'undefined' ? currentSkin : null; } catch (e) { }
        for (var t = 0; t <= 6; t++) {
            var name = typeof track !== 'undefined' ? track[t] : null;
            if (!name) continue;
            preset.layers.push({
                track: t,
                name: name,
                loop: true,
                alpha: (typeof getTrackAlpha === 'function') ? getTrackAlpha(t) : 1
            });
        }
        return preset;
    }

    // ---- 应用一个方案 ----
    function applyPreset(p) {
        if (!p || !p.layers) return;
        // 清空所有层（从高到低移除，避免索引问题）
        for (var t = 6; t >= 0; t--) {
            if (t > 0 && typeof clearAnimation === 'function') {
                clearAnimation(t);
                if (typeof track !== 'undefined') track[t] = null;
            }
        }
        // 取消所有动画勾选框
        document.querySelectorAll('input[name="animation"]').forEach(function (a) { a.checked = false; });
        // 皮肤
        if (p.skin && typeof setSkin === 'function') { try { setSkin(p.skin); } catch (e) { } }
        // 逐层播放
        p.layers.forEach(function (L) {
            if (typeof setTrackAlpha === 'function') setTrackAlpha(L.track, L.alpha);
            if (typeof track !== 'undefined') track[L.track] = L.name;
            if (typeof playAnimation === 'function') playAnimation(L.track, L.name, L.loop !== false);
            // 同步勾选框
            var cb = document.querySelector('input[name="animation"][value="' + cssEsc(L.name) + '"]');
            if (cb) cb.checked = true;
        });
    }
    function cssEsc(s) {
        if (window.CSS && CSS.escape) return CSS.escape(s);
        return s.split('"').join('\\"').split('\\').join('\\\\');
    }

    // ---- 自动保存/恢复（换骨架后）----
    function autoSave() {
        try { bd2Store.setItem(AUTO_KEY, JSON.stringify(captureCurrent())); } catch (e) { }
    }
    function restoreAuto() {
        try {
            var p = JSON.parse(bd2Store.getItem(AUTO_KEY));
            if (p && p.layers && p.layers.length) applyPreset(p);
        } catch (e) { }
    }

    // ---- UI ----
    function presetName(name) {
        const match=/^(?:预设|Preset )(\d+)$/.exec(name)
        return match ? tr('预设','Preset ')+match[1] : name
    }
    function buildUI() {
        var panel = $('overlay-presets');
        if (!panel) return;
        panel.innerHTML = '';

        var head = h('div', 'op-head');
        head.appendChild(h('span', 'op-title', tr('叠加预设','Overlay presets')));
        panel.appendChild(head);

        // 保存（按当前文件名隔离；组内自动编号：预设1、预设2……）
        var saveRow = h('div', 'op-row');
        var saveB = h('button', 'op-btn op-save', tr('保存当前方案','Save preset'));
        saveB.addEventListener('click', function () {
            var store = loadStore();
            var s = curStem();
            if (!s) { setStatus(tr('未加载骨架，无法保存','Load a skeleton before saving.')); return; }
            if (!store[s] || typeof store[s] !== 'object') store[s] = {};
            var i = 1;
            while (store[s]['预设' + i] || store[s]['Preset '+i]) i++;
            var nm = '预设' + i;
            store[s][nm] = captureCurrent();
            saveStore(store);
            refreshList();
            setStatus(tr('已保存：','Saved: ') + s + ' → ' + presetName(nm));
        });
        saveRow.appendChild(saveB);
        panel.appendChild(saveRow);

        // 列表
        var list = h('div', 'op-list'); list.id = 'op-list';
        panel.appendChild(list);

        // 导出/导入
        var ioRow = h('div', 'op-row');
        var expB = h('button', 'op-btn', tr('导出','Export'));
        expB.addEventListener('click', function () {
            var blob = new Blob([JSON.stringify(loadStore(), null, 2)], { type: 'application/json' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'bd2_overlay_presets.json';
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        });
        var impLbl = h('label', 'op-btn op-imp', tr('导入','Import'));
        var impIn = h('input'); impIn.type = 'file'; impIn.accept = '.json'; impIn.style.display = 'none';
        impIn.addEventListener('change', function () {
            if (!impIn.files || !impIn.files[0]) return;
            var r = new FileReader();
            r.onload = function () {
                try {
                    var data = JSON.parse(r.result);
                    var store = loadStore();
                    if (Array.isArray(data)) {
                        store['导入_' + Date.now()] = data;
                    } else if (data && typeof data === 'object') {
                        Object.keys(data).forEach(function (k) { store[k] = data[k]; });
                    }
                    saveStore(store);
                    refreshList();
                    setStatus(tr('导入成功','Import complete'));
                } catch (e) { alert(tr('导入失败：不是有效 JSON','Import failed. Invalid JSON.')); }
            };
            r.readAsText(impIn.files[0]);
            impIn.value = '';
        });
        impLbl.appendChild(impIn);
        ioRow.appendChild(expB);
        ioRow.appendChild(impLbl);
        panel.appendChild(ioRow);

        var status = h('div', 'op-status'); status.id = 'op-status';
        panel.appendChild(status);

        refreshList();
    }

    function setStatus(msg) { var s = $('op-status'); if (s) s.textContent = msg; }

    function refreshList() {
        var list = $('op-list');
        if (!list) return;
        list.innerHTML = '';
        var store = loadStore();
        var bucket = stemBucket(store);
        var names = Object.keys(bucket).sort();
        if (!names.length) {
            var s = curStem();
            list.appendChild(h('div', 'op-empty', s
                ? tr('「' + s + '」暂无预设。调好叠加后点「保存当前方案」。','No presets for '+s+'. Set up the tracks and click Save preset.')
                : tr('未加载骨架。','No skeleton loaded.')));
            return;
        }
        names.forEach(function (nm) {
            var row = h('div', 'op-item');
            var nameSpan = h('span', 'op-item-name', presetName(nm));
            // 层数提示
            var cnt = (bucket[nm] && bucket[nm].layers ? bucket[nm].layers.length : 0);
            nameSpan.appendChild(h('span', 'op-item-cnt', ' (' + cnt + tr(' 层)',cnt===1?' layer)':' layers)')));
            var loadB = h('button', 'op-mini op-load', tr('加载','Load'));
            loadB.addEventListener('click', function () { applyPreset(bucket[nm]); setStatus(tr('已加载：','Loaded: ') + presetName(nm)); });
            var delB = h('button', 'op-mini op-del', '×');
            delB.title=tr('删除预设','Delete preset');delB.addEventListener('click', function () {
                if (!confirm(tr('删除预设「'+presetName(nm)+'」？','Delete '+presetName(nm)+'?'))) return;
                var st = loadStore();
                if (st[curStem()]) { delete st[curStem()][nm]; saveStore(st); }
                refreshList(); setStatus(tr('已删除：','Deleted: ') + presetName(nm));
            });
            row.appendChild(nameSpan);
            row.appendChild(loadB);
            row.appendChild(delB);
            list.appendChild(row);
        });
    }

    // ---- 监听：勾选/取消动画后自动保存 ----
    function hookAutoSave() {
        var animList = $('animations');
        if (!animList) return;
        // 用事件委托捕获动画勾选变化
        animList.addEventListener('click', function () {
            // 延迟一点，等 track 状态更新完
            setTimeout(autoSave, 50);
        });
    }

    // ---- 监听换骨架：currentStem 变化时刷新面板，使新文件只显示自己的预设 ----
    function hookStemChange() {
        var last = curStem();
        setInterval(function () {
            var now = curStem();
            if (now !== last) {
                last = now;
                refreshList();
                var s = $('op-status');
                if (s) s.textContent = '';   // 换文件清掉旧提示
            }
        }, 500);
    }

    document.addEventListener('ui-language',function(){
        var panel=$('overlay-presets')
        if(panel && panel.firstChild){panel.replaceChildren();buildUI()}
    })
    function init() {
        buildUI();
        hookAutoSave();
        hookStemChange();
        console.log('[Overlay Presets] 初始化完成（按文件名隔离）');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
