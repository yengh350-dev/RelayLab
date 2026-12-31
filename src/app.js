"use strict";
const $ = (s) => document.querySelector(s),
  clone = (o) => JSON.parse(JSON.stringify(o));
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (x) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        x
      ],
  );
const button = (text, act, cls = "", id = "") =>
  `<button type="button" class="${cls}" data-act="${act}" data-id="${esc(id)}">${esc(text)}</button>`;
const flag = (s, cl = "") => `<span class="flag ${cl}">${esc(s)}</span>`;
const key = "relaylab-v1",
  tabs = ["调度工作台", "资源与课程", "方案推演", "复核与交接"];
let store = { data: clone(seed), rev: 1, logs: [], approved: null },
  view = 0,
  greedy = false,
  selected = "CS08",
  saved = true,
  timer,
  history = [],
  scenario = null;
const clock = () => new Date().toLocaleString("zh-CN", { hour12: false });
try {
  const old = JSON.parse(localStorage.getItem(key));
  if (old && Array.isArray(old.logs) && Number.isInteger(old.rev)) {
    Relay.validate(old.data);
    store = old;
  }
} catch {
  saved = false;
}
let d = store.data,
  bundle = Team.orchestrate(d);
function record(text) {
  store.logs.unshift({ time: clock(), text, rev: store.rev });
  store.logs = store.logs.slice(0, 80);
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(store));
    saved = true;
  } catch {
    saved = false;
  }
}
function toast(s) {
  $("#toast").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").textContent = ""), 4200);
}
function replace(data, why, undo = false) {
  const next = Team.orchestrate(data);
  if (!undo) {
    history.push(clone(d));
    if (history.length > 10) history.shift();
  }
  d = store.data = data;
  bundle = next;
  store.rev++;
  store.approved = null;
  greedy = false;
  scenario = null;
  record(why);
  save();
  render();
  toast(why + "，已重新排课，须重新复核");
}
function jump(n) {
  view = n;
  render();
  window.scrollTo(0, 0);
}
function head(title, desc, actions = "") {
  return `<div class="row intro"><div><div class="tools"><h1>${esc(title)}</h1>${store.approved ? flag("已复核", "good") : flag("待复核")}</div><p>${esc(desc)}</p></div><div class="tools">${actions}</div></div>`;
}
const fmt = (p) => (p?.room ? p.room + " · " + d.slots[p.t] : "待协调");
function board() {
  const { plan, baseline } = bundle,
    a = greedy ? baseline : plan,
    b = greedy ? plan : baseline;
  const un = a.rows.filter((p) => !p.room);
  if (!a.rows.some((p) => p.id === selected)) selected = a.rows[0].id;
  const delta = plan.recovered - baseline.recovered;
  return (
    head(
      d.title,
      d.note,
      button("修改事件", "event") +
        button("推演机房停用", "tab", "", 2) +
        button("复核全局方案", "tab", "primary", 3),
    ) +
    `<div class="layout"><section class="panel">
  <div class="row section"><div class="tools"><h2>转排课表</h2><span class="sub">第 ${store.rev} 版</span></div>
  <div class="tabs">${button("就近先排", "base", greedy ? "active" : "")}${button("全局调度", "best", !greedy ? "active" : "")}</div></div>
  <div class="compare"><div><strong>${a.recovered} / ${a.cover}</strong><span>已安置人次</span></div><div><strong>${a.onTime}</strong><span>按时</span></div><div><strong>${a.recovered - a.onTime}</strong><span>延期</span></div><div><strong class="${un.length ? "risk" : ""}">${a.loss[0]}</strong><span>待协调</span></div>
  <div class="delta">${greedy ? "按录入顺序分配" : delta ? "比就近先排多安置 " + delta + " 人次" : "两种方案安置人次相同"}</div></div>
  ${un.length ? '<div class="pending"><strong>转人工协调</strong> ' + un.map((p) => button(d.courses.find((c) => c.id === p.id).name, "pick", "", p.id)).join("") + "</div>" : ""}
  <div class="scroll"><table class="grid" style="min-width:${115 + 121 * d.slots.length}px"><thead><tr><th>备用机房</th>${d.slots.map((s) => "<th>" + s + "</th>").join("")}</tr></thead><tbody>
  ${d.rooms
    .map(
      (r) =>
        `<tr><td><b>${r.id}</b><small>${esc(r.building)} · ${r.cap} 座</small></td>${d.slots
          .map((s, t) => {
            const i = a.rows.findIndex((x) => x.t === t && x.room === r.id);
            if (i < 0)
              return r.open.includes(t)
                ? '<td class="open">空闲</td>'
                : '<td class="off"><span class="sub">未开放</span></td>';
            const c = d.courses[i],
              late = t > c.at;
            return `<td><button type="button" class="slot ${late ? "delay" : ""} ${c.id === selected ? "chosen" : ""}" data-act="pick" data-id="${c.id}" aria-pressed="${c.id === selected}">${esc(c.name)}<span>${c.size} 人 · ${late ? "延后 " + (t - c.at) + " 段" : "按时"}</span></button></td>`;
          })
          .join("")}</tr>`,
    )
    .join("")}</tbody></table></div>
  <div class="row bottom"><div class="key"><span class="legend">按时</span><span class="legend late">延期</span><span class="legend blocked">未开放</span></div>${button("查看两种方案差异", "tab", "link", 2)}</div></section>
  ${detail(a, b)}</div><p class="caption">${greedy ? "就近先排仅用于对照，不进入交接。" : a.optimal ? "已证明当前约束与目标下的最优解。" : "已达节点上限，当前为可行解，尚未证明最优。"} 规则 ${Relay.rules} · 一门课占一个时段 · 点击课程查看分配依据。</p>`
  );
}
function detail(a, b) {
  const i = d.courses.findIndex((c) => c.id === selected),
    c = d.courses[i],
    p = a.rows[i],
    q = b.rows[i],
    t = p.t ?? c.at;
  const r = d.rooms.find((r) => r.id === p.room);
  const facts = [
    ["授课教师", c.teacher + " · " + c.size + " 人"],
    ["设备需求", c.tag + (c.access ? " · 无障碍通行" : "")],
    ["允许时段", d.slots[c.at] + " 至 " + d.slots[c.latest]],
    ["当前安排", fmt(p)],
    ["对照安排", fmt(q)],
  ];
  const status = !r
    ? "待协调"
    : p.t === c.at
      ? "按时"
      : "延后 " + (p.t - c.at) + " 段";
  return `<aside class="panel detail"><div class="section"><div class="row"><h2>${esc(c.name)}</h2>${flag(status, !r ? "bad" : p.t === c.at ? "good" : "")}</div><dl class="facts">${facts.map(([k, v]) => "<dt>" + k + "</dt><dd>" + esc(v) + "</dd>").join("")}</dl>
  <p class="proof">${!r ? "本轮未能安置全班。请检查时间窗或协调其他兼容机房。" : esc(r.building) + " " + r.id + " 可容纳全班，剩余 " + (r.cap - c.size) + " 座，预计步行 " + r.walk + " 分钟。"}${p.t > c.at ? "原时段的可用性见下方。" : ""}</p></div>
  <div class="pad"><h3>原时段核查 · ${d.slots[c.at]}</h3>
  ${d.rooms
    .map((x) => {
      const reasons = Relay.barriers(c, x, c.at);
      const conflict = a.rows.find(
        (z) => z.t === c.at && z.room === x.id && z.id !== c.id,
      );
      const staff = a.rows.find(
        (z, j) =>
          z.t === c.at && z.id !== c.id && d.courses[j].teacher === c.teacher,
      );
      if (conflict)
        reasons.push(d.courses.find((z) => z.id === conflict.id).name + "占用");
      if (staff) reasons.push("教师另有课");
      return (
        '<div class="item row"><b>' +
        x.id +
        '</b><span class="fine ' +
        (reasons.length ? "" : "safe") +
        '">' +
        esc(
          reasons.join("，") ||
            (x.id === p.room && t === c.at ? "已选用" : "可用"),
        ) +
        "</span></div>"
      );
    })
    .join("")}${button("调整课程要求", "course", "wide", c.id)}</div></aside>`;
}
function table(headers, rows) {
  return (
    '<div class="scroll"><table class="data"><thead><tr>' +
    headers.map((h) => "<th>" + h + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (cells) =>
          "<tr>" + cells.map((v) => "<td>" + v + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
function resources() {
  return (
    head(
      "资源与课程",
      "所有变更都会触发重排，并撤销已有复核。时间窗代表师生共同可用的连续时段。",
      button("导入 JSON", "import") +
        button("导出数据", "json") +
        button("恢复样例", "reset") +
        (history.length ? button("撤销上次修改", "undo") : ""),
    ) +
    '<section class="panel"><div class="section row"><h2>备用机房</h2>' +
    button("新增机房", "room", "primary") +
    "</div>" +
    table(
      ["机房", "座位", "设备能力", "无障碍", "步行", "开放时间", "操作"],
      d.rooms.map((r) => [
        esc(r.building) + " " + r.id,
        r.cap,
        r.tags.map((x) => '<span class="tag">' + esc(x) + "</span>").join(""),
        r.access ? "有" : "无",
        r.walk + " 分钟",
        r.open.map((i) => d.slots[i]).join("  ") || flag("已停用", "bad"),
        button("编辑", "room", "link", r.id),
      ]),
    ) +
    '</section><section class="panel gap"><div class="section row"><h2>受影响课程</h2>' +
    button("新增课程", "course", "primary") +
    "</div>" +
    table(
      ["课程", "人数", "教师", "所需设备", "无障碍", "原时段", "最晚", "操作"],
      d.courses.map((c) => [
        c.id + " " + esc(c.name),
        c.size,
        esc(c.teacher),
        esc(c.tag),
        c.access ? "需要" : "不限",
        d.slots[c.at],
        d.slots[c.latest],
        button("编辑", "course", "link", c.id),
      ]),
    ) +
    '</section><p class="caption">可先导出样例再批量编辑。最多 12 门课、6 间机房和 5 个等长时段。请使用教师代号，不录入个人敏感信息。</p>'
  );
}
function chart(a, name) {
  return `<div class="item"><div class="row"><h3>${esc(name)}</h3><b>${a.recovered} / ${a.cover} 人次</b></div><div class="measure">${[a.onTime, a.recovered - a.onTime, a.loss[0]].map((x) => '<i style="width:' + (x / a.cover) * 100 + '%"></i>').join("")}</div><p>按时 ${a.onTime}　延期 ${a.recovered - a.onTime}　待协调 ${a.loss[0]}</p><p>延误 ${a.loss[1]} 人次·段　步行 ${a.loss[2]} 人·分钟</p></div>`;
}
function compareView() {
  const { baseline: a, plan: b } = bundle;
  if (!scenario) scenario = Relay.impact(d, d.rooms[0].id);
  const s = scenario.plan,
    room = d.rooms.find(
      (r, i) => r.open.join() != scenario.data.rooms[i].open.join(),
    ),
    delta = s.recovered - b.recovered;
  return (
    head(
      "方案推演",
      "先尽量安置更多人次，再依次减少延误人次·段、步行人·分钟、待协调课程数。",
      button("返回课表", "tab", "", 0),
    ) +
    `<div class="pair"><section class="panel pad"><h2>就近先排与全局调度</h2>${chart(a, "就近先排")}${chart(b, "全局调度")}<p class="proof">全局方案${b.optimal ? "已完成最优性验证" : "已到搜索上限"}。就近先排按录入顺序逐课选择最早、最近的机房。比较步行总量时，请同时留意安置人数。</p></section>
  <section class="panel pad"><h2>如果机房状态改变</h2><p>选择一间机房，模拟全天关闭或全天开放。试算不会改动当前课表。</p>
  <select id="what" aria-label="推演机房">${d.rooms.map((r) => '<option value="' + r.id + '" ' + (r.id === room.id ? "selected" : "") + ">" + (r.open.length ? "关闭" : "全天开放") + " " + r.id + " · " + esc(r.building) + "</option>").join("")}</select>
  ${chart(s, "试算结果" + (s.optimal ? "" : "（可行解）"))}
  <p class="proof">与当前全局方案相比，${delta ? "可安置人次" + (delta > 0 ? "增加 " : "减少 ") + Math.abs(delta) : "安置人次不变"}。共 ${s.rows.filter((p, i) => fmt(p) !== fmt(b.rows[i])).length} 门课变动。</p>${button("应用机房变更并重新排课", "apply", "wide primary")}</section></div>
  <section class="panel gap"><div class="section"><h2>逐课变化</h2></div>${table(
    ["课程", "人数", "原时段", "就近先排", "全局调度", "试算结果"],
    d.courses.map((c, i) => [
      esc(c.name),
      c.size,
      d.slots[c.at],
      ...[a, b, s].map(
        (z) =>
          '<span class="' +
          (!z.rows[i].room ? "risk" : z.rows[i].t > c.at ? "" : "safe") +
          '">' +
          fmt(z.rows[i]) +
          "</span>",
      ),
    ]),
  )}</section>`
  );
}
function handover() {
  const { plan, steps, messages } = bundle;
  return (
    head(
      "复核与交接",
      "仅对当前全局方案复核。记录保存在本浏览器，系统不会自动发送通知。",
      button("导出交接单", "report", "primary") + button("下载复算包", "pack"),
    ) +
    `<div class="review"><div><section class="panel pad"><h2>协作记录 · 第 ${store.rev} 版</h2>
  ${steps.map(([role, text]) => '<div class="item"><b>' + role + "</b><p>" + esc(text) + "</p></div>").join("")}</section>
  <section class="panel gap pad"><h2>交接草稿</h2>${messages.map((m) => '<div class="item"><b>' + m.id + "</b><p>" + esc(m.body) + "</p></div>").join("")}</section></div>
  <div><section class="panel pad"><h2>教务人工复核</h2>${chart(plan, "全局方案")}
  ${
    store.approved
      ? '<p class="proof">' +
        esc(store.approved.by) +
        " 已复核，" +
        esc(store.approved.time) +
        "<br>" +
        esc(store.approved.note) +
        "</p>" +
        button("撤回复核", "revoke", "wide")
      : `<form id="approve"><p class="gap">请先线下确认转场时间、设备可用性与师生安排。此处仅记录人工意见。</p><label class="gap">复核人代号<input required maxlength="24" name="by" placeholder="如 教务 A"></label><label class="gap">协调说明<textarea required maxlength="500" name="note" placeholder="注明延期安排或待协调课程的负责人"></textarea></label>
  <label class="check"><input type="checkbox" required>已核对师生时间与转场条件</label>${plan.loss[0] ? '<label class="check risk"><input required type="checkbox">确认仍有未安置课程并转人工</label>' : ""}<button class="primary wide">记录复核意见</button></form>`
  }
  </section><section class="panel pad gap"><h2>变更日志</h2><div class="logs">${store.logs.map((x) => '<div class="item"><b>第 ' + esc(x.rev) + " 版</b> <small>" + esc(x.time) + "</small><p>" + esc(x.text) + "</p></div>").join("") || "<p>初始样例，尚无变更。</p>"}</div></section></div></div>`
  );
}
function render() {
  $("#nav").innerHTML = tabs
    .map((t, i) => button(t, "tab", view === i ? "active" : "", i))
    .join("");
  $("#save").textContent =
    (JSON.stringify(d) === JSON.stringify(seed) ? "模拟数据" : "本地数据") +
    (saved ? " · 离线工作台" : " · 临时会话");
  $("#main").innerHTML = [board, resources, compareView, handover][view]();
  for (const el of document.querySelectorAll(".scroll")) {
    el.insertAdjacentHTML(
      "afterbegin",
      '<div class="swipe" style="position:sticky;left:0">左右滑动查看完整表格</div>',
    );
    el.classList.toggle("overflow", el.scrollWidth > el.clientWidth);
  }
}
function modal(title, body, ok, submit, extra = "") {
  $("#inside").innerHTML =
    '<form id="edit"><div class="row"><h2>' +
    esc(title) +
    "</h2>" +
    button("取消", "close", "link") +
    "</div>" +
    body +
    '<div role="alert" class="error"></div><div class="row">' +
    extra +
    '<button class="primary">' +
    esc(ok) +
    "</button></div></form>";
  $("#edit").onsubmit = (e) => {
    e.preventDefault();
    try {
      submit(new FormData(e.currentTarget));
      $("#dlg").close();
    } catch (err) {
      $(".error").textContent = err.message;
    }
  };
  $("#dlg").showModal();
}
function edit(type, id) {
  const isRoom = type === "room",
    isEvt = type === "event",
    key = isRoom ? "rooms" : "courses",
    list = d[key],
    o = isEvt ? d : list.find((x) => x.id === id) || {};
  const f = (label, k, val = "", num = false, max = 24) =>
    `<label>${label}<input required name="${k}" value="${esc(o[k] ?? val)}" ${num ? 'type="number" min="0" max="' + max + '"' : 'maxlength="' + max + '"'}></label>`;
  const ch = (label, k, on, val = 1) =>
    `<label class="check"><input name="${k}" type="checkbox" value="${val}" ${on ? "checked" : ""}>${label}</label>`;
  const sel = (label, k) =>
    `<label>${label}<select name="${k}">${d.slots.map((s, i) => '<option value="' + i + '" ' + (i === (o[k] ?? (k === "at" ? 0 : d.slots.length - 1)) ? "selected" : "") + ">" + s + "</option>").join("")}</select></label>`;
  let fields = isEvt
    ? f("事件名称", "title", "", false, 50) +
      f("原地点", "source") +
      '<label class="full">事件说明<textarea name="note" required maxlength="250">' +
      esc(o.note) +
      "</textarea></label>"
    : f("编号（大写字母开头）", "id", "", false, 10) +
      (isRoom
        ? f("楼宇", "building") +
          f("座位数", "cap", 40, true, 500) +
          f("步行分钟", "walk", 5, true, 120) +
          '<label class="full">设备能力，用逗号分隔<input required name="tags" value="' +
          esc((o.tags || ["通用"]).join("，")) +
          '"></label>' +
          ch("有无障碍通道", "access", o.access) +
          '<div class="full">开放时段<div class="tools">' +
          d.slots
            .map((s, i) => ch(s, "open", !id || o.open.includes(i), i))
            .join("") +
          "</div></div>"
        : f("课程名称", "name") +
          f("人数", "size", 30, true, 500) +
          f("教师代号", "teacher") +
          f("设备名称（精确匹配）", "tag", "通用", false, 12) +
          ch("需要无障碍通行", "access", o.access) +
          sel("原时段", "at") +
          sel("最晚时段", "latest"));
  const noun = isEvt ? "事件" : isRoom ? "机房" : "课程";
  modal(
    (id || isEvt ? "编辑" : "新增") + noun,
    '<div class="fields">' + fields + "</div>",
    "保存并重排",
    (fd) => {
      const data = clone(d),
        obj = Object.fromEntries(fd);
      for (const k in obj) obj[k] = obj[k].trim();
      if (isEvt) Object.assign(data, obj);
      else {
        obj.access = fd.has("access");
        for (const k of isRoom ? ["cap", "walk"] : ["size", "at", "latest"])
          obj[k] = Number(obj[k]);
        if (isRoom) {
          obj.tags = obj.tags.split(/[,，]/).map((x) => x.trim());
          obj.open = fd.getAll("open").map(Number);
        }
        if (id) data[key][list.indexOf(o)] = obj;
        else data[key].push(obj);
      }
      replace(
        data,
        (id || isEvt ? "修改" : "新增") + noun + " " + (obj.id || obj.title),
      );
    },
    id ? button("删除" + noun, "remove", "risk", type + ":" + id) : "",
  );
}
function download(name, obj) {
  const json = typeof obj !== "string",
    url = URL.createObjectURL(
      new Blob([json ? JSON.stringify(obj, null, 2) : "\uFEFF" + obj], {
        type: json ? "application/json" : "text/plain;charset=utf-8",
      }),
    );
  const a = document.createElement("a");
  a.href = url;
  a.download = "RelayLab-v" + store.rev + "-" + name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 6000);
}
function report() {
  const { plan: p, baseline: b, messages } = bundle,
    v = store.approved;
  return [
    "续课 RelayLab    实验课转排交接单    第 " + store.rev + " 版",
    d.title,
    d.note,
    "原地点 " + d.source + "    " + clock() + "    " + Relay.rules,
    v
      ? "复核记录 " + v.by + "    " + v.time + "    " + v.note
      : "待人工复核，禁止直接下发",
    "已安置 " +
      p.recovered +
      "/" +
      p.cover +
      " 人次，按时 " +
      p.onTime +
      " 人次，待协调 " +
      p.loss[0] +
      " 人次。",
    "就近先排可安置 " +
      b.recovered +
      " 人次。全局方案" +
      (p.optimal ? "已证明模型内最优。" : "已达上限，仅为可行解。"),
    "以下内容均为草稿，未发送。",
    "",
    ...messages.map((x, i) => d.courses[i].teacher + "    " + x.body),
    "",
    "变更日志",
    ...store.logs.map((x) => [x.time, "v" + x.rev, x.text].join("    ")),
  ].join("\n");
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const { act, id } = btn.dataset;
  try {
    switch (act) {
      case "tab":
        jump(+id);
        break;
      case "pick": {
        const left = $(".scroll").scrollLeft;
        selected = id;
        render();
        $(".scroll").scrollLeft = left;
        document.querySelector(".chosen")?.focus({ preventScroll: true });
        if (innerWidth < 1131) $(".detail").scrollIntoView({ block: "start" });
        break;
      }
      case "best":
      case "base":
        greedy = act === "base";
        render();
        $(".grid").classList.add("flip");
        break;
      case "course":
      case "room":
      case "event":
        edit(act, id);
        break;
      case "close":
        $("#dlg").close();
        break;
      case "remove": {
        const [type, code] = id.split(":"),
          k = type === "room" ? "rooms" : "courses",
          data = clone(d);
        data[k] = data[k].filter((x) => x.id !== code);
        $("#dlg").close();
        modal(
          "删除 " + code,
          '<p class="gap">删除后将重新排课，已有复核随之撤销。</p>',
          "确定删除",
          () => replace(data, "删除 " + code),
        );
        break;
      }
      case "apply": {
        const target = $("#what").value;
        replace(scenario.data, "应用机房状态变更 " + target);
        jump(0);
        break;
      }
      case "reset":
        modal(
          "恢复模拟课表",
          '<p class="gap">将替换当前事件，保留变更日志。建议先导出数据。</p>',
          "恢复样例",
          () => replace(clone(seed), "恢复样例"),
        );
        break;
      case "undo":
        if (history.length) replace(history.pop(), "撤销上次数据修改", true);
        break;
      case "import":
        $("#file").click();
        break;
      case "json":
        download("data.json", d);
        break;
      case "pack":
        download("bundle.json", {
          rules: Relay.rules,
          ...store,
          results: bundle,
        });
        break;
      case "report":
        download("交接单.txt", report());
        break;
      case "revoke":
        record("撤回复核 " + store.approved.by);
        store.approved = null;
        save();
        render();
        break;
    }
  } catch (err) {
    toast(err.message);
  }
});
document.addEventListener("change", async (e) => {
  if (e.target.id === "what") {
    scenario = Relay.impact(d, e.target.value);
    render();
    $("#what").focus();
  }
  if (e.target.id === "file") {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 1500000) throw Error("文件须小于 1.5 MB");
      const raw = JSON.parse(await file.text()),
        data = Relay.validate(raw.data ?? raw);
      modal(
        "确认替换课表",
        '<p class="gap">' +
          esc(data.title) +
          "，共 " +
          data.courses.length +
          " 门课。仅导入输入数据，将重新排课并清除复核状态。</p>",
        "导入并重排",
        () => replace(data, "导入课表 " + data.title),
      );
    } catch (err) {
      toast(
        "导入失败，原数据已保留。" +
          (err instanceof SyntaxError ? "请检查 JSON 格式" : err.message),
      );
    } finally {
      e.target.value = "";
    }
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "approve") return;
  e.preventDefault();
  const fd = new FormData(e.target),
    by = fd.get("by").trim(),
    note = fd.get("note").trim();
  if (!by || !note) return toast("请填写复核人代号和协调说明");
  Team.review(d, bundle.plan);
  store.approved = { by, note, time: clock() };
  record(by + " 复核，" + note);
  save();
  render();
  toast("已记录复核意见，未发送通知");
});
render();
