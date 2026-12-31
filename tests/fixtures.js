const sample = require("../examples/campus.json");
function generate(seed, n = 6, m = 3, k = 3) {
  let state = seed;
  const rand = (bound) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * bound);
  };
  const d = structuredClone(sample);
  d.slots = d.slots.slice(0, k);
  d.rooms = d.rooms
    .slice(0, m)
    .map((r) => ({
      ...r,
      cap: 30 + rand(30),
      access: rand(4) !== 0,
      open: d.slots.map((_, i) => i).filter(() => rand(6) !== 0),
    }));
  d.courses = d.courses.slice(0, n).map((c) => {
    const at = rand(k);
    return {
      ...c,
      at,
      latest: at + rand(k - at),
      size: 24 + rand(28),
      teacher: "T" + rand(5),
      access: !rand(4),
      tag: ["通用", "图形", "计算", "通用"][rand(4)],
    };
  });
  return d;
}
module.exports = { generate, sample };
