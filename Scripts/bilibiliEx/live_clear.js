const ARGUMENT_NAME = "进入直播间自动清屏";
const SETTINGS_KEY = "BiliBiliEx.Settings";

function enabled() {
	let on = true;
	if (typeof $argument === "object" && $argument && ARGUMENT_NAME in $argument) {
		const value = $argument[ARGUMENT_NAME];
		on = value === true || value === 1 || value === "1" || value === "true";
	}
	const stored = $persistentStore.read(SETTINGS_KEY);
	if (stored) {
		try {
			const values = JSON.parse(stored);
			if (values && typeof values === "object" && "liveAutoClear" in values) {
				on = values.liveAutoClear === true || values.liveAutoClear === 1;
			}
		} catch (e) {}
	}
	return on;
}

function clearDanmuInfo() {
	const empty = {
		code: 0,
		message: "0",
		ttl: 1,
		data: {
			group: "live",
			business_id: 0,
			refresh_row_factor: 0.125,
			refresh_rate: 100,
			max_delay: 5000,
			token: "",
			host_list: [],
		},
	};
	const headers = { ...($response.headers || {}) };
	for (const name of Object.keys(headers)) {
		if (name.toLowerCase() === "content-length" || name.toLowerCase() === "transfer-encoding" || name.toLowerCase() === "content-encoding") delete headers[name];
	}
	headers["Content-Type"] = "application/json";
	headers["content-type"] = "application/json";
	$done({ body: JSON.stringify(empty), headers });
}

function main() {
	if (!enabled()) {
		$done({});
		return;
	}
	const pathname = new URL($request.url).pathname;
	if (/\/getDanmuInfo$/.test(pathname)) {
		try {
			const parsed = JSON.parse(String($response.body || ""));
			if (parsed && parsed.code === 0) {
				clearDanmuInfo();
				return;
			}
		} catch (e) {}
	}
	$done({});
}

main();
