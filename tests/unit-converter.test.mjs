import assert from 'node:assert/strict'
import {groups, convert, parseNumber} from '../legacy-tools/unit-converter/units.js'

for (const [group,units] of Object.entries(groups)) {
  assert.equal(new Set(units.map(u=>u[1])).size,units.length)
  for (const from of units) for (const to of units) {
    const result = convert(group,42,from,to)
    assert.ok(Math.abs(convert(group,result,to,from)-42)<1e-9,group+from[1]+to[1])
  }
}
for (const [group,n,a,b,want] of [
  ['面积',3,'亩','m²',2000], ['时间',1,'d','min',1440],
  ['温度',32,'°F','°C',0], ['温度',0,'K','°F',-459.67],
  ['长度',1,'in','cm',2.54], ['油耗',8,'L/100km','km/L',12.5],
  ['重量',1,'斤','g',500], ['网速',100,'Mbps','MB/s',12.5],
  ['存储',1,'MiB','B',1048576], ['体积',1,'gal US','L',3.785411784]
]) {
  const unit = symbol=>groups[group].find(u=>u[1]===symbol)
  assert.ok(Math.abs(convert(group,n,unit(a),unit(b))-want)<1e-10)
}
assert.equal(parseNumber('−１,２３４.５'),-1234.5)
assert.equal(parseNumber('1.2e-3'),.0012)
for (const raw of ['','12,34','0x1a','1.2.3','--2']) assert.ok(Number.isNaN(parseNumber(raw)))
