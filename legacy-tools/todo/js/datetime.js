// =====================================================
// 中文 / 英文 / 数字 日期 + 时间 解析：从任务标题里识别日期/时间点。
// 用法：
//   const r = parseDateExpression(text);
//   r.matched   -> boolean（是否识别到日期或时间）
//   r.date      -> 'YYYY-MM-DD' 或 null
//   r.time      -> 'HH:MM' 或 null
//   r.remaining -> 去掉日期/时间片段后剩余的标题
//   r.dateSpan  -> [start, end) 日期片段在**传入 text** 中的位置（未命中为 null）
//   r.timeSpan  -> [start, end) 时间片段在**传入 text** 中的位置（未命中为 null）
//
// 注意：span 是相对「传给本函数的字符串」的偏移。若调用方先做过删减
// （例如剥离 #标签），必须用等长遮罩（把命中字符换成空格）而不是删除，
// 否则 span 会错位。
//
// 已支持（按需持续扩充）：
//   中文日期：今天/明天/后天/大后天/昨天/前天/大前天、今晚/明晚/明早、周X/本周X/下周X/下下周X/上周X、
//             周末/本周末/下周末、月底/下月底/年底、明年3月5日、本月15号/下个月15号、15号、
//             N天/周/个月/年 后（支持中文数字与「内」）、半年后/半个月后、明年/后年
//   英文日期：today/tomorrow/tonight/yesterday、next Monday / this Friday / Friday、
//             this weekend / next weekend、next week/month/year、in 3 days / 3 days from now / 3 days later、
//             Sep 4 / September 4th, 2026 / 4th of September / 2026-09-04 / 09/04/2026 / 20260904、
//             end of month / end of next month
//   中文时间：上午/下午/晚上/凌晨… + N点/N点半/N点一刻/N点三刻/N点MM分/N:MM（支持中文数字）、
//             今晚8点/明早7点、15点30分、15时30分、15:30、半小时后/N小时后/N分钟后/N秒后、一个半小时后
//   英文时间：3pm / 3:30 pm / 3 p.m. / 3 o'clock / half past 3 / quarter to 4 / 3 in the afternoon /
//             noon / midnight / at 15:30 / at 3、in 5 minutes / in an hour / in half an hour / 30 minutes from now
// =====================================================

function toISO(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function startOfDay(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
}

function addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
}

function addMonthsKeepDay(d, n) {
    // 月份加减，保留「日」（自动夹到目标月最后一天）
    const x = new Date(d);
    const y = d.getFullYear();
    const m0 = d.getMonth();
    const targetMonthIdx = m0 + n;
    const ny = y + Math.floor(targetMonthIdx / 12);
    const nm = ((targetMonthIdx % 12) + 12) % 12;
    const dim = daysInMonth(ny, nm + 1);
    x.setFullYear(ny, nm, Math.min(d.getDate(), dim));
    return x;
}

