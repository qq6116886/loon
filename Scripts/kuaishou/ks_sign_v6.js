// Loon 快手任务中心自动签到 + 宝箱（v6 重写版）
// 链路（与快手 App 任务中心页面一致）：
//   1. encourage /rest/wd/encourage/task/list → 读 taskId=20022「连续签到14天」的 extra.todaySigned
//   2. 未签 → nebula /rest/wd/encourage/unionTask/signIn/report → result=1 成功，102006 今日已签
//   3. 再查一次 task/list 确认 todaySigned=true
//   4. 宝箱：treasureBox/info 冷却结束才 POST treasureBox/report（进度由 App 原生上报，多数情况只能跳过）
// 账号：$persistentStore("ks_accounts") 自动抓取的多账号；兼容手动参数 cookie1~cookie4 / extra（含 kuaishou.api_st 才生效）
(() => {
  const TAG = "[KS6]";
  const KWAI_UA =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Kwai/12.10.10.9023 ISLP/0 StatusHT/47 KDT/PHONE ISDM/0 TitleHT/44 NetType/WIFI ICFO/0 locale/zh-Hans CT/0 Yoda/3.0.5 ISLB/0 CoIS/2 ISLM/0 WebViewType/WK BHT/102 AZPREFIX/az4";
  const APP_REF = "https://encourage.kuaishou.com/kwai/task?layoutType=4&source=pendant&hyId=encourage_earning";
  const TASK_LIST_URL =
    "https://encourage.kuaishou.com/rest/wd/encourage/task/list?searchWidgetStatus=false&rankWidgetStatus=false&source=pendant&encourageDesktopWidgetStatus=false";
  const SIGN_REPORT_URL = "https://nebula.kuaishou.com/rest/wd/encourage/unionTask/signIn/report";
  const BOX_INFO_URL = "https://nebula.kuaishou.com/rest/wd/encourage/unionTask/treasureBox/info";
  const BOX_REPORT_URL = "https://nebula.kuaishou.com/rest/wd/encourage/unionTask/treasureBox/report";
  const SIGN_TASK_ID = 20022;
  const CODE = { OK: 1, SIGNED_TODAY: 102006 };

  function log(s) {
    console.log(TAG + " " + s);
  }
  function notify(title, sub, body) {
    try {
      if (typeof $notification !== "undefined" && $notification && typeof $notification.post === "function")
        $notification.post(title, sub || "", body || "");
    } catch (e) {}
  }
  function plain(s) {
    return String(s == null ? "" : s).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  }

  // ---------- Cookie ----------
  function parseCookie(str) {
    const out = {};
    String(str || "")
      .split(";")
      .forEach((p) => {
        const i = p.indexOf("=");
        if (i <= 0) return;
        const k = p.slice(0, i).trim();
        if (!k) return;
        out[k] = p.slice(i + 1).trim();
      });
    return out;
  }
  function cookieHeader(jar) {
    return Object.keys(jar)
      .map((k) => k + "=" + jar[k])
      .join("; ");
  }
  function toAppCookie(raw) {
    // 关键修正：快手 App 任务中心只认 kpn=KUAISHOU（抓取插件统一改成了 KUAISHOU_NEBULA，会返回 104000）
    const jar = parseCookie(raw);
    jar.kpn = "KUAISHOU";
    if (!jar.kpf) jar.kpf = "IPHONE";
    return cookieHeader(jar);
  }

  function readArgs() {
    let a = typeof $argument !== "undefined" ? $argument : null;
    if (typeof a === "string") {
      try {
        a = JSON.parse(a);
      } catch (e) {
        a = null;
      }
    }
    return a && typeof a === "object" ? a : {};
  }
  function collectAccounts() {
    const list = [];
    const seen = {};
    const add = (raw, ua, label) => {
      if (!raw || !/kuaishou\.(api_st|h5_st)=/.test(String(raw))) return;
      const jar = parseCookie(raw);
      let id = String(jar.userId || jar.ud || "").trim();
      if (!id) {
        const m = /-(\d+)$/.exec(String(jar.token || "").trim());
        if (m) id = m[1];
      }
      if (!id) return;
      if (seen[id]) {
        if (ua && !seen[id].ua) seen[id].ua = String(ua);
        return;
      }
      const acc = {
        id: id,
        label: (label || "账号") + "…" + id.slice(-4),
        cookie: toAppCookie(raw),
        ua: ua ? String(ua) : "",
      };
      seen[id] = acc;
      list.push(acc);
    };

    const args = readArgs();
    ["cookie1", "cookie2", "cookie3", "cookie4"].forEach((k, i) => add(args[k], "", "账号" + (i + 1)));
    if (args.extra) String(args.extra).split(/\r?\n/).forEach((x) => add(x, "", "账号"));

    try {
      const arr = JSON.parse($persistentStore.read("ks_accounts") || "[]");
      if (Array.isArray(arr)) arr.forEach((x) => x && add(x.c || x.h5, x.ua, "账号"));
    } catch (e) {}
    try {
      const legacy = $persistentStore.read("ks_cookie");
      if (legacy) String(legacy).split(/\r?\n/).forEach((x) => add(x, "", "账号"));
    } catch (e) {}
    return list;
  }

  // ---------- HTTP ----------
  function headersOf(acc, json) {
    const h = {
      Cookie: acc.cookie,
      "User-Agent": acc.ua || KWAI_UA,
      Referer: APP_REF,
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9",
      zyck: "encourage_earning",
    };
    if (json) h["Content-Type"] = "application/json;charset=UTF-8";
    return h;
  }
  function request(method, url, headers, body) {
    return new Promise((resolve) => {
      const opt = { url: url, headers: headers };
      if (body != null) opt.body = body;
      const cb = (err, resp, data) => {
        const status = resp ? Number(resp.status || resp.statusCode || 0) : 0;
        const text = data == null ? "" : String(data);
        let json = null;
        try {
          json = JSON.parse(text);
        } catch (e) {}
        resolve({ status: status, text: text, json: json, err: err ? String(err) : "" });
      };
      if (String(method).toUpperCase() === "GET") $httpClient.get(opt, cb);
      else $httpClient.post(opt, cb);
    });
  }
  function why(r) {
    if (r.json) {
      const c = r.json.result != null ? r.json.result : r.json.error_code;
      const m = plain(r.json.error_msg || r.json.msg || r.json.message || "");
      return "result=" + c + (m ? " " + m : "");
    }
    return r.err || "HTTP " + r.status;
  }
  function isOk(r) {
    return !!(r && r.json && Number(r.json.result) === CODE.OK);
  }

  // ---------- 业务 ----------
  async function readSignTask(acc) {
    const r = await request("GET", TASK_LIST_URL, headersOf(acc, false));
    if (!isOk(r)) return { ok: false, why: why(r) };
    const tasks = ((r.json.data || {}).dailyTasks || {}).taskList || [];
    let task = null;
    for (let i = 0; i < tasks.length; i++) {
      if (tasks[i] && Number(tasks[i].taskId) === SIGN_TASK_ID) {
        task = tasks[i];
        break;
      }
    }
    if (!task || !task.extra || typeof task.extra.todaySigned !== "boolean")
      return { ok: false, why: "任务列表中未找到签到任务 20022" };
    return {
      ok: true,
      signed: task.extra.todaySigned === true,
      day: Number(task.extra.todaySignInDay || 0),
      coin: Number(task.extra.todayTotalCoinAmount || 0),
      cash: String(task.extra.todaySignInAmount || ""),
      periodCoin: Number(task.extra.periodTotalCoinAmount || 0),
      button: (task.button && task.button.text) || "",
    };
  }

  function parseReward(json) {
    const d = (json && json.data) || {};
    const rr = d.reportRewardResult || {};
    const ip = rr.awardInpushInfo || {};
    const aw = ((rr.eventTrackingAwardInfo || {}).awardInfo) || [];
    let amount = 0;
    for (let i = 0; i < aw.length; i++) amount += Number(aw[i] && aw[i].amount) || 0;
    let text = plain([ip.title, ip.multiDayRewardSubTitlePrefix, ip.multiDayRewardSubTitleSuffix].filter(Boolean).join(" "));
    if (!amount) {
      const m = /(\d+)\s*金币/.exec(text);
      if (m) amount = Number(m[1]);
    }
    return { amount: amount, text: text || "签到成功" };
  }

  async function doSign(acc) {
    const before = await readSignTask(acc);
    if (!before.ok) {
      log(acc.label + " 签到状态读取失败：" + before.why);
      return { state: "fail", msg: before.why };
    }
    if (before.signed) {
      const coinText = before.coin ? " 今日金币 +" + before.coin + (before.cash ? "（" + before.cash + " 元）" : "") : "";
      log(acc.label + " 今日已签到（第 " + before.day + " 天）" + coinText);
      return { state: "already", day: before.day, coin: before.coin, cash: before.cash };
    }

    log(acc.label + " 未签到（第 " + before.day + " 天待签），提交签到");
    const rep = await request("GET", SIGN_REPORT_URL, headersOf(acc, false));
    const code = rep.json ? Number(rep.json.result) : NaN;
    if (code === CODE.SIGNED_TODAY) {
      const again = await readSignTask(acc);
      const coin = again.ok ? again.coin : before.coin;
      const cash = again.ok ? again.cash : before.cash;
      log(
        acc.label +
          " 今日已签到：" +
          plain(rep.json.msg || rep.json.error_msg || "已领取今天奖励") +
          (coin ? " 今日金币 +" + coin + (cash ? "（" + cash + " 元）" : "") : ""),
      );
      return { state: "already", day: again.ok ? again.day : before.day, coin: coin, cash: cash };
    }
    if (!isOk(rep)) {
      log(acc.label + " 签到提交失败：" + why(rep));
      return { state: "fail", msg: why(rep) };
    }

    const rw = parseReward(rep.json);
    const after = await readSignTask(acc);
    const confirmed = after.ok ? after.signed === true : null;
    const coin = rw.amount || (after.ok ? after.coin : before.coin) || 0;
    const cash = after.ok ? after.cash : before.cash;
    const day = after.ok ? after.day : before.day;
    log(
      acc.label +
        " 签到成功" +
        (coin ? " +" + coin + " 金币" : "") +
        (cash ? "（" + cash + " 元）" : "") +
        (day ? " 第 " + day + " 天" : "") +
        (rw.text ? " " + rw.text : "") +
        " | 复查 todaySigned=" +
        (confirmed === null ? "读取失败" : confirmed),
    );
    return { state: "ok", amount: coin, cash: cash, text: rw.text, confirmed: confirmed, day: day };
  }

  async function doBox(acc) {
    const info = await request("GET", BOX_INFO_URL, headersOf(acc, false));
    if (!isOk(info)) {
      log(acc.label + " 宝箱查询失败：" + why(info));
      return { state: "fail", msg: why(info) };
    }
    const d = info.json.data || {};
    const remain = Number(d.remainSeconds || 0);
    if (remain > 0) {
      log(acc.label + " 宝箱冷却中，剩 " + remain + "s，跳过");
      return { state: "cool", remain: remain };
    }
    const rep = await request("POST", BOX_REPORT_URL, headersOf(acc, true), "{}");
    if (!isOk(rep)) {
      log(acc.label + " 开宝箱失败：" + why(rep));
      return { state: "fail", msg: why(rep) };
    }
    const rd = rep.json.data || {};
    const title = rd.title || {};
    const reward = Number(title.rewardCount || 0);
    const text = plain(title.text || "");
    if (Number(rd.type) === 1) {
      log(acc.label + " 宝箱开启 +" + reward + " 金币" + (text ? "（" + text + "）" : ""));
      return { state: "ok", reward: reward, text: text };
    }
    log(acc.label + " 宝箱未到账 type=" + rd.type + (text ? " " + text : ""));
    return { state: "none", type: rd.type, text: text };
  }

  // ---------- 主流程 ----------
  (async () => {
    const accs = collectAccounts();
    if (!accs.length) {
      log("未找到快手账号：ks_accounts 为空，请先在快手「我→去赚钱」停留 5 秒让 Cookie 抓取插件收录");
      notify("快手签到", "未找到账号", "先在快手「我→去赚钱」停留 5 秒");
      $done({ content: "no-account" });
      return;
    }
    log("开始执行，账号数=" + accs.length + "（" + accs.map((a) => a.label).join("、") + "）");
    const lines = [];
    let ok = 0;
    let already = 0;
    let fail = 0;
    for (let i = 0; i < accs.length; i++) {
      const acc = accs[i];
      const s = await doSign(acc);
      const b = await doBox(acc);
      let line = acc.label + "：";
      if (s.state === "ok") {
        ok++;
        line += "签到成功" + (s.amount ? " +" + s.amount + "金币" : "");
      } else if (s.state === "already") {
        already++;
        line += "今日已签过" + (s.coin ? " +" + s.coin + " 金币" : "") + (s.cash ? "（" + s.cash + " 元）" : "");
      } else {
        fail++;
        line += "签到失败（" + s.msg + "）";
      }
      if (b.state === "ok") line += "；宝箱 +" + b.reward + "金币";
      else if (b.state === "cool") line += "；宝箱冷却剩" + b.remain + "s";
      else if (b.state === "fail") line += "；宝箱失败（" + b.msg + "）";
      else line += "；宝箱未到账";
      lines.push(line);
    }
    const sub = ok + already + fail === 1
      ? (ok ? "签到成功" : already ? "今日已签过" : "签到失败")
      : "成功" + ok + " / 已签" + already + " / 失败" + fail;
    notify("快手签到", sub, lines.join("\n"));
    log("结束：" + sub);
    $done({ content: "done" });
  })().catch((e) => {
    log("脚本异常：" + String(e && e.stack ? e.stack : e));
    $done({ content: "error" });
  });
})();
