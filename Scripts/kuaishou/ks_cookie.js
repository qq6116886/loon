// Loon: 快手 / 快手极速版 Cookie 自动抓取（多账号）
// http-response 阶段读取快手请求头 Cookie，自动累积到 $persistentStore("ks_accounts")（JSON 数组）
// 兼容 $persistentStore("ks_cookie")（保存最近一次抓到的 Cookie）
// 多账号用法：在快手 App 切换账号 → 进入「我」→「去赚钱」页停留 5 秒，每个账号自动收录
(() => {
  const KEY_ACCOUNTS = "ks_accounts";
  const KEY_COOKIE = "ks_cookie";
  const KEY_LAST = "ks_last_notify";
  const MAX_ACCOUNTS = 10;

  function parseCookie(s) {
    const o = {};
    String(s || "")
      .replace(/\r?\n/g, ";")
      .split(";")
      .forEach((p) => {
        p = p.replace(/^\s*cookie\s*:\s*/i, "");
        const i = p.indexOf("=");
        if (i > 0) {
          const k = p.slice(0, i).trim();
          const v = p.slice(i + 1).trim();
          if (k && !(k in o)) o[k] = v;
        }
      });
    return o;
  }
  // 兼容单行 / 多行 / 数组形式的 Cookie 头
  function headerCookie(h) {
    const vals = [];
    if (!h) return "";
    Object.keys(h).forEach((k) => {
      if (String(k).toLowerCase() !== "cookie") return;
      const v = h[k];
      if (Array.isArray(v)) v.forEach((x) => vals.push(String(x == null ? "" : x)));
      else if (v != null) vals.push(String(v));
    });
    return vals.join("; ");
  }
  // 请求 Cookie 缺关键键时，从响应 Set-Cookie 补
  function mergeSetCookie(jar) {
    try {
      const rh = ($response && $response.headers) || {};
      let sc = "";
      Object.keys(rh).forEach((k) => {
        if (String(k).toLowerCase() !== "set-cookie") return;
        const v = rh[k];
        sc += "\n" + (Array.isArray(v) ? v.join("\n") : String(v == null ? "" : v));
      });
      const KEYS = ["kuaishou.api_st", "egid", "userId", "ud", "kpn", "kpf"];
      sc.split(/\r?\n/).forEach((line) => {
        const kv = String(line).split(";")[0] || "";
        const i = kv.indexOf("=");
        if (i <= 0) return;
        const k = kv.slice(0, i).trim();
        const v = kv.slice(i + 1).trim();
        if (KEYS.indexOf(k) >= 0 && v && !jar[k]) jar[k] = v;
      });
    } catch (e) {}
  }
  function cookieHeader(o) {
    return Object.keys(o)
      .map((k) => k + "=" + o[k])
      .join("; ");
  }
  function score(s) {
    return (/egid=/.test(s) ? 2 : 0) + (/userId=/.test(s) || /(^|; )ud=/.test(s) ? 1 : 0) + (/kuaishou\.api_st=/.test(s) ? 1 : 0);
  }
  function accountKey(jar) {
    const u = String(jar.userId || jar.ud || "").trim();
    if (u) return u;
    const e = String(jar.egid || "").trim();
    if (e) return "egid" + e.slice(-12);
    return "st" + String(jar["kuaishou.api_st"] || "").slice(0, 16);
  }
  function label(id) {
    const s = String(id || "");
    return "账号…" + (s.length > 4 ? s.slice(-4) : s);
  }
  function readAccounts() {
    try {
      const raw = $persistentStore.read(KEY_ACCOUNTS) || "";
      if (!raw) return [];
      const j = JSON.parse(raw);
      return Array.isArray(j) ? j.filter((x) => x && x.c) : [];
    } catch (e) {
      return [];
    }
  }
  function notify(title, sub, body) {
    try {
      console.log("[KS-COOKIE] " + title + (sub ? " | " + sub : "") + (body ? " | " + body : ""));
      if (typeof $notification !== "undefined" && $notification && typeof $notification.post === "function")
        $notification.post(title, sub || "", body || "");
    } catch (e) {}
  }

  function capture() {
    try {
      const req = $request || {};
      const url = String(req.url || "");
      if (url && !/(kuaishou\.com|ksapisrv\.com|gifshow\.com|kuaishouzt\.com)/i.test(url)) {
        $done({});
        return;
      }
      const jar = parseCookie(headerCookie(req.headers));
      mergeSetCookie(jar);
      if (!jar["kuaishou.api_st"]) {
        $done({});
        return;
      }
      if (!jar.kpn || !/NEBULA/i.test(jar.kpn)) jar.kpn = "KUAISHOU_NEBULA";
      if (!jar.kpf) jar.kpf = "ANDROID_PHONE";
      const fixed = cookieHeader(jar);
      const id = accountKey(jar);
      const arr = readAccounts();
      const idx = arr.findIndex((x) => x.id === id);
      let changed = false;
      let isNew = false;
      if (idx < 0) {
        arr.push({ id, c: fixed, ts: Date.now() });
        isNew = true;
        changed = true;
      } else if (score(fixed) > score(arr[idx].c) || (score(fixed) === score(arr[idx].c) && fixed.length >= arr[idx].c.length && fixed !== arr[idx].c)) {
        arr[idx] = { id, c: fixed, ts: Date.now() };
        changed = true;
      }
      while (arr.length > MAX_ACCOUNTS) arr.shift();
      if (changed) {
        $persistentStore.write(JSON.stringify(arr), KEY_ACCOUNTS);
        $persistentStore.write(fixed, KEY_COOKIE);
        console.log("[KS-COOKIE] saved " + label(id) + " 共 " + arr.length + " 个账号 len=" + fixed.length + " egid=" + /egid=/.test(fixed));
        if (isNew) notify("快手Cookie已添加", label(id), "当前共 " + arr.length + " 个账号，签到插件会自动按账号执行");
        else notify("快手Cookie已更新", label(id), "当前共 " + arr.length + " 个账号，Cookie 长度 " + fixed.length);
      }
    } catch (e) {
      console.log("[KS-COOKIE] capture error " + e);
    }
    $done({});
  }

  capture();
})();
