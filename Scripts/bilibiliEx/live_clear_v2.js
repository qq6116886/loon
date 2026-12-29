// bilibiliEx · 进入直播间自动清屏（v2）
// 命中 getDanmuInfo 响应；开关开启时返回空 token + 失效 host_list（127.0.0.1:1）。
// 播放器拿不到可用弹幕服务器，进房后不会建立弹幕连接，没有弹幕/礼物/进场横幅。
// 失效 host 用非空列表，避免播放器把空列表当成“未配置”而回退内置弹幕服务器。

const ARGUMENT_NAME = "进入直播间自动清屏";

function isEnabled() {
	const value = typeof $argument === "object" && $argument ? $argument[ARGUMENT_NAME] : undefined;
	if (value === true || value === 1) return true;
	if (typeof value === "string") {
		const text = value.trim().toLowerCase();
		return text === "1" || text === "true" || text === "on";
	}
	return false;
}

function fakeResponse() {
	const body = JSON.stringify({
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
	const headers = {};
	const source = $response && $response.headers ? $response.headers : {};
	for (const key of Object.keys(source)) {
		const lower = key.toLowerCase();
		if (lower === "content-length" || lower === "transfer-encoding" || lower === "content-encoding" || lower === "content-type") continue;
		headers[key] = source[key];
	}
	headers["Content-Type"] = "application/json; charset=utf-8";
	headers["Cache-Control"] = "no-store";
	$done({ status: 200, headers: headers, body: body });
}

function main() {
	if (!isEnabled()) {
		$done({});
		return;
	}
	fakeResponse();
}

main();
