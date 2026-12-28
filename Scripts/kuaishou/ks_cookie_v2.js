// Loon: 快手 / 快手极速版 Cookie 自动抓取（多账号，含快手 App 任务中心 H5 上下文）
// 抓两类请求头 Cookie：
//   1) 极速版/App API 请求（含 kuaishou.api_st）→ 存到账号条目的 c
//   2) 快手 App 任务中心 H5 页面请求（含 kuaishou.h5_st）→ 存到账号条目的 h5 + ua
// 统一累积到 $persistentStore("ks_accounts")（JSON 数组），按 userId 去重
(() => {
  const KEY_ACCOUNTS = "ks_accounts";
  const KEY_COOKIE = "ks_cookie";
  const MAX_ACCOUNTS = 10;
  const H5_SIG = ["kuaishou.h5_st", "token", "kwscode"];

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
  function headerVal(h, name) {
    let out = "";
    if (!h) return out;
    Object.keys(h).forEach((k) => {
      if (String(k).toLowerCase() !== name) return;
      if (out) return;
      const v = h[k];
      out = Array.isArray(v) ? String(v[0] == null ? "" : v[0]) : String(v == null ? "" : v);
    });
    return out.trim();
  }
  function mergeSetCookie(jar) {
    try {
      const rh = ($response && $response.headers) || {};
      let sc = "";
      Object.keys(rh).forEach((k) => {
        if (String(k).toLowerCase() !== "set-cookie") return;
        const v = rh[k];
        sc += "\n" + (Array.isArray(v) ? v.join("\n") : String(v == null ? "" : v));
      });
      const KEYS = ["kuaishou.api_st", "kuaishou.h5_st", "egid", "userId", "ud", "kpn", "kpf", "token"];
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
    const t = String(jar.token || "").trim();
    const m = /-(\d+)$/.exec(t);
    if (m) return m[1];
    const e = String(jar.egid || "").trim();
    if (e) return "egid" + e.slice(-12);
    return "st" + String(jar["kuaishou.api_st"] || jar["kuaishou.h5_st"] || "").slice(0, 16);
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
      return Array.isArray(j) ? j.filter((x) => x && (x.c || x.h5)) : [];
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
  function h5Sig(jar) {
    return H5_SIG.map((k) => String(jar[k] || "")).join("|");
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
      const hasApi = !!jar["kuaishou.api_st"];
      const hasH5 = !!jar["kuaishou.h5_st"];
      if (!hasApi && !hasH5) {
        $done({});
        return;
      }
      const id = accountKey(jar);
      if (!id || id.indexOf("st") === 0) {
        $done({});
        return;
      }
      const arr = readAccounts();
      let idx = arr.findIndex((x) => x.id === id);
      if (idx < 0) {
        arr.push({ id, ts: Date.now() });
        idx = arr.length - 1;
      }
      const ent = arr[idx] || {};
      const beforeH5 = String(ent.h5 || "");
      const beforeH5Sig = h5Sig(parseCookie(beforeH5));
      let isNew = !ent.c && !ent.h5;
      let changed = false;
      let h5Changed = false;

      if (hasApi) {
        if (!jar.kpn || !/NEBULA/i.test(jar.kpn)) jar.kpn = "KUAISHOU_NEBULA";
        if (!jar.kpf) jar.kpf = "ANDROID_PHONE";
        const fixed = cookieHeader(jar);
        const cur = String(ent.c || "");
        if (!cur || score(fixed) > score(cur) || (score(fixed) === score(cur) && fixed.length >= cur.length && fixed !== cur)) {
          ent.c = fixed;
          ent.ts = Date.now();
          changed = true;
        }
      }
      if (hasH5) {
        const h5fixed = cookieHeader(jar);
        const sig = h5Sig(jar);
        if (sig !== beforeH5Sig || !beforeH5) {
          ent.h5 = h5fixed;
          ent.h5sig = sig;
          const ua = headerVal(req.headers, "user-agent");
          if (ua) ent.ua = ua;
          ent.ts = Date.now();
          changed = true;
          h5Changed = true;
        } else if (!ent.ua) {
          const ua = headerVal(req.headers, "user-agent");
          if (ua) {
            ent.ua = ua;
            changed = true;
          }
        }
      }
      if (changed) {
        arr[idx] = ent;
        while (arr.length > MAX_ACCOUNTS) arr.shift();
        $persistentStore.write(JSON.stringify(arr), KEY_ACCOUNTS);
        if (ent.c) $persistentStore.write(ent.c, KEY_COOKIE);
        console.log("[KS-COOKIE] saved " + label(id) + " 共 " + arr.length + " 个账号 api=" + !!ent.c + " h5=" + !!ent.h5 + (ent.h5 ? " ua=" + String(ent.ua || "").slice(0, 40) : ""));
        if (isNew) notify("快手Cookie已添加", label(id), "当前共 " + arr.length + " 个账号，签到插件会自动按账号执行");
        else if (h5Changed) notify("快手Cookie已更新", label(id), "已更新任务中心登录态（H5），共 " + arr.length + " 个账号");
        else notify("快手Cookie已更新", label(id), "当前共 " + arr.length + " 个账号，Cookie 长度 " + String(ent.c || ent.h5).length);
      }
    } catch (e) {
      console.log("[KS-COOKIE] capture error " + e);
    }
    $done({});
  }

  capture();
})();