function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y, m) {
    if (m < 1 || m > 12) return 0;
    return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

function makeDate(y, m, d) {
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
    if (m < 1 || m > 12) return null;
    const dim = daysInMonth(y, m);
    if (d < 1 || d > dim) return null;
    const x = new Date(y, m - 1, d);
    x.setHours(0, 0, 0, 0);
    return x;
}

// 推断年份：M/D 在今年若已过，则推到明年。
function inferYear(today, month, day) {
    const y = today.getFullYear();
    const candidate = makeDate(y, month, day);
    if (!candidate) return null;
    const t = startOfDay(today);
    if (candidate.getTime() < t.getTime()) return makeDate(y + 1, month, day);
    return candidate;
}

// 下一个 weekday（0=周日 … 6=周六）；若今天就是目标日则跳到下周。
function nextWeekday(today, target) {
    const todayDay = today.getDay();
    let diff = target - todayDay;
    if (diff <= 0) diff += 7;
    return addDays(today, diff);
}

// 没有年份的「N号」：从今天起找最近一个还没过去的该日（当天算今天）。
// 目标月没有这一天（例如 9 月 31 号）则顺延到下一个有该日的月份。
function inferMonthDay(today, day) {
    if (!Number.isFinite(day) || day < 1 || day > 31) return null;
    const base = startOfDay(today);
    for (let i = 0; i < 24; i++) {
        const idx = base.getMonth() + i;
        const y = base.getFullYear() + Math.floor(idx / 12);
        const m0 = ((idx % 12) + 12) % 12;
        const m = m0 + 1;
        if (day > daysInMonth(y, m)) continue;
        if (i === 0 && day < base.getDate()) continue;
        return makeDate(y, m, day);
    }
    return null;
}

// 上月最后一天 / 下月最后一天等
function monthEnd(today, monthOffset = 0) {
    const idx = today.getMonth() + monthOffset;
    const y = today.getFullYear() + Math.floor(idx / 12);
    const m0 = ((idx % 12) + 12) % 12;
    return new Date(y, m0 + 1, 0);
}

// 把命中片段前后的空白收掉，再合并为 remaining。
function spliceRemaining(text, start, end) {
    return stripSpans(text, [[start, end]]);
}

// 删掉若干片段并把空白折叠成单个空格（与旧 spliceRemaining 单区间行为一致）。
function stripSpans(text, ranges) {
    const sorted = ranges.slice().sort((a, b) => a[0] - b[0]);
    let out = '';
    let cursor = 0;
    for (const [start, end] of sorted) {
        if (start < cursor) continue; // 区间重叠，跳过
        out += text.slice(cursor, start);
        cursor = end;
    }
    out += text.slice(cursor);
    return out
        .replace(/\(\s*\)/g, '')
        .replace(/（\s*）/g, '')
        .replace(/\[\s*\]/g, '')
        .replace(/【\s*】/g, '')
        .replace(/\s+/g, ' ')
        .replace(/^[\s,，、;；:：]+|[\s,，、;；:：]+$/g, '');
}

// 全角字符 → 半角（逐字符 1:1 替换，保证 span 坐标不变）
const FULLWIDTH_MAP = {};
for (let i = 0; i < 10; i++) FULLWIDTH_MAP[String.fromCharCode(0xff10 + i)] = String(i);
for (let i = 0; i < 26; i++) {
    FULLWIDTH_MAP[String.fromCharCode(0xff21 + i)] = String.fromCharCode(65 + i);
    FULLWIDTH_MAP[String.fromCharCode(0xff41 + i)] = String.fromCharCode(97 + i);
}
FULLWIDTH_MAP['\uff1a'] = ':';
FULLWIDTH_MAP['\uff0f'] = '/';
FULLWIDTH_MAP['\uff0d'] = '-';
FULLWIDTH_MAP['\uff0e'] = '.';
FULLWIDTH_MAP['\u3000'] = ' ';
FULLWIDTH_MAP['\u2019'] = "'";
FULLWIDTH_MAP['\u2018'] = "'";
function normalizeText(s) {
    return String(s).replace(/[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a\uff1a\uff0f\uff0d\uff0e\u3000\u2019\u2018]/g, (ch) => FULLWIDTH_MAP[ch] || ch);
}

// 枚举一个正则的全部匹配（内部复用缓存过的全局正则，避免污染调用方）
function execAll(regex, text) {
    let g = regex._global;
    if (!g) {
        const flags = regex.flags.includes('g') ? regex.flags : regex.flags + 'g';
        g = regex._global = new RegExp(regex.source, flags);
    }
    g.lastIndex = 0;
    const out = [];
    let m;
    while ((m = g.exec(text)) !== null) {
        out.push(m);
        if (m[0].length === 0) g.lastIndex++;
    }
    return out;
}

// 时段 → 24h。12 点按正午/午夜规则处理；其他时间按 12-hour clock 加 12。
const EARLY_PERIODS = new Set(['上午', '早上', '早晨', '清晨', '一大早', '早', '凌晨', '半夜', '午夜', '深夜']);
const NOON_PERIODS = new Set(['中午', '正午', '午']);
const LATE_PERIODS = new Set(['下午', '午后', '傍晚', '晚上', '晚间', '夜里', '夜晚', '晚']);
function applyPeriod(h, period) {
    if (!Number.isFinite(h) || h < 0 || h > 12) return null;
    if (EARLY_PERIODS.has(period)) return h === 12 ? 0 : h;
    if (h < 1) return null;
    if (NOON_PERIODS.has(period)) {
        if (h === 12) return 12;
        return h <= 5 ? h + 12 : h;
    }
    if (LATE_PERIODS.has(period)) return h === 12 ? 12 : h + 12;
    return h;
}

// 英文 am/pm；hour24 可以是 1..12 或 0..23。
// 12am → 00，12pm → 12；0（quarter to 1 折叠后）在 pm 下 → 12。
function applyMeridiem(hour24, ampm) {
    if (!ampm) return hour24;
    const ap = ampm.toLowerCase().replace(/\./g, '');
    if (ap === 'am' || ap === 'a') return hour24 === 12 ? 0 : hour24;
    if (ap === 'pm' || ap === 'p') return (hour24 % 12) + 12;
    return hour24;
}

function applyEnglishPeriod(h, word) {
    if (!Number.isFinite(h) || h < 1 || h > 12) return null;
    switch (word) {
        case 'morning':
            return h === 12 ? 0 : h;
        case 'afternoon':
        case 'evening':
        case 'night':
            return h === 12 ? 12 : h + 12;
        default:
            return h;
    }
}

// 数字 / 中文数字 → 阿拉伯。接受 0-99（分钟、小时、日期都用它）。
const CN_NUM = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
function cnToInt(s) {
    if (s == null) return NaN;
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    if (s === '十') return 10;
    if (/^十.+$/.test(s)) {
        const a = CN_NUM[s[1]];
        return Number.isFinite(a) ? 10 + a : NaN;
    }
    if (/^.+十$/.test(s)) {
        const a = CN_NUM[s[0]];
        return Number.isFinite(a) ? a * 10 : NaN;
    }
    if (/^.+十.+$/.test(s)) {
        const a = CN_NUM[s[0]];
        const b = CN_NUM[s[2]];
        return (Number.isFinite(a) && Number.isFinite(b)) ? a * 10 + b : NaN;
    }
    if (/^[零〇一二两三四五六七八九]+$/.test(s)) {
        let n = 0;
        for (const ch of s) {
            const v = CN_NUM[ch];
            if (!Number.isFinite(v)) return NaN;
            n = n * 10 + v;
        }
        return n;
    }
    return NaN;
}

// 英文数字词 → 数字（支持 a/an、couple/few/dozen、twenty-one 等）
const EN_ONES = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19,
};
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const EN_SPECIAL = { a: 1, an: 1, couple: 2, few: 3, dozen: 12 };
function enToInt(s) {
    if (s == null) return NaN;
    let t = String(s).toLowerCase().trim().replace(/[',]/g, '');
    if (/^\d+(?:\.\d+)?$/.test(t)) return parseFloat(t);
    t = t.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.startsWith('a ') || t.startsWith('an ')) t = t.replace(/^an?\s+/, '');
    if (EN_SPECIAL[t] != null) return EN_SPECIAL[t];
    const w = t.split(' ').filter(Boolean);
    if (w.length === 1) {
        if (EN_ONES[w[0]] != null) return EN_ONES[w[0]];
        if (EN_TENS[w[0]] != null) return EN_TENS[w[0]];
        return NaN;
    }
    if (w.length === 2 && EN_TENS[w[0]] != null && EN_ONES[w[1]] != null && EN_ONES[w[1]] < 10) {
        return EN_TENS[w[0]] + EN_ONES[w[1]];
    }
    return NaN;
}

const CN_NUM_RE = '[零〇一二两三四五六七八九十]{1,3}';
const NUM_TOKEN = `(?:\\d{1,2}|${CN_NUM_RE})`;
const CN_PERIOD = '凌晨|清晨|一大早|早上|早晨|上午|中午|正午|午后|下午|傍晚|晚上|晚间|夜里|夜晚|深夜|半夜|午夜|早|晚|午';
const CN_PERIOD_PREFIX = '(?:(?:今|明|昨)\\s*)?';

// 月份 / 星期
const MONTH_RE = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec';
const MONTH_MAP = {
    january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5,
    june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9,
    october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
};
const EN_WEEKDAY_RE = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|weds|wed|thurs|thur|thu|fri|sat|sun';
const EN_WEEKDAY = {
    sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2,
    wednesday: 3, weds: 3, wed: 3, thursday: 4, thurs: 4, thur: 4, thu: 4,
    friday: 5, fri: 5, saturday: 6, sat: 6,
};
const EN_PART = '(?:\\s+(?:morning|afternoon|evening|night))?';
const CN_WEEKDAY = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 0, '天': 0, '七': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 0 };

const EN_REL_NUM = '(?:\\d+(?:\\.\\d+)?|(?:an?\\s+)?(?:couple|few|dozen)|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|thirty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|forty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|fifty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|sixty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|seventy(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|eighty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|ninety(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?)';

