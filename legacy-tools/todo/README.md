# 待办清单 (Todo)

按截止日期组织智能总览。桌面使用自适应三栏，手机使用底部导航和全屏详情。

## 功能

- 任务：回车连续添加，单击标题打开详情，自动保存。在自定义清单中拖动手柄重排。
- 优先级：无 / 低 / 中 / 高（旗帜，高优先级进入重要视图）
- 截止日期：今天 / 明天 / 过期 高亮
- 清单：默认收件箱、个人。旧「今日」清单保留，清单名称不控制日期。
- 子任务：勾选 / 文本 / 删除
- 标签：`#` 自动识别，多标签
- 备注：极简 Markdown 解析（标题 / 粗斜 / 代码 / 列表 / 引用 / 复选框）
- 主题：亮 / 暗 双主题
- 全局搜索标题、备注、标签与子任务。支持今天、最近七天、重要和已完成视图。
- 云同步：登录后自动同步（debounce 1.5s + 失败重试 1s/3s/8s）
- 本地草稿导入：云端为空时询问。上传失败会保留本地副本，刷新后若有版本冲突可选择保留本机或云端。

## 文件

| 文件 | 作用 |
|------|------|
| `index.html` | 入口（三栏布局） |
| `styles.css` | 全部样式 + 双主题 |
| `js/app.js` | 入口、初始化、登录态联动 |
| `js/store.js` | 状态、订阅、不可变更新（schema v2） |
| `js/render.js` | DOM 渲染 |
| `js/drag.js` | FLIP 拖拽 |
| `js/sync.js` | 云端同步（debounce + 重试） |
| `js/auth.js` | 跨子域 Cookie + localStorage 登录态 |
| `js/storage.js` | localStorage 适配 |
| `js/markdown.js` | 极简 MD 解析器 |
| `js/migrate.js` | 本地草稿 → 云端导入对话框 |
| `js/datetime.js` | 日期 / 时间点解析（中文 + 数字） |
| `js/reminder.js` | 浏览器 Notification 调度 |
| `js/settings.js` | 拉 ui_config 中的提醒默认值 |

## API

`/api/todos`
- `GET` — 读取当前用户的 JSON
- `PUT` — 全量覆盖（最大 256 KB）
- `DELETE` — 清空

详见 `API/routes/todos.js`。

## 数据模型

```json
{
  "version": 2,
  "updatedAt": 1753939200000,
  "theme": "light",
  "groups": [{ "id": "g_xxx", "name": "工作", "color": "#5b8def", "collapsed": false, "order": 0 }],
  "tasks": [{
    "id": "t_xxx", "groupId": "g_xxx", "title": "...",
    "done": false, "priority": 2, "tags": [], "dueDate": null,
    "notes": "## Markdown", "subtasks": [],
    "order": 0, "createdAt": 1753939200000
  }]
}
```

## 快捷键

| 键 | 行为 |
|----|------|
| `⌘/Ctrl + K` | 聚焦搜索 |
| `Esc` | 关闭输入、详情或搜索 |
| `!!` 前缀 | 添加任务时设高优先级 |
| `!` 前缀 | 添加任务时设中优先级 |
| `回车` | 快速添加并继续录入 |

## 快速添加：自动识别时间

快速添加框提交时会从标题里识别日期 / 时间点并填到 `dueDate` / `dueTime`，识别到的片段会从标题移除。

### 日期（中文）

