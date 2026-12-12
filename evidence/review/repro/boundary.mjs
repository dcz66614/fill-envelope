// Run from the repository root using the command in T013_REVIEW.md.
import { execFileSync } from 'node:child_process'
import C from '../../../fixtures/presets/FE-C.json'
import A from '../../../fixtures/presets/FE-A.json'
import { analyzeEnvelopeInternal as run } from '../../../src/core/envelope'
import { parseImport, serializeExport } from '../../../src/io/json'
import { parsePrice } from '../../../src/core/price'

function check(label,q,oracle=false) {
  const r=run(q)
  const out=[label,r.analysisStatus,r.modelOutcome,Object.values(r.envelope).join('/')]
  if(oracle) out.push('grid',execFileSync('python3',['-B','-c',
    'import json,sys; from oracle.tick_grid_oracle import analyze; print("/".join(analyze(json.loads(sys.argv[1]))["envelope"].values()))',JSON.stringify(q)],
    {stdio:["ignore","pipe","pipe"],encoding:'utf8'}).trim())
  console.log(...out)
  return r
}
for(const side of ['BUY','SELL']){
  const q=structuredClone(C)
  const x=side==='BUY'?102:98
  Object.assign(q.scenario.entry,{side,triggerPrice:String(x)})
  q.scenario.bracket.stopPrice=String(x)
  for(const [gap,scale] of [[2,1],[1,1],[1,10]]){
    q.scenario.bracket.takeProfitPrice=String(x+(side==='BUY'?gap:-gap))
    q.bar.priceScale=scale
    check([side,gap,scale].join('-'),q,true)
  }
  if(side==='BUY'){
    delete q.scenario.bracket.takeProfitPrice
    const w=run(q).canonicalPaths.openHighLowClose
    console.log('markers',w.levelPath.join(','),w.events.map(e=>w.levelPath.indexOf(e.price)))
  }
}
for(const bar of [{priceScale:10000000},{open:'100.00'},{id:1},{close:'94'},{close:'106'},{low:'100',high:'100'}])
  check(JSON.stringify(bar),{...C,bar:{...C.bar,...bar}})
const mixed={...C,scenario:{...C.scenario,position:A.scenario.position}}
check('mixed',parseImport(JSON.stringify(mixed)).request)
const a=run(A)
console.log('FE-A worst',a.worstWitness.levelPath.join(','),'P2',a.canonicalPaths.openLowHighClose.levelPath.join(','),a.canonicalPaths.openLowHighClose.terminalPnl)
const cap=run(C,2)
console.log(cap.analysisStatus,cap.searchStats,cap.envelope)
for(const s of ['1e3','+100',' 100','100.','.5','100.000','90071992547409937.12']) console.log(JSON.stringify(s),parsePrice(s,100))
const market=structuredClone(C)
market.scenario.entry.type='MARKET'
delete market.scenario.entry.triggerPrice
market.scenario.entry.quantity='1000000000000000000000000'
check('market',market)
check('outside',{...A,scenario:{...A.scenario,position:{...A.scenario.position,entryPrice:'200'}}})
console.log('stable',serializeExport(C,run(C))===serializeExport(C,run(C)))
import fixtures from '../../../fixtures/generated/scenarios-100.json'
import assert from 'node:assert/strict'
import { validateRequest } from '../../../src/core/validate'
import { criticalLevelsFor } from '../../../src/core/critical-levels'
import { processOpen,processSegment } from '../../../src/core/transitions'
import { summarizeTerminal } from '../../../src/core/envelope'
for(const {request:q} of fixtures){
  const r=run(q), p=validateRequest(q).parsed, l=criticalLevelsFor(p)
  assert.equal(serializeExport(q,r),serializeExport(q,run(q)))
  for(const [w,pnl] of [[r.worstWitness,r.envelope.terminalGrossPnlMin],[r.bestWitness,r.envelope.terminalGrossPnlMax]]){
    let {state,events}=processOpen(p,l).find(o=>JSON.stringify(o.events)===JSON.stringify(w.events.slice(0,o.events.length)))
    for(const price of w.levelPath.slice(1)){
      const i=l.prices.indexOf(parsePrice(price,p.bar.priceScale))
      assert.equal(Math.abs(i-state.levelIndex),1)
      const t=processSegment(p,l,state,i)
      state=t.state
      events=events.concat(t.events)
    }
    assert.deepEqual(events,w.events)
    assert(state.visitedHigh && state.visitedLow && state.levelIndex===l.closeIndex)
    const s=summarizeTerminal(p,state).signature
    assert.equal(s.pnl,pnl)
    assert(r.terminals.some(t=>JSON.stringify(t)===JSON.stringify(s)))
  }
}
console.log('replay and repeat',fixtures.length)
const tie=structuredClone(A)
tie.scenario.bracket={stopPrice:'100',takeProfitPrice:'100'}
console.log('tie',run(tie).ambiguityKinds,run(tie).terminals.map(t=>t.exitKind))
const forged=JSON.parse(serializeExport(C,run(C)))
forged.result.actualFillTruth='CONFIRMED'
assert.throws(()=>parseImport(JSON.stringify(forged)))
console.log('forged truth rejected')
