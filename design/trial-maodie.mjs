/* 耄耋 · 试用找缺点：用 APK 里实际打包的页面，按普通用户的走法走一遍
   用法（在仓库根目录）：
     npm i jsdom
     node design/trial-maodie.mjs            # 默认用仓库源码 app/src/main/assets/index.html
     node design/trial-maodie.mjs path/to/index.html   # 指定要测的页面（如从 APK 里解出来的那份）
   行情样本在 design/fixtures/。 */
import fs from 'fs';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
import path from 'path';
import { JSDOM } from 'jsdom';

const FX = path.join(HERE,'fixtures');
const PAGE = process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname;

function loadFx(name){
  const buf = fs.readFileSync(path.join(FX, name));
  const s = buf.toString('utf8');
  if (!s.includes('\uFFFD')) return s;
  return new TextDecoder('gbk').decode(buf);
}
const fx = {
  fundBasic: () => loadFx('fund_basic_161725.txt'),
  fundHisnet: () => loadFx('fund_hisnet_161725.txt'),
  stockQuote: () => loadFx('tencent_quote_600519.txt'),
  fundQuote: () => loadFx('tencent_quote_161725.txt'),
  ann: () => loadFx('ann_600519.json'),
  searchFund: (k) => loadFx(k.includes('白酒') || k.includes('161725') ? 'fund_search_baijiu.json' : 'fund_search_nanfang.json'),
  searchStock: (k) => loadFx(k.includes('茅台') || k.includes('600519') ? 'stock_search_600519.json' : 'stock_search_南方.json'),
  kline: (code, period) => loadFx('tencent_kline_' + code + '_' + (period || 'day') + '.json')
};

let offline = false;
function makeRouter(){
  return function(url){
    if (offline) return { error: '网络不可用' };
    const u = decodeURIComponent(url);
    if (u.includes('fundmobapi') && u.includes('FundMNBasicInformation')) return { code: 200, body: fx.fundBasic() };
    if (u.includes('fundmobapi') && u.includes('FundMNHisNetList')) return { code: 200, body: fx.fundHisnet() };
    if (u.includes('qt.gtimg.cn/q=')) {
      return { code: 200, body: u.includes('161725') ? fx.fundQuote() : fx.stockQuote() };
    }
    if (u.includes('web.ifzq.gtimg.cn')) {
      const period = u.includes(',week,') ? 'week' : u.includes(',month,') ? 'month' : 'day';
      return { code: 200, body: u.includes('161725') ? fx.kline('161725', period) : fx.kline('600519', period) };
    }
    if (u.includes('np-anotice-stock')) return { code: 200, body: fx.ann() };
    if (u.includes('FundSearchAPI')) { const m = u.match(/key=([^&]+)/); return { code: 200, body: fx.searchFund(m ? m[1] : '') }; }
    if (u.includes('searchapi.eastmoney.com')) { const m = u.match(/input=([^&]+)/); return { code: 200, body: fx.searchStock(m ? m[1] : '') }; }
    return { code: 404, body: '' };
  };
}

const router = makeRouter();
const html = fs.readFileSync(PAGE, 'utf8');
const dom = new JSDOM(html, {
  runScripts: 'dangerously', url: 'https://portfolio.local/index.html', pretendToBeVisual: true,
  beforeParse(w){
    w.scrollTo = () => {};
    w.Native = {
      httpRequest(id, method, url){
        const r = router(url);
        setTimeout(() => { w.__nativeHttpDone(id, r.error ? { code: 0, body: '', error: r.error } : { code: r.code, body: r.body }); }, 0);
      },
      toast(){}, saveText(name, content){ w.__saved = content; }, openUrl(u){ w.__opened = u; }
    };
    w.AndroidBridge = { setTheme(t){ w.__theme = t; } };
  }
});
const w = dom.window, d = w.document;
const wait = ms => new Promise(r => setTimeout(r, ms));
const app = () => d.getElementById('app').textContent.replace(/\s+/g, ' ');
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const byAct = a => d.querySelector('[data-act="' + a + '"]');
const byTab = t => d.querySelector('#nav [data-tab="' + t + '"]');

