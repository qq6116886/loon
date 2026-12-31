// Loon: 快手 / 快手极速版 每日签到 + 开宝箱（多账号）
// 账号来源（自动合并去重，最多 10 个）：
//   1) 插件设置里的手动槽位：cookie1（账号1）+ a1on，extra（更多账号，一行一个）+ extraOn；兼容旧 cookie2~4/a2on~a4on
//   2) 「快手Cookie获取」插件自动抓取并累积在 $persistentStore("ks_accounts") 的账号
//   3) 兼容旧键 $persistentStore("ks_cookie")
// 每次执行：每个账号先签到（今日已签自动跳过）→ 再尝试开宝箱（进度未满 / 冷却中自动跳过）
// $argument：对象（Loon 插件定时传入）或字符串（sign / box / all，便于单测；JSON 字符串也可以）
(() => {
  const KEY_ACCOUNTS = "ks_accounts";
  const KEY_COOKIE = "ks_cookie";
  const HOST_NEBULA = "https://nebula.kuaishou.com";
  const HOST_ENCOURAGE = "https://encourage.kuaishou.com";
  const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ksNebula/14.9.21.4453 ISLP/0 KDT/PHONE NetType/WIFI locale/zh-Hans WebViewType/WK";
  const KWAI_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Kwai/12.10.10.9023 ISLP/0 StatusHT/47 KDT/PHONE ISDM/0 TitleHT/44 NetType/WIFI ICFO/0 locale/zh-Hans CT/0 Yoda/3.0.5 ISLB/0 CoIS/2 ISLM/0 WebViewType/WK BHT/102 AZPREFIX/az4";
  const H5_REF = "https://encourage.kuaishou.com/kwai/calendar?layoutType=4&source=card";
  const APP_REF = "https://encourage.kuaishou.com/kwai/task?layoutType=4&source=pendant&hyId=encourage_earning";
  const TASK_URL = HOST_ENCOURAGE + "/rest/wd/encourage/task/list?searchWidgetStatus=false&rankWidgetStatus=false&source=pendant&encourageDesktopWidgetStatus=false";
  const R = { OK: 1, NET: 2, SIG_FAIL: 50, SIGNED_TODAY: 102006 };

  function notify(title, sub, body) {
    sub = sub || "";
    body = body || "";
    console.log("[KS] " + title + (sub ? " | " + sub : "") + (body ? " | " + body : ""));
    try {
      if (typeof $notification !== "undefined" && $notification && typeof $notification.post === "function")
        $notification.post(title, sub, body);
    } catch (e) {}
  }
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
  function cookieHeader(o) {
    return Object.keys(o)
      .map((k) => k + "=" + o[k])
      .join("; ");
  }
  function plain(s) {
    return String(s == null ? "" : s).replace(/<[^>]+>/g, "");
  }

  // ---------- 参数与账号收集 ----------
  function onoff(v, dflt) {
    if (v === undefined || v === null || v === "") return dflt;
    if (v === true || v === 1 || /^(1|true|on|yes|开)$/i.test(String(v).trim())) return true;
    if (v === false || v === 0 || /^(0|false|off|no|关)$/i.test(String(v).trim())) return false;
    return dflt;
  }
  function parseArgs() {
    const out = { mode: "", manual: [], autoOn: true, tick: false, runNow: false };
    let a = typeof $argument === "undefined" ? null : $argument;
    if (typeof a === "string") {
      const s = a.trim();
      if (!s) return out;
      if (/^(sign|box|all)$/i.test(s)) {
        out.mode = s.toLowerCase();
        return out;
      }
      try {
        a = JSON.parse(s);
      } catch (e) {
        out.mode = s.toLowerCase();
        return out;
      }
    }
    if (a && typeof a === "object") {
      const m = String(a.mode || a.task || a.action || "").trim().toLowerCase();
      if (/^(sign|box|all)$/.test(m)) out.mode = m;
      out.autoOn = onoff(a.autoOn !== undefined ? a.autoOn : a.auto, true);
      out.tick = a.tick === true || /^(1|true|on|yes|开)$/i.test(String(a.tick == null ? "" : a.tick).trim()) || Object.prototype.hasOwnProperty.call(a, "runNow") || Object.prototype.hasOwnProperty.call(a, "now");
      out.runNow = onoff(a.runNow !== undefined ? a.runNow : a.now, false);
      for (let i = 1; i <= 10; i++) {
        const v = a["cookie" + i];
        if (typeof v !== "string" || !v.trim() || /^(none|null|空|留空)$/i.test(v.trim())) continue;
        const on = onoff(a["a" + i + "on"] !== undefined ? a["a" + i + "on"] : a["use" + i], true);
        if (!on) {
          console.log("[KS] 手动" + i + " 已关闭启用开关，跳过");
          continue;
        }
        out.manual.push({ label: "手动" + i, raw: v.trim() });
      }
      if (typeof a.cookies === "string" && a.cookies.trim()) out.manual.push({ label: "手动", raw: a.cookies.trim() });
      // 合并槽：更多账号 Cookie（一个输入框放多条，用 extraOn 统一开关）
      const extra = typeof a.extra === "string" ? a.extra : typeof a.more === "string" ? a.more : "";
      const ev = extra.trim();
      if (ev && !/^(none|null|空|留空)$/i.test(ev)) {
        const eOn = onoff(a.extraOn !== undefined ? a.extraOn : a.eon, true);
        if (!eOn) console.log("[KS] 更多账号 已关闭启用开关，跳过");
        else out.manual.push({ label: "更多", raw: ev });
      }
    }
    return out;
  }
  function splitCookies(s) {
    return String(s || "")
      .split(/\r?\n|&&|#/)
      .map((x) => x.trim())
      .filter((x) => /kuaishou\.(api_st|h5_st)=/.test(x));
  }
  function normalizeJar(raw) {
    const jar = parseCookie(raw);
    const hasApi = !!jar["kuaishou.api_st"];
    const hasH5 = !!jar["kuaishou.h5_st"];
    if (!hasApi && !hasH5) return null;
    if (hasApi) {
      if (!jar.kpn || !/NEBULA/i.test(jar.kpn)) jar.kpn = "KUAISHOU_NEBULA";
      if (!jar.kpf) jar.kpf = "ANDROID_PHONE";
    }
    return { jar, raw: cookieHeader(jar), api: hasApi, h5: hasH5 };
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
  function collectAccounts() {
    const args = parseArgs();
    const map = {};
    const order = [];
    const ensure = (id) => {
      if (!map[id]) {
        const tail = id.length > 4 ? id.slice(-4) : id;
        map[id] = { id, label: "账号…" + tail, jar: null, h5: "", ua: "", _labelled: false };
        order.push(id);
      }
      return map[id];
    };
    const add = (raw, prefix, meta) => {
      splitCookies(raw).forEach((c) => {
        const n = normalizeJar(c);
        if (!n) return;
        const id = accountKey(n.jar);
        if (!id || id.slice(0, 2) === "st") return;
        const acc = ensure(id);
        if (prefix && !acc._labelled) {
          acc.label = prefix + "…" + (id.length > 4 ? id.slice(-4) : id);
          acc._labelled = true;
        }
        if (n.api && !acc.jar) acc.jar = n.jar;
        if (n.h5 && !acc.h5) acc.h5 = n.raw;
        if (meta && meta.ua && !acc.ua) acc.ua = meta.ua;
      });
    };
    // 1) 手动槽位优先
    args.manual.forEach((m) => add(m.raw, m.label));
    // 2) 自动抓取的多账号（受 autoOn 开关控制）
    if (args.autoOn) {
      try {
        const raw = $persistentStore.read(KEY_ACCOUNTS) || "";
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr))
            arr.forEach((x) => {
              if (!x) return;
              if (x.h5) add(x.h5, "账号", { ua: x.ua });
              if (x.c) add(x.c, "账号");
            });
        }
      } catch (e) {}
      // 3) 兼容旧单 Cookie
      try {
        const old = $persistentStore.read(KEY_COOKIE) || "";
        if (old) add(old, "账号");
      } catch (e) {}
    }
    const list = order.map((id) => map[id]);
    return { mode: args.mode || "all", accounts: list };
  }

  // ---------- HTTP ----------
  function request(opts) {
    return new Promise((resolve) => {
      let settled = false;
      const fin = (v) => {
        if (!settled) {
          settled = true;
          resolve(v);
        }
      };
      try {
        if (typeof $task !== "undefined" && $task && typeof $task.fetch === "function") {
          $task.fetch(opts).then(
            (r) => fin({ status: Number(r.statusCode || r.status || 0), text: String(r.body || ""), headers: r.headers || {} }),
            (e) => fin({ status: 0, text: String((e && (e.error || e.message)) || e), headers: {} }),
          );
          return;
        }
        if (typeof $httpClient !== "undefined") {
          const method = String(opts.method || "GET").toUpperCase();
          const fn = method === "POST" ? $httpClient.post : $httpClient.get;
          fn(opts, (err, resp, data) =>
            fin({ status: err ? 0 : Number((resp && resp.status) || 200), text: String(err || data || ""), headers: (resp && resp.headers) || {} }),
          );
          return;
        }
        fin({ status: 0, text: "no http client", headers: {} });
      } catch (e) {
        fin({ status: 0, text: String(e), headers: {} });
      }
    });
  }

  async function call(jar, host, path, o) {
    o = o || {};
    let url = host + path;
    if (o.params) {
      const q = Object.keys(o.params)
        .filter((k) => o.params[k] !== undefined && o.params[k] !== null)
        .map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(o.params[k]))
        .join("&");
      if (q) url += (url.indexOf("?") >= 0 ? "&" : "?") + q;
    }
    const method = (o.method || "GET").toUpperCase();
    const headers = {
      Cookie: cookieHeader(jar),
      "User-Agent": UA,
      Referer: o.referer || HOST_NEBULA + "/nebula/task/cash?layoutType=4",
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9",
    };
    let body;
    if (method !== "GET" && method !== "HEAD") {
      body = JSON.stringify(o.body || {});
      headers["Content-Type"] = "application/json";
    }
    const res = await request({ url, method, headers, body });
    let json = null;
    try {
      json = JSON.parse(res.text);
    } catch (e) {}
    return { status: res.status, text: res.text, json };
  }

  function why(r) {
    if (!r) return "无响应";
    if (r.json) {
      const c = Number(r.json.result);
      let m = plain(r.json.error_msg || r.json.msg || r.json.message || "");
      if (c === R.SIG_FAIL) m = m || "需要 __NS_sig3 签名：当前 Cookie 不含 egid，请在快手 App 内打开任务页重新抓取";
      if (c === R.NET) m = m || "网关会话异常，Cookie 可能已失效";
      return "result=" + c + (m ? " " + m : "");
    }
    return "HTTP " + r.status + " 非 JSON 响应";
  }
  function ok(r) {
    return !!(r && r.json && Number(r.json.result) === R.OK);
  }

  // ---------- 业务接口 ----------
  async function basicInfo(jar) {
    const r = await call(jar, HOST_NEBULA, "/rest/n/nebula/activity/earn/overview/basicInfo");
    if (!ok(r)) return { ok: false, why: why(r) };
    const d = r.json.data || {};
    return {
      ok: true,
      name: String(d.userName || d.nickname || "快手用户"),
      coin: Number(d.totalCoin == null ? 0 : d.totalCoin) || 0,
      cash: d.totalCash != null ? d.totalCash : d.balance,
    };
  }
  async function signDetail(jar) {
    const r = await call(jar, HOST_NEBULA, "/rest/wd/encourage/unionTask/signIn/detail", {
      referer: HOST_ENCOURAGE + "/kwai/calendar?layoutType=4&source=card",
    });
    if (!ok(r)) return { ok: false, why: why(r) };
    const d = r.json.data || {};
    let today = null;
    (d.signInMonthInfoList || []).forEach((m) => {
      (m.signInDayInfoList || []).forEach((it) => {
        if (it && it.today) today = it;
      });
    });
    return { ok: true, signed: !!(today && Number(today.status) === 2), status: today ? Number(today.status) : null };
  }
  async function signReport(jar) {
    const r = await call(jar, HOST_ENCOURAGE, "/rest/wd/encourage/unionTask/signIn/report", {
      params: { source: "cash" },
      referer: HOST_ENCOURAGE + "/kwai/calendar?layoutType=4&source=card",
    });
    if (!r.json) return { ok: false, why: "HTTP " + r.status + " 非 JSON" };
    const code = Number(r.json.result);
    if (code === R.OK) {
      const d = r.json.data || {};
      const rr = d.reportRewardResult || {};
      const toast = rr.awardToast || {};
      const amt = toast.amount || (toast.title && toast.title.rewardCount) || rr.awardAmount || "";
      return { ok: true, already: false, amount: amt, msg: plain(toast.subTitle || toast.title || d.toast || "") };
    }
    if (code === R.SIGNED_TODAY) {
      return { ok: true, already: true, msg: plain(r.json.msg || r.json.error_msg || "今日已签到") };
    }
    return { ok: false, why: why(r) };
  }
  async function boxInfo(jar) {
    const r = await call(jar, HOST_NEBULA, "/rest/wd/encourage/unionTask/treasureBox/info");
    if (!ok(r)) return { ok: false, why: why(r) };
    const d = r.json.data || {};
    const ti = d.appTimerReportInfo || null;
    const need = ti ? Number(ti.stageCompleteAmount || 0) : 0;
    const have = ti ? Number(ti.reportCount || 0) : 0;
    return {
      ok: true,
      remain: Number(d.remainSeconds == null ? 0 : d.remainSeconds),
      status: d.status,
      reward: Number(d.rewardCount || 0),
      needFill: !!ti && have < need,
      fillHave: have,
      fillNeed: need,
    };
  }
  async function boxReport(jar) {
    const r = await call(jar, HOST_NEBULA, "/rest/wd/encourage/unionTask/treasureBox/report", {
      method: "POST",
      body: {},
    });
    if (!r.json) return { ok: false, why: "HTTP " + r.status + " 非 JSON" };
    const code = Number(r.json.result);
    if (code !== R.OK) return { ok: false, why: why(r) };
    const d = r.json.data || {};
    const title = d.title || {};
    return {
      ok: true,
      hit: Number(d.type) === 1,
      type: d.type,
      text: plain(title.text || ""),
      reward: Number(title.rewardCount || 0),
    };
  }

  // ---------- 快手 App 任务中心（H5 上下文）流程 ----------
  // H5 Cookie 来自 encourage.kuaishou.com 页面请求（含 kuaishou.h5_st / token），沿用 App 的 UA，不强制 kpn
  function appCookie(acc) {
    // App 任务中心（encourage）只认 kpn=KUAISHOU；抓取时统一改成了 KUAISHOU_NEBULA，这里还原
    const jar = parseCookie(acc.h5 || acc.c || "");
    jar.kpn = "KUAISHOU";
    return cookieHeader(jar);
  }
  async function h5Call(acc, method, url, o) {
    o = o || {};
    const headers = {
      Cookie: appCookie(acc),
      "User-Agent": acc.ua || KWAI_UA,
      Referer: o.referer || APP_REF,
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9",
    };
    let body;
    if (String(method || "GET").toUpperCase() !== "GET") {
      body = JSON.stringify(o.body || {});
      headers["Content-Type"] = "application/json";
    }
    const res = await request({ url, method: method || "GET", headers, body });
    let json = null;
    try {
      json = JSON.parse(res.text);
    } catch (e) {}
    return { status: res.status, text: res.text, json };
  }
  async function h5Today(acc) {
    // 1) 任务列表：taskId 20022「连续签到14天」extra.todaySigned 最准
    const t = await h5Call(acc, "GET", TASK_URL);
    if (t.json && Number(t.json.result) === R.OK) {
      const list = ((t.json.data || {}).dailyTasks || {}).taskList || [];
      const task = list.find((x) => x && Number(x.taskId) === 20022);
      if (task && task.extra && typeof task.extra.todaySigned === "boolean") {
        return { ok: true, signed: task.extra.todaySigned, day: task.extra.todaySignInDay, amount: task.extra.todaySignInAmount };
      }
    }
    // 2) 兜底：签到日历详情 today.status（2 已签 / 1 可签）
    const d = await h5Call(acc, "GET", HOST_ENCOURAGE + "/rest/wd/encourage/unionTask/signIn/detail");
    if (!d.json || Number(d.json.result) !== R.OK) return { ok: false, why: why(d) };
    let today = null;
    ((d.json.data || {}).signInMonthInfoList || []).forEach((m) =>
      (m.signInDayInfoList || []).forEach((it) => {
        if (it && it.today) today = it;
      }),
    );
    return { ok: true, signed: !!(today && Number(today.status) === 2), day: null, amount: null };
  }
  async function h5SignReport(acc) {
    const r = await h5Call(acc, "GET", HOST_NEBULA + "/rest/wd/encourage/unionTask/signIn/report");
    if (!r.json) return { ok: false, why: "HTTP " + r.status + " 非 JSON" };
    const code = Number(r.json.result);
    if (code === R.SIGNED_TODAY) return { ok: true, already: true, msg: plain(r.json.msg || r.json.error_msg || "今日已签到") };
    if (code !== R.OK) return { ok: false, why: why(r) };
    const d = r.json.data || {};
    const rr = d.reportRewardResult || {};
    const ip = rr.awardInpushInfo || {};
    const toast = rr.awardToast || {};
    let amount = toast.amount || "";
    const msgParts = [];
    if (ip.title) msgParts.push(plain(ip.title));
    if (ip.multiDayRewardSubTitleSuffix) msgParts.push(ip.multiDayRewardSubTitleSuffix);
    if (ip.extraBonusSubTitlePrefix || ip.extraBonusSubTitleSuffix) msgParts.push((ip.extraBonusSubTitlePrefix || "") + (ip.extraBonusSubTitleSuffix || ""));
    const aw = ((rr.eventTrackingAwardInfo || {}).awardInfo) || [];
    if (!amount && aw.length) {
      const sum = aw.reduce((s, x) => s + (Number(x && x.amount) || 0), 0);
      if (sum > 0) amount = sum;
    }
    if (!amount) {
      const m = /(\d+)\s*金币/.exec(msgParts.join(" "));
      if (m) amount = m[1];
    }
    return { ok: true, already: false, amount, msg: plain(msgParts.join(" ")) };
  }
  async function runAccountH5(acc, mode) {
    const label = acc.label;
    const res = { label, sign: null, box: null, via: "h5" };
    if (mode !== "box") {
      // 先读任务中心 taskId=20022 的 todaySigned，未签才提交 report（result=1 成功 / 102006 今日已签）
      const st = await h5Today(acc);
      if (st.ok && st.signed) {
        res.sign = { state: "signed", msg: "今日已签到" + (st.day ? "（第 " + st.day + " 天）" : "") };
        console.log("[KS] " + label + " 今日已签到" + (st.day ? "（第 " + st.day + " 天）" : ""));
      } else {
        const rep = await h5SignReport(acc);
        if (rep.ok && rep.already) {
          res.sign = { state: "signed", msg: rep.msg };
          console.log("[KS] " + label + " 今日已签到：" + rep.msg);
        } else if (!rep.ok) {
          res.sign = { state: "fail", why: rep.why };
          console.log("[KS] " + label + " 签到失败：" + rep.why);
        } else {
          res.sign = { state: "ok", amount: rep.amount, msg: rep.msg };
          console.log("[KS] " + label + " 签到成功 " + (rep.amount ? "+" + rep.amount + " 金币 " : "") + (rep.msg || ""));
        }
      }
    }
    if (mode !== "sign") {
      const bi = await h5Call(acc, "GET", HOST_NEBULA + "/rest/wd/encourage/unionTask/treasureBox/info");
      if (!bi.json || Number(bi.json.result) !== R.OK) {
        res.box = { state: "fail", why: why(bi) };
        console.log("[KS] " + label + " 宝箱查询失败：" + why(bi));
      } else {
        const d = bi.json.data || {};
        const remain = Number(d.remainSeconds == null ? 0 : d.remainSeconds);
        const ti = d.appTimerReportInfo || null;
        const need = ti ? Number(ti.stageCompleteAmount || 0) : 0;
        const have = ti ? Number(ti.reportCount || 0) : 0;
        if (remain > 0) {
          res.box = { state: "cool", remain };
          console.log("[KS] " + label + " 宝箱冷却中，剩 " + remain + "s，跳过");
        } else {
          // 服务端冷却为 0 时直接领取，进度字段仅供参考，避免误拦截
          const rr = await h5Call(acc, "POST", HOST_NEBULA + "/rest/wd/encourage/unionTask/treasureBox/report", { body: {} });
          if (!rr.json || Number(rr.json.result) !== R.OK) {
            res.box = { state: "fail", why: why(rr) };
            console.log("[KS] " + label + " 开宝箱失败：" + why(rr));
          } else {
            const rd = rr.json.data || {};
            const title = rd.title || {};
            const reward = Number(title.rewardCount || 0);
            const text = plain(title.text || "");
            if (Number(rd.type) === 1) {
              res.box = { state: "ok", reward, text };
              console.log("[KS] " + label + " 宝箱开启 +" + reward + " 金币" + (text ? "（" + text + "）" : ""));
            } else if (ti && have < need) {
              res.box = { state: "fill", have, need };
              console.log("[KS] " + label + " 宝箱进度 " + have + "/" + need + " 未满，跳过");
            } else {
              res.box = { state: "none", text, type: rd.type };
              console.log("[KS] " + label + " 宝箱未到账 type=" + rd.type + " " + text);
            }
          }
        }
      }
    }
    return res;
  }

  // ---------- 单账号流程 ----------
  async function runAccount(acc, mode) {
    if (acc.h5) return runAccountH5(acc, mode);
    const jar = acc.jar;
    const label = acc.label;
    const res = { label, sign: null, box: null };
    if (!jar) {
      res.why = "Cookie 无效（既无 api_st 也无 h5_st）";
      return res;
    }
    const info = await basicInfo(jar);
    if (!info.ok) {
      res.why = info.why;
      console.log("[KS] " + label + " Cookie 无效或已过期：" + info.why);
      return res;
    }
    res.coin = info.coin;
    if (mode !== "box") {
      const det = await signDetail(jar);
      if (det.ok && det.signed) {
        res.sign = { state: "signed" };
        console.log("[KS] " + label + " 今日已签到，跳过");
      } else {
        const rep = await signReport(jar);
        if (rep.ok && rep.already) {
          res.sign = { state: "signed", msg: rep.msg };
          console.log("[KS] " + label + " 今日已签到：" + rep.msg);
        } else if (!rep.ok) {
          res.sign = { state: "fail", why: rep.why };
          console.log("[KS] " + label + " 签到失败：" + rep.why);
        } else {
          res.sign = { state: "ok", amount: rep.amount, msg: rep.msg };
          console.log("[KS] " + label + " 签到成功 " + (rep.amount ? "+" + rep.amount + " 金币 " : "") + (rep.msg || "") + " | 当前 " + info.coin + " 金币");
        }
      }
    }
    if (mode !== "sign") {
      const bi = await boxInfo(jar);
      if (!bi.ok) {
        res.box = { state: "fail", why: bi.why };
        console.log("[KS] " + label + " 宝箱查询失败：" + bi.why);
      } else if (bi.needFill) {
        res.box = { state: "fill", have: bi.fillHave, need: bi.fillNeed };
        console.log("[KS] " + label + " 宝箱进度 " + bi.fillHave + "/" + bi.fillNeed + " 未满，跳过（需先在 App「去赚钱」页停留/看视频攒满，HTTP 推不动）");
      } else if (bi.remain > 0) {
        res.box = { state: "cool", remain: bi.remain };
        console.log("[KS] " + label + " 宝箱冷却中，剩 " + bi.remain + "s，跳过");
      } else {
        const br = await boxReport(jar);
        if (!br.ok) {
          res.box = { state: "fail", why: br.why };
          console.log("[KS] " + label + " 开宝箱失败：" + br.why);
        } else if (!br.hit) {
          res.box = { state: "none", text: br.text, type: br.type };
          console.log("[KS] " + label + " 宝箱未到账 type=" + br.type + " " + br.text);
        } else {
          res.box = { state: "ok", reward: br.reward, text: br.text };
          console.log("[KS] " + label + " 宝箱开启 +" + br.reward + " 金币" + (br.text ? "（" + br.text + "）" : ""));
        }
      }
    }
    return res;
  }

  function summarize(results, mode) {
    const lines = [];
    if (mode !== "box") {
      const okLines = [];
      const failLines = [];
      let signed = 0;
      results.forEach((r) => {
        if (!r.sign) {
          if (r.why) failLines.push(r.label + " " + r.why);
          return;
        }
        if (r.sign.state === "ok") okLines.push(r.label + " +" + (r.sign.amount || "?") + " 金币");
        else if (r.sign.state === "fail") failLines.push(r.label + " " + r.sign.why);
        else signed += 1;
      });
      const parts = [];
      if (okLines.length) parts.push("签到成功：" + okLines.join("，"));
      if (signed) parts.push("今日已签过 " + signed + " 个");
      if (failLines.length) parts.push("失败：" + failLines.join("；"));
      if (!parts.length) parts.push("没有可用账号");
      const sub = okLines.length ? okLines.length + " 个账号 签到成功" : signed ? "今日已签过" : failLines.length ? "签到失败" : "未执行";
      lines.push("签到[" + sub + "] " + parts.join(" | "));
      if (okLines.length) notify("快手签到成功", sub, parts.join(" | "));
      else notify("快手签到", sub, parts.join(" | "));
    }
    if (mode !== "sign") {
      const okLines = [];
      const failLines = [];
      const infoLines = [];
      results.forEach((r) => {
        if (!r.box) {
          if (r.why) failLines.push(r.label + " " + r.why);
          return;
        }
        if (r.box.state === "ok") okLines.push(r.label + " +" + r.box.reward + " 金币");
        else if (r.box.state === "fail") failLines.push(r.label + " " + r.box.why);
        else if (r.box.state === "fill") infoLines.push(r.label + " 进度 " + r.box.have + "/" + r.box.need + " 未满");
        else if (r.box.state === "cool") infoLines.push(r.label + " 冷却剩 " + r.box.remain + "s");
        else infoLines.push(r.label + " 宝箱未到账");
      });
      const parts = [];
      if (okLines.length) parts.push("开箱到账：" + okLines.join("，"));
      if (infoLines.length) parts.push("未开：" + infoLines.join("，"));
      if (failLines.length) parts.push("失败：" + failLines.join("；"));
      if (!parts.length) parts.push("没有可用账号");
      const sub = okLines.length ? okLines.length + " 个到账" : failLines.length ? "开箱失败" : "本次未开箱";
      lines.push("宝箱[" + sub + "] " + parts.join(" | "));
      if (okLines.length) notify("快手宝箱到账", sub, parts.join(" | "));
      else notify("快手宝箱", sub, parts.join(" | "));
    }
    try {
      $persistentStore.write(JSON.stringify({ t: Date.now(), mode, lines }), "ks_last_result");
    } catch (e) {}
  }

  (async () => {
    try {
      if (typeof $request !== "undefined") {
        // Cookie 抓取已拆到独立插件 ks_cookie.js，这里若被旧规则命中直接放行
        $done({});
        return;
      }
      const pa = parseArgs();
      if (pa.tick) {
        const KEY_RUN = "ks_runnow";
        const st = $persistentStore.read(KEY_RUN) || "";
        try {
          let argInfo = "<undef>";
          if (typeof $argument === "string") argInfo = $argument.slice(0, 200);
          else if ($argument && typeof $argument === "object") {
            const o = {};
            Object.keys($argument).forEach((k) => {
              const v = $argument[k];
              o[k] = typeof v === "string" && v.length > 24 ? v.slice(0, 10) + "…(" + v.length + ")" : v;
            });
            argInfo = JSON.stringify(o);
          }
          $persistentStore.write(JSON.stringify({ t: Date.now(), typ: typeof $argument, paTick: pa.tick, paRunNow: pa.runNow, rawRunNow: $argument && $argument.runNow, keys: $argument && typeof $argument === "object" ? Object.keys($argument) : null, st, arg: argInfo }), "ks_trace");
        } catch (e) {}
        if (!pa.runNow) {
          if (st !== "armed") $persistentStore.write("armed", KEY_RUN);
          console.log("[KS] 立即执行开关未打开，跳过");
          if (typeof $done === "function") { try { $done(); } catch (e) {} }
          return;
        }
        if (st === "consumed") {
          console.log("[KS] 立即执行已执行过，关闭再打开开关可再次执行");
          if (typeof $done === "function") { try { $done(); } catch (e) {} }
          return;
        }
        $persistentStore.write("consumed", KEY_RUN);
        console.log("[KS] 立即执行开关已打开，立刻执行全部任务");
      }
      const cfg = collectAccounts();
      const mode = cfg.mode || "all";
      if (!cfg.accounts.length) {
        notify("快手签到未配置", "", "还没抓到 Cookie：装「快手Cookie获取」插件 → 打开快手 App「我」→「去赚钱」页停留几秒；或在签到插件手动槽位粘贴 Cookie");
        try {
          $persistentStore.write(JSON.stringify({ t: Date.now(), mode, lines: ["没有可用账号"] }), "ks_last_result");
        } catch (e) {}
      } else {
        console.log("[KS] 本次执行 mode=" + mode + " 账号数=" + cfg.accounts.length + "（" + cfg.accounts.map((a) => a.label).join("、") + "）");
        if (pa.tick && pa.runNow) {
          notify("快手开始执行", cfg.accounts.length + " 个账号", "先签到再开宝箱，完成后会再推送结果");
        }
        const results = [];
        for (const acc of cfg.accounts) {
          try {
            results.push(await runAccount(acc, mode));
          } catch (e) {
            console.log("[KS] " + acc.label + " 异常 " + e);
            results.push({ label: acc.label, sign: mode !== "box" ? { state: "fail", why: String(e) } : null, box: mode !== "sign" ? { state: "fail", why: String(e) } : null });
          }
        }
        summarize(results, mode);
      }
    } catch (e) {
      console.log("[KS] error " + e);
      try {
        notify("快手任务异常", "", String(e));
      } catch (_) {}
    }
    if (typeof $done === "function") {
      try {
        $done();
      } catch (e) {}
    }
  })();
})();
