import path from 'path';
import fs from 'fs'; import {JSDOM} from 'jsdom';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE=process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname; const FX=path.join(HERE,'fixtures')+'/';
const rd=n=>{const b=fs.readFileSync(FX+n);const s=b.toString('utf8');return s.includes('\uFFFD')?new TextDecoder('gbk').decode(b):s;};
let delay=900;
const router=u=>{u=decodeURIComponent(u);
 if(u.includes('FundSearchAPI')) return {code:200,body:rd('fund_search_baijiu.json')};
 if(u.includes('FundMNBasicInformation')) return {code:200,body:rd('fund_basic_161725.txt')};
 if(u.includes('FundMNHisNetList')) return {code:200,body:rd('fund_hisnet_161725.txt')};
 if(u.includes('qt.gtimg.cn/q=sz161725')) return {code:200,body:rd('tencent_quote_161725.txt')};
 if(u.includes('ifzq')) return {code:200,body:rd('tencent_kline_161725_day.json')};
 if(u.includes('np-anotice')) return {code:200,body:rd('ann_600519.json')};
 return {code:404,body:''};};
const seed={'portfolio.v1':JSON.stringify({holdings:[{id:'h1',type:'fund',code:'161725',name:'招商中证白酒指数(LOF)A',qty:1000,cost:1.2,note:'',addedAt:1}],theme:'dark',lastOk:0})};
const dom=new JSDOM(fs.readFileSync(PAGE,'utf8'),{runScripts:'dangerously',url:'https://p.local/',pretendToBeVisual:true,
 beforeParse(w){w.scrollTo=()=>{}; w.Native={httpRequest(id,m,url){const r=router(url); setTimeout(()=>w.__nativeHttpDone(id,{code:r.code,body:r.body}), delay);},toast(){}}; w.AndroidBridge={setTheme(){}};
  for(const k in seed) w.localStorage.setItem(k, seed[k]);}});
const w=dom.window,d=w.document; const wait=ms=>new Promise(r=>setTimeout(r,ms));
const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
const out=[]; const ck=(n,ok,x)=>out.push((ok?'PASS ':'FAIL ')+n+(ok?'':' ⟶ '+(x||'')));
await wait(50);
click(d.querySelector('#nav [data-tab="holdings"]')); await wait(10);
click(d.querySelector('[data-go="add"]')); await wait(10);
const si=d.getElementById('searchInput'); si.focus(); si.value='白';
await wait(1300);   // 刷新回来（被推迟）
ck('停在添加页：刷新结束了页面还是添加页', d.getElementById('app').textContent.includes('添加持仓'));
// 点返回（添加页→总览）
click(d.querySelector('[data-back]')); await wait(100);
ck('离开添加页', !d.getElementById('app').textContent.includes('添加持仓'));
ck('回到总览后数字已更新（更新于/金额）', /更新于 \d\d:\d\d/.test(d.getElementById('app').textContent) && /现在每份|现在一共值/.test(d.getElementById('app').textContent), d.getElementById('app').textContent.slice(0,90));
// 再进添加页：搜索框是新的且可输入
click(d.querySelector('#nav [data-tab="holdings"]')); await wait(20);
click(d.querySelector('[data-go="add"]')); await wait(20);
const si2=d.getElementById('searchInput'); si2.focus(); si2.value='白酒'; si2.dispatchEvent(new w.Event('input',{bubbles:true}));
await wait(1600);
ck('再进添加页搜索可用', [...d.querySelectorAll('[data-pick]')].length>0, d.querySelectorAll('[data-pick]').length+' 条');
console.log(out.join('\n'));
console.log('共 '+out.length+' 项，失败 '+out.filter(x=>x.startsWith('FAIL')).length+' 项');
