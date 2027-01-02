// =====================================================
// 云端同步：debounced PUT + 失败重试 + 状态回调
// =====================================================

import { getToken, account } from './auth.js?v=2027-01-02f';

import { KEY } from './storage.js?v=2027-01-02f';
const initial = getToken();
const who = account();
export let focus = { history: [], clock: null };
let base = JSON.parse(localStorage.getItem(KEY + '.base') || 'null');
let preference;
export function accept(data) {
    if (getToken() !== initial) return;
    focus = data;
    base = data.todos;
    localStorage.setItem(KEY + '.base', JSON.stringify(base));
}
export async function launch(t, sub) {
    if (!who || who.guest) return window.flash('登录正式账号后可专注');
    if (sending)
        await new Promise((resolve) => {
            const until = Date.now() + 4000;
            const timer = setInterval(() => {
                if (!sending || Date.now() >= until) {
                    clearInterval(timer);
                    resolve();
                }
            }, 100);
        });
    if (busy()) await pushNow();
    if (busy() || localStorage.getItem(marker) || getToken() !== initial)
        return window.flash('请等待任务同步后再开始');
    const clock = focus.clock;
    const viewing =
        clock &&
        !clock.mode &&
        (clock.since || clock.elapsed) &&
        clock.target?.task === t.id &&
        (clock.target.sub || '') === (sub?.id || '');
    const hash = viewing ? '' : new URLSearchParams({ task: t.id, sub: sub?.id || '' });
    location.href = 'https://edu.oscarstudio.cn/番茄钟/#' + hash;
}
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
        const resp = await fetch(ENDPOINT + '?focus=1', {
            headers: { Authorization: `Bearer ${token}` },
            credentials: 'include',
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (data.success) {
            if (!busy()) setStatus('cloud', '已同步');
            if (token !== initial || token !== getToken()) return null;
            focus = data;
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
const marker = KEY + '.unsent';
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
    if (!owner || owner !== initial) return;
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
    const body = JSON.stringify({ todos: payload, base, owner: who.id, prefer: preference });
    try {
        const resp = await fetch(ENDPOINT + '?focus=1', {
            keepalive: new Blob([body]).size < 60000,
            method: 'PUT',
            credentials: 'include',
            headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' },
            body,
        });
        if (initial !== getToken()) return false;
        if (resp.status === 409 || resp.status === 423) {
            const { current, message } = await resp.json();
            if (!current) throw Error(message);
            if (resp.status === 423) {
                // Restore only the protected branch; keep unrelated edits queued.
                const task = current.todos?.tasks.find((t) => t.id === current.clock?.target?.task);
                if (!task) throw Error(message);
                const next = structuredClone(pendingPayload || payload);
                const group = current.todos.groups.find((g) => g.id === task.groupId);
                if (group && !next.groups.some((g) => g.id === group.id)) next.groups.push(group);
                if (!next.tasks.some((t) => t.id === task.id)) next.tasks.push(task);
                else {
                    const parent = next.tasks.find((t) => t.id === task.id);
                    const sub = task.subtasks.find((x) => x.id === current.clock.target.sub);
                    if (!sub || parent.subtasks.some((x) => x.id === sub.id)) throw Error(message);
                    parent.subtasks.push(sub);
                }
                pendingPayload = next;
                focus = current;
                window.dispatchEvent(new CustomEvent('todo:replace', { detail: next }));
                window.flash(message);
                return false;
            }
            preference = confirm('两端修改了同一项待办。确定保留冲突项的本机修改，取消则采用云端修改。')
                ? 'local'
                : 'cloud';
            pendingPayload = pendingPayload || { ...payload };
            return false;
        }
        if (resp.status === 413 && !pendingPayload) {
            pendingPayload = payload;
            setStatus('error', '超出云端容量，已保留在本机');
            return false;
        }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        preference = null;
        if (pendingPayload) {
            base = payload;
            localStorage.setItem(KEY + '.base', JSON.stringify(base));
        } else {
            accept(data);
            if (document.activeElement.matches('textarea,input:not(#quickAddInput)')) {
                // The editor still contains payload, not the merged server response.
                base = payload;
                localStorage.setItem(KEY + '.base', JSON.stringify(base));
                window.dispatchEvent(new Event('todo:stale'));
            }
            clearMarker(payload);
            window.dispatchEvent(new CustomEvent('todo:replace', { detail: data.todos }));
        }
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
