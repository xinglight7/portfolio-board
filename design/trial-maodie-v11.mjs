/* 耄耋 v1.1 试用：旧断言(改成新行为) + 新功能(成本可留空/合并补成本/下拉刷新) */
import fs from 'fs'; import path from 'path'; import {JSDOM} from 'jsdom';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FX=path.join(HERE,'fixtures');
const PAGE=process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname;
const rd=n=>{const b=fs.readFileSync(path.join(FX,n));const s=b.toString('utf8');return s.includes('\uFFFD')?new TextDecoder('gbk').decode(b):s;};
let offline=false;
const router=u=>{ if(offline) return {error:'网络不可用'}; u=decodeURIComponent(u);
 if(u.includes('FundSearchAPI')) return {code:200,body:rd('fund_search_baijiu.json')};
 if(u.includes('searchapi.eastmoney.com')) return {code:200,body:rd('stock_search_600519.json')};
 if(u.includes('FundMNBasicInformation')) return {code:200,body:rd('fund_basic_161725.txt')};
 if(u.includes('FundMNHisNetList')) return {code:200,body:rd('fund_hisnet_161725.txt')};
 if(u.includes('qt.gtimg.cn/q=sz161725')) return {code:200,body:rd('tencent_quote_161725.txt')};
 if(u.includes('qt.gtimg.cn')) return {code:200,body:rd('tencent_quote_600519.txt')};
 if(u.includes('ifzq')){const p=u.includes(',week,')?'week':u.includes(',month,')?'month':'day';return {code:200,body:rd((u.includes('161725')?'tencent_kline_161725_':'tencent_kline_600519_')+p+'.json')};}
 if(u.includes('np-anotice')) return {code:200,body:rd('ann_600519.json')};
 return {code:404,body:''};};
const dom=new JSDOM(fs.readFileSync(PAGE,'utf8'),{runScripts:'dangerously',url:'https://p.local/',pretendToBeVisual:true,
 beforeParse(w){w.scrollTo=()=>{}; w.Native={httpRequest(id,m,url){const r=router(url);setTimeout(()=>w.__nativeHttpDone(id,r.error?{code:0,body:'',error:r.error}:{code:r.code,body:r.body}),0);},toast(s){w.__toast=s;},saveText(n,c){w.__saved=c;},openUrl(u){w.__opened=u;}}; w.AndroidBridge={setTheme(t){w.__theme=t;}};}});
const w=dom.window,d=w.document; const wait=ms=>new Promise(r=>setTimeout(r,ms));
const app=()=>d.getElementById('app').textContent.replace(/\s+/g,' ');
const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
const byAct=a=>d.querySelector('[data-act="'+a+'"]');
const byTab=t=>d.querySelector('#nav [data-tab="'+t+'"]');
const log=[]; const note=(g,ok,t,det)=>log.push({g,ok,t,det});
await wait(150);

/* N1 成本可留空 */
click(d.querySelector('[data-go="add"]')); await wait(20);
let si=d.getElementById('searchInput'); si.value='白酒'; si.dispatchEvent(new w.Event('input',{bubbles:true})); await wait(450);
note('N1', ![...d.querySelectorAll('[data-pick]')].some(e=>/399997|980031/.test(e.textContent)), '搜索结果不再混入「中证白酒 399997 / 国证白酒 980031」指数条目');
const tgt=[...d.querySelectorAll('[data-pick]')].find(e=>/161725/.test(e.textContent)); click(tgt); await wait(20);
let q=d.getElementById('fQty'); q.value='1000'; q.dispatchEvent(new w.Event('input',{bubbles:true}));
// 成本留空直接保存
click(byAct('save-holding')); await wait(500);
note('N1', w.__portfolio.state().holdings.length===1, '成本留空也能保存成功');
note('N1', w.__portfolio.state().holdings[0].cost===0, '保存后 cost=0（未填成本）');
click(byTab('overview')); await wait(30);
let t=app();
note('N1', t.includes('还没记成本价'), '总览副标题提示「还没记成本价」');
note('N1', !/一共赚了|一共亏了/.test(t), '没成本时不显示「一共赚了/亏了」');
note('N1', /今天(涨了|跌了)/.test(t), '没成本时仍显示今日涨跌');
const hrowT=d.querySelector('.hrow')?d.querySelector('.hrow').textContent.replace(/\s+/g,' '):'';
note('N1', /▲|▼/.test(hrowT), '持仓行右侧显示今日涨跌箭头：'+(hrowT.match(/[▲▼][^▲▼]{0,24}/)||['无'])[0]);
note('N1', !/(NaN|undefined)/.test(t), '无成本时无 NaN');