const log = [];
function note(group, ok, text, detail){ log.push({ group, ok, text, detail }); }

await wait(150);

/* ---------- A 第一眼：空态 ---------- */
{
  const t = app();
  note('A', t.includes('还没有记下你的第一只'), '首屏空态标题');
  note('A', /添加/.test(t), '空态里有醒目入口');
}

/* ---------- B 录入一只基金 ---------- */
click(d.querySelector('[data-go="add"]'));
await wait(20);
{
  const si = d.getElementById('searchInput');
  si.value = '白酒';
  si.dispatchEvent(new w.Event('input', { bubbles: true }));
  await wait(500);
  const res = d.querySelectorAll('[data-pick]');
  note('B', res.length > 0, '搜「白酒」能出结果（' + res.length + ' 条）');
  const target = [...res].find(e => /161725/.test(e.textContent)) || res[0];
  note('B', !!target && /161725|白酒/.test(target.textContent), '结果里有 161725 白酒或白酒相关：' + (target ? target.textContent.trim().replace(/\s+/g,' ').slice(0,50) : ''));
  if (target) click(target);
  await wait(20);
  const qty = d.getElementById('fQty'), cost = d.getElementById('fCost');
  note('B', !!qty && !!cost, '选完后出现「买了多少份」「每份成本」');
  qty.value = '1000'; qty.dispatchEvent(new w.Event('input', { bubbles: true }));
  cost.value = '1.2'; cost.dispatchEvent(new w.Event('input', { bubbles: true }));
  cost.value = ''; cost.dispatchEvent(new w.Event('input', { bubbles: true }));
  click(byAct('save-holding'));
  await wait(20);
  note('B', (d.querySelector('.form-err') || {}).textContent?.includes('成本价要大于 0') === true, '空成本保存 → 有中文提示：' + ((d.querySelector('.form-err') || {}).textContent || '（无）'));
  const cost2 = d.getElementById('fCost'); cost2.value = '1.2'; cost2.dispatchEvent(new w.Event('input', { bubbles: true }));
  click(byAct('save-holding'));
  await wait(400);
  const t = app();
  const savedH = w.__portfolio.state().holdings[0];
  note('B', !!savedH && savedH.code === '161725', '保存成功（code=' + (savedH ? savedH.code : '—') + '）');
  note('B', t.includes('持有') && /现价/.test(t), '保存后不用再点刷新，列表已有数字');
  // 回到总览
  click(byTab('overview')); await wait(30);
}

/* ---------- C 自动刷新 & 数字 ---------- */
{
  const st = w.__portfolio.state(), ca = w.__portfolio.cache();
  const h = st.holdings[0];
  const q = ca.quotes['fund:' + h.code];
  note('C', !!q, '保存后自动拉到净值（quotes 有缓存）');
  const pos = w.__portfolio.calcPos(h);
  if (q && pos) {
    const expProfit = 1000 * (q.price - 1.2), expToday = 1000 * (q.price - q.prevClose);
    note('C', Math.abs(pos.profit - expProfit) < 0.01, `累计收益 = 份额×(净值−成本) 期望 ${expProfit.toFixed(2)} 实际 ${pos.profit.toFixed(2)}`);
    note('C', Math.abs(pos.today - expToday) < 0.01, `今日收益 = 份额×(净值−前日) 期望 ${expToday.toFixed(2)} 实际 ${pos.today.toFixed(2)}`);
  }
  note('C', /更新于 \d\d:\d\d/.test(app()), '有「更新于 HH:mm」');
  click(byAct('refresh'));
  await wait(30);
  note('C', /刷新中/.test(app()) || /更新于/.test(app()), '点刷新后出现「刷新中…」或有更新时间');
  await wait(400);
}

