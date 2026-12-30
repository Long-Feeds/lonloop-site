// 落日狂飙 — 全屏：能用浏览器全屏接口的直接进，不给网页全屏的（苹果手机、飞书/微信内置浏览器）弹说明
const doc = document, root = doc.documentElement;
const el = () => doc.fullscreenElement || doc.webkitFullscreenElement || null;
const req = root.requestFullscreen || root.webkitRequestFullscreen;
const can = !!req && (doc.fullscreenEnabled || doc.webkitFullscreenEnabled || false);
const ua = navigator.userAgent;
// 从主屏幕图标打开的：本来就没有地址栏，不需要按钮（浏览器自己进了全屏时 display-mode 也会变，所以只在载入时看一次）
const installed = navigator.standalone === true || (!el() && ['fullscreen', 'standalone'].some((m) => matchMedia(`(display-mode: ${m})`).matches));
const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const inApp = /MicroMessenger|Lark|Feishu|QQ\/|Weibo|DingTalk|aweme/i.test(ua);
const mem = { get: () => { try { return sessionStorage.sdFs; } catch (e) { return ''; } }, set: (v) => { try { sessionStorage.sdFs = v; } catch (e) { /* 无痕模式可能不让写 */ } } };

export function createFullscreen({ touch, onHelp, onChange }) {
  const btns = [...doc.querySelectorAll('.fs-btn')];
  function sync() {
    const on = !!el();
    doc.body.classList.toggle('isfs', on);
    btns.forEach((b) => { const t = b.querySelector('.fs-t'); if (t) t.textContent = on ? '退出全屏' : '全屏'; b.setAttribute('aria-label', on ? '退出全屏' : '全屏'); });
  }
  const lock = () => { try { const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 不支持锁横屏就算了 */ } };
  async function enter() {
    if (!can) return false;
    if (el()) return true;
    try { await req.call(root, { navigationUI: 'hide' }); } catch (e) { return false; }
    // 有的内置浏览器接口在、调用也不报错，但就是没反应：等一下再看结果
    for (let i = 0; i < 12 && !el(); i++) await new Promise((r) => setTimeout(r, 80));
    if (!el()) return false;
    if (touch) lock();
    mem.set('1');
    return true;
  }
  function exit() { mem.set('0'); const f = doc.exitFullscreen || doc.webkitExitFullscreen; try { const p = f && f.call(doc); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 已经退出了 */ } }
  const help = () => onHelp(inApp ? 'app' : ios ? 'ios' : 'other');
  async function toggle() { if (el()) exit(); else if (!(await enter())) help(); }
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(e, () => { if (!el() && !doc.hidden) mem.set('0'); sync(); onChange(); });
  btns.forEach((b) => { b.hidden = installed; b.addEventListener('click', () => { b.blur(); toggle(); }); });
  if (installed) doc.body.classList.add('installed');
  // 换地图会重新载入页面，浏览器会顺手退出全屏：载入前在全屏的话，第一次点屏幕就接着全屏
  let left = false; addEventListener('pagehide', () => { left = true; if (el()) mem.set('1'); });
  if (mem.get() === '1' && can && !installed) { const again = (e) => { if (e.target.closest && e.target.closest('.fs-btn')) return; doc.removeEventListener('click', again, true); doc.removeEventListener('touchend', again, true); if (!left && !el()) enter(); }; doc.addEventListener('click', again, true); doc.addEventListener('touchend', again, true); }
  sync();
  // auto：手机上点「开始驾驶」顺带进全屏；自己退出过就不再自动进
  return { toggle, auto() { if (touch && can && !installed && mem.get() !== '0') enter(); }, get on() { return !!el(); }, can, installed };
}
