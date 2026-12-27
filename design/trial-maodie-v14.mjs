import path from 'path';
import fs from 'fs'; import {JSDOM} from 'jsdom';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE=process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname; const FX=path.join(HERE,'fixtures')+'/';
const rd=n=>{const b=fs.readFileSync(FX+n);const s=b.toString('utf8');return s.includes('\uFFFD')?new TextDecoder('gbk').decode(b):s;};
let offline=false, klineFail=false;
const router=u=>{ if(offline) return {error:'网络不可用'}; u=decodeURIComponent(u);
 if(u.includes('FundSearchAPI')) return {code:200,body:rd('fund_search_baijiu.json')};
 if(u.includes('searchapi')) return {code:200,body:rd('stock_search_600519.json')};
 if(u.includes('FundMNBasicInformation')) return {code:200,body:rd('fund_basic_161725.txt')};
 if(u.includes('FundMNHisNetList')) return {code:200,body:rd('fund_hisnet_161725.txt')};
 if(u.includes('qt.gtimg.cn/q=sz161725')) return {code:200,body:rd('tencent_quote_161725.txt')};
 if(u.includes('qt.gtimg.cn')) return {code:200,body:rd('tencent_quote_600519.txt')};
 if(u.includes('ifzq')){ if(klineFail) return {code:500,body:''}; const p=u.includes(',week,')?'week':u.includes(',month,')?'month':'day';return {code:200,body:rd((u.includes('161725')?'tencent_kline_161725_':'tencent_kline_600519_')+p+'.json')};}
 if(u.includes('np-anotice')) return {code:200,body:rd('ann_600519.json')};
 return {code:404,body:''};};
const dom=new JSDOM(fs.readFileSync(PAGE,'utf8'),{runScripts:'dangerously',url:'https://p.local/',pretendToBeVisual:true,
 beforeParse(w){w.scrollTo=()=>{}; w.Native={httpRequest(id,m,url){const r=router(url);setTimeout(()=>w.__nativeHttpDone(id,r.error?{code:0,body:'',error:r.error}:{code:r.code,body:r.body}),0);},toast(s){w.__toast=s;},saveText(n,c){w.__saved=c;},openUrl(u){w.__opened=u;}}; w.AndroidBridge={setTheme(t){w.__theme=t;}};}});
const w=dom.window,d=w.document; const wait=ms=>new Promise(r=>setTimeout(r,ms));
const app=()=>d.getElementById('app').textContent.replace(/\s+/g,' ');
const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
const byAct=a=>d.querySelector('[data-act="'+a+'"]');
const byTab=t=>d.querySelector('#nav [data-tab="'+t+'"]');
const out=[]; const ck=(n,ok,x)=>out.push((ok?'PASS ':'FAIL ')+n+(ok?'':' ⟶ '+(x||'')));
await wait(150);
// 1) 添加一只无成本基金 + 一只无成本股票，看总览曲线
for (const [kw, pick, qty, isStock] of [['白酒',/161725/,'1000',false],['茅台',/600519/,'100',true]]) {
  click(byTab('holdings')); await wait(30);
  click(d.querySelector('[data-go="add"]')); await wait(20);
  if(isStock){ click(d.querySelector('[data-formtype="stock"]')); await wait(20); }
  const si=d.getElementById('searchInput'); si.value=kw; si.dispatchEvent(new w.Event('input',{bubbles:true})); await wait(450);
  click([...d.querySelectorAll('[data-pick]')].find(e=>pick.test(e.textContent))); await wait(20);
  const q=d.getElementById('fQty'); q.value=qty; q.dispatchEvent(new w.Event('input',{bubbles:true}));
  click(byAct('save-holding')); await wait(600);
}
click(byTab('overview')); await wait(60);
let t=app();
ck('无成本持仓：总览写「还没记成本价」', t.includes('还没记成本价'), t.slice(0,200));
ck('无成本持仓：不显示假巨亏 / 一共赚亏', !/一共(赚|亏)了/.test(t), (t.match(/一共(赚|亏)了.{0,30}/)||[''])[0]);
ck('曲线说明不出现大负数假亏', !/-\d{4,}/.test(t), (t.match(/[−-]\d{4,}/g)||[]).join(','));
ck('无 NaN/undefined', !/NaN|undefined/.test(t));
// 2) 删除确认态残留：持仓页点 A 进详情 → ask-del → 取消 → 返回 → 点 B 进详情应无确认态
click(byTab('holdings')); await wait(30);
let rows=[...d.querySelectorAll('[data-hold]')];
click(rows[0]); await wait(300);
click(byAct('ask-del')); await wait(20);
ck('删除确认态出现', app().includes('再想想'));
click(d.querySelector('[data-back]')); await wait(30);   // 取消确认态
click(d.querySelector('[data-back]')); await wait(30);   // 回持仓页
// 直接进另一只（若 confirmDel 残留会立即显示确认）
click([...d.querySelectorAll('[data-hold]')][1]); await wait(300);
ck('换一只详情不带残留确认态', !app().includes('再想想') && !!byAct('ask-del'));
// 取消返回再进
click(byAct('ask-del')); await wait(20); click(byAct('cancel-del')); await wait(20);
click(byTab('me')); await wait(30);
click(byAct('ask-clear')); await wait(20);
ck('我的页确认清空出现', app().includes('确认清空'));
click(byTab('overview')); await wait(30); click(byTab('me')); await wait(30);
ck('切走再切回「确认清空」态已消失', !app().includes('确认清空'), (app().match(/确认清空/g)||[]).length+' 次');
// 3) 导出→导入 保留无成本持仓
click(byAct('export')); await wait(20);
const backup=w.__saved;
ck('导出含 2 条', backup && JSON.parse(backup).holdings.length===2);
let r=w.__portfolio.importJson(backup);
ck('导入无成本持仓不丢', r.ok && r.count===2, JSON.stringify(r));
// 4) K 线首次失败 → 点右上刷新 → 重拉成功
klineFail=true;
click(byTab('holdings')); await wait(30);
click([...d.querySelectorAll('[data-hold]')].find(e=>/600519/.test(e.textContent))); await wait(500);
let t2=app();
ck('K 线失败时有降级提示', /K 线暂时没拉到|稍后再试|刷新/.test(t2), '');
klineFail=false;
click(byAct('refresh')); await wait(700);
ck('刷新后重拉 K 线成功', !!d.querySelector('.chart-wrap svg') && /红涨绿跌/.test(app()), (app().match(/K 线暂时没拉到|红涨绿跌/)||[''])[0]);
// 5) signedMoney 4 位
const sm = w.__portfolio.signedMoney ? w.__portfolio.signedMoney(0.002, 4) : 'n/a';
ck('signedMoney(0.002,4) 不归零', sm==='+0.0020', sm);
console.log(out.join('\n'));
console.log('\n共 '+out.length+' 项，失败 '+out.filter(x=>x.startsWith('FAIL')).length+' 项');