| 类型 | 示例 |
|------|------|
| 自然语言 | 今天 / 明天 / 后天 / 大后天 / 昨天 / 前天 / 今晚 / 明晚 / 明早 / 今晚8点（与时间连写） |
| 星期 | 周一 / 周1 / 星期天 / 礼拜三 / 本周三 / 这周五 / 下周X / 下下周X / 上周X / 周末 / 本周末 / 下周末 / 下下周末 |
| 月 / 年 | 月底 / 本月底 / 下月底 / 下月末 / 年底 / 明年底 / 2026年底 / 明年3月5日 / 今年8月1号 |
| 具体日期 | `1/5` / `1-5` / `1月5日` / `一月五号` / `九月四日` / `本月20号` / `下个月15号` / `15号`（最近的还没过去的 15 号） |
| 相对偏移 | `3天后` / `一周后` / `两个星期后` / `3个月后` / `3月之后` / `半个月后` / `半年后` / `一年半后` / `3日内` / `3日前` / 支持中文数字与「以后 / 之后 / 后 / 内」 |
| 绝对日期 | `2026-09-04` / `2026/9/4` / `2026.9.4` / `2026年9月4日` / `二〇二六年九月四日` / `20260904` |

### 日期（英文，大小写不敏感）

| 类型 | 示例 |
|------|------|
| 自然语言 | today / tomorrow / tonight / yesterday / day after tomorrow / this morning / tomorrow evening |
| 星期 | Monday / Mon / next Monday / this Friday / on Wednesday / by Friday / Friday night |
| 月份 | Sep 4 / Sept 4 / September 4th / September the 4th, 2026 / 4 Sep / 4th of September / Fri, Sep 4 |
| 数字日期 | `09/04/2026`（美式 月/日/年）/ `03052026` / `20260904` |
| 相对偏移 | in 3 days / in two weeks / in a month / in a year / in a couple of days / 3 days from now / 2 weeks later / 3 days ago |
| 周期与边界 | next week / next month / next year / this weekend / next weekend / end of month / end of next month |

### 时间点（中文）

| 类型 | 示例 |
|------|------|
| 24h HH:MM | `15:30` / `9:00` / `23:59` / 全角 `１５：３０` |
| 中文时段 | `下午3点` / `上午10点半` / `晚上9点` / `中午12点` / `凌晨1点` / `夜里11点` / `傍晚6点` / `深夜2点` / `半夜12点` |
| 时段词扩展 | `上午` / `早上` / `早晨` / `清晨` / `凌晨` / `中午` / `正午` / `午后` / `下午` / `傍晚` / `晚上` / `晚间` / `夜里` / `夜晚` / `深夜` / `半夜` / `午夜` / `早` / `晚` / `午` |
| 分与刻 | `N点一刻` / `N点三刻` / `N点半` / `N点整` / `N点MM分` / `N点MM` / `N点十五分`（中文数字） / `N:MM` |
| 正式 24h | `15点30分` / `15点半` / `15时30分` / `9时30分` |
| 时间范围 | `下午3-5点` / `上午9点至11点` / `下午3点到5点`（取开始时间） |
| 相对 now | `一分钟后` / `3分钟后` / `10分后` / `半小时后` / `半个小时后` / `一刻钟后` / `一个半小时后` / `1小时30分钟后` / `1小时后` / `两小时后` / `10小时后`（跨日） / `30秒后` |

### 时间点（英文，大小写不敏感）

| 类型 | 示例 |
|------|------|
| am/pm | `3pm` / `3 pm` / `3:30pm` / `3:30 p.m.` / `3.30pm` / `12am` / `12pm` / `at 3pm` / `by 5pm` / `due 5pm` |
| clock 短语 | `3 o'clock` / `3 o'clock pm` / `half past 3` / `quarter past 3` / `quarter to 4 pm` |
| 带时段 | `3 in the afternoon` / `at 3 in the afternoon` / `3:30 in the evening` |
| 固定点 | `noon` / `midday` / `midnight` / `12 noon` / `12 midnight` |
| 裸时间 | `at 15:30` / `at 3`（后面不能紧跟英文单词；否则不识别）；`tonight at 8` / `tomorrow afternoon at 3` 会按下午 12 小时制换算 |
| 时间范围 | `3-5pm` / `3pm-5pm` / `3:30-5pm` / `from 3pm to 5pm`（取开始时间） |
| 相对 now | `in 5 minutes` / `in 30 mins` / `in 2 hours` / `in an hour` / `in half an hour` / `in a quarter of an hour` / `in an hour and a half` / `in 2 hours 30 minutes` / `30 minutes from now` / `2 hours later` / `in 1.5 hours` / `in twenty minutes` |
| 上班场景 | `EOD` / `end of day`（23:59）、`COB` / `close of business`（17:00） |

