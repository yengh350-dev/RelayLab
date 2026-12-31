"use strict";
const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  R = require("../src/engine"),
  T = require("../src/agents");
try {
  const raw = JSON.parse(
    fs.readFileSync(process.argv[2] || "examples/campus.json", "utf8"),
  );
  const d = raw.data || raw,
    next = T.orchestrate(d);
  if (raw.data) {
    assert.equal(raw.rules, R.rules, "规则版本不匹配");
    assert.deepEqual(
      raw.results,
      next,
      "复算结果不一致，请检查原始数据、结果及规则版本",
    );
    console.log(
      "输入与全量决策结果复算一致。此检查不证明审核人身份或文件来源。",
    );
  }
  console.table(
    next.plan.rows.map((r, i) => ({
      id: r.id,
      course: d.courses[i].name,
      room: r.room || "待协调",
      time: d.slots[r.t] || "-",
    })),
  );
  console.log("目标向量", next.plan.loss, "最优性已证明", next.plan.optimal);
} catch (e) {
  console.error(e.message.split("\n")[0]);
  process.exitCode = 1;
}
