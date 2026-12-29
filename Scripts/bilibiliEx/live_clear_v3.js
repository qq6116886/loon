// bilibiliEx · 进入直播间自动清屏（v3）
// 1) getDanmuInfo：返回空 token + 失效 host_list（127.0.0.1:1），避免回退内置弹幕服务器
// 2) dM/gethistory：返回空历史弹幕，避免进房时把缓存的弹幕池渲染上屏
// 3) 弹幕长连域名由插件 / 配置中的 DOMAIN-SUFFIX,chat.bilibili.com,REJECT 直接阻断
// 开关读取进程参数；未开启时直接放行。

const ARGUMENT_NAME = "进入直播间自动清屏";

function isEnabled() {
	const value = typeof $argument === "object" && $argument ? $argument[ARGUMENT_NAME] : undefined;
	if (value === undefined || value === null) return true;
	if (value === true || value === 1) return true;
	if (typeof value === "string") {
		const text = value.trim().toLowerCase();
		return text === "1" || text === "true" || text === "on";
	}
	return false;
}

function buildHeaders(extra) {
	const headers = {};
	const source = $response && $response.headers ? $response.headers : {};
	for (const key of Object.keys(source)) {
		const lower = key.toLowerCase();
		if (lower === "content-length" || lower === "transfer-encoding" || lower === "content-encoding" || lower === "content-type") continue;
		headers[key] = source[key];
	}
	headers["Content-Type"] = "application/json; charset=utf-8";
	headers["Cache-Control"] = "no-store";
	if (extra) {
		for (const key of Object.keys(extra)) headers[key] = extra[key];
	}
	return headers;
}

function sendJson(obj) {
	$done({ status: 200, headers: buildHeaders(), body: JSON.stringify(obj) });
}

function danmuInfoEmpty() {
	sendJson({
		code: 0,
		message: "0",
		ttl: 1,
		data: {
			group: "live",
			business_id: 0,
			refresh_row_factor: 0,
			refresh_rate: 60000,
			max_delay: 60000,
			token: "",
			host_list: [{ host: "127.0.0.1", port: 1, wss_port: 1, ws_port: 1, core: 0 }],
		},
	});
}

function historyEmpty() {
	sendJson({
		code: 0,
		message: "0",
		ttl: 1,
		data: { room: [], admin: [], room_hot: [] },
	});
}

function main() {
	if (!isEnabled()) {
		$done({});
		return;
	}
	const url = String(($request && $request.url) || ($response && $response.url) || "");
	if (/getDanmuInfo(\?|$)/i.test(url)) {
		danmuInfoEmpty();
		return;
	}
	if (/gethistory(\?|$)/i.test(url)) {
		historyEmpty();
		return;
	}
	$done({});
}

main();
