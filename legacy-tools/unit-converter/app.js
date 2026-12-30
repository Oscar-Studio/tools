import { groups, convert, parseNumber } from './units.js'

const $ = selector => document.querySelector(selector)
const inputs = [...document.querySelectorAll('.number input')]
const buttons = [...document.querySelectorAll('.unit')]
const paths = {
  长度:'M2 16 16 2l6 6L8 22z M6 12l3 3m1-7 2 2m2-6 3 3',
  货币:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 7l4 5 4-5m-8 5h8m-8 3h8m-4-3v6',
  时间:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  面积:'M3 3h18v18H3zM7 17 17 7m-6 0h6v6',
  重量:'M6 8h12l4 13H2zM15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  温度:'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 10v8m6-12h3m-3 4h2',
  体积:'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10',
  速度:'M3 19a10 10 0 1 1 18 0zM12 15l5-6M6 12h1m5-5v1',
  存储:'M3 6a9 4 0 1 0 18 0 9 4 0 1 0-18 0v12a9 4 0 0 0 18 0V6M3 12a9 4 0 0 0 18 0',
  角度:'M21 20H3L17 3M10 12q5 3 5 8',
  压强:'M12 2v13m-5-5 5 5 5-5M3 19h18',
  能量:'M13 2 3 14h8l-1 8 11-13h-9z',
  功率:'M12 2v10M6 5a9 9 0 1 0 12 0',
  频率:'M2 12q5-18 10 0t10 0',
  力:'M3 19 19 3M8 3h11v11M3 8l5 5m3 3 5 5',
  油耗:'M3 21V4h11v17M2 21h13M3 11h11m0 3h2q2 0 2 2v1a2 2 0 0 0 4 0V9l-4-5',
  网速:'M7 20V3L2 8m5-5 5 5m5-4v17l5-5m-5 5-5-5',
  密度:'M3 3h18v18H3zM7 8h.5m4 0h.5m4 0h.5M7 12h.5m4 0h.5m4 0h.5M7 16h.5m4 0h.5m4 0h.5'
}
const notes = {
  时间:'月、季度和年按公历平均年 365.2425 天折算，具体日期间隔会有所不同。',
  体积:'美制与英制容量不同。美制杯和量匙按美制液量单位折算。',
  存储:'1 B = 8 bit，1 KB = 1000 B，1 KiB = 1024 B。',
  能量:'卡路里采用热化学卡，1 kcal = 4184 J。',
  网速:'小写 b 表示比特，大写 B 表示字节。实际下载速度还受网络环境影响。'
}
const currencyNames = new Intl.DisplayNames('zh-CN',{type:'currency'})
const popular = 'CNY USD EUR JPY HKD GBP AUD CAD SGD KRW TWD MOP THB CHF NZD MYR RUB INR'.split(' ')
const cacheKey = 'oscar-unit-usd'
let rates, loading = false
function applyRates(data) {
  if (data?.base_code !== 'USD' || data.rates?.USD !== 1 || !(data.rates.CNY > 0)
    || !Number.isFinite(new Date(data.time_last_update_unix*1000).getTime())) return false
  const codes = [...new Set([...popular,...Object.keys(data.rates).sort()])]
  if (popular.some(code=>!Number.isFinite(data.rates[code]) || data.rates[code]<=0)) return false
  for (const [, symbol] of groups.货币) if (!codes.includes(symbol)) codes.push(symbol)
  groups.货币 = codes.filter(code=>/^[A-Z]{3}$/.test(code))
    .map(code=>[currencyNames.of(code),code,data.rates[code]>0 ? 1/data.rates[code] : NaN])
  rates = data
  return true
}
try { applyRates(JSON.parse(localStorage.getItem(cacheKey))) } catch {}
if (!rates) groups.货币 = popular.map(code=>[currencyNames.of(code),code,NaN])