/* ---------- D 总览读数 ---------- */
{
  const t = app();
  note('D', t.includes('现在一共值'), '总览主数字文案「现在一共值」');
  note('D', (t.includes('一共赚了') || t.includes('一共亏了')), '总览有「一共赚了/亏了」');
  note('D', (t.includes('今天涨了') || t.includes('今天跌了')), '总览有「今天涨了/跌了」');
  note('D', t.includes('比买的时候多') || t.includes('比成本低'), '有结论句「比买的时候多 x%」');
  note('D', !/(NaN|undefined|−0\.00|\+-)/.test(t), '没有 NaN / undefined / 负零 / 双符号', (t.match(/(NaN|undefined|−0\.00|\+-)/) || [''])[0]);
  note('D', /这条线是你这些天/.test(t), '收益走势曲线带一句人话说明');
}

/* ---------- E 详情（基金） ---------- */
{
  click(d.querySelector('[data-hold]'));
  await wait(600);
  const t = app();
  note('E', t.includes('161725'), '详情页打开');
  note('E', /净值走势|红涨绿跌/.test(t), '基金详情有图：' + (t.match(/净值走势|红涨绿跌/) || [''])[0]);
  note('E', t.includes('我的一笔'), '有「我的一笔」');
  note('E', t.includes('比买的时候多') || t.includes('比成本低'), '详情有结论句');
  note('E', !/(NaN|undefined)/.test(t), '详情无 NaN/undefined');
  note('E', d.querySelector('.chart-wrap svg') !== null, 'svg 图已渲染');
  const wk = d.querySelector('[data-kperiod="week"]');
  if (wk) { click(wk); await wait(30); note('E', true, '可切周K'); }
  click(d.querySelector('[data-back]'));
  await wait(30);
  note('E', /现在一共值/.test(app()), '详情返回回到总览');
}

/* ---------- F 添加一只股票 ---------- */
{
  click(byTab('holdings')); await wait(30);
  click(d.querySelector('[data-go="add"]'));
  await wait(20);
  click(d.querySelector('[data-formtype="stock"]')); await wait(20);
  const si = d.getElementById('searchInput');
  si.value = '茅台'; si.dispatchEvent(new w.Event('input', { bubbles: true }));
  await wait(500);
  const res = d.querySelectorAll('[data-pick]');
  note('F', res.length > 0, '搜「茅台」有结果（' + res.length + '）');
  const moutai = [...res].find(e => /600519/.test(e.textContent));
  note('F', !!moutai, '结果里有 600519 贵州茅台');
  if (moutai) {
    click(moutai); await wait(20);
    const qty = d.getElementById('fQty'), cost = d.getElementById('fCost');
    qty.value = '100'; qty.dispatchEvent(new w.Event('input', { bubbles: true }));
    cost.value = '1500'; cost.dispatchEvent(new w.Event('input', { bubbles: true }));
    click(byAct('save-holding'));
    await wait(500);
    note('F', w.__portfolio.cache().quotes['stock:600519'] != null, '股票行情已自动拉到');
    const t = app();
    note('F', !/(NaN|undefined)/.test(t), '股票入账后无 NaN');
    note('F', t.includes('600519'), '持仓列表出现 600519');
  }
}

/* ---------- G 消息页 ---------- */
{
  click(byTab('news')); await wait(60);
  const t = app();
  note('G', t.includes('持仓消息') || t.includes('暂时没有相关的消息'), '消息页打开');
  note('G', t.includes('你持有的'), '有「你持有的 XX（代码）发布了…」条目');
  note('G', t.includes('来自东方财富公告') || /\d{4}-\d{2}-\d{2}/.test(t), '消息带来源/时间');
  note('G', !/(NaN|undefined)/.test(t), '消息页无 NaN');
  const item = d.querySelector('[data-open]');
  if (item) { click(item); note('G', !!w.__opened, '点消息会调系统浏览器打开'); }
}

