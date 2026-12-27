import path from 'path';
/* 耄耋 · 搜索栏点不了 bug 专项（v1.7） */
import fs from 'fs'; import {JSDOM} from 'jsdom';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE=process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname; const FX=path.join(HERE,'fixtures')+'/';
const rd=n=>{const b=fs.readFileSync(FX+n);const s=b.toString('utf8');return s.includes('\uFFFD')?new TextDecoder('gbk').decode(b):s;};
let delay=0;
const router=u=>{u=decodeURIComponent(u);
 if(u.includes('FundSearchAPI')) return {code:200,body:rd('fund_search_baijiu.json')};
 if(u.includes('searchapi')) return {code:200,body:rd('stock_search_600519.json')};
 if(u.includes('FundMNBasicInformation')) return {code:200,body:rd('fund_basic_161725.txt')};
 if(u.includes('FundMNHisNetList')) return {code:200,body:rd('fund_hisnet_161725.txt')};
 if(u.includes('qt.gtimg.cn/q=sz161725')) return {code:200,body:rd('tencent_quote_161725.txt')};
 if(u.includes('qt.gtimg.cn')) return {code:200,body:rd('tencent_quote_600519.txt')};
 if(u.includes('ifzq')){const p=u.includes(',week,')?'week':u.includes(',month,')?'month':'day';return {code:200,body:rd('tencent_kline_600519_'+p+'.json')};}
 if(u.includes('np-anotice')) return {code:200,body:rd('ann_600519.json')};
 return {code:404,body:''};};
const seed={'portfolio.v1':JSON.stringify({holdings:[{id:'h1',type:'stock',code:'600519',name:'贵州茅台',qty:100,cost:1500,note:'',addedAt:1}],theme:'dark',lastOk:0})};
function mk(){ return new JSDOM(fs.readFileSync(PAGE,'utf8'),{runScripts:'dangerously',url:'https://p.local/',pretendToBeVisual:true,
 beforeParse(w){w.scrollTo=()=>{}; w.Native={httpRequest(id,m,url){const r=router(url); setTimeout(()=>w.__nativeHttpDone(id,{code:r.code,body:r.body}), delay);},toast(){}}; w.AndroidBridge={setTheme(){}};
  for(const k in seed) w.localStorage.setItem(k, seed[k]);}}); }
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out=[]; const ck=(n,ok,x)=>out.push((ok?'PASS ':'FAIL ')+n+(ok?'':' ⟶ '+(x||'')));

/* 场景 1：慢网下，启动自动刷新飞行中，用户进添加页、聚焦搜索框并输入「茅台」，刷新完成后不能被冲掉 */
{
  delay=900; const dom=mk(); const w=dom.window,d=w.document;
  const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  await wait(60);
  click(d.querySelector('#nav [data-tab="holdings"]')); await wait(10);
  click(d.querySelector('[data-go="add"]')); await wait(10);
  let si=d.getElementById('searchInput');
  si.focus(); si.value='茅台'; si.dispatchEvent(new w.Event('input',{bubbles:true}));
  ck('场景1 聚焦后焦点在搜索框', d.activeElement===si);
  await wait(1300);                    // 后台刷新完成
  const si2=d.getElementById('searchInput');
  ck('场景1 刷新完成后搜索框还是同一个节点', si===si2);
  ck('场景1 刷新完成后焦点仍在搜索框', d.activeElement===si2, d.activeElement && d.activeElement.tagName);
  ck('场景1 刷新完成后输入的字还在（茅台）', si2 && si2.value==='茅台', si2 && si2.value);
  await wait(500);                     // 搜索防抖 300ms 后结果回来
  ck('场景1 搜索能出结果（茅台有 1 条）', [...d.querySelectorAll('[data-pick]')].some(e=>/600519|茅台/.test(e.textContent)), d.querySelectorAll('[data-pick]').length + ' 条');
  ck('场景1 页面仍是添加页', d.getElementById('app').textContent.includes('添加持仓'));
}

/* 场景 2：停在添加页时切回 App（原生 onResume）→ 不应自动刷新/重建 */
{
  delay=300; const dom=mk(); const w=dom.window,d=w.document;
  const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  await wait(700);                     // 启动刷新先跑完
  click(d.querySelector('#nav [data-tab="holdings"]')); await wait(10);
  click(d.querySelector('[data-go="add"]')); await wait(10);
  let si=d.getElementById('searchInput'); si.focus();
  w.__onResume && w.__onResume(); await wait(700);
  ck('场景2 切回App（停在添加页）不重建搜索框', si===d.getElementById('searchInput'), '被替换了');
  ck('场景2 焦点仍在搜索框', d.activeElement===d.getElementById('searchInput'));
}

/* 场景 3：用户在总览/持仓页时刷新结束仍会正常重绘（不能为了修 bug 把刷新废了） */
{
  delay=200; const dom=mk(); const w=dom.window,d=w.document;
  const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  await wait(100);
  const before=d.getElementById('app').textContent;
  await wait(600);
  ck('场景3 非输入页刷新完成仍重绘（金额出现）', /1,?526|152,?675|一共|今天/.test(d.getElementById('app').textContent), '');
}

/* 场景 4：添加页里点「换一只」/切类型（触发 render）后焦点能回来 */
{
  delay=0; const dom=mk(); const w=dom.window,d=w.document;
  const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  await wait(300);
  click(d.querySelector('#nav [data-tab="holdings"]')); await wait(10);
  click(d.querySelector('[data-go="add"]')); await wait(10);
  let si=d.getElementById('searchInput'); si.focus(); si.value='茅';
  si.dispatchEvent(new w.Event('input',{bubbles:true})); await wait(500);
  // 切到股票类型（会 render）
  click(d.querySelector('[data-formtype="stock"]')); await wait(50);
  const si2=d.getElementById('searchInput');
  ck('场景4 切「股票」后搜索框仍在（同一节点或值保留）', !!si2 && si2.value==='茅', si2 && si2.value);
  ck('场景4 切类型后焦点已恢复', d.activeElement===si2, d.activeElement && d.activeElement.id);
}
console.log(out.join('\n'));
console.log('共 '+out.length+' 项，失败 '+out.filter(x=>x.startsWith('FAIL')).length+' 项');