// 日期模式：按优先级排列，先匹配先用。
// 每个模式：regex + build(today, match) -> Date | null
const PATTERNS = [
    // ===== 绝对日期 =====
    {
        name: 'abs-cn',
        regex: /(\d{4}|[零〇一二三四五六七八九]{4})\s*年\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})\s*月\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})\s*[日号]?/,
        build: (_t, m) => makeDate(cnToInt(m[1]), cnToInt(m[2]), cnToInt(m[3])),
    },
    {
        name: 'abs-sep',
        regex: /(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/,
        build: (_t, m) => makeDate(+m[1], +m[2], +m[3]),
    },
    {
        name: 'abs-us',
        regex: /(?<!\d)(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?!\d)/,
        build: (_t, m) => makeDate(+m[3], +m[1], +m[2]),
    },
    {
        name: 'abs-compact',
        regex: /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/,
        build: (_t, m) => makeDate(+m[1], +m[2], +m[3]),
    },
    {
        name: 'abs-compact-us',
        regex: /(?<!\d)(\d{2})(\d{2})(\d{4})(?!\d)/,
        build: (_t, m) => makeDate(+m[3], +m[1], +m[2]),
    },

    // ===== 英文月份 =====
    {
        name: 'en-month-day',
        regex: new RegExp(`(?<![A-Za-z])(?:(?:on|by|before|until|due)\\s+)?(?:(?:${EN_WEEKDAY_RE})\\s*,?\\s*)?(?:the\\s+)?(${MONTH_RE})\\.?\\s+(?:the\\s+)?(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:\\s*,?\\s*(\\d{4}))?(?![A-Za-z])`, 'i'),
        build: (t, m) => {
            const mo = MONTH_MAP[m[1].toLowerCase()];
            const d = +m[2];
            return m[3] ? makeDate(+m[3], mo, d) : inferYear(t, mo, d);
        },
    },
    {
        name: 'en-day-month',
        regex: new RegExp(`(?<![A-Za-z])(?:(?:on|by|before|until|due)\\s+)?(?:(?:${EN_WEEKDAY_RE})\\s*,?\\s*)?(?:the\\s+)?(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)\\s+(?:of\\s+)?(${MONTH_RE})\\.?(?:\\s*,?\\s*(\\d{4}))?(?![A-Za-z])`, 'i'),
        build: (t, m) => {
            const mo = MONTH_MAP[m[2].toLowerCase()];
            const d = +m[1];
            return m[3] ? makeDate(+m[3], mo, d) : inferYear(t, mo, d);
        },
    },

    // ===== 英文自然语言 =====
    {
        name: 'en-day-after-tomorrow',
        regex: /(?<![A-Za-z])(?:the\s+)?day\s+after\s+tomorrow(?![A-Za-z])/i,
        build: (t) => addDays(startOfDay(t), 2),
    },
    {
        name: 'en-day-before-yesterday',
        regex: /(?<![A-Za-z])(?:the\s+)?day\s+before\s+yesterday(?![A-Za-z])/i,
        build: (t) => addDays(startOfDay(t), -2),
    },
    {
        name: 'en-tomorrow',
        regex: /(?<![A-Za-z])tomorrow(?:'s)?(?:\s+(?:morning|afternoon|evening|night))?(?![A-Za-z])/i,
        build: (t) => addDays(startOfDay(t), 1),
    },
    {
        name: 'en-tonight',
        regex: /(?<![A-Za-z])tonight(?![A-Za-z])/i,
        build: (t) => startOfDay(t),
    },
    {
        name: 'en-today',
        regex: /(?<![A-Za-z])today(?:'s)?(?![A-Za-z])/i,
        build: (t) => startOfDay(t),
    },
    {
        name: 'en-yesterday',
        regex: /(?<![A-Za-z])yesterday(?:'s)?(?:\s+(?:morning|afternoon|evening|night))?(?![A-Za-z])/i,
        build: (t) => addDays(startOfDay(t), -1),
    },
    {
        name: 'en-this-part',
        regex: /(?<![A-Za-z])this\s+(?:morning|afternoon|evening|night)(?![A-Za-z])/i,
        build: (t) => startOfDay(t),
    },
    {
        name: 'en-end-next-month',
        regex: /(?<![A-Za-z])end\s+of\s+(?:the\s+)?next\s+month(?![A-Za-z])/i,
        build: (t) => monthEnd(t, 1),
    },
    {
        name: 'en-end-month',
        regex: /(?<![A-Za-z])end\s+of\s+(?:the\s+)?month(?![A-Za-z])/i,
        build: (t) => monthEnd(t, 0),
    },
    {
        name: 'en-next-weekend',
        regex: /(?<![A-Za-z])next\s+weekend(?![A-Za-z])/i,
        build: (t) => addDays(nextWeekday(startOfDay(t), 6), 7),
    },
    {
        name: 'en-this-weekend',
        regex: /(?<![A-Za-z])(?:(?:this|the)\s+)?weekend(?![A-Za-z])/i,
        build: (t) => nextWeekday(startOfDay(t), 6),
    },
    {
        name: 'en-in-relative',
        regex: new RegExp(`(?<![A-Za-z])in\\s+(${EN_REL_NUM})(?:\\s+of)?\\s+(days?|weeks?|months?|years?)(?:'s?\\s+time)?(?:\\s+(?:from now|later))?(?![A-Za-z])`, 'i'),
        build: (t, m) => {
            const n = enToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            const u = m[2].toLowerCase();
            const base = startOfDay(t);
            if (u.startsWith('day')) return addDays(base, Math.round(n));
            if (u.startsWith('week')) return addDays(base, Math.round(n * 7));
            if (u.startsWith('month')) return addMonthsKeepDay(base, Math.round(n));
            return addMonthsKeepDay(base, Math.round(n * 12));
        },
    },
    {
        name: 'en-fromnow-relative',
        regex: new RegExp(`(?<![A-Za-z])(${EN_REL_NUM})\\s+(days?|weeks?|months?|years?)\\s+(?:from now|later)(?![A-Za-z])`, 'i'),
        build: (t, m) => {
            const n = enToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            const u = m[2].toLowerCase();
            const base = startOfDay(t);
            if (u.startsWith('day')) return addDays(base, Math.round(n));
            if (u.startsWith('week')) return addDays(base, Math.round(n * 7));
            if (u.startsWith('month')) return addMonthsKeepDay(base, Math.round(n));
            return addMonthsKeepDay(base, Math.round(n * 12));
        },
    },
    {
        name: 'en-ago-relative',
        regex: new RegExp(`(?<![A-Za-z])(${EN_REL_NUM})\\s+(days?|weeks?|months?|years?)\\s+ago(?![A-Za-z])`, 'i'),
        build: (t, m) => {
            const n = enToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            const u = m[2].toLowerCase();
            const base = startOfDay(t);
            if (u.startsWith('day')) return addDays(base, -Math.round(n));
            if (u.startsWith('week')) return addDays(base, -Math.round(n * 7));
            if (u.startsWith('month')) return addMonthsKeepDay(base, -Math.round(n));
            return addMonthsKeepDay(base, -Math.round(n * 12));
        },
    },
    {
        name: 'en-next-week',
        regex: /(?<![A-Za-z])next\s+week(?![A-Za-z])/i,
        build: (t) => addDays(startOfDay(t), 7),
    },
    {
        name: 'en-next-month',
        regex: /(?<![A-Za-z])next\s+month(?![A-Za-z])/i,
        build: (t) => addMonthsKeepDay(startOfDay(t), 1),
    },
    {
        name: 'en-next-year',
        regex: /(?<![A-Za-z])next\s+year(?![A-Za-z])/i,
        build: (t) => addMonthsKeepDay(startOfDay(t), 12),
    },
    {
        name: 'en-next-weekday',
        regex: new RegExp(`(?<![A-Za-z])(?:(?:on|by|before|until|due)\\s+)?(?:next|coming)\\s+(${EN_WEEKDAY_RE})${EN_PART}(?![A-Za-z])`, 'i'),
        build: (t, m) => addDays(nextWeekday(startOfDay(t), EN_WEEKDAY[m[1].toLowerCase()]), 7),
    },
    {
        name: 'en-this-weekday',
        regex: new RegExp(`(?<![A-Za-z])(?:(?:on|by|before|until|due)\\s+)?this\\s+(${EN_WEEKDAY_RE})${EN_PART}(?![A-Za-z])`, 'i'),
        build: (t, m) => nextWeekday(startOfDay(t), EN_WEEKDAY[m[1].toLowerCase()]),
    },
    {
        name: 'en-weekday',
        regex: new RegExp(`(?<![A-Za-z])(?:(?:on|by|before|until|due)\\s+)?(${EN_WEEKDAY_RE})${EN_PART}(?![A-Za-z])`, 'i'),
        build: (t, m) => nextWeekday(startOfDay(t), EN_WEEKDAY[m[1].toLowerCase()]),
    },

    // ===== 中文：带年份偏移的月日 =====
    {
        name: 'cn-year-rel-date',
        regex: /(今年|明年|后年|去年)\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})\s*月\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})\s*[日号]?/,
        build: (t, m) => {
            const off = { 今年: 0, 明年: 1, 后年: 2, 去年: -1 }[m[1]];
            return makeDate(t.getFullYear() + off, cnToInt(m[2]), cnToInt(m[3]));
        },
    },
    {
        name: 'cn-rel-month-day',
        regex: /(下个?月|下月|本月|这个月|这月)\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})\s*[号日]/,
        build: (t, m) => {
            const day = cnToInt(m[2]);
            const idx = t.getMonth() + (/^下/.test(m[1]) ? 1 : 0);
            const y = t.getFullYear() + Math.floor(idx / 12);
            const mo = ((idx % 12) + 12) % 12 + 1;
            return makeDate(y, mo, day);
        },
    },

    // ===== 中文月末 / 年末 =====
    {
        name: 'cn-next-month-end',
        regex: /(?:下个?月|下月)\s*(?:底|末)/,
        build: (t) => monthEnd(t, 1),
    },
    {
        name: 'cn-month-end',
        regex: /(?:(?:本|这)\s*个?\s*)?月\s*(?:底|末)/,
        build: (t) => monthEnd(t, 0),
    },
    {
        name: 'cn-next-year-end',
        regex: /(?:明年|来年)\s*年?\s*(?:底|末)/,
        build: (t) => new Date(t.getFullYear() + 1, 11, 31),
    },
    {
        name: 'cn-abs-year-end',
        regex: /(\d{4})\s*年\s*年?\s*(?:底|末)/,
        build: (_t, m) => new Date(+m[1], 11, 31),
    },
    {
        name: 'cn-year-end',
        regex: /(?:(?:今|本)\s*年\s*年?|年)\s*(?:底|末)/,
        build: (t) => new Date(t.getFullYear(), 11, 31),
    },

    // ===== 中文周 =====
    {
        name: 'cn-next-next-weekend',
        regex: /下下\s*个?\s*周末/,
        build: (t) => addDays(nextWeekday(startOfDay(t), 6), 14),
    },
    {
        name: 'cn-next-weekend',
        regex: /下\s*个?\s*周末/,
        build: (t) => addDays(nextWeekday(startOfDay(t), 6), 7),
    },
    {
        name: 'cn-last-weekend',
        regex: /上\s*个?\s*周末/,
        build: (t) => addDays(nextWeekday(startOfDay(t), 6), -7),
    },
    {
        name: 'cn-this-weekend',
        regex: /(?:(?:本|这)\s*个?\s*)?周末/,
        build: (t) => nextWeekday(startOfDay(t), 6),
    },
    {
        name: 'cn-next-next-weekday',
        regex: new RegExp(`下下\\s*个?\\s*(?:周|星期|礼拜)\\s*([一二三四五六日天七1-7])`),
        build: (t, m) => addDays(nextWeekday(startOfDay(t), CN_WEEKDAY[m[1]]), 14),
    },
    {
        name: 'cn-next-weekday',
        regex: new RegExp(`下\\s*个?\\s*(?:周|星期|礼拜)\\s*([一二三四五六日天七1-7])`),
        build: (t, m) => addDays(nextWeekday(startOfDay(t), CN_WEEKDAY[m[1]]), 7),
    },
    {
        name: 'cn-this-weekday',
        regex: new RegExp(`(?:本|这)\\s*个?\\s*(?:周|星期|礼拜)\\s*([一二三四五六日天七1-7])`),
        build: (t, m) => nextWeekday(startOfDay(t), CN_WEEKDAY[m[1]]),
    },
    {
        name: 'cn-last-weekday',
        regex: new RegExp(`上\\s*个?\\s*(?:周|星期|礼拜)\\s*([一二三四五六日天七1-7])`),
        build: (t, m) => addDays(nextWeekday(startOfDay(t), CN_WEEKDAY[m[1]]), -7),
    },
    {
        name: 'cn-weekday',
        regex: new RegExp(`(?:周|星期|礼拜)\\s*([一二三四五六日天七1-7])`),
        build: (t, m) => nextWeekday(startOfDay(t), CN_WEEKDAY[m[1]]),
    },
    {
        name: 'cn-next-next-week',
        regex: /下下\s*个?\s*(?:周|星期|礼拜)(?!\s*[一二三四五六日天七1-7])/,
        build: (t) => addDays(startOfDay(t), 14),
    },
    {
        name: 'cn-next-week',
        regex: /下\s*个?\s*(?:周|星期|礼拜)(?!\s*[一二三四五六日天七1-7])/,
        build: (t) => addDays(startOfDay(t), 7),
    },
    {
        name: 'cn-last-week',
        regex: /上\s*个?\s*(?:周|星期|礼拜)(?!\s*[一二三四五六日天七1-7])/,
        build: (t) => addDays(startOfDay(t), -7),
    },

    // ===== 中文自然语言 =====
    {
        name: 'cn-three-days-later',
        regex: new RegExp(`大后天`),
        build: (t) => addDays(startOfDay(t), 3),
    },
    {
        name: 'cn-day-after-tomorrow',
        regex: new RegExp(`后天`),
        build: (t) => addDays(startOfDay(t), 2),
    },
    {
        name: 'cn-tomorrow',
        regex: new RegExp(`(?:明天|明日|明儿)`),
        build: (t) => addDays(startOfDay(t), 1),
    },
    {
        name: 'cn-today',
        regex: new RegExp(`(?:今天|今日|今儿)`),
        build: (t) => startOfDay(t),
    },
    {
        name: 'cn-three-days-ago',
        regex: new RegExp(`大前天`),
        build: (t) => addDays(startOfDay(t), -3),
    },
    {
        name: 'cn-two-days-ago',
        regex: new RegExp(`前天`),
        build: (t) => addDays(startOfDay(t), -2),
    },
    {
        name: 'cn-yesterday',
        regex: new RegExp(`(?:昨天|昨日|昨儿)`),
        build: (t) => addDays(startOfDay(t), -1),
    },
    {
        name: 'cn-tonight',
        regex: /今晚|今夜/,
        build: (t) => startOfDay(t),
    },
    {
        name: 'cn-tomorrow-evening',
        regex: /明晚|明夜|明早|明晨/,
        build: (t) => addDays(startOfDay(t), 1),
    },
    {
        name: 'cn-this-morning',
        regex: /今早|今晨/,
        build: (t) => startOfDay(t),
    },
    {
        name: 'cn-last-night',
        regex: /昨晚|昨夜/,
        build: (t) => addDays(startOfDay(t), -1),
    },
    {
        name: 'cn-hou-nian',
        regex: /后年/,
        build: (t) => addMonthsKeepDay(startOfDay(t), 24),
    },
    {
        name: 'cn-ming-nian',
        regex: /(?:明年|来年)(?!\s*(?:\d{1,2}|[零〇一二两三四五六七八九十]{1,3})\s*月)/,
        build: (t) => addMonthsKeepDay(startOfDay(t), 12),
    },
    {
        name: 'cn-next-month',
        regex: /(?:下个?月|下月)/,
        build: (t) => addMonthsKeepDay(startOfDay(t), 1),
    },

    // ===== 相对偏移（必须放在日期模式之后，避免被提前匹配）=====
    // 强制要求显式「后/以后/内」，避免误吃「请假3天」「13月」等。
    {
        name: 'rel-half-year',
        regex: /半年\s*(?:之后|以后|后|内)/,
        build: (t) => addMonthsKeepDay(startOfDay(t), 6),
    },
    {
        name: 'rel-half-month',
        regex: /半个?月\s*(?:之后|以后|后|内)/,
        build: (t) => addDays(startOfDay(t), 15),
    },
    {
        name: 'rel-months',
        regex: new RegExp(`(${NUM_TOKEN})\\s*个?\\s*月\\s*(?:之后|以后|后|内)`),
        build: (t, m) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return addMonthsKeepDay(startOfDay(t), n);
        },
    },
    {
        name: 'rel-years-half',
        regex: new RegExp(`(${NUM_TOKEN})\\s*年半\\s*(?:之后|以后|后|内)`),
        build: (t, m) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return addMonthsKeepDay(startOfDay(t), n * 12 + 6);
        },
    },
    {
        name: 'rel-years',
        regex: new RegExp(`(${NUM_TOKEN})\\s*个?\\s*年\\s*(?:之后|以后|后|内)`),
        build: (t, m) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return addMonthsKeepDay(startOfDay(t), n * 12);
        },
    },
    {
        name: 'rel-weeks',
        regex: new RegExp(`(${NUM_TOKEN})\\s*个?\\s*(?:周|星期|礼拜)\\s*(?:之后|以后|后|内)`),
        build: (t, m) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return addDays(startOfDay(t), n * 7);
        },
    },
    {
        name: 'rel-days',
        regex: new RegExp(`(${NUM_TOKEN})\\s*(?:天|日)\\s*(?:之后|以后|后|内)`),
        build: (t, m) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return addDays(startOfDay(t), n);
        },
    },
    {
        name: 'rel-days-ago',
        regex: new RegExp(`(${NUM_TOKEN})\\s*(?:天|日)前`),
        build: (t, m) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return addDays(startOfDay(t), -n);
        },
    },

    // ===== 数字日期 / 中文日期 =====
    {
        name: 'date-cn',
        regex: new RegExp(`(${NUM_TOKEN})\\s*月\\s*(${NUM_TOKEN})\\s*[日号]?`),
        build: (t, m) => inferYear(t, cnToInt(m[1]), cnToInt(m[2])),
    },
    {
        name: 'date-num',
        regex: /(?<!\d)(\d{1,2})[\/\-](\d{1,2})(?!\d)(?!\s*[AaPp]\.?[Mm]\.?)(?!\s*[点时分秒])/,
        build: (t, m) => inferYear(t, +m[1], +m[2]),
    },
    {
        name: 'date-day-of-month',
        regex: /(?<![\d月])(\d{1,2})\s*[号日](?!\s*(?:楼|线|门|房|位|机|座|车|箱|馆|厅|室|层|单元|院|床|桌|排|内|前|后|之))/,
        build: (t, m) => inferMonthDay(t, +m[1]),
    },
];

