import fs from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';

import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FX = path.join(HERE, 'fixtures');
const PAGE = process.argv[2] || path.join(HERE, '..', 'app/src/main/assets/index.html');

export function loadFx(name){
  const buf = fs.readFileSync(path.join(FX, name));
  // 腾讯行情/公告可能是 GBK：用 TextDecoder 检测
  const s = buf.toString('utf8');
  if (!s.includes('\uFFFD')) return s;
  return new TextDecoder('gbk').decode(buf);
}

export const fx = {
  fundBasic: () => loadFx('fund_basic_161725.txt'),
  fundHisnet: () => loadFx('fund_hisnet_161725.txt'),
  stockQuote: () => loadFx('tencent_quote_600519.txt'),
  fundQuote: () => loadFx('tencent_quote_161725.txt'),
  stockKline: () => loadFx('tencent_kline_600519_day.json'),
  fundKline: () => loadFx('tencent_kline_161725_day.json'),
  ann: () => loadFx('ann_600519.json'),
  searchStock: (k) => loadFx(k === '南方' ? 'stock_search_南方.json' : 'stock_search_600519.json'),
  searchFund: (k) => loadFx(k === '南方' ? 'fund_search_nanfang.json' : 'fund_search_baijiu.json'),
  kline: (code, period) => loadFx('tencent_kline_' + code + '_' + (period || 'day') + '.json')
};

// 路由：按 url 返回 {code, body} 或 {error}
export function makeRouter(opts = {}){
  return function(url){
    const u = decodeURIComponent(url);
    if (u.includes('fundmobapi') && u.includes('FundMNBasicInformation')) return { code: 200, body: fx.fundBasic() };
    if (u.includes('fundmobapi') && u.includes('FundMNHisNetList')) return { code: 200, body: fx.fundHisnet() };
    if (u.includes('qt.gtimg.cn/q=')) {
      if (u.includes('161725')) return { code: 200, body: fx.fundQuote() };
      return { code: 200, body: fx.stockQuote() };
    }
    if (u.includes('web.ifzq.gtimg.cn')) {
      const period = u.includes(',week,') ? 'week' : u.includes(',month,') ? 'month' : 'day';
      if (u.includes('161725')) return { code: 200, body: fx.kline('161725', period) };
      return { code: 200, body: fx.kline('600519', period) };
    }
    if (u.includes('np-anotice-stock')) return { code: 200, body: fx.ann() };
    if (u.includes('FundSearchAPI')) {
      const m = u.match(/key=([^&]+)/); return { code: 200, body: fx.searchFund(m ? m[1] : '') };
    }
    if (u.includes('searchapi.eastmoney.com')) {
      const m = u.match(/input=([^&]+)/); return { code: 200, body: fx.searchStock(m ? m[1] : '') };
    }
    return { code: 404, body: '' };
  };
}

export function makeDom(router, seed){
  const html = fs.readFileSync(PAGE, 'utf8');
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', url: 'https://portfolio.local/index.html', pretendToBeVisual: true,
    beforeParse(w){
      w.scrollTo = () => {};
      if (seed) for (const k in seed) w.localStorage.setItem(k, seed[k]);
      // Native 桥：异步回调 __nativeHttpDone
      w.Native = {
        httpRequest(id, method, url, headersJson, body, timeoutMs){
          const r = router(url);
          setTimeout(() => {
            if (w.__nativeHttpDone) w.__nativeHttpDone(id, r.error ? { code: 0, body: '', error: r.error } : { code: r.code, body: r.body });
          }, 0);
        },
        toast(){}, today(){ return '2026-12-24'; },
        saveText(name, content){ w.__savedText = content; w.__savedName = name; }
      };
      w.AndroidBridge = { setTheme(t){ w.__theme = t; } };
    }
  });
  return dom;
}
export const wait = (ms) => new Promise(r => setTimeout(r, ms));
