import path from 'path';
import fs from 'fs'; import {JSDOM} from 'jsdom';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE=process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname; const FX=path.join(HERE,'fixtures')+'/';
const rd=n=>{const b=fs.readFileSync(FX+n);const s=b.toString('utf8');return s.includes('\uFFFD')?new TextDecoder('gbk').decode(b):s;};
let offline=false;
const router=u=>{ if(offline) return {error:'网络不可用'}; u=decodeURIComponent(u);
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
 beforeParse(w){w.scrollTo=()=>{}; w.Native={httpRequest(id,m,url){const r=router(url);setTimeout(()=>w.__nativeHttpDone(id,r.error?{code:0,body:'',error:r.error}:{code:r.code,body:r.body}),0);},toast(s){w.__toast=s;},saveText(n,c){w.__saved=c;},openUrl(u){w.__opened=u;}}; w.AndroidBridge={setTheme(t){w.__theme=t;}};}});
const w=dom.window,d=w.document; const wait=ms=>new Promise(r=>setTimeout(r,ms));
const app=()=>d.getElementById('app').textContent.replace(/\s+/g,' ');
const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
const byAct=a=>d.querySelector('[data-act="'+a+'"]');
const byTab=t=>d.querySelector('#nav [data-tab="'+t+'"]');
const out=[]; const ck=(n,ok,x)=>out.push((ok?'PASS ':'FAIL ')+n+(ok?'':' ⟶ '+(x||'')));
await wait(150);
// 空态
ck('首屏空态', app().includes('还没有记下你的第一只'));
// 搜索 + 指数过滤
click(d.querySelector('[data-go="add"]')); await wait(20);
let si=d.getElementById('searchInput'); si.value='白酒'; si.dispatchEvent(new w.Event('input',{bubbles:true})); await wait(450);
let res=[...d.querySelectorAll('[data-pick]')];
ck('搜索过滤指数（无 399997/980031）', !res.some(e=>/399997|980031/.test(e.textContent)), res.map(e=>e.querySelector('.cd').textContent).join(' | '));
// 留空成本保存
click(res.find(e=>/161725/.test(e.textContent))); await wait(20);
let q=d.getElementById('fQty'); q.value='1000'; q.dispatchEvent(new w.Event('input',{bubbles:true}));
click(byAct('save-holding')); await wait(500);
ck('成本留空保存成功', w.__portfolio.state().holdings[0].cost===0);
click(byTab('overview')); await wait(30);
ck('无成本写「还没记成本价」', app().includes('还没记成本价') && !/一共(赚|亏)了/.test(app()));
// 显式 0 成本提示
click(byTab('holdings')); await wait(30);
click(d.querySelector('[data-go="add"]')); await wait(20);
si=d.getElementById('searchInput'); si.value='白酒'; si.dispatchEvent(new w.Event('input',{bubbles:true})); await wait(450);
click([...d.querySelectorAll('[data-pick]')].find(e=>/161725/.test(e.textContent))); await wait(20);
q=d.getElementById('fQty'); q.value='500'; q.dispatchEvent(new w.Event('input',{bubbles:true}));
let c=d.getElementById('fCost'); c.value='0'; c.dispatchEvent(new w.Event('input',{bubbles:true}));
click(byAct('save-holding')); await wait(20);
ck('成本填 0 提示（可留空）', (d.querySelector('.form-err')||{}).textContent?.includes('不填成本可以留空'), (d.querySelector('.form-err')||{}).textContent);
c=d.getElementById('fCost'); c.value='1.2'; c.dispatchEvent(new w.Event('input',{bubbles:true}));
click(byAct('save-holding')); await wait(500);
const h=w.__portfolio.state().holdings[0];
ck('合并 + 补成本 1500 份 cost 1.2', h.qty===1500 && h.cost===1.2, h.qty+' '+h.cost);
click(byTab('overview')); await wait(30);
let t=app();
ck('亏了不带负号', /一共亏了\s*870|一共亏了\s*[\d,.]+/.test(t) && !/亏了\s*−/.test(t), (t.match(/一共亏了.{0,20}/)||[''])[0]);
const oPct=(t.match(/比成本低\s*([\d.]+)%/)||[])[1]; const mRow=t.match(/161725[^]{0,160}/)||['']; const rPct=((mRow[0].match(/−([\d.]+)%/)||[])[1]);
ck('总览与持仓行百分比一致', !!oPct && oPct===rPct, '总览='+oPct+' 行='+rPct);
ck('单只不显示涨跌榜', !/今天(涨最多|跌最多|跌得最少|涨得最少)/.test(t));
ck('说人话文案', /现在每份\s*0\.6165/.test(t) && /你当初每份\s*1\.2000/.test(t));
ck('只有基金不显示股票 0 元', !/股票\s*0\.00/.test(t));
// 详情
click(d.querySelector('[data-hold]')); await wait(500);
ck('详情图渲染', !!d.querySelector('.chart-wrap svg'));
const head1=d.querySelector('.detail-head');
const wk=d.querySelector('[data-kperiod="week"]'); if(wk){ click(wk); await wait(120); ck('切周K 不整页重建', head1===d.querySelector('.detail-head')); }
ck('详情无 NaN', !/NaN|undefined/.test(app()));
click(d.querySelector('[data-back]')); await wait(30);
// 断网
offline=true; click(byAct('refresh')); await wait(500);
ck('断网提示', app().includes('行情暂时没拉到') && app().includes('再试一次'));
offline=false; click(byAct('refresh')); await wait(400);
ck('恢复刷新', !app().includes('行情暂时没拉到'));
// 主题
click(byTab('me')); await wait(30);
click(d.querySelector('[data-theme="light"]')); await wait(30);
ck('浅色主题+theme-color+桥', d.documentElement.getAttribute('data-theme')==='light' && d.querySelector('meta[name="theme-color"]').content==='#F2F5F7' && w.__theme==='light');
click(d.querySelector('[data-theme="dark"]')); await wait(20);
// 版本号
ck('我的页版本 v1.3', app().includes('持仓看板 v1.3'), (app().match(/持仓看板 v[\d.]+/)||[''])[0]);
// 删除确认文案
click(byTab('holdings')); await wait(30);
click(d.querySelector('[data-hold]')); await wait(200);
click(byAct('ask-del')); await wait(20);
ck('删除确认文案', app().includes('它不影响你券商里的持仓'), (app().match(/它不.{0,20}券商里的持仓/)||[''])[0]);
click(byAct('cancel-del')); await wait(20);
// 触控
const css=[...d.querySelectorAll('style')].map(s=>s.textContent).join('');
ck('触控 ≥44px', /\.icon-btn\{width:44px;height:44px/.test(css) && /\.btn-sm\{min-height:44px/.test(css) && /\.chip\{[^}]*min-height:44px/.test(css));
console.log(out.join('\n'));
console.log('\n共 '+out.length+' 项，失败 '+out.filter(x=>x.startsWith('FAIL')).length+' 项');
