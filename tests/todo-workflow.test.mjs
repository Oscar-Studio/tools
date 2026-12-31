import test from 'node:test';
import assert from 'node:assert/strict';

// 用隔离存储和模拟 PUT 验证旧清单读写，不连接实际账号。
const local = new Map();
globalThis.window = new EventTarget();
globalThis.document = { cookie: '' };
Object.defineProperty(globalThis, 'localStorage', {
    value: {
        getItem: (key) => local.get(key) ?? null,
        setItem: (key, value) => local.set(key, value),
        removeItem: (key) => local.delete(key),
    },
});
const key = 'oscar.todo.v1';
local.set(
    key,
    JSON.stringify({
        version: 1,
        groups: [{ id: 'g1', name: '今日' }],
        tasks: [
            { id: 't1', groupId: 'g1', title: '报告', notes: '', tags: ['项目'], subtasks: [], done: false },
        ],
    }),
);
const store = await import('../legacy-tools/todo/js/store.js');

test('旧「今日」清单与任务标识不变，编辑备注不回退完成状态', () => {
    const { groups, tasks, version } = store.getState();
    assert.equal(version, 2);
    assert.equal(groups[0].name, '今日');
    assert.equal(tasks[0].dueTime, null);
    store.toggleTask('t1', true);
    store.updateTask('t1', { notes: '补充图表' });
    const saved = JSON.parse(local.get(key)).tasks[0];
    assert.equal(saved.done, true);
    assert.equal(saved.notes, '补充图表');
    assert.equal(saved.groupId, 'g1');
    assert.deepEqual(saved.tags, ['项目']);
});

test('旧 PUT 失败后按顺序上传最新快照，成功前保留本地副本', async () => {
    document.cookie = 'userToken=test';
    const { pushNow, busy, unsent } = await import('../legacy-tools/todo/js/sync.js');
    let rejectFirst;
    const sent = [];
    globalThis.fetch = async (_, opts) => {
        sent.push(JSON.parse(opts.body).todos);
        if (sent.length === 1)
            return new Promise((resolve) => {
                rejectFirst = () => resolve({ ok: false, status: 503 });
            });
        return { ok: true, status: 200 };
    };
    const first = { updatedAt: 1, tasks: [] };
    const latest = { updatedAt: 2, tasks: [{ title: '第二次修改' }] };
    const { pushDebounced } = await import('../legacy-tools/todo/js/sync.js');
    pushDebounced(first);
    const upload = pushNow();
    pushDebounced(latest);
    assert(unsent(latest));
    assert(busy());
    rejectFirst();
    await upload;
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(sent, [first, latest]);
    assert(!busy());
    assert(!unsent(latest));
    assert(local.has(key));
});
