"use strict";
const Team = (() => {
  const R = typeof require === "function" ? require("./engine.js") : Relay;
  function intake(d) {
    R.validate(d);
    return d.courses.map((c) => {
      const suitable = d.rooms.filter((r) =>
        d.slots.some((_, t) => !R.barriers(c, r, t).length),
      );
      return { id: c.id, available: suitable.map((r) => r.id) };
    });
  }
  function review(d, plan) {
    const proof = R.verify(d, plan.rows);
    if (!proof.ok || R.compare(proof.loss, plan.loss) !== 0)
      throw Error("约束或指标核验失败");
    const exceptions = plan.rows
      .filter((p, i) => p.t !== d.courses[i].at)
      .map((p) => p.id);
    return { proof, exceptions };
  }
  function draft(d, plan) {
    review(d, plan);
    return plan.rows.map((p, i) => {
      const c = d.courses[i],
        r = d.rooms.find((x) => x.id === p.room);
      return {
        id: c.id,
        body:
          c.name +
          "（" +
          c.id +
          "，原定 " +
          d.slots[c.at] +
          "）" +
          (r
            ? "拟调整至" +
              r.building +
              " " +
              r.id +
              "，" +
              d.slots[p.t] +
              " 开始。从" +
              d.source +
              "出发预计步行 " +
              r.walk +
              " 分钟。请以教务正式确认为准。"
            : "尚未匹配到合适机房，请教务协调其他场地或补课时间，暂不安排转场。"),
      };
    });
  }
  function orchestrate(d) {
    const matrix = intake(d);
    const baseline = R.solve(d, { greedy: true }),
      plan = R.solve(d);
    const audit = review(d, plan);
    return {
      matrix,
      baseline,
      plan,
      audit,
      messages: draft(d, plan),
      steps: [
        [
          "需求核对",
          d.courses.length +
            " 门课，" +
            d.rooms.length +
            " 间机房，" +
            matrix.filter((x) => x.available.length === 1).length +
            " 门课只有一间兼容机房。",
        ],
        [
          "排课求解",
          "搜索 " +
            plan.visited +
            " 个节点，剪枝 " +
            plan.pruned +
            " 次。" +
            (plan.optimal
              ? "已完成最优性验证。"
              : "达到搜索上限，保留当前可行解。"),
        ],
        [
          "独立复核",
          "逐条检查座位、设备、通行、时窗、占用和教师冲突，并复算目标值。涉及延期或待协调的课程共 " +
            audit.exceptions.length +
            " 门。",
        ],
        [
          "通知起草",
          "已生成 " +
            plan.rows.length +
            " 份草稿。未安排的课程仅生成内部协调说明。",
        ],
      ],
    };
  }
  return { intake, review, draft, orchestrate };
})();
if (typeof module !== "undefined") module.exports = Team;
