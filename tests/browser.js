const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const [name, width, height] of [
      ["desktop", 1440, 1000],
      ["mobile", 390, 844],
    ]) {
      const p = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      p.on("pageerror", (error) => errors.push(error.message));
      p.setDefaultTimeout(3000);
      await p.goto(pathToFileURL(process.cwd() + "/index.html").href);
      const click = (s) =>
        p.getByRole("button", { name: s, exact: true }).click();
      const has = async (t) =>
        assert.ok((await p.locator("body").innerText()).includes(t), t);
      const snap = async (tag) => {
        if (process.env.SHOTS)
          await p.screenshot({
            path: process.env.SHOTS + "/" + name + "-" + tag + ".png",
            fullPage: true,
          });
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "page overflow " + name + tag,
        );
      };
      await has("410 / 410");
      await snap("board");
      if (name === "mobile") {
        const left = await p.locator(".scroll").evaluate((el) => {
          el.scrollLeft = el.scrollWidth;
          return el.scrollLeft;
        });
        await p.locator("[data-id=CS10]").click();
        assert.ok(left > 0);
        assert.equal(
          await p.locator(".scroll").evaluate((el) => el.scrollLeft),
          left,
        );
      }
      await click("就近先排");
      await has("365 / 410");
      await click("全局调度");
      await click("推演机房停用");
      await has("244 / 410");
      await snap("compare");
      await click("应用机房变更并重新排课");
      await has("244 / 410");
      await click("资源与课程");
      await click("撤销上次修改");
      await p
        .locator("#toast:empty")
        .waitFor({ state: "attached", timeout: 6500 });
      await snap("resources");
      await click("复核与交接");
      await p.fill("[name=by]", "代号甲");
      await p.fill("[name=note]", "演练已核对");
      await p.check("#approve [type=checkbox]");
      await click("记录复核意见");
      await p.reload();
      await has("已复核");
      await click("复核与交接");
      await snap("handover");
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        click("下载复算包"),
      ]);
      const file = await download.path(),
        bundle = JSON.parse(fs.readFileSync(file));
      assert.equal(bundle.approved.by, "代号甲");
      assert.equal(bundle.results.plan.recovered, 410);
      await click("资源与课程");
      await p.locator("[data-act=course][data-id=CS01]").click();
      await p.fill("[name=size]", "52");
      await click("保存并重排");
      await has("待复核");
      await p.setInputFiles("#file", file);
      await click("导入并重排");
      await click("调度工作台");
      await has("410 / 410");
      await click("修改事件");
      await p.fill("[name=title]", "<b>安全显示</b>");
      await click("保存并重排");
      assert.equal(await p.locator("h1").innerText(), "<b>安全显示</b>");
      await click("资源与课程");
      await click("新增机房");
      await p.fill("[name=id]", "X1");
      await p.fill("[name=building]", "实验楼");
      await click("保存并重排");
      await has("实验楼");
      await p.locator("[data-act=room][data-id=X1]").click();
      await click("删除机房");
      await click("确定删除");
      await click("恢复样例");
      await p.locator("#dlg .primary").click();
      assert.deepEqual(errors, []);
      console.log(name, "PASS");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
