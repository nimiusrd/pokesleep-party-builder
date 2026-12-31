const d=JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'))
process.stdout.write(`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>最大所持数と種族の識別</title>
<style>body{margin:3vw auto;width:94%;max-width:1140px;color:#19354a;background:#f4f8fa;font:16px/1.65 system-ui}h1{font-size:1.6em}small{color:#406378}select,input{font:inherit;max-width:100%;padding:9px;border:1px solid #aec7d0;border-radius:7px;margin:4px}table{width:100%;background:white;border-collapse:collapse;font-size:.91em}td,th{padding:11px;text-align:left;border-bottom:1px solid #d7e4e8}th{background:#155d63;color:white;position:sticky;top:0}td:first-child{font-weight:600}div{overflow:auto;max-height:55vh}h2{color:#07595a;font-size:1.15em}</style>
<small>POKÉSLEEP PARTY BUILDER　 /　表示名を使わない全構成検査</small>
<h1>最大所持数で種族をどこまで絞れるか</h1>
<p>メインスキル・タイプ・とくい・食材3枠の名前と個数が正しい場合の同点を集計。リボン不明時は、実際の加算値を選んでも判定側は全加算値を許容します。実際の出現率やOCR正解率とは異なります。</p>
<select id="cond" aria-label="所持数条件"><option>最大所持数なし</option>${d.B.map(b=>'<option>リボン不明・実際は＋'+b+'</option>').join('')}<option>リボン補正が既知</option></select>
<select id="phase" aria-label="段階"><option value="">全段階</option><option value="first">最初の段階のみ</option><option value="first single">最初＋無進化</option><option value="first middle">進化可能（途中含む）</option><option value="middle">中間進化</option><option value="final">最終進化</option><option value="final single">最終＋無進化</option></select>
<label><input type=checkbox id="filter">候補も同じ段階に限定</label>
<h2 id="stats"></h2>
<select id="view"><option>異なる種族の同点ペア</option><option>すがた別の同点ペア</option><option>全構成と最終到達先</option></select>
<input id="q" placeholder="種族名などで検索" aria-label="検索"><b id="n"></b>
<div><table><thead id="head"></thead><tbody id="body"></tbody></table></div>
<p>ペアは順不同で集約。基礎所持数は括弧内の数字。食材例は初期・Lv.30・Lv.60の順。リボン不明時はどちらか一方を正解とした場合に同点になるペアを掲載。最終到達先は各首位候補から進化可能な全終点です。</p><small id="note"></small>
<script>const d=${JSON.stringify(d).replaceAll('<','\\u003c')};
const el=id=>document.getElementById(id),m=Object.fromEntries(d.meta.map(x=>[x.id,x])),sp=i=>m[i].species,name=i=>sp(i)+(m[i].form?'（'+m[i].form+'）':''),unique=a=>[...new Set(a)]
el('cond').selectedIndex=1
el('note').textContent='可変枠等の対象外　'+d.skip.map(name).join('、')+'。進化段階は登録済みの辺に依存します。'+(d.meta.some(x=>x.species==='トゲチック'&&x.stage==='final')?'トゲチック→トゲキッスの登録なし。':'')
function draw(){
const phase=el('phase').value,allow=i=>!phase||phase.split(' ').includes(m[i].stage),z=el('cond').selectedIndex,v=el('view').selectedIndex
let a=0,f=0,total=0,rows=[],pairs=new Map()
for(const x of d.rows){
 if(!allow(x.id))continue
 const t=[x.before,...x.unknown,x.known][z].filter(i=>!el('filter').checked||allow(i))
 total++;a+=unique(t.map(sp)).length===1;f+=t.length===1
 if(v===2){rows.push([name(x.id),x.food,t.map(name).join('、'),unique(t.flatMap(i=>m[i].ends)).map(name).join('、')]);continue}
 for(const j of t){
 if(j===x.id||(!v&&sp(j)===sp(x.id)))continue
 const k=[x.id,j].sort().map(i=>v?name(i)+' ('+m[i].base+')':sp(i)).sort()
 const key=k.join(' / ')
 if(!pairs.has(key))pairs.set(key,[...k,new Set(),x.food])
 pairs.get(key)[2].add(x.food)
 }}
if(v!==2)rows=[...pairs.values()].map(([a,b,s,f])=>[a,b,s.size,f])
el('stats').textContent='種族が一意　'+a+' / '+total+'（'+(100*a/total).toFixed(1)+'%）　すがたまで一意　'+f+' / '+total
let b=rows.filter(r=>r.join(' ').includes(el('q').value.trim()))
el('n').textContent=b.length+' / '+rows.length+'件'
el('head').innerHTML='<tr><th>'+(v===2?['入力','食材','同率を含む首位','最終到達先']:['候補A','候補B','共通構成数','食材例']).join('</th><th>')+'</th></tr>'
el('body').replaceChildren();for(let r of b){let tr=el('body').insertRow();for(let x of r)tr.insertCell().textContent=x}document.querySelector('div').scrollTop=0}
document.oninput=draw;draw()</script></html>`)
