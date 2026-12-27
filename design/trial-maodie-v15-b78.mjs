import path from 'path';
import fs from 'fs'; import {JSDOM} from 'jsdom';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE=process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname; const FX=path.join(HERE,'fixtures')+'/';
const rd=n=>{const b=fs.readFileSync(FX+n);const s=b.toString('utf8');return s.includes('\uFFFD')?new TextDecoder('gbk').decode(b):s;};
let emptyWeek=false;
const router=u=>{u=decodeURIComponent(u);
 if(u.includes('FundSearchAPI')) return {code:200,body:rd('fund_search_baijiu.json')};
 if(u.includes('searchapi')) return {code:200,body:rd('stock_search_600519.json')};
 if(u.includes('FundMNBasicInformation')) return {code:200,body:rd('fund_basic_161725.txt')};
 if(u.includes('FundMNHisNetList')) return {code:200,body:rd('fund_hisnet_161725.txt')};
 if(u.includes('qt.gtimg.cn/q=sz161725')) return {code:200,body:rd('tencent_quote_161725.txt')};
 if(u.includes('qt.gtimg.cn')) return {code:200,body:rd('tencent_quote_600519.txt')};
 if(u.includes('ifzq')){
   const p=u.includes(',week,')?'week':u.includes(',month,')?'month':'day';
   if(emptyWeek && p==='week') return {code:200,body:JSON.stringify({code:0,data:{'sh600519':{}}})};
   return {code:200,body:rd((u.includes('161725')?'tencent_kline_161725_':'tencent_kline_600519_')+p+'.json')};
 }
 if(u.includes('np-anotice')) return {code:200,body:rd('ann_600519.json')};
 return {code:404,body:''};};
const seed={'portfolio.v1':JSON.stringify({holdings:[
  {id:'h1',type:'fund',code:'161725',name:'招商中证白酒指数(LOF)A',qty:1000,cost:1.2,note:'',addedAt:1},
  {id:'h2',type:'stock',code:'600519',name:'贵州茅台',qty:100,cost:1500,note:'',addedAt:2},
],theme:'dark',updatedAt:0,lastOk:0})};
const dom=new JSDOM(fs.readFileSync(PAGE,'utf8'),{runScripts:'dangerously',url:'https://p.local/',pretendToBeVisual:true,
 beforeParse(w){w.scrollTo=()=>{}; w.Native={httpRequest(id,m,url){const r=router(url);setTimeout(()=>w.__nativeHttpDone(id,{code:r.code,body:r.body}),0);},toast(){}}; w.AndroidBridge={setTheme(){}};
  for(const k in seed) w.localStorage.setItem(k, seed[k]);}});
const w=dom.window,d=w.document; const wait=ms=>new Promise(r=>setTimeout(r,ms));
const app=()=>d.getElementById('app').textContent.replace(/\s+/g,' ');
const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
const out=[]; const ck=(n,ok,x)=>out.push((ok?'PASS ':'FAIL ')+n+(ok?'':' ⟶ '+(x||'')));
await wait(700);
let t=app();
// B8: 小占比 <1%
ck('B8 小占比显示 <1%', /<1%/.test(t), (t.match(/(基金|股票)\s*[^·]{0,30}·\s*[^<]*%/g)||[]).join(' | '));
ck('B8 两个占比都有（无 NaN）', !/NaN/.test(t));
console.log('分布行文本:', (t.match(/钱主要放在哪儿[^我]{0,120}/)||[''])[0]);
// 进股票详情测 B7 —— 先让周K接口返回空，再打开详情（详情打开时会拉 day/week/month）
emptyWeek=true;
click(d.querySelector('#nav [data-tab="holdings"]')); await wait(30);
click([...d.querySelectorAll('[data-hold]')].find(e=>/600519/.test(e.textContent))); await wait(900);
t=app();
ck('股票详情默认日K有图', !!d.querySelector('.chart-wrap svg') && /红涨绿跌/.test(t));
click(d.querySelector('[data-kperiod="week"]')); await wait(400);
t=app();
ck('B7 周K 空 → 显示「没有 K 线数据」而不是留着日K图', /没有 K 线数据|这段时间没有/.test(t), (t.match(/这段时间[^<]{0,20}|没有 K 线[^<]{0,20}|红涨绿跌/)||[''])[0]);
ck('B7 空态时不再显示旧日K的「红涨绿跌」', !/红涨绿跌/.test(t), (t.match(/红涨绿跌.{0,10}/)||[''])[0]);
emptyWeek=false;
click(d.querySelector('[data-kperiod="day"]')); await wait(400);
ck('B7 切回日K 图回来', !!d.querySelector('.chart-wrap svg') && /红涨绿跌/.test(app()));
console.log(out.join('\n'));
console.log('共 '+out.length+' 项，失败 '+out.filter(x=>x.startsWith('FAIL')).length+' 项');
