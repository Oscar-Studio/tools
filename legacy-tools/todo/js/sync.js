// =====================================================
// 云端同步：debounced PUT + 失败重试 + 状态回调
// =====================================================

import { getToken } from './auth.js?v=2026-12-31d';

const API_BASE = 'https://api.oscarstudio.cn/api';
const ENDPOINT = `${API_BASE}/todos`;

const PUSH_DEBOUNCE_MS = 1500;
const RETRY_DELAYS = [1000, 3000, 8000];

let pushTimer = null;
let retryAttempt = 0;
let pendingPayload = null;
let statusCb = null;

export function onSyncStatus(cb) {
    statusCb = cb;
}

function setStatus(status, label) {
    if (statusCb) statusCb({ status, label });
}

export function isOnline() {
    return navigator.onLine !== false;
}

export async function pull() {
    const token = getToken();
    if (!token) return null;
    setStatus('syncing', '同步中…');
    try {
        const resp = await fetch(ENDPOINT, {
            headers: { Authorization: `Bearer ${token}` },
            credentials: 'include',
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (data.success) {
            if (!busy()) setStatus('cloud', '已同步');
            return data.todos; // 可能是 null
        }
        throw new Error(data.message || 'pull failed');
    } catch (e) {
        console.warn('[todo sync] pull failed:', e.message);
        setStatus('error', '同步失败');
        throw e;
    }
}

// 一次只发一个全量 PUT。旧请求失败时不能把新快照换回旧快照。
let sending = false;
let owner = null;
export function busy() {
    return sending || !!pendingPayload;
}

// 刷新时保留未确认上传的版本号，避免初始 GET 覆盖离线编辑。
const marker = 'oscar.todo.unsent';
export function unsent(state) {
    try {
        return localStorage.getItem(marker) === String(state.updatedAt);
    } catch {
        return false;
    }
}
export function clearMarker(state) {
    if (unsent(state)) localStorage.removeItem(marker);
}
export function pushDebounced(todos) {
    owner = getToken();
    if (!owner) return;
    pendingPayload = todos;
    try {
        localStorage.setItem(marker, String(todos.updatedAt));
    } catch {}
    clearTimeout(pushTimer);
    setStatus('syncing', '同步中…');
    pushTimer = setTimeout(pushNow, PUSH_DEBOUNCE_MS);
}

export async function pushNow() {
    if (sending || !pendingPayload || owner !== getToken()) return false;
    clearTimeout(pushTimer);
    sending = true;
    const payload = pendingPayload;
    pendingPayload = null;
    const body = JSON.stringify({ todos: payload });
    try {
        const resp = await fetch(ENDPOINT, {
            keepalive: new Blob([body]).size < 60000,
            method: 'PUT',
            credentials: 'include',
            headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' },
            body,
        });
        if (resp.status === 413 && !pendingPayload) {
            pendingPayload = payload;
            setStatus('error', '超出云端容量，已保留在本机');
            return false;
        }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        if (!pendingPayload) clearMarker(payload);
        retryAttempt = 0;
        if (!pendingPayload) setStatus('cloud', '已同步');
        return true;
    } catch {
        if (!pendingPayload) {
            pendingPayload = payload;
            const delay = RETRY_DELAYS[Math.min(retryAttempt++, RETRY_DELAYS.length - 1)];
            setStatus('error', `同步失败，${delay / 1000} 秒后重试`);
            pushTimer = setTimeout(pushNow, delay);
        }
        return false;
    } finally {
        sending = false;
        if (pendingPayload && pendingPayload !== payload) pushNow();
    }
}
window.addEventListener('online', pushNow);