// 时间模式：返回 { h, m } 或 { time, date } 或 null
// 顺序很重要：更具体的模式在前，避免被通用模式截胡。
const AT_PREFIX = '(?:(?<![A-Za-z])(?:at|by|before|until|due|from)\\s+)?';
const EN_HOUR_WORD = '(?:\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const TIME_PATTERNS = [
    // ===== 中文：时段 + 时间范围（下午3-5点 / 上午9点至11点，取开始时间） =====
    {
        name: 'cn-period-time-range',
        regex: new RegExp(`${CN_PERIOD_PREFIX}(${CN_PERIOD})\\s*(${NUM_TOKEN})\\s*(?:点|时)?\\s*(?:[-–~至到])\\s*(${NUM_TOKEN})\\s*(?:点|时)`),
        build: (m) => {
            const h = applyPeriod(cnToInt(m[2]), m[1]);
            return h == null ? null : { h, m: 0 };
        },
    },
    // ===== 中文：时段 + N:MM =====
    {
        name: 'cn-period-colon',
        regex: new RegExp(`${CN_PERIOD_PREFIX}(${CN_PERIOD})\\s*(${NUM_TOKEN})\\s*:\\s*([0-5]\\d)`),
        build: (m) => {
            const h = applyPeriod(cnToInt(m[2]), m[1]);
            return h == null ? null : { h, m: +m[3] };
        },
    },
    // ===== 中文：时段 + N点/N点半/N点一刻/N点三刻/N点MM分/N点整（支持中文数字） =====
    {
        name: 'cn-period-dian',
        regex: new RegExp(`${CN_PERIOD_PREFIX}(${CN_PERIOD})\\s*(${NUM_TOKEN})\\s*[点时](?:钟)?(?:\\s*(半|一刻|三刻|整)|\\s*(\\d{1,2})\\s*分?|\\s*(${CN_NUM_RE})\\s*分)?`),
        build: (m) => {
            const h = applyPeriod(cnToInt(m[2]), m[1]);
            if (h == null) return null;
            let min = 0;
            if (m[3] === '半') min = 30;
            else if (m[3] === '一刻') min = 15;
            else if (m[3] === '三刻') min = 45;
            else if (m[4] != null) min = +m[4];
            else if (m[5] != null) min = cnToInt(m[5]);
            if (!Number.isFinite(min) || min < 0 || min > 59) return null;
            return { h, m: min };
        },
    },
    // ===== 中文：24h「15时30分」（正式写法，总是 24 小时制） =====
    {
        name: 'cn-24h-shi',
        regex: /(?<!\d)(\d{1,2})\s*时(?:\s*(\d{1,2})\s*分)?(?!\d)/,
        build: (m) => {
            const h = +m[1];
            const min = m[2] != null ? +m[2] : 0;
            if (h < 0 || h > 23 || min < 0 || min > 59) return null;
            return { h, m: min };
        },
    },
    // ===== 中文：24h「15点 / 15点半」（只接受 13-23 点，裸「3点」仍拒绝） =====
    {
        name: 'cn-24h-dian',
        regex: new RegExp(`(?<!\\d)(\\d{1,2})\\s*点(?:钟)?(?:\\s*(半|一刻|三刻|整)|\\s*(\\d{1,2})\\s*分?|\\s*(${CN_NUM_RE})\\s*分)?`),
        build: (m) => {
            const h = +m[1];
            if (h < 13 || h > 23) return null;
            let min = 0;
            if (m[2] === '半') min = 30;
            else if (m[2] === '一刻') min = 15;
            else if (m[2] === '三刻') min = 45;
            else if (m[3] != null) min = +m[3];
            else if (m[4] != null) min = cnToInt(m[4]);
            if (!Number.isFinite(min) || min < 0 || min > 59) return null;
            return { h, m: min };
        },
    },

    // ===== 英文：half past 3 / quarter to 4 / quarter past 3 =====
    {
        name: 'en-half-quarter',
        regex: new RegExp(`${AT_PREFIX}(half|quarter)\\s+(past|to)\\s+(${EN_HOUR_WORD})(?:\\s+o'?clock)?(?:\\s*(a\\.?m\\.?|p\\.?m\\.?))?(?:\\s+in\\s+the\\s+(morning|afternoon|evening|night))?(?![A-Za-z])`, 'i'),
        build: (m) => {
            const kind = m[1].toLowerCase();
            const dir = m[2].toLowerCase();
            let h = enToInt(m[3]);
            if (!Number.isFinite(h) || h < 1 || h > 12) return null;
            let min;
            if (dir === 'past') {
                min = kind === 'half' ? 30 : 15;
            } else {
                min = kind === 'half' ? 30 : 45;
                h -= 1;
                if (h === 0) h = 12;
            }
            let h24 = h;
            if (m[4]) h24 = applyMeridiem(h, m[4]);
            else if (m[5]) h24 = applyEnglishPeriod(h, m[5].toLowerCase());
            if (h24 == null) return null;
            return { h: h24, m: min };
        },
    },
    // ===== 英文：3 o'clock (pm) =====
    {
        name: 'en-oclock',
        regex: new RegExp(`${AT_PREFIX}(?<!\\d)(${EN_HOUR_WORD})\\s*o'?clock(?:\\s*(a\\.?m\\.?|p\\.?m\\.?))?(?:\\s+in\\s+the\\s+(morning|afternoon|evening|night))?(?![A-Za-z])`, 'i'),
        build: (m) => {
            let h = enToInt(m[1]);
            if (!Number.isFinite(h) || h < 1 || h > 12) return null;
            let h24 = h;
            if (m[2]) h24 = applyMeridiem(h, m[2]);
            else if (m[3]) h24 = applyEnglishPeriod(h, m[3].toLowerCase());
            return h24 == null ? null : { h: h24, m: 0 };
        },
    },
    // ===== 英文：3-5pm / 3pm-5pm / 3:30-5pm（时段取开始时间） =====
    {
        name: 'en-time-range-ampm',
        regex: new RegExp(`${AT_PREFIX}(?<![\\d:])(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)\\s*(?:[-–~]|to|至|到)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)(?![A-Za-z])`, 'i'),
        build: (m) => {
            const h = +m[1];
            const min = m[2] != null ? +m[2] : 0;
            if (h < 1 || h > 12 || min < 0 || min > 59) return null;
            return { h: applyMeridiem(h, m[3]), m: min };
        },
    },
    {
        name: 'en-time-range',
        regex: new RegExp(`${AT_PREFIX}(?<![\\d:])(\\d{1,2})(?::(\\d{2}))?\\s*(?:[-–~]|to|至|到)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)(?![A-Za-z])`, 'i'),
        build: (m) => {
            const h = +m[1];
            const min = m[2] != null ? +m[2] : 0;
            const endH = +m[3];
            const endMin = m[4] != null ? +m[4] : 0;
            const ap = m[5];
            if (h < 1 || h > 12 || endH < 1 || endH > 12 || min > 59 || endMin > 59) return null;
            let h24 = applyMeridiem(h, ap);
            const isPm = /^p/i.test(ap.replace(/\./g, ''));
            // 11-1pm / 12-2pm 这种跨中午写法：开始时间按字面上午/正午算
            if (isPm && h > endH) h24 = h;
            return { h: h24, m: min };
        },
    },
    // ===== 英文：3:30 pm / 3.30pm =====
    {
        name: 'en-colon-ampm',
        regex: new RegExp(`${AT_PREFIX}(?<![\\d:])(\\d{1,2})(?::|\\.)(\\d{2})\\s*(a\\.?m\\.?|p\\.?m\\.?)(?![A-Za-z])`, 'i'),
        build: (m) => {
            const h = +m[1];
            const min = +m[2];
            if (h < 1 || h > 12 || min < 0 || min > 59) return null;
            return { h: applyMeridiem(h, m[3]), m: min };
        },
    },
    // ===== 英文：3 pm / 3am =====
    {
        name: 'en-hour-ampm',
        regex: new RegExp(`${AT_PREFIX}(?<![\\d:])(\\d{1,2})\\s*(a\\.?m\\.?|p\\.?m\\.?)(?![A-Za-z])`, 'i'),
        build: (m) => {
            const h = +m[1];
            if (h < 1 || h > 12) return null;
            return { h: applyMeridiem(h, m[2]), m: 0 };
        },
    },
    // ===== 英文：3 in the afternoon / at 3:30 in the evening =====
    {
        name: 'en-in-the-period',
        regex: new RegExp(`${AT_PREFIX}(?<![\\d:])(\\d{1,2})(?::(\\d{2}))?\\s+in\\s+the\\s+(morning|afternoon|evening|night)(?![A-Za-z])`, 'i'),
        build: (m) => {
            const h = +m[1];
            const min = m[2] != null ? +m[2] : 0;
            if (h < 1 || h > 12 || min < 0 || min > 59) return null;
            const h24 = applyEnglishPeriod(h, m[3].toLowerCase());
            return h24 == null ? null : { h: h24, m: min };
        },
    },
    // ===== 英文：noon / midday / midnight =====
    {
        name: 'en-noon-midnight',
        regex: /(?:(?<![A-Za-z])(?:at|by|before|until|due|from)\s+)?(?<![A-Za-z])(?:12\s+)?(noon|midday|midnight)(?![A-Za-z])/i,
        build: (m) => {
            const w = m[1].toLowerCase();
            return { h: w === 'midnight' ? 0 : 12, m: 0 };
        },
    },
    // ===== 英文：at 3 / at 15:30（仅当后面不是英文单词，避免误吃 at 3 files） =====
    {
        name: 'en-at-bare',
        regex: /(?<![A-Za-z])(?:at|by|before|until|due)\s+(\d{1,2})(?::([0-5]\d))?(?!\s*[A-Za-z0-9.:])/i,
        build: (m, _now, ctx) => {
            let h = +m[1];
            const min = m[2] != null ? +m[2] : 0;
            if (h < 0 || h > 23 || min < 0 || min > 59) return null;
            // “tonight at 8 / tomorrow afternoon at 3” 这类上下文里，1-11 点按下午算
            const before = ctx && ctx.text ? ctx.text.slice(Math.max(0, ctx.start - 28), ctx.start).toLowerCase() : '';
            if (h >= 1 && h <= 11 && /(?:tonight|this evening|this afternoon|tomorrow evening|tomorrow afternoon|(?:evening|afternoon)|今晚|明晚|晚上|下午|傍晚|夜里)\s*$/.test(before)) {
                h += 12;
            }
            return { h, m: min };
        },
    },
    // ===== 英文：EOD / COB =====
    {
        name: 'en-eod-cob',
        regex: /(?<![A-Za-z])(end\s+of\s+(?:the\s+)?day|eod|close\s+of\s+business|cob)(?![A-Za-z])/i,
        build: (m) => {
            const w = m[1].toLowerCase();
            return /cob|close/.test(w) ? { h: 17, m: 0 } : { h: 23, m: 59 };
        },
    },
    // ===== 24h HH:MM =====
    {
        name: 'hhmm',
        regex: /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![:\d])/,
        build: (m) => {
            const h = +m[1];
            const min = +m[2];
            if (h < 0 || h > 23 || min < 0 || min > 59) return null;
            return { h, m: min };
        },
    },

    // ===== 英文相对 now：in ... / ... from now / ... later =====
    {
        name: 'en-hour-and-half',
        regex: /(?:(?<![A-Za-z])in\s+(?:an?\s+hour\s+and\s+a\s+half|one\s+and\s+a\s+half\s+hours?)(?:\s+(?:from now|later))?|(?:an?\s+hour\s+and\s+a\s+half|one\s+and\s+a\s+half\s+hours?)\s+(?:from now|later))(?![A-Za-z])/i,
        build: (_m, now) => relativeTimeResult(now, 90 * 60 * 1000),
    },
    {
        name: 'en-half-hour',
        regex: /(?:(?<![A-Za-z])in\s+(?:an?\s+)?half\s+(?:an?\s+)?hour(?:\s+(?:from now|later))?|(?:an?\s+)?half\s+(?:an?\s+)?hour\s+(?:from now|later))(?![A-Za-z])/i,
        build: (_m, now) => relativeTimeResult(now, 30 * 60 * 1000),
    },
    {
        name: 'en-quarter-hour',
        regex: /(?:(?<![A-Za-z])in\s+(?:an?\s+)?quarter\s+(?:of\s+)?(?:an?\s+)?hour(?:\s+(?:from now|later))?|(?:an?\s+)?quarter\s+(?:of\s+)?(?:an?\s+)?hour\s+(?:from now|later))(?![A-Za-z])/i,
        build: (_m, now) => relativeTimeResult(now, 15 * 60 * 1000),
    },
    {
        name: 'en-rel-combined-in',
        regex: new RegExp(`(?<![A-Za-z])in\\s+(${EN_REL_NUM})\\s*(hours?|hrs?|hr)\\s*(?:and\\s+)?(${EN_REL_NUM})\\s*(minutes?|mins?|min)(?:\\s+(?:from now|later))?(?![A-Za-z])`, 'i'),
        build: (m, now) => {
            const h = enToInt(m[1]);
            const min = enToInt(m[3]);
            if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || min < 0) return null;
            const total = h * 60 + min;
            if (total <= 0) return null;
            return relativeTimeResult(now, total * 60 * 1000);
        },
    },
    {
        name: 'en-rel-combined-after',
        regex: new RegExp(`(?<![A-Za-z])(${EN_REL_NUM})\\s*(hours?|hrs?|hr)\\s*(?:and\\s+)?(${EN_REL_NUM})\\s*(minutes?|mins?|min)\\s+(?:from now|later)(?![A-Za-z])`, 'i'),
        build: (m, now) => {
            const h = enToInt(m[1]);
            const min = enToInt(m[3]);
            if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || min < 0) return null;
            const total = h * 60 + min;
            if (total <= 0) return null;
            return relativeTimeResult(now, total * 60 * 1000);
        },
    },
    {
        name: 'en-rel-in',
        regex: new RegExp(`(?<![A-Za-z])in\\s+(${EN_REL_NUM})(?:\\s+of)?\\s+(minutes?|mins?|min|hours?|hrs?|hr|seconds?|secs?|sec)(?:\\s+(?:from now|later))?(?![A-Za-z])`, 'i'),
        build: (m, now) => {
            const n = enToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return relativeTimeResult(now, n * enUnitMs(m[2]));
        },
    },
    {
        name: 'en-rel-after',
        regex: new RegExp(`(?<![A-Za-z])(${EN_REL_NUM})\\s+(minutes?|mins?|min|hours?|hrs?|hr|seconds?|secs?|sec)\\s+(?:from now|later)(?![A-Za-z])`, 'i'),
        build: (m, now) => {
            const n = enToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return relativeTimeResult(now, n * enUnitMs(m[2]));
        },
    },

    // ===== 中文相对 now =====
    {
        name: 'cn-n-half-hours',
        regex: new RegExp(`(${NUM_TOKEN})\\s*个?\\s*半\\s*(?:个)?\\s*(?:小时|钟头)\\s*(?:之后|以后|后|内)`),
        build: (m, now) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return relativeTimeResult(now, (n * 60 + 30) * 60 * 1000);
        },
    },
    {
        name: 'cn-half-hour',
        regex: /半(?:个)?\s*小时\s*(?:之后|以后|后|内)/,
        build: (_m, now) => relativeTimeResult(now, 30 * 60 * 1000),
    },
    {
        name: 'cn-quarter-hour',
        regex: /一刻钟\s*(?:之后|以后|后|内)/,
        build: (_m, now) => relativeTimeResult(now, 15 * 60 * 1000),
    },
    {
        name: 'cn-n-hours-minutes',
        regex: new RegExp(`(${NUM_TOKEN})\\s*个?\\s*(?:小时|钟头)\\s*(${NUM_TOKEN})\\s*分(?:钟)?\\s*(?:之后|以后|后|内)`),
        build: (m, now) => {
            const h = cnToInt(m[1]);
            const min = cnToInt(m[2]);
            if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || min < 0 || min > 59) return null;
            const total = h * 60 + min;
            if (total <= 0) return null;
            return relativeTimeResult(now, total * 60 * 1000);
        },
    },
    {
        name: 'cn-n-hours',
        regex: new RegExp(`(${NUM_TOKEN})\\s*个?\\s*(?:小时|钟头)\\s*(?:之后|以后|后|内)`),
        build: (m, now) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return relativeTimeResult(now, n * 60 * 60 * 1000);
        },
    },
    {
        name: 'cn-n-minutes',
        regex: new RegExp(`(${NUM_TOKEN})\\s*个?\\s*(?:分钟|分)\\s*(?:之后|以后|后|内)`),
        build: (m, now) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return relativeTimeResult(now, n * 60 * 1000);
        },
    },
    {
        name: 'cn-n-seconds',
        regex: new RegExp(`(${NUM_TOKEN})\\s*个?\\s*秒(?:钟)?\\s*(?:之后|以后|后|内)`),
        build: (m, now) => {
            const n = cnToInt(m[1]);
            if (!Number.isFinite(n) || n <= 0) return null;
            return relativeTimeResult(now, n * 1000);
        },
    },
];

