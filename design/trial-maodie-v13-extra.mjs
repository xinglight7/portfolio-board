import path from 'path';
import fs from 'fs'; import {JSDOM} from 'jsdom';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE=process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname; const FX=path.join(HERE,'fixtures')+'/';
const rd=n=>{const b=fs.readFileSync(FX+n);const s=b.toString('utf8');return s.includes('\uFFFD')?new TextDecoder('gbk').decode(b):s;};
const router=u=>{u=decodeURIComponent(u);
 if(u.includes('FundSearchAPI')) return {code:200,body:rd('fund_search_baijiu.json')};
 if(u.includes('searchapi')) return {code:200,body:rd('stock_search_600519.json')};
 if(u.includes('FundMNBasicInformation')) return {code:200,body:rd('fund_basic_161725.txt')};
 if(u.includes('FundMNHisNetList')) return {code:200,body:rd('fund_hisnet_161725.txt')};
 if(u.includes('qt.gtimg.cn/q=sz161725')) return {code:200,body:rd('tencent_quote_161725.txt')};
 if(u.includes('qt.gtimg.cn')) return {code:200,body:rd('tencent_quote_600519.txt')};
 if(u.includes('ifzq')){const p=u.includes(',week,')?'week':u.includes(',month,')?'month':'day';return {code:200,body:rd((u.includes('161725')?'tencent_kline_161725_':'tencent_kline_600519_')+p+'.json')};}
 if(u.includes('np-anotice')) return {code:200,body:rd('ann_600519.json')};
 return {code:404,body:''};};
const dom=new JSDOM(fs.readFileSync(PAGE,'utf8'),{runScripts:'dangerously',url:'https://p.local/',pretendToBeVisual:true,
 beforeParse(w){w.scrollTo=()=>{}; w.Native={httpRequest(id,m,url){const r=router(url);setTimeout(()=>w.__nativeHttpDone(id,{code:r.code,body:r.body}),0);},toast(){}}; w.AndroidBridge={setTheme(){}};}});
const w=dom.window,d=w.document; const wait=ms=>new Promise(r=>setTimeout(r,ms));
const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
const app=()=>d.getElementById('app').textContent.replace(/\s+/g,' ');
const out=[]; const ck=(n,ok,x)=>out.push((ok?'PASS ':'FAIL ')+n+(ok?'':' ⟶ '+(x||'')));
await wait(120);
// add both
for (const [kw, pick, qty, cost, isStock] of [['白酒',/161725/, '1000','1.2',false],['茅台',/600519/,'100','1500',true]]) {
  click(d.querySelector('#nav [data-tab="holdings"]')); await wait(30);
  click(d.querySelector('[data-go="add"]')); await wait(20);
  if(isStock){ click(d.querySelector('[data-formtype="stock"]')); await wait(20); }
  const si=d.getElementById('searchInput'); si.value=kw; si.dispatchEvent(new w.Event('input',{bubbles:true})); await wait(450);
  click([...d.querySelectorAll('[data-pick]')].find(e=>pick.test(e.textContent))); await wait(20);
  const q=d.getElementById('fQty'); q.value=qty; q.dispatchEvent(new w.Event('input',{bubbles:true}));
  const c=d.getElementById('fCost'); c.value=cost; c.dispatchEvent(new w.Event('input',{bubbles:true}));
  click(d.querySelector('[data-act="save-holding"]')); await wait(500);
}
click(d.querySelector('#nav [data-tab="overview"]')); await wait(30);
let t=app();
ck('持仓行说人话（现在每份 / 你当初每份）', /现在每份\s*0\.6165/.test(t) && /你当初每份\s*1\.2000/.test(t));
console.log('OV:', t.match(/一共(赚了|亏了)[^]{0,60}/)?.[0]); console.log('ROWS:', t.match(/161725[^]{0,120}/)?.[0]); console.log('ROWS60:', t.match(/600519[^]{0,120}/)?.[0]);
ck('亏了不带负号', /一共亏了\s*583\.50|一共亏了\s*[\d,.]+/.test(t) && !/亏了−/.test(t));
ck('两只时涨跌榜有', /今天(涨|跌)(最多|得最少)/.test(t));
// 股票详情
click([...d.querySelectorAll('[data-hold]')].find(e=>/600519/.test(e.textContent))); await wait(700);
const head1=d.querySelector('.detail-head');
ck('股票详情有关键数据', ['今开','昨收','最高','最低'].every(k=>app().includes(k)));
ck('股票详情有日K/周K/月K', ['日K','周K','月K'].every(k=>app().includes(k)));
click(d.querySelector('[data-kperiod="week"]')); await wait(150);
ck('切周K 头部节点不变（不整页重建）', head1===d.querySelector('.detail-head'));
click(d.querySelector('[data-back]')); await wait(30);
// 公告
click(d.querySelector('#nav [data-tab="news"]')); await wait(60);
ck('消息页有「你持有的」条目', app().includes('你持有的'));
console.log(out.join('\n'));
