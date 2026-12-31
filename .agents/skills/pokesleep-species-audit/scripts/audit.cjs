const root=require('node:path').resolve(process.argv[2]||'.')+'/src/'
const m=require(root+'data/pokemon-master.json').pokemon
const edges=require(root+'data/pokemon-evolutions.json').evolutions
const {suggestSpeciesForms}=require(root+'ocr/suggestSpecies.ts')
const {RIBBON_BONUSES:B,matchInventory,prioritizeInventoryMatches}=require(root+'ocr/inventory.ts')
const by=new Map(m.map(x=>[x.id,x])),children=new Map(),parents=new Set()
for(const {from,to} of edges){
 if(!by.has(from)||!by.has(to))throw Error('Unknown evolution')
 children.set(from,[...(children.get(from)||[]),to]);parents.add(to)
}
function leaves(i,path=[]){
 if(path.includes(i))throw Error('cycle')
 return children.has(i)?children.get(i).flatMap(j=>leaves(j,[...path,i])):[i]
}
const species=i=>by.get(i).species
const meta=m.map(e=>({id:e.id,species:e.species,form:e.form,base:e.baseInventory,stage:children.has(e.id)?parents.has(e.id)?'middle':'first':parents.has(e.id)?'final':'single',ends:leaves(e.id)}))
const rows=[],skip=[]
for(const e of m){
 const slots=e.ingredientSlots
 if(slots.length!==3||slots.some(x=>x.customizable||!x.candidates.length)){skip.push(e.id);continue}
 let checks=0
 const [a,b,c]=slots.map(x=>x.candidates)
 for(const i of a)for(const j of b)for(const k of c){
 const ingredients=[i,j,k], input={displayName:'',type:e.type,specialty:e.specialty,mainSkill:e.mainSkill,ingredients}
 const ranked=suggestSpeciesForms(input)
 const tied=ranked.filter(x=>x.score===ranked[0].score&&x.conflicts.length===ranked[0].conflicts.length)
 if(!tied.some(x=>x.entry.id===e.id))throw Error('Check skill normalization or catalog '+e.id)
 function top(r){return r.filter(x=>x.inventoryRank===r[0].inventoryRank).map(x=>x.entry.id)}
 function test(bonus,known){
 const inventory={level:25,subskills:['最大所持数アップS','最大所持数アップM'],ribbonBonus:known?bonus:null,observedInventory:e.baseInventory==null?null:e.baseInventory+bonus+18}
 const r=prioritizeInventoryMatches(tied,x=>matchInventory(x.entry.baseInventory,inventory),(x,inventoryRank)=>({...x,inventoryRank}))
 const t=top(r)
 if(!t.includes(e.id))throw Error('Incorrect exclusion '+e.id)
 if(i===a[0]&&j===b[0]&&k===c[0]&&bonus===0){
 checks++
 const full=suggestSpeciesForms({...input,inventory})
 if(String(top(full.slice(0,tied.length)))!==String(t))throw Error('ranking differs')
 }
 return t
 }
 rows.push({id:e.id,food:ingredients.map(x=>x.name+'×'+x.count).join(' / '),before:top(tied),unknown:B.map(b=>test(b,false)),known:test(0,true)})
 }
 if(checks!==2)throw Error(`Expected two ranking checks for ${e.id}, got ${checks}`)
}
const count=t=>new Set(t.map(species)).size===1
const totals=[rows.length,rows.filter(r=>count(r.before)).length,...B.map((_,i)=>rows.filter(r=>count(r.unknown[i])).length),rows.filter(r=>count(r.known)).length]
process.stderr.write('total, before, unknown by bonus, known: '+totals.join(', ')+'\n')
process.stdout.write(JSON.stringify({meta,skip,B,rows}))