async function refresh() {
  if (loading) return
  loading = true
  $('#rates button').disabled = true
  $('#rates span').textContent = '正在更新参考汇率…'
  try {
    try {
      const response = await fetch('https://open.er-api.com/v6/latest/USD',{signal:AbortSignal.timeout(4000)})
      if (!response.ok || !applyRates(await response.json())) throw Error()
    } catch {
      const fallback = await fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',{signal:AbortSignal.timeout(6000)})
      const {date,usd} = await fallback.json()
      const codes = Intl.supportedValuesOf?.('currency') || popular
      const values = Object.fromEntries(codes.filter(c=>usd[c.toLowerCase()]>0).map(c=>[c,usd[c.toLowerCase()]]))
      const updated = Date.parse(date)/1000
      if (!applyRates({base_code:'USD',rates:values,backup:true,time_last_update_unix:updated,time_next_update_unix:updated+86400})) throw Error()
    }
    try { localStorage.setItem(cacheKey,JSON.stringify(rates)) } catch {}
    showDate('参考汇率')
    if (group === '货币') render()
    if ($('dialog').open) search()
  } catch {
    if (rates) showDate('更新失败，使用缓存')
    else $('#rates span').textContent = '无法获取汇率，请检查网络后重试'
  } finally {
    loading = false
    if (!rates && group==='货币') render()
    $('#rates button').disabled = false
  }
}
function showDate(prefix) {
  const link = $('#rates a')
  link.textContent = rates.backup ? 'Currency API' : 'ExchangeRate-API'
  link.href = rates.backup ? 'https://github.com/fawazahmed0/exchange-api' : 'https://www.exchangerate-api.com'
  $('#rates span').textContent = prefix+' · '+new Date(rates.time_last_update_unix*1000).toLocaleDateString('zh-CN',{timeZone:'UTC'})
}

let group, pair, source, picker, toastTimer
const history = new Map()
const units = () => groups[group]
let precision = 8
const format = n => Number.isFinite(n) ? String(Number(n.toPrecision(precision))) : ''
function activate(name) {
  if (group === name) return
  if (group) history.set(group,{pair,source,value:inputs[source].value})
  group = name
  const saved = history.get(group)
  pair = saved?.pair || units().slice(0,2).map(u=>u[1])
  source = saved?.source ?? 0
  inputs[source].value = saved?.value ?? '1'
  for (const button of $('nav').children) button.setAttribute('aria-pressed',button.textContent===group)
  $('#note').textContent = notes[group] || ''
  $('#rates').hidden = group !== '货币'
  if (group === '货币' && !loading) {
    if (!rates || Date.now() >= rates.time_next_update_unix*1000) refresh()
    else showDate('缓存汇率')
  }
  render()
}

