import path from 'path';
import fs from 'fs'; import {JSDOM} from 'jsdom';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE=process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname; const FX=path.join(HERE,'fixtures')+'/';
const rd=n=>{const b=fs.readFileSync(FX+n);const s=b.toString('utf8');return s.includes('\uFFFD')?new TextDecoder('gbk').decode(b):s;};
let slow=0; // 让接口延迟，制造「刷新中」窗口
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
function mk(seed){
  return new JSDOM(fs.readFileSync(PAGE,'utf8'),{runScripts:'dangerously',url:'https://p.local/',pretendToBeVisual:true,
   beforeParse(w){w.scrollTo=()=>{}; w.__toasts=[];
    w.Native={httpRequest(id,m,url){const r=router(url); setTimeout(()=>w.__nativeHttpDone(id,{code:r.code,body:r.body}), slow); },toast(s){w.__toasts.push(s);},saveText(n,c){w.__saved=c;}};
    w.AndroidBridge={setTheme(t){w.__theme=t;}};
    for(const k in seed) w.localStorage.setItem(k, seed[k]);}});
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out=[]; const ck=(n,ok,x)=>out.push((ok?'PASS ':'FAIL ')+n+(ok?'':' ⟶ '+(x||'')));

/* R1: 刷新进行中再点刷新 / 再下拉，不应 toast「行情暂时没拉到」 */
{
  const seed={'portfolio.v1':JSON.stringify({holdings:[{id:'h1',type:'fund',code:'161725',name:'招商中证白酒指数(LOF)A',qty:1000,cost:1.2,note:'',addedAt:1}],theme:'dark',lastOk:0})};
  const dom=mk(seed); const w=dom.window,d=w.document;
  slow=200;
  await wait(600);   // 启动自动刷新已结束
  const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  const toastText=()=>{const t=d.getElementById('toast'); return t?t.textContent+'|'+t.className:'';};
  const seen=[]; let last='';
  const timer=setInterval(()=>{ const s=toastText(); if(s!==last){ seen.push(s); last=s; } }, 10);
  click(d.querySelector('[data-act="refresh"]'));  // 第一次（200ms 后完成）
  await wait(20);
  click(d.querySelector('[data-act="refresh"]'));  // 刷新中再点
  await wait(60);
  click(d.querySelector('[data-act="refresh"]'));  // 再点
  await wait(600);
  clearInterval(timer);
  ck('R1 刷新中连点不报「行情暂时没拉到」', !seen.some(s=>s.includes('行情暂时没拉到')), seen.join(' ## '));
  ck('R1 有过「刷新中…」或「已更新到」反馈', seen.some(s=>/刷新中|已更新到/.test(s)), seen.join(' ## '));
  slow=0;
}

/* R3: 图注口径 */
{
  // (a) 全是没成本的持仓 → 图注说「没记成本价，算不了收益曲线」
  const seedA={'portfolio.v1':JSON.stringify({holdings:[{id:'h1',type:'fund',code:'161725',name:'白酒',qty:1000,cost:0,note:'',addedAt:1}],theme:'dark',lastOk:0})};
  const domA=mk(seedA); const wA=domA.window,dA=wA.document; await wait(800);
  const ta=dA.getElementById('app').textContent.replace(/\s+/g,' ');
  ck('R3-a 全无成本：图注说不能算曲线', ta.includes('没记成本价，算不了收益曲线'), (ta.match(/没记成本价[^·]{0,30}|历史数据还在拉/)||[''])[0]);
  // (b) 一只带成本 + 一只不带 → 「记了成本、有历史数据的 1 只（共 2 只）」
  const seedB={'portfolio.v1':JSON.stringify({holdings:[
    {id:'h1',type:'fund',code:'161725',name:'白酒',qty:1000,cost:1.2,note:'',addedAt:1},
    {id:'h2',type:'stock',code:'600519',name:'贵州茅台',qty:100,cost:0,note:'',addedAt:2}
  ],theme:'dark',lastOk:0})};
  const domB=mk(seedB); const wB=domB.window,dB=wB.document; await wait(900);
  const tb=dB.getElementById('app').textContent.replace(/\s+/g,' ');
  ck('R3-b 部分无成本：图注写清统计范围', /统计\s*记了成本、有历史数据的\s*1\s*只（共 2 只）/.test(tb), (tb.match(/这条线[^·]{0,60}/)||[''])[0]);
  // (c) 全部带成本 → 「统计 全部 1 只」
  const seedC={'portfolio.v1':JSON.stringify({holdings:[{id:'h1',type:'fund',code:'161725',name:'白酒',qty:1000,cost:1.2,note:'',addedAt:1}],theme:'dark',lastOk:0})};
  const domC=mk(seedC); const wC=domC.window,dC=wC.document; await wait(800);
  const tc=dC.getElementById('app').textContent.replace(/\s+/g,' ');
  ck('R3-c 全有成本：图注写「统计 全部 1 只」', /统计\s*全部\s*1\s*只/.test(tc), (tc.match(/这条线[^·]{0,60}/)||[''])[0]);
}
console.log(out.join('\n'));
console.log('共 '+out.length+' 项，失败 '+out.filter(x=>x.startsWith('FAIL')).length+' 项');