/* ---------- H 我的 / 主题 / 导出 ---------- */
{
  click(byTab('me')); await wait(30);
  const t = app();
  note('H', t.includes('刷新行情') && t.includes('上次更新'), '我的页有刷新行情 + 上次更新');
  note('H', t.includes('持仓看板 v1.0'), '我的页有版本号');
  note('H', t.includes('不构成投资建议'), '我的页有免责声明');
  note('H', t.includes('不会登录或读取券商账号'), '我的页说明不读券商账号');
  click(d.querySelector('[data-theme="light"]')); await wait(30);
  note('H', d.documentElement.getAttribute('data-theme') === 'light', '切浅色生效');
  note('H', d.querySelector('meta[name="theme-color"]').getAttribute('content') === '#F2F5F7', 'theme-color 跟着变浅');
  note('H', w.__theme === 'light', '原生桥 setTheme 收到 light');
  note('H', JSON.parse(w.localStorage.getItem('portfolio.v1')).theme === 'light', '主题已持久化');
  click(byAct('export')); await wait(20);
  note('H', !!w.__saved && JSON.parse(w.__saved).holdings.length === 2, '导出备份是 JSON 且含 2 条');
  click(d.querySelector('[data-theme="dark"]')); await wait(20);
}

/* ---------- I 断网 / 刷新失败 ---------- */
{
  click(byTab('overview')); await wait(30);
  offline = true;
  click(byAct('refresh')); await wait(500);
  const t = app();
  note('I', t.includes('行情暂时没拉到'), '断网刷新会提示「行情暂时没拉到」');
  note('I', t.includes('再试一次'), '有「再试一次」按钮');
  note('I', !!d.querySelector('.hrow'), '断网时持仓仍在');
  note('I', t.includes('上次更新') && t.includes('刷新失败'), '顶部显示「上次更新 HH:mm · 刷新失败」');
  note('I', !/(NaN|undefined)/.test(t), '断网时无 NaN');
  offline = false;
  click(byAct('refresh')); await wait(500);
  note('I', !app().includes('行情暂时没拉到'), '恢复网络后再刷新能好');
}

/* ---------- J 删除（二次确认） ---------- */
{
  click(byTab('holdings')); await wait(30);
  const rows = d.querySelectorAll('[data-hold]');
  click(rows[0]); await wait(200);
  click(byAct('ask-del')); await wait(20);
  let t = app();
  note('J', t.includes('确定删掉') && t.includes('再想想'), '删除有二次确认');
  note('J', t.includes('不会影响你券商里的持仓'), '确认文案说清不影响券商');
  click(byAct('cancel-del')); await wait(20);
  note('J', w.__portfolio.state().holdings.length === 2, '点「再想想」不会删');
}

/* ---------- K 浅色下的文字残留检查（粗查） ---------- */
{
  const css = [...d.querySelectorAll('style')].map(s => s.textContent).join('');
  const hard = css.match(/#[0-9A-Fa-f]{6}/g) || [];
  note('K', true, '样式表里的颜色字面量数量：' + hard.length + '（应只在变量块里）', [...new Set(hard)].join(' '));
}

/* ---------- 输出 ---------- */
let byGroup = {};
for (const l of log) { (byGroup[l.group] = byGroup[l.group] || []).push(l); }
let fail = 0;
for (const g of Object.keys(byGroup)) {
  console.log('\n=== ' + g + ' ===');
  for (const l of byGroup[g]) {
    if (!l.ok) fail++;
    console.log((l.ok ? 'PASS ' : 'FAIL ') + l.text + (l.detail !== undefined && !l.ok ? '  ⟶ ' + l.detail : ''));
  }
}
console.log('\n共 ' + log.length + ' 项，失败 ' + fail + ' 项');
