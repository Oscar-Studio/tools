// =====================================================
// 本地草稿 → 云端 导入对话框
// 触发时机：登录后、且 localStorage 有数据、且云端无数据
// =====================================================

import { isLoggedIn } from './auth.js?v=2026-12-31d';
import { loadLocal } from './storage.js?v=2026-12-31d';
import { pushDebounced, pushNow } from './sync.js?v=2026-12-31d';
import { getState } from './store.js?v=2026-12-31d';

export async function maybePromptImport() {
    if (!isLoggedIn()) return;
    const local = loadLocal();
    if (!local) return;
    const hasLocalData = local.groups.length > 0 || local.tasks.length > 0;
    if (!hasLocalData) return;

    showImportDialog(local);
}

function showImportDialog(local) {
    const dialog = document.getElementById('importDialog');
    const countEl = document.getElementById('importCount');
    const groupCountEl = document.getElementById('importGroupCount');
    const previewEl = document.getElementById('importPreview');
    const confirmBtn = document.getElementById('importConfirm');
    const skipBtn = document.getElementById('importSkip');

    countEl.textContent = local.tasks.length;
    groupCountEl.textContent = local.groups.length;
    previewEl.innerHTML = '';
    local.tasks.slice(0, 8).forEach((t) => {
        const li = document.createElement('li');
        li.textContent = t.title;
        previewEl.appendChild(li);
    });
    if (local.tasks.length > 8) {
        const li = document.createElement('li');
        li.textContent = `… 共 ${local.tasks.length} 条`;
        li.style.color = 'var(--muted)';
        previewEl.appendChild(li);
    }

    dialog.hidden = false;

    const close = () => {
        dialog.hidden = true;
    };

    confirmBtn.onclick = async () => {
        close();
        confirmBtn.disabled = true;
        try {
            pushDebounced(getState());
            if (await pushNow()) window.flash('已导入云端');
            else window.flash('已保留本地数据，请检查同步状态');
        } finally {
            confirmBtn.disabled = false;
        }
    };

    skipBtn.onclick = () => {
        close();
        window.flash('已保留本地草稿');
    };
}
