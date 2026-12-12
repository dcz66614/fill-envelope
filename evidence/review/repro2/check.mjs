import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {readFileSync,readdirSync,writeFileSync,unlinkSync} from 'node:fs'
import A from '../../../fixtures/presets/FE-A.json'
import C from '../../../fixtures/presets/FE-C.json'
import pinned from '../../../fixtures/generated/scenarios-100.json'
import {analyzeEnvelope as run} from '../../../src/core'
import {validateRequest} from '../../../src/core/validate'
import {criticalLevelsFor,positionGridFor} from '../../../src/core/critical-levels'
import {processOpen,processSegment} from '../../../src/core/transitions'
import {summarizeTerminal} from '../../../src/core/envelope'
import {parsePrice,parsePrice2,formatPrice,formatPrice2} from '../../../src/core/price'
import {priceAxis} from '../../../src/ui/price-axis'
import {parseImport,serializeExport} from '../../../src/io/json'

function check(q) {
  const r=run(q), p=validateRequest(q).parsed
  assert.equal(r.analysisStatus,'COMPLETE')
  const g=positionGridFor(criticalLevelsFor(p)), scale=p.bar.priceScale
  for(const [w,pnl,stride] of [[r.worstWitness,r.envelope.terminalGrossPnlMin,1],
    [r.bestWitness,r.envelope.terminalGrossPnlMax,1],
    ...Object.values(r.canonicalPaths).map(w=>[w,w.terminalPnl,2])]){
    const steps=w.levelPath.map(x=>g.prices2.indexOf(parsePrice2(x,scale)))
    assert.equal(steps[0],g.openIndex)
    const stamp=(events,step)=>events.map(e=>({...e,step}))
    const start=processOpen(p,g).find(t=>JSON.stringify(stamp(t.events,0))===JSON.stringify(w.events.filter(e=>e.step===0)))
    let state=start.state, events=stamp(start.events,0)
    for(let i=1;i<steps.length;i++){
      assert(steps[i]>=0)
      assert.equal(Math.abs(steps[i]-steps[i-1]),stride)
      const t=processSegment(p,g,state,steps[i])
      if(steps[i]%2) assert.deepEqual(t.events,[])
      events.push(...stamp(t.events,i))
      state=t.state
    }
    assert.deepEqual(events,w.events)
    for(const e of events) assert.equal(w.levelPath[e.step],e.price)
    assert(state.visitedHigh && state.visitedLow && state.levelIndex===g.closeIndex)
    const s=summarizeTerminal(p,state).signature
    assert.equal(s.pnl,pnl)
    assert(r.terminals.some(t=>JSON.stringify(s)===JSON.stringify(t)))
    if(w.signature) assert.deepEqual(w.signature,s)
  }
  for(const {from,to} of r.eventGraph.edges){
    const a=r.eventGraph.nodes[from],b=r.eventGraph.nodes[to]
    if(g.prices2.indexOf(parsePrice2(b.levelPrice,scale))%2)
      for(const k of ['entryStatus','positionStatus','stopStatus','tpStatus','visitedHigh','visitedLow']) assert.equal(a[k],b[k])
  }
  return r
}
for(const {request:q} of pinned) assert.equal(serializeExport(q,check(q)),serializeExport(q,run(q)))
for(const f of readdirSync('fixtures/presets')) check(JSON.parse(readFileSync('fixtures/presets/'+f)))
const mixed=structuredClone(C)
mixed.scenario.position=A.scenario.position
assert.equal(run(mixed).analysisStatus,'INVALID_INPUT')
assert.throws(()=>parseImport(JSON.stringify(mixed)),/scenario.position/)
for(const k of ['', 'bar','assumptions','scenario']){
  const q=structuredClone(C)
  ;(k?q[k]:q).extra=true
  console.log(k||'root',run(q).analysisStatus)
}
const a=check(A),p2=a.canonicalPaths.openLowHighClose
console.log('A',a.worstWitness.priceSequence,a.worstWitness.levelPath.length-1,p2.priceSequence,2*(p2.levelPath.length-1),p2.signature)
const make=(o,h,l,c,x,s,t,type='STOP',side='BUY')=>{
  const q=structuredClone(C)
  Object.assign(q.bar,{open:String(o),high:String(h),low:String(l),close:String(c)})
  Object.assign(q.scenario.entry,{triggerPrice:String(x),type,side})
  q.scenario.bracket={stopPrice:String(s),...(t==null?{}:{takeProfitPrice:String(t)})}
  return q
}
const cases=[
  make(100,102,100,101,102,100,null),
  make(100,105,95,100,102,102,null),
  make(100,100,100,100,100,100,100),
  make(100,101,99,99,99,99,101,'LIMIT'),
  make(100,101,99,100,98,98,102,'LIMIT'),
  make(100,101,99,100,100,100,101),
  make(100,102,99,101,101,101,102),
  make(100,101,98,99,99,99,98,'STOP','SELL')
]
cases[1].bar.priceScale=10
for(const q of cases) {
  const r=check(q)
  console.log(r.envelope,r.worstWitness.priceSequence,r.canonicalPaths.openHighLowClose.events.map(e=>e.step))
}
const scale=10**15, base=10n**95n+123456789012345n
for(const u of [base,-base,1n,0n]){
  assert.equal(parsePrice(formatPrice(u,scale),scale),u)
  assert.equal(parsePrice2(formatPrice2(u,scale),scale),u)
}
const big=make(0,2,0,0,1,1,2)
big.bar.priceScale=scale
big.scenario.entry.quantity=String(10n**24n)
for(const obj of [big.bar,big.scenario.entry,big.scenario.bracket])
  for(const k of ['open','high','low','close','triggerPrice','stopPrice','takeProfitPrice'])
    if(k in obj)obj[k]=formatPrice(base+BigInt(obj[k]),scale)
