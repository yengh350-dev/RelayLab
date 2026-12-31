const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const Team = require('../src/agents');
const R = require('../src/engine');
const {sample} = require('./fixtures');

test('复算包应可重放，修改任一分配后应被拒绝', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'relaylab-'));
  const file = path.join(dir,'case.json');
  t.after(()=>{fs.unlinkSync(file);fs.rmdirSync(dir)});
  const data = {rules:R.rules,data:sample,results:Team.orchestrate(sample)};
  const run = () => {
    fs.writeFileSync(file,JSON.stringify(data));
    return spawnSync(process.execPath,[path.join(__dirname,'../scripts/replay.js'),file]).status;
  };
  assert.equal(run(),0);
  data.results.plan.rows[2].room='X000';
  assert.equal(run(),1);
});
test('四间房逐一停用的敏感性与报告一致',()=>{
  assert.deepEqual(sample.rooms.map(r=>R.impact(sample,r.id).plan.loss),[
    [166,0,2334,4],[35,125,2944,1],[32,73,2638,1],[98,35,1822,2]
  ]);
});
