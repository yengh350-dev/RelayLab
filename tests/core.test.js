const test = require("node:test"),
  assert = require("node:assert/strict");
const R = require("../src/engine"),
  T = require("../src/agents"),
  { sample: d, generate } = require("./fixtures");
const copy = () => structuredClone(d);
test("默认样例与就近基线", () => {
  const a = T.orchestrate(d);
  assert.deepEqual(a.plan.loss, [0, 35, 2998, 0]);
  assert.equal(a.plan.onTime, 375);
  assert.equal(a.baseline.recovered, 365);
  assert.equal(a.plan.recovered, 410);
  assert.equal(a.messages.length, 10);
  assert.equal(a.plan.rows[0].room, "D302");
});
test("停用机房不修改输入", () => {
  assert.equal(R.impact(d, "B201").plan.loss[0], 166);
  assert.equal(d.rooms[0].open.length, 4);
});
test("全停转人工，禁止虚构地点", () => {
  const x = copy();
  x.rooms.forEach((r) => (r.open = []));
  const b = T.orchestrate(x);
  assert.equal(b.plan.recovered, 0);
  assert.ok(b.messages.every((m) => m.body.includes("未匹配")));
});
test("无障碍为硬约束", () => {
  const x = copy();
  x.rooms.forEach((r) => (r.access = false));
  const p = R.solve(x);
  assert.ok(p.rows.every((q, i) => !x.courses[i].access || q.room === null));
});
test("同一教师同一时段只能出现一次", () => {
  const x = copy();
  x.courses = x.courses.slice(0, 2);
  x.courses.forEach((c) => {
    c.teacher = "同一位";
    c.latest = 0;
  });
  assert.equal(R.solve(x).recovered, 44);
  const rows = R.solve(d).rows;
  assert.equal(R.verify(x, rows.slice(0, 2)).ok, false);
});
test("重复行、缺行、同室冲突与伪造指标均被拒绝", () => {
  const p = R.solve(d),
    a = p.rows;
  assert.equal(R.verify(d, a.slice(1)).ok, false);
  assert.throws(() => T.review(d, { ...p, loss: [0, 0, 0, 0] }));
  a[0].room = "B201";
  assert.equal(R.verify(d, a).ok, false);
  a[0] = a[1];
  assert.equal(R.verify(d, a).ok, false);
});
test("输入异常", () => {
  for (const bad of [
    (x) => (x.courses[0].size = 0),
    (x) => (x.courses[0].id = "CS02"),
    (x) => (x.rooms[0].open = [4]),
    (x) => x.slots.reverse(),
    (x) => (x.rooms[0].open = [0, 0]),
    (x) => (x.courses[0].access = 0),
    (x) => (x.courses[7].latest = 0),
  ]) {
    const x = copy();
    bad(x);
    assert.throws(() => R.solve(x));
  }
});
test("时间窗与设备不得放宽", () => {
  const x = copy();
  x.courses[0].tag = "未提供";
  x.courses[8].latest = 2;
  x.rooms[0].open = [0, 1, 3];
  const a = R.solve(x);
  assert.equal(a.rows[0].room, null);
  assert.equal(a.rows[8].room, null);
});
test("预算耗尽不声称最优，保留可行解", () => {
  const p = R.solve(d, { limit: 0 });
  assert.equal(p.optimal, false);
  assert.ok(R.verify(d, p.rows).ok);
});
// Independent exhaustive reference implementation: no planner candidates, masks, filters or comparator.
function brute(x) {
  const used = [],
    losses = [];
  function visit(i, u, l, w, n) {
    if (i === x.courses.length) {
      losses.push([u, l, w, n]);
      return;
    }
    const c = x.courses[i];
    visit(i + 1, u + c.size, l, w, n + 1);
    for (let t = c.at; t <= c.latest; t++)
      for (const r of x.rooms) {
        if (
          r.cap < c.size ||
          !r.tags.includes(c.tag) ||
          !r.open.includes(t) ||
          (c.access && !r.access)
        )
          continue;
        if (used.some((q) => q.t === t && (q.r === r.id || q.a === c.teacher)))
          continue;
        used.push({ t, r: r.id, a: c.teacher });
        visit(i + 1, u, l + c.size * (t - c.at), w + c.size * r.walk, n);
        used.pop();
      }
  }
  visit(0, 0, 0, 0, 0);
  return losses.sort(
    (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3],
  )[0];
}
test("300 组小规模实例与独立穷举逐项一致", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const x = generate(seed);
    const p = R.solve(x);
    assert.equal(p.optimal, true);
    assert.deepEqual(p.loss, brute(x), "seed " + seed);
  }
});
test("相同输入稳定复算", () =>
  assert.deepEqual(T.orchestrate(d), T.orchestrate(copy())));