function resize() {
  for (const input of inputs) input.style.setProperty('--size',input.clientWidth/(Math.max(input.value.length,1)*.62)+'px')
}
function render() {
  const selected = pair.map(symbol=>units().find(u=>u[1]===symbol))
  const from = selected[source], to = selected[1-source]
  buttons.forEach((button,i)=>{
    const [name,symbol] = selected[i]
    button.innerHTML = name+' <span>'+symbol+'</span>'
    inputs[i].setAttribute('aria-label',name+'数值')
  })
  const raw = inputs[source].value
  const n = parseNumber(raw)
  const calc = (value,target) => convert(group,value,from,target)
  let error = ''
  if (group==='货币' && !rates) error = loading ? '等待汇率数据' : '汇率不可用'
  else if (!Number.isFinite(from[2]+to[2])) error = '当前来源暂无此币种汇率'
  else if (!Number.isFinite(n)) error = raw.trim() ? '请输入有效数字' : '在任一侧输入数值'
  else if (group==='温度' && n < [-273.15,-459.67,0,0][units().indexOf(from)]) error = '温度不能低于绝对零度'
  else if (group==='油耗' && n<=0) error = '油耗必须大于零'
  else if (!Number.isFinite(calc(n,to))) error = '数值过大'
  inputs[1-source].value = error ? '' : format(calc(n,to))
  resize()
  const ref = group==='温度' ? from[3] || 0 : 1
  $('#ratio').textContent = error || ref+' '+from[1]+' ≈ '+format(calc(ref,to))+' '+to[1]
  $('#others').replaceChildren()
  for (const unit of units()) {
    const [name,symbol] = unit
    if (pair.includes(symbol) || !Number.isFinite(unit[2])) continue
    const button = document.createElement('button')
    const result = error ? '' : format(calc(n,unit))
    button.innerHTML = '<small>'+name+'<span>'+symbol+'</span></small><b>'+(result || '—')+'</b>'
    button.onclick = ()=> { pair[1-source] = symbol; render() }
    $('#others').append(button)
  }
}
function select(name,symbol) {
  activate(name)
  const side = picker ?? source
  if (pair[1-side]===symbol) pair.reverse()
  else pair[side] = symbol
  $('dialog').close()
  render()
}
function search() {
  const normalize = s => s.normalize('NFKC').toLowerCase().replaceAll('μ','u')
  const q = normalize($('#query').value.trim())
  $('#list').replaceChildren()
  for (const [name,items] of Object.entries(groups)) {
    if (picker!=null && name!==group) continue
    for (const [label,symbol] of items) {
      if (rates && name==='货币' && !rates.rates[symbol]) continue
      if (!normalize(name+label+symbol).includes(q)) continue
      const button = document.createElement('button')
      button.innerHTML = label+' <b>'+symbol+'</b><small>'+name+'</small>'
      button.onclick = ()=>select(name,symbol)
      $('#list').append(button)
    }
  }
  if (!$('#list').childElementCount) $('#list').textContent = '没有匹配单位，试试其他名称或符号'
  $('#list').scrollTop = 0
}
function openPicker(side) {
  picker = side
  $('#query').value = ''
  search()
  $('dialog').showModal()
  $('#query').focus()
}
$('#query').oninput = search
$('form').onsubmit = e=>{e.preventDefault(); $('#list button')?.click()}
$('form button').onclick = ()=>$('dialog').close()
$('dialog').onclick = e=>{ if (e.target===$('dialog')) $('dialog').close() }
$('#find').onclick = ()=>openPicker(null)
document.addEventListener('keydown',e=>{
  if (e.key==='/' && e.target.tagName!=='INPUT' && !$('dialog').open) {
    e.preventDefault()
    openPicker(null)
  }
})
inputs.forEach((input,i)=>{
  input.oninput = ()=>{source=i; render()}
  input.onfocus = ()=>input.select()
  buttons[i].onclick = ()=>openPicker(i)
  const copy = input.nextElementSibling
  copy.innerHTML = '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M4 16H3V5q0-2 2-2h11v1"/></svg>'
  copy.onclick = async ()=>{
    let message = '暂无数值'
    if (Number.isFinite(parseNumber(input.value))) {
      try { await navigator.clipboard.writeText(input.value); message = '已复制数值' }
      catch { input.select(); message = '已选中，请手动复制' }
    }
    $('#toast').textContent = message
    clearTimeout(toastTimer)
    toastTimer = setTimeout(()=>$('#toast').textContent='',1600)
  }
})
$('#swap').onclick = ()=>{
  pair.reverse()
  inputs[1-source].value = inputs[source].value
  source = 1-source
  render()
}
$('#precision').onchange = e=>{ precision=Number(e.target.value); render() }
$('#sign').onmousedown = e=>e.preventDefault()
$('#sign').onclick = ()=>{
  const active = inputs.indexOf(document.activeElement)
  if (active>=0) source = active
  const input = inputs[source]
  const value = input.value.trim().normalize('NFKC')
  input.value = /^[-−]/.test(value) ? value.slice(1) : '-'+value.replace(/^\+/,'')
  render()
  input.focus()
  input.setSelectionRange(input.value.length,input.value.length)
}
$('#clear').onclick = ()=>{ inputs[source].value=''; render(); inputs[source].focus() }
$('#theme').onclick = ()=>{
  const root = document.documentElement
  root.dataset.theme = root.dataset.theme==='dark'?'light':'dark'
  try { localStorage.setItem('oscar-theme',root.dataset.theme) } catch {}
}
$('#rates button').onclick = refresh
window.onresize = resize
for (const name of Object.keys(groups)) {
  const button = document.createElement('button')
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>'+name
  button.onclick = ()=>activate(name)
  $('nav').append(button)
}
activate('长度')
