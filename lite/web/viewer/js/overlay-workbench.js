// ================================================================
// 叠加工作台 Overlay Workbench  —  手动逐层控制版
// 思路：不再"自动检测分组 / 合并 Animation"（那条路脆弱、永远猜不准优先级）。
// 改为把每个"层"映射到 Spine AnimationState 的一条独立 track，
// 用运行时原生能力叠加：setAnimation(trackIdx, name, loop) + entry.alpha。
// 同一骨架的多层（body / face / ponytail / 技能层 ...）各自一条 track，
// 实时调 alpha、循环、开关，所见即所得。预设可保存/加载/导出导入。
// 专用 track 段：WB_BASE=10 起（避开主预览 0-6 与导出 1-6）。
// 依赖（由 renderer.js 提供的全局）：renderList, availableAnimations, track。
// ================================================================

(function () {
    'use strict';

    var WB_BASE_TRACK = 10;        // 每层占一条 track，从 10 开始
    var MAX_LAYERS = 16;
    var STORE_KEY = 'bd2_workbench_presets_v1';
    var AUTO_KEY = 'bd2_workbench_autosave_v1';

    var layers = [];               // [{name, loop, alpha, blend, enabled}]
    var activePreset = '';         // 当前预设名
    var els = {};                  // 缓存的 DOM 元素
    var currentSkel = null;        // 工作台当前绑定的骨架（用于检测是否换骨架）

    var BLEND = { add: 3, replace: 2, setup: 0 };   // 与 spine.MixBlend 对齐

    function getBlendConst() {
        // 优先用运行时枚举，缺失则用常量
        if (typeof spine !== 'undefined' && spine.MixBlend) return spine.MixBlend;
        return BLEND;
    }

    // ---------- DOM 工具 ----------
    function $(id) { return document.getElementById(id); }
    function h(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function appendAll(parent) {
        for (var i = 1; i < arguments.length; i++) parent.appendChild(arguments[i]);
        return parent;
    }

    // ---------- 获取当前可叠加的骨架条目 ----------
    // renderer.js 用 const renderList = []，const 在经典 <script> 里不挂 window，
    // 但两个脚本共享全局词法作用域，直接用 renderList（不加 window.）即可访问。
    function getTargetEntries() {
        try {
            // 直接引用外层 renderer.js 的 const renderList
            if (typeof renderList !== 'undefined' && renderList && renderList.length) {
                return renderList.slice();
            }
        } catch (e) { }
        console.warn('[WB] getTargetEntries: renderList 为空或不存在');
        return [];
    }

    // ---------- 核心：把一层应用到所有骨架的指定 track ----------
    function applyLayer(layer, idx) {
        var entries = getTargetEntries();
        if (!entries.length) {
            console.warn('[WB] applyLayer: 没有 renderList 骨架！请先拖入 .skel/.json');
            setStatus('⚠ 未检测到骨架，请先加载 .skel/.json');
            return;
        }
        var trackIdx = WB_BASE_TRACK + idx;
        var okCount = 0;
        entries.forEach(function (e) {
            if (!e || !e.state) return;
            if (!layer.enabled) {
                // 关闭该层：清空这条 track
                try { e.state.clearTrack ? e.state.clearTrack(trackIdx)
                    : e.state.setEmptyAnimation(trackIdx, 0); } catch (err) { }
                return;
            }
            var cur = e.state.getCurrent ? e.state.getCurrent(trackIdx) : null;
            var needNew = !cur || cur.animation == null || cur.animation.name !== layer.name
                || cur.mixBlend !== (layer.blend === 'add' ? getBlendConst().add
                    : layer.blend === 'setup' ? getBlendConst().setup : getBlendConst().replace);
            if (needNew) {
                var blendConst = getBlendConst();
                var newBlend = (layer.blend === 'add') ? blendConst.add
                    : (layer.blend === 'setup') ? blendConst.setup : blendConst.replace;
                try {
                    var e2 = e.state.setAnimation(trackIdx, layer.name, layer.loop);
                    if (e2) e2.mixBlend = newBlend;   // 必须在首次 apply 前设
                } catch (err) { console.warn('[WB] setAnimation failed:', layer.name, err); return; }
            }
            var en = e.state.getCurrent ? e.state.getCurrent(trackIdx) : null;
            if (en) {
                en.alpha = layer.alpha;
                en.loop = layer.loop;
                okCount++;
            }
        });
        // 诊断：确认层真的设进去了（打开 DevTools Console 看）
        if (okCount > 0) {
            console.log('[WB] layer#' + idx + ' → track ' + trackIdx + ' : "' + layer.name +
                '" blend=' + layer.blend + ' alpha=' + layer.alpha.toFixed(2) +
                ' loop=' + layer.loop + '  [applied to ' + okCount + ' skeleton(s)]');
        } else {
            console.warn('[WB] layer#' + idx + ' "' + layer.name + '" 应用到 0 个骨架！' +
                '  renderList=' + getTargetEntries().length +
                '  动画名是否存在？availableAnimations=' + (typeof availableAnimations !== 'undefined' ? availableAnimations.length : -1));
        }
    }

    // 重新应用所有已启用层（骨架刚加载 / 切换骨架后调用）
    function applyAll() {
        layers.forEach(function (L, i) { if (L.enabled && L.name) applyLayer(L, i); });
        // 关掉空层 track，避免残留
        layers.forEach(function (L, i) {
            if (!L.enabled || !L.name) {
                getTargetEntries().forEach(function (e) {
                    if (e && e.state) {
                        try { e.state.clearTrack ? e.state.clearTrack(WB_BASE_TRACK + i)
                            : e.state.setEmptyAnimation(WB_BASE_TRACK + i, 0); } catch (err) { }
                    }
                });
            }
        });
    }

    // 全部清空
    function clearAllTracks() {
        getTargetEntries().forEach(function (e) {
            if (!e || !e.state) return;
            for (var i = 0; i < MAX_LAYERS; i++) {
                var t = WB_BASE_TRACK + i;
                try { e.state.clearTrack ? e.state.clearTrack(t)
                    : e.state.setEmptyAnimation(t, 0); } catch (err) { }
            }
        });
    }

    // ---------- 层管理 ----------
    function addLayer(name) {
        if (layers.length >= MAX_LAYERS) { alert('层数已达上限 ' + MAX_LAYERS); return; }
        layers.push({
            name: name || (availableAnimations[0] ? availableAnimations[0].name : ''),
            loop: true,
            alpha: 1.0,
            blend: 'add',     // 叠加默认用 add，避免覆盖下层
            enabled: true
        });
        renderLayers();
        applyAll();
        autoSave();
    }

    function removeLayer(idx) {
        layers.splice(idx, 1);
        // 后面的层要往下挪 track，全部重设最稳
        clearAllTracks();
        renderLayers();
        applyAll();
        autoSave();
    }

    function moveLayer(idx, dir) {
        var j = idx + dir;
        if (j < 0 || j >= layers.length) return;
        var tmp = layers[idx]; layers[idx] = layers[j]; layers[j] = tmp;
        clearAllTracks();
        renderLayers();
        applyAll();
        autoSave();
    }

    // ---------- UI 渲染 ----------
    function renderAnimOptions(select, selected) {
        select.innerHTML = '';
        availableAnimations.forEach(function (a) {
            var opt = document.createElement('option');
            opt.value = a.name;
            opt.textContent = a.name + '  (' + a.duration + 's)';
            if (a.name === selected) opt.selected = true;
            select.appendChild(opt);
        });
    }

    function renderLayers() {
        var host = els.layerList;
        host.innerHTML = '';
        if (!layers.length) {
            var empty = h('div', 'wb-empty', '暂无叠加层。点下方「+ 添加层」开始。');
            host.appendChild(empty);
            return;
        }
        layers.forEach(function (L, i) {
            var row = h('div', 'wb-layer' + (L.enabled ? '' : ' wb-off'));

            // 启用开关
            var chk = h('input'); chk.type = 'checkbox'; chk.checked = L.enabled;
            chk.title = '启用/禁用该层';
            chk.addEventListener('change', function () {
                L.enabled = chk.checked;
                row.classList.toggle('wb-off', !L.enabled);
                applyAll(); autoSave();
            });

            // 动画选择
            var sel = h('select', 'wb-anim');
            renderAnimOptions(sel, L.name);
            sel.addEventListener('change', function () {
                L.name = sel.value;
                applyLayer(L, i); autoSave();
            });

            // 循环
            var loopLbl = h('label', 'wb-loop');
            var loopChk = h('input'); loopChk.type = 'checkbox'; loopChk.checked = L.loop;
            loopChk.addEventListener('change', function () {
                L.loop = loopChk.checked;
                applyLayer(L, i); autoSave();
            });
            loopLbl.appendChild(loopChk);
            loopLbl.appendChild(h('span', null, '循环'));
            loopLbl.appendChild(blendSel);   // 混合模式下拉跟在循环后

            // 混合模式：add=叠加(默认) / replace=覆盖 / setup=重置
            var blendSel = h('select', 'wb-blend');
            [['add', '叠加 add'], ['replace', '覆盖 replace'], ['setup', '重置 setup']]
                .forEach(function (p) {
                    var o = document.createElement('option');
                    o.value = p[0]; o.textContent = p[1];
                    if (L.blend === p[0]) o.selected = true;
                    blendSel.appendChild(o);
                });
            blendSel.title = 'add=叠加到下层(技能动画用这个) / replace=覆盖下层 / setup=回到初始姿态';
            blendSel.addEventListener('change', function () {
                L.blend = blendSel.value;
                applyLayer(L, i); autoSave();
            });

            // Alpha 滑块
            var aLbl = h('label', 'wb-alpha');
            aLbl.appendChild(h('span', 'wb-alpha-tag', 'α'));
            var aRange = h('input'); aRange.type = 'range';
            aRange.min = 0; aRange.max = 100; aRange.step = 1;
            aRange.value = Math.round(L.alpha * 100);
            var aVal = h('span', 'wb-alpha-val', L.alpha.toFixed(2));
            aRange.addEventListener('input', function () {
                L.alpha = +aRange.value / 100;
                aVal.textContent = L.alpha.toFixed(2);
                applyLayer(L, i); autoSave();
            });
            appendAll(aLbl, aRange, aVal);

            // 上移/下移/删除
            var controls = h('div', 'wb-controls');
            var up = h('button', 'wb-mini wb-up', '↑'); up.title = '上移（track 顺序）';
            up.addEventListener('click', function () { moveLayer(i, -1); });
            var down = h('button', 'wb-mini wb-down', '↓'); down.title = '下移';
            down.addEventListener('click', function () { moveLayer(i, 1); });
            var del = h('button', 'wb-mini wb-del', '✕'); del.title = '删除该层';
            del.addEventListener('click', function () { removeLayer(i); });
            appendAll(controls, up, down, del);

            appendAll(row, chk, sel, loopLbl, aLbl, controls);
            host.appendChild(row);
        });
    }

    function refreshAnimSelects() {
        // 动画列表更新后，刷新每层下拉并校验层名仍存在
        var names = availableAnimations.map(function (a) { return a.name; });
        layers.forEach(function (L) {
            if (L.name && names.indexOf(L.name) === -1) L.name = '';
        });
        renderLayers();
        applyAll();
    }

    // ---------- 预设：保存 / 加载 / 删除 / 导出 / 导入 ----------
    function loadStore() {
        try { return JSON.parse(bd2Store.getItem(STORE_KEY)) || {}; }
        catch (e) { return {}; }
    }
    function saveStore(obj) {
        try { bd2Store.setItem(STORE_KEY, JSON.stringify(obj)); } catch (e) { }
    }
    function refreshPresetSelect() {
        var store = loadStore();
        var sel = els.presetSelect;
        sel.innerHTML = '';
        var ph = document.createElement('option');
        ph.value = ''; ph.textContent = '— 选择预设 —';
        sel.appendChild(ph);
        Object.keys(store).sort().forEach(function (k) {
            var o = document.createElement('option');
            o.value = k; o.textContent = k;
            sel.appendChild(o);
        });
        if (activePreset && store[activePreset]) sel.value = activePreset;
    }
    function savePreset() {
        var name = (els.presetName.value || '').trim();
        if (!name) name = 'preset_' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
        var store = loadStore();
        store[name] = layers.map(function (L) {
            return { name: L.name, loop: L.loop, alpha: L.alpha, blend: L.blend, enabled: L.enabled };
        });
        saveStore(store);
        activePreset = name;
        els.presetName.value = '';
        refreshPresetSelect();
        setStatus('已保存预设：' + name);
    }
    function loadPreset() {
        var name = els.presetSelect.value;
        if (!name) return;
        var store = loadStore();
        var data = store[name];
        if (!data) return;
        activePreset = name;
        layers = data.map(function (L) {
            return { name: L.name, loop: !!L.loop, alpha: (typeof L.alpha === 'number' ? L.alpha : 1), blend: L.blend === 'replace' || L.blend === 'setup' ? L.blend : 'add', enabled: L.enabled !== false };
        });
        clearAllTracks();
        renderLayers();
        applyAll();
        autoSave();
        setStatus('已加载预设：' + name);
    }
    function deletePreset() {
        var name = els.presetSelect.value;
        if (!name) return;
        if (!confirm('删除预设「' + name + '」？')) return;
        var store = loadStore();
        delete store[name];
        saveStore(store);
        if (activePreset === name) activePreset = '';
        refreshPresetSelect();
        setStatus('已删除预设：' + name);
    }
    function exportPresets() {
        var store = loadStore();
        var blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'bd2_workbench_presets.json';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }
    function importPresets(file) {
        var reader = new FileReader();
        reader.onload = function () {
            try {
                var data = JSON.parse(reader.result);
                if (Array.isArray(data)) {
                    // 单个方案数组：当作一个预设导入
                    var store = loadStore();
                    var nm = 'imported_' + Date.now();
                    store[nm] = data;
                    saveStore(store);
                } else if (data && typeof data === 'object') {
                    var st = loadStore();
                    Object.keys(data).forEach(function (k) { st[k] = data[k]; });
                    saveStore(st);
                }
                refreshPresetSelect();
                setStatus('导入成功');
            } catch (e) { alert('导入失败：文件不是有效 JSON'); }
        };
        reader.readAsText(file);
    }

    // 自动保存当前层（换骨架/重启后自动恢复）
    function autoSave() {
        try {
            bd2Store.setItem(AUTO_KEY, JSON.stringify(layers.map(function (L) {
                return { name: L.name, loop: L.loop, alpha: L.alpha, blend: L.blend, enabled: L.enabled };
            })));
        } catch (e) { }
    }
    function restoreAuto() {
        try {
            var data = JSON.parse(bd2Store.getItem(AUTO_KEY));
            if (Array.isArray(data) && data.length) {
                layers = data.map(function (L) {
                    return { name: L.name, loop: !!L.loop, alpha: (typeof L.alpha === 'number' ? L.alpha : 1), blend: L.blend === 'replace' || L.blend === 'setup' ? L.blend : 'add', enabled: L.enabled !== false };
                });
                renderLayers();
            }
        } catch (e) { }
    }

    function setStatus(msg) {
        if (els.status) els.status.textContent = msg;
    }

    // ---------- 构建面板 ----------
    function buildPanel() {
        var side = $('side');
        if (!side) { console.warn('[WB] #side not found'); return; }

        var panel = h('div', 'col wb-panel');
        panel.id = 'workbench';

        // 标题行
        var head = h('div', 'row-label');
        head.appendChild(h('span', null, '叠加工作台'));
        var toggleBtn = h('button', 'wb-toggle', '收起');
        head.appendChild(toggleBtn);
        panel.appendChild(head);

        var body = h('div', 'wb-body');

        // 层列表
        els.layerList = h('div', 'wb-layers');
        body.appendChild(els.layerList);

        // 操作按钮行
        var ops = h('div', 'wb-ops');
        var addBtn = h('button', 'wb-btn wb-add', '+ 添加层');
        addBtn.addEventListener('click', function () { addLayer(); });
        var clearBtn = h('button', 'wb-btn', '全部清空');
        clearBtn.addEventListener('click', function () {
            if (!layers.length) return;
            if (!confirm('清空所有叠加层？')) return;
            layers = []; clearAllTracks(); renderLayers(); autoSave(); setStatus('已清空');
        });
        appendAll(ops, addBtn, clearBtn);
        body.appendChild(ops);

        // 预设区
        var presetBox = h('div', 'wb-presets');
        presetBox.appendChild(h('span', 'wb-sec-title', '预设'));
        els.presetSelect = h('select', 'wb-preset-sel');
        els.presetName = h('input', 'wb-preset-name');
        els.presetName.type = 'text';
        els.presetName.placeholder = '新预设名(留空自动命名)';
        var saveB = h('button', 'wb-btn', '保存');
        saveB.addEventListener('click', savePreset);
        var loadB = h('button', 'wb-btn', '加载');
        loadB.addEventListener('click', loadPreset);
        var delB = h('button', 'wb-btn wb-del-btn', '删除');
        delB.addEventListener('click', deletePreset);
        presetBox.appendChild(els.presetSelect);
        presetBox.appendChild(els.presetName);
        var prow = h('div', 'wb-preset-row');
        appendAll(prow, saveB, loadB, delB);
        presetBox.appendChild(prow);
        // 导出/导入
        var ioRow = h('div', 'wb-preset-row');
        var expB = h('button', 'wb-btn', '导出全部');
        expB.addEventListener('click', exportPresets);
        var impLbl = h('label', 'wb-btn wb-imp'); impLbl.textContent = '导入';
        var impInput = h('input'); impInput.type = 'file'; impInput.accept = '.json';
        impInput.style.display = 'none';
        impInput.addEventListener('change', function () {
            if (impInput.files && impInput.files[0]) importPresets(impInput.files[0]);
            impInput.value = '';
        });
        impLbl.appendChild(impInput);
        appendAll(ioRow, expB, impLbl);
        presetBox.appendChild(ioRow);
        body.appendChild(presetBox);

        els.status = h('div', 'wb-status', '');
        body.appendChild(els.status);

        panel.appendChild(body);
        // 插到侧栏最前（在 Skin 列表之上），方便优先看到
        side.insertBefore(panel, side.firstChild);

        // 收起/展开
        toggleBtn.addEventListener('click', function () {
            var collapsed = body.style.display === 'none';
            body.style.display = collapsed ? '' : 'none';
            toggleBtn.textContent = collapsed ? '收起' : '展开';
        });

        els.toggleBtn = toggleBtn;
    }

    // ---------- 监听骨架变化 ----------
    // 通过轮询 renderList 第一个骨架的引用，检测换骨架 → 重新应用层。
    // 简单稳妥，不侵入原渲染循环。
    function watchSkeleton() {
        setInterval(function () {
            var entries = getTargetEntries();
            var first = entries[0] || null;
            if (first !== currentSkel) {
                currentSkel = first;
                if (currentSkel) {
                    // 新骨架加载好：刷新下拉 + 恢复自动保存的层并应用
                    refreshAnimSelects();
                    if (!layers.length) restoreAuto();
                    applyAll();
                    setStatus('骨架已就绪，叠加层已应用');
                }
            }
        }, 400);
    }

    // ---------- 启动 ----------
    function init() {
        if (!$('side')) return;
        buildPanel();
        renderLayers();
        refreshPresetSelect();
        watchSkeleton();
        console.log('[Overlay Workbench] 初始化完成');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();