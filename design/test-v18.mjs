/* 持仓看板 v1.8 专项测试：点空白不重绘（bug 修复）+ 修改/记账/搜索排序/占比/排行/更多数据/180天/提醒/已清仓 */
import fs from 'fs';
import { JSDOM } from 'jsdom';
import { makeRouter, wait } from './harness.mjs';

let fails = 0;
const ok = (n, c, e) => { if (c) console.log('PASS', n); else { fails++; console.log('FAIL', n, e === undefined ? '' : JSON.stringify(e).slice(0, 300)); } };
const PAGE = process.argv[2] || new URL('../app/src/main/assets/index.html', import.meta.url).pathname;
const html = fs.readFileSync(PAGE, 'utf8');
const base = makeRouter();
const seed = (holdings, extra) => Object.assign({'portfolio.v1': JSON.stringify(Object.assign({holdings, theme: 'dark', updatedAt: 0, lastOk: 0, closedNotice: false}, extra || {}))}, {});
const mk = (holdings, extra, router) => {
  const r = router || base;
  return new JSDOM(html, { runScripts: 'dangerously', url: 'https://portfolio.local/index.html', pretendToBeVisual: true,
    beforeParse(w){
      w.scrollTo = () => {}; w.scrollY = 0;
      if (holdings !== null) { const sd = seed(holdings, extra); for (const k in sd) w.localStorage.setItem(k, sd[k]); }
      w.Native = { httpRequest(id, m, url){ const res = r(url); setTimeout(() => { w.__nativeHttpDone && w.__nativeHttpDone(id, res.error ? {code:0, body:'', error:res.error} : {code: res.code, body: res.body}); }, 5); },
        toast(){ w.__toast = arguments[0]; }, today(){ return '2026-12-25'; }, saveText(n, c){ w.__savedText = c; }, openUrl(){} };
      w.AndroidBridge = { setTheme(t){ w.__theme = t; } };
    }
  });
};
const $ = (d, s) => d.querySelector(s), $$ = (d, s) => [...d.querySelectorAll(s)];
const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click', {bubbles: true}));
const typeIn = (w, el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', {bubbles: true})); };
const text = (d) => d.getElementById('app').textContent;
const fund = { id:'h1', type:'fund', code:'161725', name:'招商中证白酒指数(LOF)A', qty:1000, cost:0.5, addedAt: 1700000000000 };
const stock = { id:'h2', type:'stock', code:'600519', name:'贵州茅台', qty:100, cost:1400, addedAt: 1700000000000 };

/* ========== 1. Bug 修复：点空白不整页重绘 ========== */
{
  const dom = mk([fund]); const w = dom.window, d = w.document; await wait(400);
  const heroBefore = $(d, '.hero');
  click($(d, '.screen')); await wait(30);
  ok('点页面空白处：总览 hero 节点未被重建', $(d, '.hero') === heroBefore);
  const navBefore = $(d, '#nav button.on');
  click($(d, '.screen')); await wait(30);
  ok('点空白处：当前页签不变（仍是总览）', $(d, '#nav button.on') === navBefore && w.__portfolio.state().theme === 'dark');
  // 点 <html>/<body> 也不触发
  click(d.documentElement); await wait(20);
  ok('点 html 根元素不触发切主题', $(d, '.hero') === heroBefore && w.__portfolio.state().theme === 'dark');
  // 主题按钮仍然可用
  click($(d, '#nav [data-tab="me"]')); await wait(30);
  click($(d, '[data-theme="light"]')); await wait(30);
  ok('主题按钮仍可切换（light）', w.__portfolio.state().theme === 'light' && d.documentElement.getAttribute('data-theme') === 'light');
  // 持仓页空白也不重建
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  const rowBefore = $(d, '[data-hold]');
  click($(d, '.screen')); await wait(30);
  ok('持仓页点空白不重建持仓行', $(d, '[data-hold]') === rowBefore);
}

/* ========== 2. 直接修改数量 / 成本 ========== */
{
  const dom = mk([fund]); const w = dom.window, d = w.document; await wait(400);
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(300);
  click($(d, '[data-act="edit-holding"]')); await wait(30);
  ok('点修改：出现编辑表单', !!$(d, '#eQty') && !!$(d, '#eCost') && !!$(d, '#eNote'));
  ok('编辑表单预填当前数量与成本（纯数字，不带千分位）', $(d, '#eQty').value === '1000' && $(d, '#eCost').value === '0.5', [$(d, '#eQty').value, $(d, '#eCost').value]);
  typeIn(w, $(d, '#eQty'), '2000'); typeIn(w, $(d, '#eCost'), '0.6'); typeIn(w, $(d, '#eNote'), '加仓了');
  click($(d, '[data-act="save-edit"]')); await wait(50);
  const h = w.__portfolio.state().holdings[0];
  ok('改数量：qty 2000 生效并持久化', h.qty === 2000 && JSON.parse(w.localStorage.getItem('portfolio.v1')).holdings[0].qty === 2000, h.qty);
  ok('改成本：cost 0.6 生效', Math.abs(h.cost - 0.6) < 1e-9, h.cost);
  ok('改备注：note 生效', h.note === '加仓了', h.note);
  const p = w.__portfolio.calcPos(h);
  ok('改完立刻重算：市值 2000×0.6165=1233.00', Math.abs(p.value - 1233) < 0.01, p.value);
  ok('改完立刻重算：收益 2000×(0.6165−0.6)=+33.00', Math.abs(p.profit - 33) < 0.01, p.profit);
  ok('改完页面显示新数量 2,000 份', /2,000 份/.test(text(d)), text(d).slice(0, 160));
  // 非法输入被拒
  click($(d, '[data-act="edit-holding"]')); await wait(30);
  typeIn(w, $(d, '#eQty'), '0');
  click($(d, '[data-act="save-edit"]')); await wait(30);
  ok('编辑：数量 0 被拒并提示', /份额要大于 0/.test(text(d)) && w.__portfolio.state().holdings[0].qty === 2000);
  // 取消恢复
  click($(d, '[data-act="cancel-edit"]')); await wait(30);
  ok('取消编辑：表单收起、数据没变', !$(d, '#eQty') && w.__portfolio.state().holdings[0].qty === 2000);
}

/* ========== 3. 记一笔买卖（买入加权 / 卖出落袋 / 全部卖完→已清仓） ========== */
{
  const dom = mk([fund]); const w = dom.window, d = w.document; await wait(400);
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(300);
  click($(d, '[data-act="trade-holding"]')); await wait(30);
  ok('点记一笔：出现买卖表单（默认买入）', !!$(d, '#tQty') && !!$(d, '#tPrice'));
  // 买入 1000 份 @ 0.7 → 新 qty 2000，成本 (1000*0.5 + 1000*0.7)/2000 = 0.6
  typeIn(w, $(d, '#tQty'), '1000'); typeIn(w, $(d, '#tPrice'), '0.7');
  click($(d, '[data-act="save-trade"]')); await wait(50);
  let h = w.__portfolio.state().holdings[0];
  ok('买入：qty 1000→2000', h.qty === 2000, h.qty);
  ok('买入：成本加权平均 = 0.6', Math.abs(h.cost - 0.6) < 1e-9, h.cost);
  ok('买入：写入 trades 1 条 buy', h.trades && h.trades.length === 1 && h.trades[0].kind === 'buy' && h.trades[0].qty === 1000);
  ok('买卖记录区块显示 买入', /买卖记录/.test(text(d)) && /买入/.test(text(d)));
  // 卖出 500 份 @ 0.8 → 剩 1500，落袋 500×(0.8−0.6)=100
  click($(d, '[data-act="trade-holding"]')); await wait(30);
  click($(d, '[data-act="trade-kind"][data-kind="sell"]')); await wait(30);
  typeIn(w, $(d, '#tQty'), '500'); typeIn(w, $(d, '#tPrice'), '0.8');
  click($(d, '[data-act="save-trade"]')); await wait(50);
  h = w.__portfolio.state().holdings[0];
  ok('卖出：qty 2000→1500', h.qty === 1500, h.qty);
  ok('卖出：成本不变 0.6', Math.abs(h.cost - 0.6) < 1e-9, h.cost);
  ok('卖出：落袋 +100', Math.abs(h.realized - 100) < 1e-9, h.realized);
  ok('卖出：trades 2 条（buy+sell）', h.trades.length === 2 && h.trades[1].kind === 'sell');
  // 卖出超过持有 → 被拒
  click($(d, '[data-act="trade-holding"]')); await wait(30);
  click($(d, '[data-act="trade-kind"][data-kind="sell"]')); await wait(30);
  typeIn(w, $(d, '#tQty'), '99999');
  click($(d, '[data-act="save-trade"]')); await wait(30);
  ok('卖出超量：提示不能超过持有数量', /不能超过现在持有/.test(text(d)) && w.__portfolio.state().holdings[0].qty === 1500);
  // 全部卖完 → 进已清仓，总资产归 0
  typeIn(w, $(d, '#tQty'), '1500');
  click($(d, '[data-act="save-trade"]')); await wait(60);
  ok('全部卖完：持仓 0 条', w.__portfolio.state().holdings.length === 0, w.__portfolio.state().holdings.length);
  ok('全部卖完：进已清仓 1 条', (w.__portfolio.state().closed || []).length === 1, (w.__portfolio.state().closed || []).length);
  ok('全部卖完：跳到我的页并显示已清仓', /已清仓/.test(text(d)) && /已清仓/.test(text(d)), text(d).slice(0, 120));
  ok('全部卖完：总览不再计入（calcTotals value=0）', w.__portfolio.calcTotals().value === 0, w.__portfolio.calcTotals().value);
}

/* ========== 4. 持仓搜索 + 排序 ========== */
{
  const dom = mk([fund, stock]); const w = dom.window, d = w.document; await wait(400);
  click($(d, '#nav [data-tab="holdings"]')); await wait(50);
  ok('持仓页有搜索框与排序下拉', !!$(d, '#hSearch') && !!$(d, '#hSort'));
  ok('默认 2 条', $$(d, '[data-hold]').length === 2);
  $(d, '#hSearch').focus();
  typeIn(w, $(d, '#hSearch'), '茅台'); await wait(30);
  ok('搜「茅台」：只剩 1 条（600519）', $$(d, '[data-hold]').length === 1 && /600519/.test(text(d)), $$(d, '[data-hold]').length);
  ok('搜索时焦点仍在搜索框（列表局部刷新）', d.activeElement === $(d, '#hSearch'), d.activeElement && d.activeElement.id);
  typeIn(w, $(d, '#hSearch'), '161725'); await wait(30);
  ok('搜代码 161725：命中基金', $$(d, '[data-hold]').length === 1 && /161725/.test(text(d)));
  typeIn(w, $(d, '#hSearch'), '不存在'); await wait(30);
  ok('搜不到：有中文空态', /没找到含「不存在」的持仓/.test(text(d)), text(d).slice(0, 80));
  typeIn(w, $(d, '#hSearch'), ''); await wait(30);
  ok('清空搜索：回到 2 条', $$(d, '[data-hold]').length === 2);
  // 排序：市值从大到小 → 茅台(152675) 在白酒(616.5)前
  const sel = $(d, '#hSort');
  sel.value = 'value'; sel.dispatchEvent(new w.Event('change', {bubbles: true})); await wait(30);
  const order1 = $$(d, '[data-hold]').map(e => e.textContent);
  ok('排序 市值从大到小：600519 在前', /600519/.test(order1[0]), order1.map(x => x.slice(0, 20)));
  sel.value = 'profit'; sel.dispatchEvent(new w.Event('change', {bubbles: true})); await wait(30);
  const order2 = $$(d, '[data-hold]').map(e => e.textContent);
  ok('排序 赚得最多：+12675 的茅台在前', /600519/.test(order2[0]));
  sel.value = 'loss'; sel.dispatchEvent(new w.Event('change', {bubbles: true})); await wait(30);
  const order3 = $$(d, '[data-hold]').map(e => e.textContent);
  ok('排序 亏得最多：赚 116.5 的白酒排前（相对最差）', /161725/.test(order3[0]), order3.map(x => x.slice(0, 24)));
  sel.value = 'name'; sel.dispatchEvent(new w.Event('change', {bubbles: true})); await wait(30);
  ok('排序 按名称：无 NaN/undefined', !/NaN|undefined/.test(text(d)) && $$(d, '[data-hold]').length === 2);
}

/* ========== 5. 每只仓位占比 ========== */
{
  const dom = mk([fund, stock]); const w = dom.window, d = w.document; await wait(400);
  click($(d, '#nav [data-tab="holdings"]')); await wait(50);
  const rowFund = $$(d, '[data-hold]').find(e => /161725/.test(e.textContent)).textContent;
  const rowStock = $$(d, '[data-hold]').find(e => /600519/.test(e.textContent)).textContent;
  ok('基金行显示占比 <1%（616.5/153291.5=0.4%）', /占 <1%/.test(rowFund), rowFund);
  ok('股票行显示占比 100%（152675/153291.5≈99.6%→100%）', /占 100%/.test(rowStock), rowStock);
  // 单只时不显示占比（没意义）
  const dom2 = mk([fund]); const w2 = dom2.window, d2 = w2.document; await wait(400);
  click($(d2, '#nav [data-tab="holdings"]')); await wait(50);
  ok('只有 1 只时不显示占比', !/占 /.test($$(d2, '[data-hold]')[0].textContent));
}

/* ========== 6. 赚最多 / 亏最多排行 ========== */
{
  const dom = mk([fund, stock]); const w = dom.window, d = w.document; await wait(400);
  ok('总览有赚最多/亏最多排行', /赚得最多/.test(text(d)) && /亏得最多/.test(text(d)), text(d).match(/.{0,10}(赚得最多|亏得最多).{0,10}/g));
  ok('两只都赚：赚最多显示茅台 +12,675.00', /赚得最多[\s\S]{0,80}贵州茅台/.test(text(d)) && /\+12,675\.00/.test(text(d)));
  ok('两只都赚：亏最多显示「暂时没有亏的」', /暂时没有亏的/.test(text(d)));
  const dom2 = mk([fund]); const w2 = dom2.window, d2 = w2.document; await wait(400);
  ok('只有 1 只时不显示排行（避免误导）', !/赚得最多/.test(text(d2)));
}

/* ========== 7. 详情页更多数据 ========== */
{
  const dom = mk([fund, stock]); const w = dom.window, d = w.document; await wait(400);
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(500);
  ok('详情页有 更多数据 区块', /更多数据/.test(text(d)));
  ok('更多数据：持有了 N 天', /持有了/.test(text(d)) && /天/.test(text(d)), text(d).match(/持有了.{0,10}/)?.[0]);
  ok('更多数据：占总资产 显示占比（基金 616.5/153291.5=0.4% → <1%）', /占总资产\s*<1%/.test(text(d)), text(d).match(/占总资产.{0,8}/)?.[0]);
  ok('更多数据：一共投入', /一共投入/.test(text(d)));
  ok('更多数据：持有期最高 / 最低（有历史数据时）', /持有期最高|持有期最低/.test(text(d)), text(d).match(/持有期.{0,20}/g));
  ok('详情页无 NaN/undefined', !/NaN|undefined/.test(text(d)));
}

/* ========== 8. 收益曲线 7/30/90/180 ========== */
{
  const dom = mk([fund]); const w = dom.window, d = w.document; await wait(400);
  const days = $$(d, '[data-curve]').map(e => e.getAttribute('data-curve'));
  ok('总览曲线有 7/30/90/180 四档', days.join(',') === '7,30,90,180', days);
  click($(d, '[data-curve="180"]')); await wait(30);
  ok('切 180 天：不报错、无 NaN', !/NaN|undefined/.test(text(d)) && $(d, '[data-curve="180"]').classList.contains('on'));
}

/* ========== 9. 涨跌提醒 ========== */
{
  // 茅台现价 1526.75，昨收 1535.84
  const dom = mk([stock]); const w = dom.window, d = w.document; await wait(400);
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(500);
  ok('详情页有 涨跌提醒 区块', /涨跌提醒/.test(text(d)));
  // 设一个已满足的价格提醒：涨到 1500（现价 1526.75 ≥ 1500）
  $(d, '#alertKind').value = 'price_up'; $(d, '#alertKind').dispatchEvent(new w.Event('change', {bubbles: true}));
  typeIn(w, $(d, '#alertVal'), '1500');
  click($(d, '[data-act="add-alert"]')); await wait(50);
  let h = w.__portfolio.state().holdings[0];
  ok('加提醒：alerts 1 条', (h.alerts || []).length === 1 && h.alerts[0].kind === 'price_up' && h.alerts[0].value === 1500, h.alerts);
  ok('提醒已满足：标记 hit=true', h.alerts[0].hit === true, h.alerts[0]);
  click($(d, '#nav [data-tab="overview"]')); await wait(50);
  ok('总览出现提醒横幅「提醒到了」', /你设的提醒到了/.test(text(d)) && /贵州茅台 涨到 1500\.00 元（现在 1526\.75 元）/.test(text(d)), text(d).match(/.{0,20}提醒到了.{0,50}/)?.[0]);
  click($(d, '[data-act="ack-alerts"]')); await wait(50);
  ok('点「知道了」：横幅消失、标记 acked', !/你设的提醒到了/.test(text(d)) && w.__portfolio.state().holdings[0].alerts[0].acked === true);
  // 设一个还没满足的：跌到 1000
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(400);
  $(d, '#alertKind').value = 'price_down'; $(d, '#alertKind').dispatchEvent(new w.Event('change', {bubbles: true}));
  typeIn(w, $(d, '#alertVal'), '1000');
  click($(d, '[data-act="add-alert"]')); await wait(50);
  h = w.__portfolio.state().holdings[0];
  ok('加未满足提醒：第 2 条 hit=false', h.alerts.length === 2 && h.alerts[1].hit === false, h.alerts);
  ok('未满足提醒不弹横幅', (() => { click($(d, '#nav [data-tab="overview"]')); return true; })() && !/你设的提醒到了/.test(text(d)));
  // 非法提醒
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(400);
  typeIn(w, $(d, '#alertVal'), '0');
  click($(d, '[data-act="add-alert"]')); await wait(30);
  ok('提醒数字 0 被拒', /提醒的数字要大于 0/.test(text(d)) && w.__portfolio.state().holdings[0].alerts.length === 2);
  // 删除一条提醒
  click($$(d, '[data-act="del-alert"]')[0]); await wait(30);
  ok('删掉提醒：剩 1 条', w.__portfolio.state().holdings[0].alerts.length === 1);
  // 刷新行情后检查提醒：新条件满足时会触发
  // 设一条 当天涨到 0.5% 的提醒（茅台当日 −0.59%，不满足）
  $(d, '#alertKind').value = 'pct_up'; $(d, '#alertKind').dispatchEvent(new w.Event('change', {bubbles: true}));
  typeIn(w, $(d, '#alertVal'), '0.5');
  click($(d, '[data-act="add-alert"]')); await wait(30);
  ok('加当天涨到 +0.5% 提醒：未满足', w.__portfolio.state().holdings[0].alerts.some(a => a.kind === 'pct_up' && a.hit === false));
  // 刷新后仍不满足 → 不弹
  click($(d, '#nav [data-tab="overview"]')); await wait(30);
  click($(d, '[data-act="refresh"]')); await wait(300);
  ok('刷新后未满足的提醒不误报', !/你设的提醒到了/.test(text(d)));
}

/* ========== 10. 导出/导入保留新字段 ========== */
{
  const dom = mk([stock]); const w = dom.window, d = w.document; await wait(400);
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(300);
  click($(d, '[data-act="edit-holding"]')); await wait(30);
  typeIn(w, $(d, '#eQty'), '200'); typeIn(w, $(d, '#eCost'), '1500');
  click($(d, '[data-act="save-edit"]')); await wait(30);
  click($(d, '[data-act="trade-holding"]')); await wait(30);
  typeIn(w, $(d, '#tQty'), '100'); typeIn(w, $(d, '#tPrice'), '1600');
  click($(d, '[data-act="save-trade"]')); await wait(30);
  $(d, '#alertKind').value = 'price_up'; $(d, '#alertKind').dispatchEvent(new w.Event('change', {bubbles: true}));
  typeIn(w, $(d, '#alertVal'), '2000');
  click($(d, '[data-act="add-alert"]')); await wait(30);
  const exported = w.__portfolio.exportJson();
  const o = JSON.parse(exported);
  ok('导出包含 trades / alerts / realized', o.holdings[0].trades.length === 1 && o.holdings[0].alerts.length === 1 && o.holdings[0].realized === 0, o.holdings[0]);
  ok('导出带 tradedAt 保留持有天数', o.holdings[0].tradedAt === 1700000000000, o.holdings[0].tradedAt);
  const r = w.__portfolio.importJson(exported);
  const h = w.__portfolio.state().holdings[0];
  ok('导入保留 trades / alerts / realized', r.ok && h.trades.length === 1 && h.alerts.length === 1 && h.qty === 300, h);
  ok('导入保留 tradedAt', h.addedAt === 1700000000000, h.addedAt);
  ok('导入旧版备份（无新字段）仍可用', (() => { const rr = w.__portfolio.importJson(JSON.stringify({holdings:[{type:'fund',code:'161725',qty:100,cost:0.6}]})); const hh = w.__portfolio.state().holdings[0]; return rr.ok && hh.trades.length === 0 && hh.alerts.length === 0; })());
}

/* ========== 11. 返回键优先收表单 ========== */
{
  const dom = mk([fund]); const w = dom.window, d = w.document; await wait(400);
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(300);
  click($(d, '[data-act="edit-holding"]')); await wait(30);
  ok('编辑态返回 true（留在详情页）', w.__goBack() === true && !$(d, '#eQty') && /我的一笔/.test(text(d)), text(d).slice(0, 60));
  ok('再返回：回持仓页', w.__goBack() === true && !/我的一笔/.test(text(d)) && !!$(d, '#nav').style.display !== undefined);
}

/* ========== 12. 老数据兼容与无 NaN ========== */
{
  // 旧版数据：无 trades/alerts/realized 字段、addedAt=1（无效）
  const old = [{id:'h1', type:'stock', code:'600519', name:'贵州茅台', qty:100, cost:1400, addedAt:1}];
  const dom = mk(old); const w = dom.window, d = w.document; await wait(400);
  ok('老数据加载不崩、无 NaN/undefined', !/NaN|undefined/.test(text(d)), text(d).match(/.{0,20}(NaN|undefined).{0,20}/)?.[0]);
  const h = w.__portfolio.state().holdings[0];
  ok('老数据补空数组 trades/alerts', Array.isArray(h.trades) && h.trades.length === 0 && Array.isArray(h.alerts) && h.alerts.length === 0);
  click($(d, '#nav [data-tab="holdings"]')); await wait(30);
  click($(d, '[data-hold]')); await wait(500);
  ok('老数据 addedAt=1（无效）：不显示「持有了 N 天」', !/持有了/.test(text(d)), text(d).match(/持有了.{0,10}/)?.[0]);
  ok('老数据详情无 NaN', !/NaN|undefined/.test(text(d)));
}

console.log(fails ? `\n${fails} FAILED` : '\nV1.8 ALL PASS'); process.exit(fails ? 1 : 0);