function enUnitMs(unit) {
    const u = unit.toLowerCase();
    if (u.startsWith('h')) return 60 * 60 * 1000;
    if (u.startsWith('s')) return 1000;
    return 60 * 1000;
}

function relativeTimeResult(now, ms) {
    if (!Number.isFinite(ms) || ms <= 0) return null;
    const d = new Date(now.getTime() + ms);
    if (isNaN(d.getTime())) return null;
    return {
        time: formatHHMM({ h: d.getHours(), m: d.getMinutes() }),
        date: toISO(d),
    };
}

function formatHHMM({ h, m }) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function validTimeResult(result) {
    if (!result) return null;
    if (typeof result.h === 'number' && typeof result.m === 'number') {
        const { h, m } = result;
        if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
        return { time: formatHHMM(result), date: null };
    }
    if (typeof result.time === 'string') {
        return { time: result.time, date: result.date || null };
    }
    return null;
}

// 解析时间表达式。
// exclude: [start, end) —— 与该区间重叠的命中一律跳过（用来避免日期片段
// 被时间模式二次吃掉），保证返回的 span 一定落在 exclude 之外。
export function parseTimeExpression(text, today = new Date(), exclude = null) {
    if (typeof text !== 'string' || !text) {
        return { matched: false, time: null, date: null, pattern: null, span: null, remaining: text || '' };
    }
    const norm = normalizeText(text);
    for (const pat of TIME_PATTERNS) {
        for (const m of execAll(pat.regex, norm)) {
            if (exclude && m.index < exclude[1] && exclude[0] < m.index + m[0].length) continue;
            let result;
            try {
                // 第二参固定是 now（rel-* 用），第三参给绝对时间模式提供上下文
                result = pat.build(m, today, { text: norm, start: m.index });
            } catch {
                continue;
            }
            const valid = validTimeResult(result);
            if (!valid) continue;
            const span = [m.index, m.index + m[0].length];
            return {
                matched: true,
                time: valid.time,
                date: valid.date,
                pattern: pat.name,
                span,
                remaining: spliceRemaining(text, m.index, m.index + m[0].length),
            };
        }
    }
    return { matched: false, time: null, date: null, pattern: null, span: null, remaining: text };
}

