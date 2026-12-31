// =====================================================
// 入口：连接所有模块、初始化
//
// ⚠️ 缓存版本铁律（改任何 js/ 下的文件都要遵守）：
//   index.html 只给 app.js / styles.css 加了 ?v=，模块之间是相对 import。
//   浏览器把 `./render.js` 和 `./render.js?v=xxx` 当成**两个不同模块**
//   （各自独立实例，模块内的变量不共享），所以：
//     1) 所有模块间 import 必须带同一个 ?v=，不能只给一部分加；
//        只加一部分会出现两份 render.js，drag.js 拿到的那份 ui 还是空的，
//        initDrag() 抛错会中断 init()，主题/通知/同步全失效。
//     2) 部署时把 index.html 与全部 import 的版本号一起改。
//   当前版本：2026-12-31d
// =====================================================

import { subscribe, replaceState, getState, setTheme, updateTask } from './store.js?v=2026-12-31d';
import { initRender, render, flushText } from './render.js?v=2026-12-31d';
import { initDrag } from './drag.js?v=2026-12-31d';
import { getToken, isLoggedIn, onLoginChange, loginRedirect } from './auth.js?v=2026-12-31d';
import {
    pull,
    pushDebounced,
    pushNow,
    busy,
    unsent,
    clearMarker,
    onSyncStatus,
} from './sync.js?v=2026-12-31d';
import { maybePromptImport } from './migrate.js?v=2026-12-31d';
import {
    initReminder,
    getNotificationPermission,
    requestNotificationPermission,
} from './reminder.js?v=2026-12-31d';
import { loadReminderPrefs, getReminderPrefs, initReminderSettings } from './settings.js?v=2026-12-31d';

// ============ 抓取 DOM ============

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map((node) => [node.id, node]));

function applyTheme(theme) {
    document.body.dataset.theme = theme;
    ui.themeBtn.textContent = theme === 'dark' ? '切换到浅色模式' : '切换到深色模式';
}

function initTheme() {
    const s = getState();
    applyTheme(s.theme || 'light');
}

// ============ 同步状态徽标 ============

function applySyncStatus({ status, label }) {
    window.__syncStatus = status;
    ui.syncStatus.className = `sync-pill sync-pill--${status}`;
    ui.syncStatus.querySelector('.sync-label').textContent =
        label ||
        (status === 'cloud'
            ? '已同步'
            : status === 'syncing'
              ? '同步中'
              : status === 'error'
                ? '同步失败'
                : '本地');
    ui.syncStatus.title = label || '';
    document.body.classList.toggle('syncError', status === 'error');
}

// ============ Toast ============

let toastTimer = null;
function flash(msg, undo) {
    clearTimeout(toastTimer);
    ui.toast.textContent = msg;
    if (undo) {
        const button = document.createElement('button');
        button.textContent = '撤销';
        button.onclick = () => {
            ui.toast.hidden = true;
            undo();
        };
        ui.toast.append(button);
    }
    ui.toast.hidden = false;
    toastTimer = setTimeout(() => (ui.toast.hidden = true), undo ? 6000 : 2400);
}

window.flash = flash;

// ============ 通知铃铛按钮 ============

function updateBellIcon() {
    if (!ui.bellBtn) return;
    const cur = getNotificationPermission();
    ui.bellBtn.textContent =
        { granted: '通知已开启', denied: '通知已被阻止', unsupported: '浏览器不支持通知' }[cur] ||
        '开启浏览器通知';
}

async function refresh(manual = false) {
    flushText();
    if (busy()) {
        await pushNow();
        return;
    }
    const before = getState();
    const token = getToken();
    try {
        const cloud = await pull();
        flushText();
        if (token !== getToken() || busy()) return;
        if (cloud && (cloud.groups.length || cloud.tasks.length)) {
            const local = getState();
            if (unsent(local) && local.updatedAt !== cloud.updatedAt) {
                ui.conflict.oncancel = (e) => e.preventDefault();
                ui.useCloud.onclick = () => {
                    ui.conflict.close();
                    if (token !== getToken()) return;
                    clearMarker(local);
                    replaceState(cloud);
                };
                ui.useLocal.onclick = () => {
                    ui.conflict.close();
                    if (token !== getToken()) return;
                    pushDebounced(getState());
                    pushNow();
                };
                ui.conflict.showModal();
                await new Promise((resolve) =>
                    ui.conflict.addEventListener('close', resolve, { once: true }),
                );
                return;
            }
            if (before !== local) return;
            clearMarker(local);
            replaceState(cloud);
            if (manual) flash('已从云端加载');
        } else if (before === getState() && before.tasks.length) maybePromptImport();
        else if (manual) flash('云端暂无数据');
    } catch {
        flash('同步失败，保留本地内容');
    }
}

// ============ 初始化 ============

function init() {
    initReminderSettings();
    onSyncStatus(applySyncStatus);
    applySyncStatus({ status: isLoggedIn() ? 'cloud' : 'local', label: isLoggedIn() ? '已同步' : '本地' });

    initRender(ui);
    initDrag();
    initTheme();

    // 主题切换按钮（单次绑定）
    ui.themeBtn.addEventListener('click', () => {
        const next = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        setTheme(next);
    });

    // 通知权限铃铛按钮
    updateBellIcon();
    ui.bellBtn.addEventListener('click', async () => {
        const cur = getNotificationPermission();
        if (cur === 'granted') {
            flash('通知已开启 ✓');
            return;
        }
        if (cur === 'denied') {
            flash('浏览器已拒绝通知，请在站点设置中开启');
            return;
        }
        if (cur === 'unsupported') {
            flash('当前浏览器不支持通知');
            return;
        }
        const result = await requestNotificationPermission();
        updateBellIcon();
        if (result === 'granted') {
            flash('通知已开启 ✓');
        } else {
            flash('通知未开启，提醒功能将不可用');
        }
    });

    ui.syncStatus.onclick = () => {
        ui.preferences.close();
        if (isLoggedIn()) refresh(true);
        else loginRedirect();
    };
    subscribe((state, meta) => {
        applyTheme(state.theme);
        render(meta);
    });
    onLoginChange(({ loggedIn }) => {
        if (loggedIn) refresh();
        else applySyncStatus({ status: 'local' });
    });
    const ready = isLoggedIn() ? refresh() : Promise.resolve();
    function flush() {
        flushText();
        if (isLoggedIn()) pushNow();
    }
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) flush();
    });

    // 启动提醒服务：先拉 ui_config 里的默认值，再起定时器
    Promise.all([loadReminderPrefs(), ready]).finally(() => {
        initReminder({
            getState,
            getPrefs: getReminderPrefs,
            markNotified: (taskId, ts) => {
                try {
                    updateTask(taskId, { notifiedAt: ts }, { kind: 'notification' });
                } catch (e) {
                    console.warn(e);
                }
            },
        });
    });
}

document.addEventListener('DOMContentLoaded', init);
