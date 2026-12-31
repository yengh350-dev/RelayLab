const { generate } = require("./fixtures"),
  R = require("../src/engine"),
  assert = require("node:assert/strict");
const result = {
  cases: 500,
  improvedCoverage: 0,
  equalCoverage: 0,
  betterObjective: 0,
  fullSearch: 0,
  greedyRecovered: 0,
  restrictedRecovered: 0,
  globalRecovered: 0,
  total: 0,
  maxNodes: 0,
  beatsRestricted: 0,
  beatsRestrictedCoverage: 0,
};
for (let i = 1001; i <= 1500; i++) {
  const d = generate(i, 10, 4, 4),
    a = R.solve(d, { greedy: true }),
    b = R.solve(d),
    h = R.solve(d, { limit: 0 });
  assert.ok(R.verify(d, b.rows).ok);
  assert.ok(R.compare(b.loss, a.loss) <= 0);
  assert.ok(R.compare(b.loss, h.loss) <= 0);
  result.improvedCoverage += Number(a.recovered < b.recovered);
  result.equalCoverage += Number(a.recovered === b.recovered);
  result.betterObjective += Number(R.compare(b.loss, a.loss) < 0);
  result.fullSearch += Number(b.optimal);
  result.greedyRecovered += a.recovered;
  result.globalRecovered += b.recovered;
  result.total += b.cover;
  result.maxNodes = Math.max(result.maxNodes, b.visited);
  result.restrictedRecovered += h.recovered;
  result.beatsRestricted += Number(R.compare(b.loss, h.loss) < 0);
  result.beatsRestrictedCoverage += Number(h.recovered < b.recovered);
}
console.log(JSON.stringify(result, null, 2));
