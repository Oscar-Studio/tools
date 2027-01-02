import {
    getState,
    patch,
    uid,
    addGroup,
    renameGroup,
    deleteGroup,
    addTask,
    updateTask,
    deleteTask,
} from './store.js?v=2027-01-02f';
import { analyzeQuickAdd } from './quickadd.js?v=2027-01-02f';
import { renderMarkdown } from './markdown.js?v=2027-01-02f';
import { focus, launch } from './sync.js?v=2027-01-02f';
import { getToken, account } from './auth.js?v=2027-01-02f';

let ui;
const view = { key: 'overview', search: '', id: null };
export const getView = () => view;
export const getRenderContext = () => ui;
const icons = {
    overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    today: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M8 15h2',
    week: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M7 15h10',
    important: 'M5 21V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0',
    done: 'M21 11a9 9 0 1 1-6-8M8 11l4 4 9-11',
    search: 'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15l6 6',
    groups: 'M3 6h2m4 0h12M3 12h2m4 0h12M3 18h2m4 0h12',
    fold: 'M3 4h18v16H3zM9 4v16',
    close: 'M14 5l-7 7 7 7',
    settings: 'M4 12h.5m7 0h.5m7 0h.5',
    plus: 'M12 4v16M4 12h16',
    gear: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
};
function icon(name) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
}
const esc = (v) =>
    String(v ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
const btn = (act, label, content, value = '', cls = '') =>
    `<button type="button" data-act="${act}" data-value="${esc(value)}" class="${cls}" title="${esc(label)}" aria-label="${esc(label)}">${content ?? esc(label)}</button>`;
const views = { overview: '智能总览', today: '今天', week: '最近七天', important: '重要', done: '已完成' };
const levels = ['无优先级', '低', '中', '高'];
const group = (id) => getState().groups.find((g) => g.id === id);
const task = (id) => getState().tasks.find((t) => t.id === id);
function iso(offset = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0'),
    ].join('-');
}
function dateLabel(date) {
    if (!date) return '未安排';
    if (date === iso()) return '今天';
    if (date === iso(1)) return '明天';
    return date.startsWith(iso().slice(0, 4)) ? date.slice(5).replace('-', '/') : date;
}
function due(t) {
    return [t.dueTime && t.dueDate === iso() ? '' : dateLabel(t.dueDate), t.dueTime]
        .filter(Boolean)
        .join(' ');
}
function matches(t, key) {
    if (t.done) return key === 'done';
    switch (key) {
        case 'done':
            return false;
        case 'overview':
            return true;
        case 'today':
            return t.dueDate === iso();
        case 'important':
            return t.priority === 3;
        case 'week':
            return t.dueDate >= iso() && t.dueDate < iso(7);
        default:
            return t.groupId === key;
    }
}
function navItem(key, label, symbol) {
    const count = getState().tasks.filter((t) => matches(t, key)).length;
    return btn(
        'view',
        label,
        `${symbol}<span>${esc(label)}</span><small>${count || ''}</small>`,
        key,
        view.key === key ? 'active' : '',
    );
}
function groupItems() {
    return getState()
        .groups.map(
            (g) =>
                `<div class="group">${navItem(g.id, g.name, `<i style="--dot:${/^#[0-9a-f]{6}$/i.test(g.color) ? g.color : '#07836d'}"></i>`)}${btn('manage', '管理清单', icon('settings'), g.id)}</div>`,
        )
        .join('');
}
function navigation() {
    ui.views.innerHTML = Object.entries(views)
        .map(([k, v]) => navItem(k, v, icon(k)))
        .join('');
    ui.groupList.innerHTML = groupItems();
    ui.bottom.innerHTML = [
        ['overview', '总览'],
        ['today', '今天'],
        ['plus', '添加'],
        ['groups', '清单'],
        ['settings', '更多'],
    ]
        .map(([k, v]) =>
            btn(
                views[k] ? 'view' : k,
                v,
                icon(k) + (k === 'plus' ? '' : v),
                k,
                (group(view.key) ? 'groups' : view.key) === k ? 'active' : '',
            ),
        )
        .join('');
}
function check(t) {
    return btn('toggle', t.done ? '恢复任务' : '完成任务', t.done ? '✓' : '', '', 'check');
}
let indexedHistory, totals;
function progress(t, sub) {
    if (indexedHistory !== focus.history) {
        indexedHistory = focus.history;
        totals = new Map();
        for (const row of indexedHistory)
            for (const part of row.parts) {
                if (!part.task) continue;
                const ms = part.to - part.from;
                totals.set(part.task, (totals.get(part.task) || 0) + ms);
                if (part.sub)
                    totals.set(
                        part.task + '/' + part.sub,
                        (totals.get(part.task + '/' + part.sub) || 0) + ms,
                    );
            }
    }
    const minutes = (totals.get(sub ? t.id + '/' + sub.id : t.id) || 0) / 60000;
    const estimate = (sub || t).estimate;
    return minutes || estimate
        ? Math.round(minutes * 10) / 10 +
              (estimate ? ' / ' + estimate : '') +
              ' 分钟 · 折合 ' +
              +(minutes / 25).toFixed(2) +
              ' 个番茄'
        : '';
}
function focusButtons(t, i) {
    if (!getToken() || account()?.guest) return '';
    const sub = t.subtasks?.[i];
    const running = focus.clock;
    const linked =
        running &&
        !running.mode &&
        (running.since || running.elapsed) &&
        running.target?.task === t.id &&
        (running.target.sub || '') === (sub?.id || '');
    const label = progress(t, sub);
    return (
        '<div class="focus-tools">' +
        btn('focus', linked ? '查看专注' : '开始专注', linked ? '◉ 查看专注' : '▶ 专注', i) +
        btn('estimate', '预计时长', esc(label || '＋ 预计时长'), i) +
        '</div>'
    );
}
function taskTitle(t) {
    const subs = t.subtasks || [];
    const meta = [
        progress(t),
        !group(view.key) && group(t.groupId)?.name !== '收件箱' ? group(t.groupId)?.name : '',
        subs.length ? `${subs.filter((s) => s.done).length}/${subs.length} 子任务` : '',
        ...(t.tags || []).slice(0, 2).map((x) => '#' + x),
    ].filter(Boolean);
    return `<span>${esc(t.title)}</span>${meta.length ? `<small>${esc(meta.join(' · '))}</small>` : ''}`;
}
function row(t) {
    const handle =
        group(view.key) && !view.search && !t.done ? '<span class="handle" title="拖动排序">⠿</span>' : '';
    return `<div class="task-item p${Number(t.priority) || 0} ${t.done ? 'completed' : ''} ${view.id === t.id ? 'selected' : ''}" data-task-id="${esc(t.id)}" data-group-id="${esc(t.groupId)}">
 ${handle}${check(t)}${btn('open', t.title, taskTitle(t), '', 'title')}
 ${t.dueDate ? btn('date', '修改日期', esc(due(t)), '', !t.done && t.dueDate < iso() ? 'late' : 'when') : ''}
 ${t.priority ? btn('priority', '优先级 ' + levels[t.priority], icon('important'), '', 'flag') : ''}
 ${btn('actions', '任务操作', icon('settings'))}</div>`;
}
function list() {
    const { tasks } = getState();
    const q = view.search.toLowerCase();
    const items = tasks.filter((t) =>
        q
            ? [
                  t.title,
                  t.notes,
                  ...(t.tags || []).map((x) => '#' + x),
                  ...(t.subtasks || []).map((s) => s.title),
              ]
                  .join(' ')
                  .toLowerCase()
                  .includes(q)
            : matches(t, view.key),
    );
    const name = views[view.key] || group(view.key)?.name;
    ui.currentGroupName.textContent = q ? '搜索结果' : name;
    ui.summary.textContent =
        new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }) +
        '　·　' +
        items.length +
        (q ? ' 条结果' : view.key === 'done' ? ' 项已完成' : ' 项待办');
    const sections = new Map();
    if (!q && view.key === 'overview') {
        for (const k of ['已逾期', '今天', '即将到来', '未安排']) sections.set(k, []);
        for (const t of items)
            sections
                .get(
                    !t.dueDate
                        ? '未安排'
                        : t.dueDate < iso()
                          ? '已逾期'
                          : t.dueDate === iso()
                            ? '今天'
                            : '即将到来',
                )
                .push(t);
    } else sections.set('', items);
    let html = '';
    for (const [label, rows] of sections) {
        if (!rows.length) continue;
        if (group(view.key) && !q) rows.sort((a, b) => a.order - b.order);
        else if (view.key !== 'done')
            rows.sort(
                (a, b) =>
                    ((a.dueDate || 'z') + (a.dueTime || 'z')).localeCompare(
                        (b.dueDate || 'z') + (b.dueTime || 'z'),
                    ) || b.priority - a.priority,
            );
        html += `${label ? `<h3 class="${label === '已逾期' ? 'late' : label === '今天' ? 'green' : ''}">${label}<small>${rows.length}</small></h3>` : ''}<div class="card">${rows.map(row).join('')}</div>`;
    }
    ui.taskList.innerHTML =
        html ||
        `<div class="empty">${icon(q ? 'search' : 'done')}<h3>${q ? '没有找到相关任务' : view.key === 'done' ? '还没有已完成的任务' : view.key === 'today' ? '今天没有待办' : '这里还没有待办'}</h3><p>${q ? '试试其他关键词' : view.key === 'done' ? '勾选完成的任务会显示在这里。' : '试着添加「明天下午3点开会」'}</p></div>`;
}

