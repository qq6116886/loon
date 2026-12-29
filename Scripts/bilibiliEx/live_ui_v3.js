// bilibiliEx 直播间界面精简 v4（v3 + anchor_info 置空 + shopping_info/progress_for_widget 置空）
// 拦截 getInfoByRoom 响应，尽量关闭界面相关数据：
//   1) new_switch_info 除 room-socket 外全部置 0
//   2) 三张模块控制表布尔值全部置 false，interaction_entry.entry_slots 清空
//   3) new_tab_info 各菜单列表清空、tab_info 清空
//   4) 榜单/活动/点赞/特效等入口字段置 null
// 插件参数「进入直播间精简界面」，默认开启

var ARG_NAME = "进入直播间精简界面";

function isEnabled() {
	if (typeof $argument === "undefined" || $argument === null || $argument === "") return true;
	var value = $argument;
	if (typeof value === "object") value = value[ARG_NAME];
	if (value === undefined || value === null || value === "") return true;
	if (value === true || value === 1) return true;
	if (typeof value === "string") {
		var text = value.trim().toLowerCase();
		return !(text === "0" || text === "false" || text === "off");
	}
	return !!value;
}

function log(m) {
	try { if (typeof console !== "undefined" && console && console.log) console.log(m); } catch (e) {}
}

var KEEP_SWITCH = { "room-socket": 1 };

function zeroSwitch(node) {
	if (!node || typeof node !== "object") return;
	for (var k in node) {
		if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
		if (k in KEEP_SWITCH) {
			node[k] = KEEP_SWITCH[k];
		} else if (typeof node[k] === "number") {
			node[k] = 0;
		} else if (typeof node[k] === "boolean") {
			node[k] = false;
		}
	}
}

function allFalse(node) {
	if (!node || typeof node !== "object") return;
	if (Array.isArray(node)) {
		for (var i = 0; i < node.length; i++) allFalse(node[i]);
		return;
	}
	for (var k in node) {
		if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
		var v = node[k];
		if (typeof v === "boolean") {
			node[k] = false;
		} else if (v && typeof v === "object") {
			allFalse(v);
		} else if (typeof v === "number" && /_show$|_switch$|show$|switch$/.test(k)) {
			node[k] = 0;
		}
	}
}

var NULL_KEYS = [
	"popular_rank_info", "hot_rank_info", "hot_rank_info_v3", "new_area_rank_info", "area_rank_info_v2",
	"room_rank_info", "online_gold_rank_info", "online_gold_rank_info_v2", "new_battle_info", "battle_info",
	"pk_info", "pk_info_v2", "double_click_info", "like_info", "like_info_v3", "super_chat",
	"gift_memory_info", "gift_star", "dm_combo", "dm_pin", "dm_vote", "panel_info", "new_panel_info",
	"rankdb_info", "activity_banner_info", "activity_score_info", "activity_lol_match_info",
	"bussiness_quiz", "big_card_info", "pay_play_drm_info", "tip_card", "prophet_info",
	"game_drop_info", "cny_26_activity", "long_room_activity_info", "function_card", "reserve_info",
	"voice_join", "multi_voice", "watch_off", "show_reserve_status", "shopping_info", "progress_for_widget"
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
		if (data && typeof data === "object") {
			// 1) 房间功能开关全关，只保留弹幕长连
			if (data.new_switch_info && typeof data.new_switch_info === "object") {
				zeroSwitch(data.new_switch_info);
			}
			// 2) 模块控制表全部关
			var tables = ["module_control_infos", "room_module_control_infos", "pure_module_control_infos"];
			for (var t = 0; t < tables.length; t++) {
				var tbl = data[tables[t]];
				if (tbl && typeof tbl === "object") {
					allFalse(tbl);
					if (tbl.interaction_entry && Array.isArray(tbl.interaction_entry.entry_slots)) {
						tbl.interaction_entry.entry_slots = [];
					}
				}
			}
			// 3) 菜单与标签
			var nt = data.new_tab_info;
			if (nt && typeof nt === "object") {
				var lists = ["setting_list", "interaction_list", "outer_list", "v2_outer_list", "v2_interaction_list", "candidate_list"];
				for (var l = 0; l < lists.length; l++) {
					if (Array.isArray(nt[lists[l]])) nt[lists[l]] = [];
				}
				nt.panel_data = null;
				nt.match_icon = "";
				nt.match_bg_image = "";
				nt.match_cristina = "";
				nt.exp = "";
			}
			if (Array.isArray(data.tab_info)) data.tab_info = [];
			// 4) 榜单 / 活动 / 点赞 等入口置空
			for (var n = 0; n < NULL_KEYS.length; n++) {
				if (Object.prototype.hasOwnProperty.call(data, NULL_KEYS[n])) data[NULL_KEYS[n]] = null;
			}
			// 4.1) 主播信息整块置空（隐藏顶部 UP 名/头像数据源）
			if (Object.prototype.hasOwnProperty.call(data, "anchor_info")) data.anchor_info = null;
			if (data.rank_entrance_list && typeof data.rank_entrance_list === "object") {
				data.rank_entrance_list.list = [];
			}
			if (data.h5_widget_guides) data.h5_widget_guides = [];
			// 5) 其它显示项
			if (data.watched_show && typeof data.watched_show === "object") data.watched_show.switch = false;
			if (data.more_live_tag && typeof data.more_live_tag === "object") data.more_live_tag.is_show = false;
			if (data.ab && typeof data.ab === "object") {
				data.ab.ui_pendant = 0;
				data.ab.animation_pendant = 0;
				data.ab.ui_ab = 0;
				data.ab.behavior_guide_card = 0;
			}
			if (data.tab_switches && typeof data.tab_switches === "object") {
				data.tab_switches.cinema_mode = 0;
				data.tab_switches.subtitle = 0;
				data.tab_switches.subtitle_default_switch_status = false;
			}
			if (data.room_config_info && typeof data.room_config_info === "object") {
				data.room_config_info.post_panel = null;
				data.room_config_info.dm_text = "";
			}
			if (data.dm_extra && typeof data.dm_extra === "object") data.dm_extra.screen_switch_off = true;
			if (data.xtemplate_config && typeof data.xtemplate_config === "object") {
				if (data.xtemplate_config.dm_reply) data.xtemplate_config.dm_reply.show_reply = false;
				if (data.xtemplate_config.dm_voice_info) data.xtemplate_config.dm_voice_info.is_banned = true;
			}
			if (data.ad_livegame_info && typeof data.ad_livegame_info === "object") data.ad_livegame_info.hide_component = 1;
			if (data.guard_leader && typeof data.guard_leader === "object") data.guard_leader.show = 0;
		}
		log("bili-live-ui v4 applied, bytes=" + JSON.stringify(obj).length);
		var headers = {};
		var rawHeaders = $response.headers || {};
		for (var h in rawHeaders) {
			if (!Object.prototype.hasOwnProperty.call(rawHeaders, h)) continue;
			if (/^(content-encoding|content-length)$/i.test(h)) continue;
			headers[h] = rawHeaders[h];
		}
		$done({ body: JSON.stringify(obj), headers: headers });
	} catch (e) {
		log("bili-live-ui v4 error " + e);
		$done({});
	}
})();