export function parseDateExpression(text, today = new Date()) {
    if (typeof text !== 'string' || !text) {
        return { matched: false, date: null, time: null, dateSpan: null, timeSpan: null, remaining: text || '' };
    }
    const norm = normalizeText(text);
    // 1) 日期：在原串上定位，span 直接可用
    let dateResult = { matched: false, date: null, dateSpan: null };
    outer: for (const pat of PATTERNS) {
        const base = startOfDay(today);
        for (const m of execAll(pat.regex, norm)) {
            let result;
            try {
                result = pat.build(base, m);
            } catch {
                continue;
            }
            if (!(result instanceof Date) || isNaN(result.getTime())) continue;
            dateResult = {
                matched: true,
                date: toISO(result),
                pattern: pat.name,
                dateSpan: [m.index, m.index + m[0].length],
            };
            break outer;
        }
    }
    // 「明天之前 / 月底以前」把边界词一起纳入日期片段（time 重叠时下面会再裁）
    if (dateResult.dateSpan) {
        const tail = norm.slice(dateResult.dateSpan[1]).match(/^\s*(?:之前|以前)/);
        if (tail) dateResult.dateSpan = [dateResult.dateSpan[0], dateResult.dateSpan[1] + tail[0].length];
    }
    // 2) 时间：同样在原串上匹配（不传 exclude，允许「今晚8点」这种时间片段
    //    包含日期词的情况；重叠部分在下面统一裁剪）。
    const timeResult = parseTimeExpression(text, today, null);
    let dateSpan = dateResult.dateSpan;
    if (dateSpan && timeResult.span) {
        const [ds, de] = dateSpan;
        const [ts, te] = timeResult.span;
        if (ts < de && ds < te) {
            if (ts <= ds && te >= de) dateSpan = null;
            else if (ts > ds) dateSpan = [ds, ts];
            else dateSpan = [te, de];
            if (dateSpan && dateSpan[1] <= dateSpan[0]) dateSpan = null;
        }
    }
    // rel-* 时间模式可以反推出 date（可能跨日），但只在 dateResult 没拿到日期时生效，
    // 否则「3天后 5分钟后」会被误改成今天。
    const finalDate = dateResult.date || timeResult.date;
    const ranges = [];
    if (dateSpan) ranges.push(dateSpan);
    if (timeResult.span) ranges.push(timeResult.span);
    return {
        matched: dateResult.matched || timeResult.matched,
        date: finalDate,
        pattern: dateResult.pattern,
        dateSpan,
        time: timeResult.matched ? timeResult.time : null,
        timePattern: timeResult.matched ? timeResult.pattern : null,
        timeSpan: timeResult.span,
        remaining: ranges.length ? stripSpans(text, ranges) : text,
    };
}