// 文字编辑只刷新任务列表，不重建输入框，避免中断中文输入和光标。
let pending,
    timer,
    textOnly = false,
    lastText;
export function flushText() {
    clearTimeout(timer);
    if (!pending) return;
    const { id, key, input } = pending;
    pending = null;
    const t = task(id);
    if (!t) return;
    const raw = input.value;
    const value =
        key === 'tags' ? raw.split(/[\s,，#]+/).filter(Boolean) : key === 'title' ? raw.trim() : raw;
    if (key === 'title' && !value) {
        if (document.activeElement !== input) input.value = t.title;
        ui.saved.textContent = '标题不能为空';
        return;
    }
    if (JSON.stringify(t[key] ?? '') !== JSON.stringify(value)) {
        lastText = { id, key, previous: t[key], value };
        ui.undoText.hidden = false;
        textOnly = true;
        try {
            updateTask(id, { [key]: value });
        } finally {
            textOnly = false;
        }
    }
    ui.saved.textContent = '已保存';
}
function edit(t, fields, message = '已更新') {
    if (!t) return;
    const before = Object.fromEntries(Object.keys(fields).map((k) => [k, t[k]]));
    updateTask(t.id, fields);
    window.flash(message, () => {
        flushText();
        if (task(t.id)) updateTask(t.id, before);
    });
}
function detail(t) {
    ui.detailPanel.hidden = !t;
    ui.undoText.hidden = !t || !lastText || lastText.id !== t.id || t[lastText.key] !== lastText.value;
    document.body.classList.toggle('opened', !!t);
    if (!t) {
        ui.detailBody.replaceChildren();
        return;
    }
    const subs = t.subtasks || [];
    ui.saved.textContent = t.done ? '已完成' : '已保存';
    ui.detailBody.innerHTML = `<div class="line ${t.done ? 'completed' : ''}">${check(t)}<textarea rows="2" data-field="title" aria-label="任务标题">${esc(t.title)}</textarea></div>
 ${focusButtons(t)}
 ${btn('move', '清单', '清单<span>' + esc(group(t.groupId)?.name || '未分组') + '</span>')}
 ${btn('date', '截止时间', '截止时间<span>' + esc(due(t)) + '</span>')}
 ${btn('priority', '优先级', '优先级<span>' + levels[t.priority || 0] + '</span>')}
 <label>提前提醒<input type="number" min="0" max="1440" placeholder="默认" value="${esc(t.reminderOffset)}" id="offset">分钟</label>
 <label>标签<input data-field="tags" placeholder="用空格分隔" value="${esc((t.tags || []).join(' '))}"></label>
 <h3>子任务<small>${subs.filter((s) => s.done).length}/${subs.length}</small></h3>
 ${subs.map((s, i) => `<div class="line ${s.done ? 'completed' : ''}">${btn('subCheck', '切换子任务', s.done ? '✓' : '', i, 'check')}${btn('subEdit', s.title, null, i, 'title')}${btn('subDelete', '删除子任务', '×', i)}</div>${focusButtons(t, i)}`).join('')}
 <form id="subForm" class="line"><input aria-label="添加子任务" placeholder="添加子任务"><button aria-label="添加子任务">＋</button></form>
 <header><h3>备注</h3>${btn('preview', '预览')}</header>
 <textarea rows="5" data-field="notes" aria-label="备注" placeholder="添加备注，支持 Markdown">${esc(t.notes)}</textarea><div id="preview" hidden></div>`;
}
export function render(meta = {}) {
    if (meta.kind === 'replace' || (!views[view.key] && !group(view.key))) {
        if (!group(view.key) && !views[view.key]) view.key = 'overview';
        ui.toast.hidden = true;
    }
    if (view.id && !task(view.id)) view.id = null;
    if (textOnly || meta.kind === 'notification') {
        const rowNode = [...ui.taskList.querySelectorAll('.task-item')].find(
            (n) => n.dataset.taskId === view.id,
        );
        if (rowNode && textOnly) {
            const title = rowNode.querySelector('.title');
            const current = task(view.id);
            title.innerHTML = taskTitle(current);
            title.title = current.title;
            title.setAttribute('aria-label', current.title);
        }
        return;
    }
    navigation();
    list();
    detail(task(view.id));
}
function open(id) {
    flushText();
    const previous = view.id;
    view.id = id;
    list();
    detail(task(id));
    ui.detailPanel.scrollTop = 0;
    if (id) ui.detailPanel.querySelector('button').focus({ preventScroll: true });
    else
        [...ui.taskList.querySelectorAll('.task-item')]
            .find((el) => el.dataset.taskId === previous)
            ?.querySelector('.title')
            .focus({ preventScroll: true });
}
function navigate(key) {
    flushText();
    ui.sheet.close();
    ui.preferences.close();
    if (matchMedia('(max-width:1110px)').matches) document.body.classList.remove('expanded');
    view.key = key;
    view.id = null;
    view.search = ui.searchInput.value = '';
    ui.searchBox.hidden = true;
    render();
    preview();
    ui.content.scrollTop = 0;
}

// 弹层只编辑选中的字段。确认时根据当前任务重新取值。
function sheet(title, content, onSubmit) {
    ui.sheet.querySelector('h2').textContent = title;
    ui.options.innerHTML = content;
    const form = ui.options.querySelector('form');
    if (form)
        form.onsubmit = (e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(form));
            ui.sheet.close();
            onSubmit(data);
        };
    if (!ui.sheet.open) ui.sheet.showModal();
    ui.options.querySelector('[autofocus]')?.focus();
}
function promptText(title, initial, save, allowEmpty = false) {
    sheet(
        title,
        `<form><input name="text" ${allowEmpty ? '' : 'required'} autofocus aria-label="${esc(title)}" value="${esc(initial)}"><button class="primary-btn">确定</button></form>`,
        ({ text }) => {
            if (allowEmpty || text.trim()) save(text.trim());
        },
    );
}
function dateSheet(t, save) {
    sheet(
        '截止时间',
        `<form>
 <div class="line">${[0, 1, 2].map((n) => btn('pick', dateLabel(iso(n)), null, iso(n))).join('')}</div>
 <label>日期<input name="date" type="date" value="${esc(t.dueDate)}"></label>
 <label>时间<input name="time" type="time" value="${esc(t.dueTime)}"></label>
 <div class="line">${btn('unset', '移除日期')}<button class="primary-btn">确定</button></div></form>`,
        ({ date, time }) => save({ dueDate: date || (time ? iso() : null), dueTime: time || null }),
    );
    ui.options.querySelector('[data-act=unset]').onclick = () => {
        ui.sheet.close();
        save({ dueDate: null, dueTime: null });
    };
}
function choices(title, items, choose) {
    sheet(title, items.map((label, i) => btn('choice', label, null, i)).join(''));
    ui.options.querySelectorAll('button').forEach(
        (b, i) =>
            (b.onclick = () => {
                ui.sheet.close();
                choose(i);
            }),
    );
}

let quickOverrides = {};
function analyzeInput() {
    return analyzeQuickAdd(ui.quickAddInput.value, new Date(), quickOverrides.dueDate === null);
}
function parsed({ spans, ...draft } = analyzeInput()) {
    if (draft.dueTime && !draft.dueDate) draft.dueDate = iso();
    if (!draft.dueDate && view.key === 'today') draft.dueDate = iso();
    if (!draft.priority && view.key === 'important') draft.priority = 3;
    if (quickOverrides.literal)
        return {
            title: ui.quickAddInput.value.trim(),
            tags: [],
            priority: 0,
            dueDate: quickOverrides.dueDate ?? null,
            dueTime: quickOverrides.dueTime ?? null,
        };
    return { ...draft, ...quickOverrides };
}
// 只在输入框背后绘制阴影，保留原生光标、选区和输入法行为。
function alignMarks() {
    ui.timeMarks.style.transform = `translateX(${-ui.quickAddInput.scrollLeft}px)`;
}
function preview() {
    const analysis = analyzeInput();
    const t = parsed(analysis);
    const raw = ui.quickAddInput.value;
    ui.timeMarks.replaceChildren();
    let cursor = 0;
    if (!quickOverrides.literal) {
        for (const { start, end } of analysis.spans) {
            const mark = document.createElement('mark');
            mark.textContent = raw.slice(start, end);
            ui.timeMarks.append(raw.slice(cursor, start), mark);
            cursor = end;
        }
    }
    alignMarks();
    const tokens = [];
    if (t.dueDate) tokens.push(btn('quickDate', '修改日期', esc(due(t))) + btn('noDate', '取消日期', '×'));
    if (t.priority) tokens.push(btn('quickPriority', '修改优先级', levels[t.priority] + '优先级'));
    if (t.tags.length) tokens.push(btn('quickTags', '修改标签', esc(t.tags.map((x) => '#' + x).join(' '))));
    if (ui.quickAddInput.value && tokens.length) tokens.push(btn('literal', '保留原文'));
    if (quickOverrides.literal) tokens.push(btn('reset', '恢复识别'));
    ui.chips.innerHTML = tokens.join('');
}
function submit(e) {
    e.preventDefault();
    const t = parsed();
    if (!t.title) {
        if (ui.quickAddInput.value.trim()) window.flash('请补充任务标题，或选择保留原文');
        ui.quickAddInput.focus();
        return;
    }
    const groups = getState().groups;
    const groupId = group(view.key)?.id || groups.find((g) => g.name === '收件箱')?.id || addGroup('收件箱');
    addTask({ ...t, groupId });
    ui.quickAddInput.value = '';
    quickOverrides = {};
    preview();
    ui.quickAddInput.focus();
    window.flash(
        '已添加到' +
            (!t.dueDate
                ? '未安排'
                : t.dueDate < iso()
                  ? '已逾期'
                  : t.dueDate === iso()
                    ? '今天'
                    : '即将到来'),
    );
}
function composer(on) {
    document.body.classList.toggle('adding', on);
    ui.shade.hidden = !on;
    if (on) {
        ui.quickAddInput.focus();
        preview();
    } else ui.quickAddInput.blur();
}
function search() {
    composer(false);
    open(null);
    ui.searchBox.hidden = false;
    ui.searchInput.focus();
    ui.content.scrollTop = 0;
}

let target;
function click(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, value } = b.dataset;
    const id = b.closest('.task-item')?.dataset.taskId ?? (ui.sheet.contains(b) ? target : view.id);
    flushText();
    const t = task(id);
    const groups = getState().groups;
    const subs = t?.subtasks || [];
    const apply = (fields, msg) => edit(task(id), fields, msg);
    const setQuick = (fields) => {
        quickOverrides = { ...quickOverrides, ...fields };
        preview();
        ui.quickAddInput.focus();
    };
    const active = focus.clock;
    const link = active?.target;
    if (
        link &&
        !active.mode &&
        (active.since || active.elapsed) &&
        ((act === 'delete' && id === link.task) ||
            (act === 'subDelete' && subs[value]?.id === link.sub) ||
            (act === 'confirmRemove' && task(link.task)?.groupId === value))
    ) {
        ui.sheet.close();
        return window.flash('正在专注，请先结束或切换任务');
    }
    switch (act) {
        case 'focus':
            return launch(t, subs[value]);
        case 'estimate': {
            const item = subs[value] || t;
            const raw = prompt('预计投入多少分钟？输入 0 清除', item.estimate || '');
            if (raw === null) return;
            const estimate = Number(raw);
            if (!Number.isInteger(estimate) || estimate < 0 || estimate > 100000)
                return window.flash('请输入有效分钟数');
            apply(
                item === t
                    ? { estimate }
                    : { subtasks: subs.map((s) => (s === item ? { ...s, estimate } : s)) },
            );
            break;
        }
        case 'undoText': {
            if (lastText?.id === id && t[lastText.key] === lastText.value) {
                const { key, previous } = lastText;
                lastText = null;
                updateTask(id, { [key]: previous });
            }
            break;
        }
        case 'view':
            navigate(value);
            break;
        case 'open':
            open(id);
            break;
        case 'close':
            open(null);
            break;
        case 'fold': {
            const narrow = ui.sidebar.clientWidth < 120;
            document.body.classList.toggle('folded', !narrow);
            document.body.classList.toggle('expanded', narrow);
            break;
        }
        case 'settings':
            ui.extra.innerHTML = ['week', 'important', 'done']
                .map((k) => navItem(k, views[k], icon(k)))
                .join('');
            if (!getToken()) ui.syncStatus.querySelector('.sync-label').textContent = '登录以同步';
            ui.preferences.showModal();
            break;
        case 'cancel':
            b.closest('dialog').close();
            break;
        case 'search':
            search();
            break;
        case 'clear':
            ui.searchInput.value = view.search = '';
            ui.searchBox.hidden = true;
            list();
            break;
        case 'plus':
            composer(true);
            break;
        case 'dismiss':
            composer(false);
            break;
        case 'quickDate':
            dateSheet(parsed(), setQuick);
            break;
        case 'noDate':
            setQuick({ dueDate: null, dueTime: null });
            break;
        case 'quickPriority':
            choices('优先级', levels, (priority) => setQuick({ priority }));
            break;
        case 'quickTags':
            promptText(
                '修改标签',
                parsed().tags.join(' '),
                (s) => setQuick({ tags: s.split(/[,，#\s]+/).filter(Boolean) }),
                true,
            );
            break;
        case 'literal':
            quickOverrides = { literal: true };
            preview();
            ui.quickAddInput.focus();
            break;
        case 'reset':
            quickOverrides = {};
            preview();
            ui.quickAddInput.focus();
            break;
        case 'groups':
            sheet('我的清单', groupItems() + btn('new', '＋ 新建清单'));
            break;
        case 'new':
            promptText('新建清单', '', (name) => navigate(addGroup(name, '#07836d')));
            break;
        case 'manage':
            sheet(
                group(value).name,
                btn('rename', '重命名', null, value) + btn('removeGroup', '删除清单', null, value, 'late'),
            );
            break;
        case 'rename':
            promptText('重命名清单', group(value).name, (name) => renameGroup(value, name));
            break;
        case 'removeGroup': {
            const count = getState().tasks.filter((t) => t.groupId === value).length;
            if (groups.length === 1) {
                sheet('无法删除', '至少保留一个清单');
                break;
            }
            sheet(
                '删除清单？',
                `<p>「${esc(group(value).name)}」和其中的 ${count} 项任务将一并删除。</p>${btn('confirmRemove', '确认删除', null, value, 'danger-btn')}${btn('cancel', '取消')}`,
            );
            break;
        }
        case 'confirmRemove':
            ui.sheet.close();
            deleteGroup(value);
            break;
        case 'toggle':
            if (view.id === id && matchMedia('(max-width:720px)').matches) view.id = null;
            apply({ done: !t.done }, t.done ? '已恢复任务' : '已完成任务');
            break;
        case 'actions':
            target = id;
            sheet(
                t.title,
                [
                    ['date', '截止时间'],
                    ['priority', '优先级'],
                    ['move', '移动到清单'],
                    ['copy', '复制任务'],
                    ['delete', '删除任务'],
                ]
                    .map(([k, v]) => btn(k, v, null, '', k === 'delete' ? 'late' : ''))
                    .join(''),
            );
            break;
        case 'pick':
            ui.options.querySelector('[name=date]').value = value;
            break;
        case 'date':
            dateSheet(t, (fields) => {
                if (fields.dueDate === t.dueDate && fields.dueTime === t.dueTime) return;
                apply({ ...fields, notifiedAt: null }, '已移至' + dateLabel(fields.dueDate));
            });
            break;
        case 'priority':
            choices('优先级', levels, (n) => apply({ priority: n }));
            break;
        case 'move':
            choices(
                '移动到清单',
                groups.map((g) => g.name),
                (i) =>
                    apply(
                        { groupId: groups[i].id, order: getState().tasks.length },
                        '已移至' + groups[i].name,
                    ),
            );
            break;
        case 'copy':
            ui.sheet.close();
            addTask({
                ...t,
                notifiedAt: null,
                subtasks: subs.map((s) => ({ ...s, id: uid('s'), done: false })),
            });
            window.flash('已复制任务');
            break;
        case 'delete':
            ui.sheet.close();
            deleteTask(id);
            window.flash('已删除任务', () => {
                if (!task(id) && group(t.groupId)) patch((s) => ({ tasks: [...s.tasks, t] }));
            });
            break;
        case 'subCheck':
            apply({ subtasks: subs.map((s, i) => (i === +value ? { ...s, done: !s.done } : s)) });
            break;
        case 'subEdit':
            promptText('编辑子任务', subs[value].title, (title) =>
                apply({ subtasks: subs.map((s, i) => (i === +value ? { ...s, title } : s)) }),
            );
            break;
        case 'subDelete':
            apply({ subtasks: subs.filter((_, i) => i !== +value) }, '已删除子任务');
            break;
        case 'preview': {
            const notes = ui.detailBody.querySelector('[data-field=notes]');
            const box = document.querySelector('#preview');
            box.innerHTML = renderMarkdown(t.notes || '暂无备注');
            notes.hidden = !notes.hidden;
            box.hidden = !notes.hidden;
            b.textContent = notes.hidden ? '编辑' : '预览';
            break;
        }
    }
}
export function initRender(elements) {
    ui = elements;
    for (const [act, name] of Object.entries({
        fold: 'fold',
        groups: 'groups',
        settings: 'settings',
        search: 'search',
        close: 'close',
        actions: 'settings',
        quickDate: 'today',
    })) {
        document.querySelector('[data-act=' + act + ']').innerHTML = icon(name);
    }
    ui.settingsBtn.innerHTML = icon('gear') + '<span>设置与同步</span>';
    ui.content.querySelector('[data-act=settings]').innerHTML = icon('settings');
    document.addEventListener('click', click);
    ui.quickAddInput.addEventListener('focus', preview);
    ui.quickAddInput.addEventListener('scroll', alignMarks);
    for (const dlg of [ui.sheet, ui.preferences])
        dlg.addEventListener('click', (e) => {
            const box = dlg.getBoundingClientRect();
            if (
                e.target === dlg &&
                (e.clientX < box.left ||
                    e.clientX > box.right ||
                    e.clientY < box.top ||
                    e.clientY > box.bottom)
            )
                dlg.close();
        });
    ui.searchInput.oninput = (e) => {
        view.search = e.target.value.trim();
        list();
    };
    ui.quickAddInput.oninput = () => {
        if (!ui.quickAddInput.value) quickOverrides = {};
        preview();
    };
    let composing = false;
    ui.quickAddInput.addEventListener('compositionstart', () => (composing = true));
    ui.quickAddInput.addEventListener('compositionend', () => (composing = false));
    ui.quickAddForm.onsubmit = (e) => (composing ? e.preventDefault() : submit(e));
    ui.detailBody.oninput = (e) => {
        const key = e.target.dataset.field;
        if (!key) return;
        clearTimeout(timer);
        pending = { id: view.id, key, input: e.target };
        ui.saved.textContent = '保存中…';
        if (!e.isComposing) timer = setTimeout(flushText, 350);
    };
    ui.detailBody.onfocusout = (e) => {
        flushText();
        if (e.target.dataset.field === 'title' && !e.target.value.trim()) {
            e.target.value = task(view.id)?.title || '';
            ui.saved.textContent = '已恢复原标题';
        }
    };
    ui.detailBody.onchange = (e) => {
        if (e.target.id === 'offset') {
            const n = e.target.value;
            const t = task(view.id);
            const value = n === '' ? null : Math.min(1440, Math.max(0, Math.round(+n)));
            e.target.value = value ?? '';
            textOnly = true;
            try {
                edit(t, { reminderOffset: value, notifiedAt: null });
            } finally {
                textOnly = false;
            }
        }
    };
    ui.detailBody.onsubmit = (e) => {
        e.preventDefault();
        const t = task(view.id);
        const title = e.target.querySelector('input').value.trim();
        if (!title) return;
        edit(t, { subtasks: [...(t.subtasks || []), { id: uid('s'), title, done: false }] }, '已添加子任务');
        ui.detailBody.querySelector('#subForm input').focus();
    };
    document.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            search();
        }
        if (e.key === 'Escape') {
            if (!ui.shade.hidden) composer(false);
            else if (view.id) open(null);
            else if (!ui.searchBox.hidden) ui.searchBox.querySelector('button').click();
            else document.activeElement.blur();
        }
    });
    const mobile = matchMedia('(max-width: 720px)');
    mobile.onchange = () => composer(false);
    function keyboard() {
        const vp = window.visualViewport;
        document.body.style.setProperty(
            '--keyboard',
            Math.max(0, window.innerHeight - vp.height - vp.offsetTop) + 'px',
        );
    }
    window.visualViewport?.addEventListener('resize', keyboard);
    let day = iso();
    setInterval(() => {
        if (iso() !== day) {
            day = iso();
            navigation();
            list();
            preview();
        }
    }, 30000);
    render();
}