const b=check(big)
assert.deepEqual(Object.values(b.envelope),['0','1000000000'])
const units=b.worstWitness.levelPath.map(x=>parsePrice2(x,scale))
console.log('axis',units.map(priceAxis(units,0,100)))
cases.push(big)

let seed=470013
const rnd=n=>Math.floor((seed=(Math.imul(seed,1664525)+1013904223)>>>0)*n/2**32)
for(let i=0;i<210;i++){
  const scale=[1,10,100][i%3], lo=100*scale, hi=lo+rnd(10)
  const inside=()=>lo+rnd(hi-lo+1),o=inside(),c=inside()
  const price=x=>String(x/scale)
  const pick=()=>[o,hi,lo,c,lo-1,hi+1,inside(),inside()][rnd(8)]
  const x=pick(),s=i%4===0?x:pick(),t=i%5===0?s:pick()
  const q=make(...[o,hi,lo,c,x,s,t].map(price),rnd(2)?'LIMIT':'STOP',rnd(2)?'BUY':'SELL')
  q.bar.priceScale=scale
  if(i%7===0){
    const position={...A.scenario.position,side:rnd(2)?'LONG':'SHORT',entryPrice:price(x)}
    q.scenario={kind:'ACTIVE_POSITION',position,bracket:q.scenario.bracket}
  }else if(i%11===0){
    q.scenario.entry.type='MARKET'
    delete q.scenario.entry.triggerPrice
  }
  if(i%9===0)delete q.scenario.bracket.stopPrice
  if(i%13===0)delete q.scenario.bracket.takeProfitPrice
  cases.push(q)
}
const file=tmpdir()+'/r2-'+process.pid+'.json'
writeFileSync(file,JSON.stringify(cases.map((request,id)=>({request,id}))),{flag:'wx'})
let oracle
try {
  oracle=JSON.parse(execFileSync('python3',['-I','oracle/tick_grid_oracle.py','--batch',file],
    {stdio:['ignore','pipe','pipe'],encoding:'utf8'})).map(x=>x.result)
} finally { unlinkSync(file) }
const sorted=ts=>ts.map(t=>JSON.stringify(t,Object.keys(t).sort())).sort()
for(const [i,q] of cases.entries()){
  try{
    const r=check(q),v=oracle[i]
    assert.deepEqual(sorted(r.terminals),sorted(v.terminals))
    assert.deepEqual(Object.values(r.envelope),[v.envelope.min,v.envelope.max])
    assert.deepEqual(r.fillRanges,v.fillRanges)
  }catch(e){ console.error(i,JSON.stringify(q)); throw e }
}
console.log('matched',cases.length)

// Replay P2 on the same doubled grid as the selected FE-A witness.
const parsed=validateRequest(A).parsed
const grid=positionGridFor(criticalLevelsFor(parsed))
let state=processOpen(parsed,grid)[0].state, moves=0
for(const target of [grid.lowIndex,grid.highIndex,grid.closeIndex]){
  while(state.levelIndex!==target){
    state=processSegment(parsed,grid,state,state.levelIndex+Math.sign(target-state.levelIndex)).state
    moves++
  }
}
assert(state.visitedLow && state.visitedHigh && state.levelIndex===grid.closeIndex)
assert.deepEqual(summarizeTerminal(parsed,state).signature,p2.signature)
assert.equal(moves,18)
const feC=check(C)
console.log('C',feC.worstWitness.priceSequence,feC.bestWitness.priceSequence)