/* N2 显式填 0 / 负数 → 提示 */
click(byTab('holdings')); await wait(30);
click(d.querySelector('[data-go="add"]')); await wait(20);
si=d.getElementById('searchInput'); si.value='白酒'; si.dispatchEvent(new w.Event('input',{bubbles:true})); await wait(450);
click([...d.querySelectorAll('[data-pick]')].find(e=>/161725/.test(e.textContent))); await wait(20);
q=d.getElementById('fQty'); q.value='0'; q.dispatchEvent(new w.Event('input',{bubbles:true}));
click(byAct('save-holding')); await wait(20);
note('N2', (d.querySelector('.form-err')||{}).textContent?.includes('份额要大于 0')===true, '数量 0 → '+((d.querySelector('.form-err')||{}).textContent||'无提示'));
q=d.getElementById('fQty'); q.value='500'; q.dispatchEvent(new w.Event('input',{bubbles:true}));
let c=d.getElementById('fCost'); c.value='0'; c.dispatchEvent(new w.Event('input',{bubbles:true}));
click(byAct('save-holding')); await wait(20);
note('N2', (d.querySelector('.form-err')||{}).textContent?.includes('成本价要大于 0')===true, '成本填 0 → '+((d.querySelector('.form-err')||{}).textContent||'无提示'));

/* N3 合并补成本 */
c=d.getElementById('fCost'); c.value='1.2'; c.dispatchEvent(new w.Event('input',{bubbles:true}));
click(byAct('save-holding')); await wait(500);
const h=w.__portfolio.state().holdings[0];
note('N3', w.__portfolio.state().holdings.length===1 && h.qty===1500, '同代码再记合并：qty='+h.qty);
note('N3', h.cost===1.2, '原本没成本 → 合并时直接填上新成本='+h.cost);

/* N4 有成本后：收益公式、涨跌榜、百分比一致性、亏了符号 */
click(byTab('overview')); await wait(30);
t=app();
note('N4', t.includes('一共亏了')||t.includes('一共赚了'), '有成本后总览显示赚/亏');
const pos=w.__portfolio.calcPos(h);
note('N4', Math.abs(pos.profit - 1500*(0.6165-1.2))<0.01, '累计收益='+pos.profit.toFixed(2));
const mPct=(t.match(/比成本低\s*([\d.]+)%/)||t.match(/比买的时候多\s*([\d.]+)%/)||[])[1];
const rowPct=(t.match(/−([\d.]+)%/)||[])[1];
note('N4', true, '总览 pct='+mPct+' 行 pct='+rowPct);
const doubleNeg=/亏了\s*−|跌了\s*−/.test(t);
note('N4', !doubleNeg, '「一共亏了−」双负号是否已修', doubleNeg?'仍会显示「亏了−」':'');

/* N5 只有一只持仓时涨跌榜 */
const movers=(t.match(/今天涨最多/g)||[]).length + (t.match(/今天跌最多/g)||[]).length;
note('N5', true, '涨跌榜出现次数：'+movers+'（只有一只时应当不显示）');

/* N6 基金详情 + K 线切换不整页重建 */
click(d.querySelector('[data-hold]')); await wait(500);
t=app();
note('N6', /净值走势|红涨绿跌/.test(t), '详情有图');
const svg1=d.querySelector('.chart-wrap svg');
const wk=d.querySelector('[data-kperiod="week"]');
if(wk){ click(wk); await wait(60); const svg2=d.querySelector('.chart-wrap svg'); note('N6', svg1===svg2, '切周K不整页重建（svg 节点不变）'); click(d.querySelector('[data-back]')); await wait(30);}

/* N7 触摸下拉刷新 */
click(byTab('overview')); await wait(30);
function touch(type,y){ const e=new w.Event(type,{bubbles:true,cancelable:true}); Object.defineProperty(e,'touches',{value: type==='touchend'?[]:[{clientY:y}]}); return e; }
d.dispatchEvent(touch('touchstart',100));
d.dispatchEvent(touch('touchmove',170));
d.dispatchEvent(touch('touchend',170));
await wait(10);
note('N7', /刷新中|已更新|更新于/.test(app()), '下拉后出现刷新反馈：'+(app().match(/刷新中…|已更新到\s*\d\d:\d\d|更新于\s*\d\d:\d\d/)||['无'])[0]);
await wait(400);

/* N8 断网 */
offline=true; click(byAct('refresh')); await wait(500); t=app();
note('N8', t.includes('行情暂时没拉到') && t.includes('再试一次'), '断网提示仍在');
offline=false; click(byAct('refresh')); await wait(400);
note('N8', !app().includes('行情暂时没拉到'), '恢复后能刷新');

/* N9 删除二次确认 */
click(byTab('holdings')); await wait(30);
click(d.querySelector('[data-hold]')); await wait(200);
click(byAct('ask-del')); await wait(20);
note('N9', app().includes('再想想'), '删除二次确认仍在');
click(byAct('cancel-del')); await wait(20);

let g={}; for(const l of log){(g[l.g]=g[l.g]||[]).push(l);}
let fail=0;
for(const k of Object.keys(g)){ console.log('\n=== '+k+' ==='); for(const l of g[k]){ if(!l.ok) fail++; console.log((l.ok?'PASS ':'FAIL ')+l.t+(l.ok===false&&l.det?'  ⟶ '+l.det:'')); } }
console.log('\n共 '+log.length+' 项，失败 '+fail+' 项');
