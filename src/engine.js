"use strict";
/* A planning agent works on candidates. The verifier never consumes those candidates. */
const Relay = (() => {
  const rules = "RL-1.0";
  const demand = (ok, msg) => {
    if (!ok) throw new Error(msg);
  };
  function validate(d) {
    const str = (s, n = 24) =>
      typeof s === "string" &&
      !!s.trim() &&
      s === s.trim() &&
      s.length <= n &&
      !/[\x00-\x1f]/.test(s);
    const int = (x, l, h) => Number.isInteger(x) && x >= l && x <= h;
    const unique = (a) => new Set(a).size === a.length;
    const list = (a, n) => Array.isArray(a) && int(a.length, 1, n);
    demand(
      d && str(d.title, 50) && str(d.source) && str(d.note, 250),
      "请填写事件名称、原地点及说明",
    );
    demand(
      list(d.slots, 5) &&
        d.slots.every(
          (s, i) =>
            /^([01]\d|2[0-3]):[0-5]\d$/.test(s) && (!i || s > d.slots[i - 1]),
        ),
      "时段须按 HH:MM 递增，最多 5 段",
    );
    demand(
      list(d.rooms, 6) && list(d.courses, 12),
      "支持 1–6 个机房、1–12 门课",
    );
    const slot = (x) => int(x, 0, d.slots.length - 1);
    for (const a of [d.rooms, d.courses]) {
      demand(
        a.every(
          (x) =>
            x &&
            typeof x.id === "string" &&
            /^[A-Z][A-Z0-9-]{0,9}$/.test(x.id) &&
            typeof x.access === "boolean",
        ) && unique(a.map((x) => x.id)),
        "编号须为大写字母开头的唯一短码，无障碍字段须为布尔值",
      );
    }
    for (const r of d.rooms)
      demand(
        str(r.building) &&
          int(r.cap, 1, 500) &&
          int(r.walk, 0, 120) &&
          list(r.tags, 12) &&
          unique(r.tags) &&
          r.tags.every((x) => str(x, 12)) &&
          Array.isArray(r.open) &&
          r.open.every(slot) &&
          unique(r.open),
        r.id + " 容量、设备、步行时间或开放时段有误",
      );
    for (const c of d.courses)
      demand(
        str(c.name) &&
          str(c.teacher) &&
          str(c.tag, 12) &&
          int(c.size, 1, 500) &&
          slot(c.at) &&
          slot(c.latest) &&
          c.at <= c.latest,
        c.id + " 课程信息有误，最晚时段不得早于原时段",
      );
    return d;
  }
  function barriers(c, r, t) {
    const a = [];
    if (!r.open.includes(t)) a.push("未开放");
    if (t < c.at || t > c.latest) a.push("超出时间窗");
    if (c.size > r.cap) a.push("缺 " + (c.size - r.cap) + " 座");
    if (c.access && !r.access) a.push("无无障碍通道");
    if (!r.tags.includes(c.tag)) a.push("缺少" + c.tag + "设备");
    return a;
  }
  const zero = () => [0, 0, 0, 0];
  const plus = (x, y) => x.map((v, k) => v + y[k]);
  const compare = (a, b) =>
    a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3];
  function candidates(d, c) {
    const choices = [];
    d.rooms.forEach((r, i) =>
      r.open.forEach((t) => {
        if (!barriers(c, r, t).length)
          choices.push({
            room: r.id,
            t,
            bit: 1 << (5 * i + t),
            loss: [0, (t - c.at) * c.size, r.walk * c.size, 0],
          });
      }),
    );
    choices.sort((a, b) => compare(a.loss, b.loss) || a.bit - b.bit);
    return choices.concat({
      room: null,
      t: null,
      bit: 0,
      loss: [c.size, 0, 0, 1],
    });
  }
  // Rebuild feasibility and objective from raw records; no shared constraint filters.
  function verify(d, rows) {
    validate(d);
    const errors = [],
      seen = new Set(),
      busy = new Set(),
      staff = new Set();
    const loss = zero();
    if (!Array.isArray(rows) || rows.length !== d.courses.length)
      return { ok: false, errors: ["记录数不符"] };
    for (const p of rows) {
      const c = d.courses.find((c) => c.id === p?.id);
      if (!c || seen.has(p.id)) {
        errors.push("课程重复或不存在");
        continue;
      }
      seen.add(p.id);
      if (p.room === null && p.t === null) {
        loss[0] += c.size;
        loss[3]++;
        continue;
      }
      const r = d.rooms.find((r) => r.id === p.room),
        t = p.t;
      if (
        !r ||
        !Number.isInteger(t) ||
        !r.open.includes(t) ||
        c.size > r.cap ||
        !r.tags.includes(c.tag) ||
        (c.access && !r.access) ||
        t < c.at ||
        t > c.latest
      ) {
        errors.push(c.id + " 不满足场地或时段要求");
        continue;
      }
      const k = r.id + "#" + t,
        h = c.teacher + "#" + t;
      if (busy.has(k) || staff.has(h)) errors.push(c.id + " 场地或教师冲突");
      busy.add(k);
      staff.add(h);
      loss[1] += (t - c.at) * c.size;
      loss[2] += r.walk * c.size;
    }
    return { ok: !errors.length, errors, loss };
  }
  function solve(d, { limit = 180000, greedy = false } = {}) {
    validate(d);
    const teachers = [...new Set(d.courses.map((c) => c.teacher))];
    const tasks = d.courses.map((c, i) => ({
      c,
      i,
      teacher: teachers.indexOf(c.teacher),
      opts: candidates(d, c),
    }));
    const cover = tasks.reduce((s, x) => s + x.c.size, 0);
    let best = null,
      answer = [],
      visited = 0,
      pruned = 0,
      cut = false;
    const busy = Array(teachers.length).fill(0),
      path = [];
    const free = (job, q, used) =>
      !(q.bit & used) && (!q.bit || !(busy[job.teacher] & (1 << q.t)));
    function take(job, q) {
      if (q.bit) busy[job.teacher] |= 1 << q.t;
      path[job.i] = { id: job.c.id, room: q.room, t: q.t };
    }
    function firstFit(order) {
      let cost = zero(),
        used = 0;
      for (const job of order) {
        const q = job.opts.find((x) => free(job, x, used));
        take(job, q);
        used |= q.bit;
        cost = plus(cost, q.loss);
      }
      busy.fill(0);
      if (!best || compare(cost, best) < 0) {
        best = cost;
        answer = path.slice();
      }
    }
    firstFit(tasks);
    if (!greedy) {
      tasks.sort(
        (a, b) =>
          a.opts.length - b.opts.length || b.c.size - a.c.size || a.i - b.i,
      );
      firstFit(tasks);
      function dfs(i, used, cost) {
        if (visited >= limit) {
          cut = true;
          return;
        }
        visited++;
        if (i === tasks.length) {
          if (compare(cost, best) < 0) {
            best = cost;
            answer = path.slice();
          }
          return;
        }
        // Relax conflicts between all future classes to obtain an admissible lower bound.
        let lower = cost;
        for (let j = i; j < tasks.length; j++) {
          const job = tasks[j];
          lower = plus(lower, job.opts.find((x) => free(job, x, used)).loss);
          if (compare(lower, best) >= 0) {
            pruned++;
            return;
          }
        }
        const job = tasks[i];
        for (const q of job.opts) {
          if (!free(job, q, used)) continue;
          const next = plus(cost, q.loss);
          if (compare(next, best) >= 0) {
            pruned++;
            break;
          }
          const old = busy[job.teacher];
          take(job, q);
          dfs(i + 1, used | q.bit, next);
          busy[job.teacher] = old;
          if (cut) return;
        }
      }
      dfs(0, 0, zero());
    }
    const check = verify(d, answer);
    demand(
      check.ok && compare(check.loss, best) === 0,
      "复核未通过，方案已拦截",
    );
    const onTime = answer.reduce(
      (n, p, i) => n + (p.t === d.courses[i].at ? d.courses[i].size : 0),
      0,
    );
    return {
      rows: answer,
      loss: best,
      cover,
      recovered: cover - best[0],
      onTime,
      optimal: !greedy && !cut,
      visited,
      pruned,
    };
  }
  function impact(d, roomId) {
    const copy = JSON.parse(JSON.stringify(d)),
      r = copy.rooms.find((x) => x.id === roomId);
    demand(r, "找不到机房");
    r.open = r.open.length ? [] : copy.slots.map((_, i) => i);
    return { data: copy, plan: solve(copy) };
  }
  return { rules, validate, solve, verify, barriers, compare, impact };
})();
if (typeof module !== "undefined") module.exports = Relay;
