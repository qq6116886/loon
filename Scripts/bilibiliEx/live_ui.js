// bilibiliEx 直播间界面精简
// 拦截 getInfoByRoom 响应，关闭直播间界面类功能开关（进场消息/特效/礼物横幅/榜单/输入框/互动面板等）
// 开关：插件参数「进入直播间精简界面」，默认开启

var ARG_NAME = "进入直播间精简界面";

function isEnabled() {
	if (typeof $argument === "undefined") return true;
	if ($argument && typeof $argument === "object" && !(ARG_NAME in $argument)) return true;
	var value = $argument && $argument[ARG_NAME];
	if (value === true || value === 1) return true;
	if (typeof value === "string") {
		var text = value.trim().toLowerCase();
		return text === "1" || text === "true" || text === "on";
	}
	return false;
}

var OFF_KEYS = [
	"room-enter",
	"room-effect",
	"super-chat-effect",
	"gift-batter-bar",
	"flowing-free-gift-bar",
	"gift-bay-screen",
	"gift-gif-zoom",
	"room-activity",
	"room-recommend-live_off",
	"room-player-recommend",
	"room-hot-rank",
	"room-popular-rank",
	"new-room-area-rank",
	"room_hot_rank_v2",
	"room_hot_rank_v3",
	"room-super-chat",
	"room-danmaku-editor",
	"room-interactive-panel",
	"room-fans_medal",
	"fans-club",
	"fans-medal-progress",
	"anchor-card",
	"guard-buy-notice",
	"room-prop-send",
	"mic_user_gift",
	"room-sailing",
	"room-info-popularity",
	"h5_pop_up",
	"dm_pin_switch",
	"enter_room_warning",
	"room-player-watermark",
	"title",
	"bubble"
];

(function () {
	var url = ($request && $request.url) || ($response && $response.url) || "";
	if (!/\/xlive\/app-room\/v\d+\/index\/getInfoByRoom(\?|$)/.test(url)) {
		$done({});
		return;
	}
	if (!isEnabled()) {
		$done({});
		return;
	}
	try {
		var obj = JSON.parse($response.body);
		var data = obj && obj.data;
		if (data && data.new_switch_info && typeof data.new_switch_info === "object") {
			for (var i = 0; i < OFF_KEYS.length; i++) {
				var k = OFF_KEYS[i];
				if (Object.prototype.hasOwnProperty.call(data.new_switch_info, k)) {
					data.new_switch_info[k] = 0;
				}
			}
		}
		var headers = {};
		var rawHeaders = $response.headers || {};
		for (var h in rawHeaders) {
			if (!Object.prototype.hasOwnProperty.call(rawHeaders, h)) continue;
			if (/^(content-encoding|content-length)$/i.test(h)) continue;
			headers[h] = rawHeaders[h];
		}
		$done({ body: JSON.stringify(obj), headers: headers });
	} catch (e) {
		$done({});
	}
})();