### 说明

- **裸 `3点` 仍然不会被识别**（避免歧义），必须带时段或写成 `15:30`；但 `13-23点`（`15点`、`15点30分`）和正式的 `15时30分` 会识别。
- 相对偏移支持阿拉伯数字、中文数字（一/两/三/…/十/十一/…/九十九）和英文数字词（one…twenty, twenty-one, a couple of, a few, dozen）。
- 英文没有 am/pm 的 `half past 3` / `at 3` 按字面返回（03:30 / 03:00）；有上下文（`tonight at 8`、`tomorrow afternoon at 3`）时按下午换算。
- 标题里的日期/时间片段被移除后，会顺手清理残留的标点与空括号（`明天，开会` → `开会`，`开会（明天）` → `开会`）。

### 组合示例

| 输入 | 标题 | DDL | 时间 |
|------|------|-----|------|
| `明天下午3点 开会` | 开会 | 明天 | 15:00 |
| `今晚8点 看剧` | 看剧 | 今天 | 20:00 |
| `今天 15:30 报告` | 报告 | 今天 | 15:30 |
| `3天后 10:00 提交` | 提交 | 3 天后 | 10:00 |
| `下周三 上午9点 体检` | 体检 | 下周三 | 09:00 |
| `一分钟后 喝水` | 喝水 | 今天 | now+1min |
| `10小时后 吃药` | 吃药 | 明天（若跨日） | now+10h |
| `tomorrow 3pm meeting` | meeting | 明天 | 15:00 |
| `next Monday 9am standup` | standup | 下周一 | 09:00 |
| `in 2 hours call mom` | call mom | 今天 | now+2h |

实现细节见 `js/datetime.js`（`parseDateExpression(text, today)` / `parseTimeExpression(text)`），测试见 `tests/todo-datetime.test.mjs`。

## 浏览器通知提醒

任务可设置浏览器 Notification 提醒（需要页面打开时有效）。三个相关字段：

| 字段 | 来源 | 含义 |
|------|------|------|
| `dueTime` | 任务 | 显式时间点（HH:MM）。空时按全局「默认时间」算。 |
| `reminderOffset` | 任务 | 该任务提前多少分钟提醒。空时按全局「默认提前量」算。 |
| 全局「默认时间」/「默认提前量」 | ui_config（云端） | 没有上面两个字段时的兜底值 |

### 全局默认值

在「更多 → 提醒设置」中设置。登录后通过 `POST /api/ui` 保存到云端，访客保存到本机：

- **默认时间** — 没有 `dueTime` 的任务按这天的这时刻计算提醒点（默认 09:00）
- **默认提前量** — 有 `dueTime` 的任务提前多少分钟提醒（默认 30）

跨子域同步：todo 应用启动时通过 `GET /api/ui` 拉到本地 localStorage 缓存。

### 触发逻辑

```
triggerAt = (dueDate + (dueTime ?? 默认时间)) - (reminderOffset ?? 默认提前量) 分钟
```

触发时调浏览器 `Notification` 显示任务标题 + 截止时间，并把 `notifiedAt` 写入任务防止重复。**距 dueAt 超过 24h 就不再补提醒**（避免每次开页都弹历史逾期）。

### 启用

首次使用需点击「更多 → 开启浏览器通知」申请通知权限。权限被拒绝时只能在浏览器站点设置中开启。

实现细节见 `js/reminder.js`（`initReminder({ getState, getPrefs, markNotified })`）。
