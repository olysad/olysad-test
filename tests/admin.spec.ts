import { test, expect, settle, login } from "./fixtures";

/**
 * 管理页（/admin）回归测试。
 *
 * 专门为「点了没反应」这类问题写的：每条都断言**界面上真的变了**，
 * 而不是只断言元素存在——元素本来就在，抓不到「点了没反应」。
 *
 * 登录用 API 拿 Cookie，不走表单。
 */

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("管理页能加载，且没有 JS 异常", async ({ page, faults }) => {
  await page.goto("/admin");
  await settle(page);

  await expect(page.locator("h1")).toContainText("管理员设置");

  const pageErrors = faults.filter((f) => f.type === "pageerror");
  expect(
    pageErrors,
    "管理页加载时有 JS 异常——这通常意味着注入的内联脚本崩了，后面的绑定全废",
  ).toEqual([]);
});

test("用户列表能渲染出来", async ({ page }) => {
  await page.goto("/admin");
  await settle(page);

  // 桌面是表格行，手机是卡片；两种都在 #users 里
  const rows = page.locator("#users table tr:has(td), #users .mcard");
  await expect(rows.first()).toBeVisible();
  expect(await rows.count(), "至少该有一个账号").toBeGreaterThan(0);
});

test("搜索框能筛用户（关键回归）", async ({ page }) => {
  await page.goto("/admin");
  await settle(page);

  const search = page.locator("#usearch");
  await expect(search, "搜索框应当存在且可见").toBeVisible();

  const count = page.locator("#usearchcount");
  const initial = (await count.textContent())?.trim();
  expect(initial, "初始应当显示「共 N 个」").toContain("共");

  // 取一个真实用户名来搜（从页面拿，不写死）
  const firstUser = (
    await page.locator("#users table td.uname-cell, #users .mcard .mname").first().innerText()
  ).trim();
  expect(firstUser.length).toBeGreaterThan(0);

  await search.fill(firstUser);
  await settle(page);

  // 断言 1：计数变成「找到 N / 总数」
  await expect(count).toContainText("找到");

  // 断言 2：列表里每一行都含这个用户名
  const rows = page.locator("#users table tr:has(td), #users .mcard");
  const n = await rows.count();
  expect(n, "搜索后至少剩 1 行").toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    expect((await rows.nth(i).innerText()).toLowerCase()).toContain(firstUser.toLowerCase());
  }

  // 清空恢复
  await search.fill("");
  await settle(page);
  await expect(count).toHaveText(initial!);
});

test("搜索不存在的名字 → 显示提示且不崩", async ({ page, faults }) => {
  await page.goto("/admin");
  await settle(page);

  await page.locator("#usearch").fill("__不存在的用户名_xyz__");
  await settle(page);

  await expect(page.locator("#users")).toContainText("没有用户名包含");
  expect(faults.filter((f) => f.type === "pageerror")).toEqual([]);
});

/**
 * 新建用户：建一个 $0 额度的账号，验证「点保存有反应」，测完删掉。
 *
 * 为什么不给额度：给正数会触发总额校核（要查上游余额），测试变慢还可能被拒，
 * 把测试搞脆弱。$0 照样能验证按钮有没有反应，而且不占额度。
 */
test("新建用户：点保存有反应，账号真的建出来（关键回归）", async ({ page, faults }) => {
  await page.goto("/admin");
  await settle(page);

  const name = `e2e${Date.now().toString(36).slice(-8)}`;

  await page.locator("#nu-name").fill(name);
  await page.locator("#nu-pw").fill("e2e-test-pass-123");
  await page.locator("#nu-role").selectOption("user");
  await page.locator("#nu-limit").fill("");     // 留空 = $0
  await page.locator("#nu-create").click();

  // 断言 1：顶部提示条出现「已创建」
  const tip = page.locator("#tip");
  await expect(tip, "点保存后应当出现提示条").toBeVisible({ timeout: 15_000 });
  await expect(tip).toContainText("已创建");
  await expect(tip).toContainText(name);

  // 断言 2：列表里查得到
  await page.locator("#usearch").fill(name);
  await settle(page);
  await expect(page.locator("#users")).toContainText(name);

  // 断言 3：无 JS 异常
  expect(faults.filter((f) => f.type === "pageerror")).toEqual([]);

  // 清理
  page.on("dialog", (d) => d.accept());
  await page.locator('#users [data-act="delete"]').first().click();
  await settle(page);
});

test("限额弹窗能打开并显示当前额度", async ({ page }) => {
  await page.goto("/admin");
  await settle(page);

  await page.locator('#users [data-act="limit"]').first().click();
  const modal = page.locator("#limit-modal");
  await expect(modal).toBeVisible();
  await expect(page.locator("#limit-who")).not.toHaveText("");
  await expect(page.locator("#limit-cur")).toContainText("$");

  await page.locator("#limit-cancel").click();
  await expect(modal).toBeHidden();
});

test("窄屏下是卡片、表格隐藏、容器有内边距", async ({ page }) => {
  const vp = page.viewportSize();
  test.skip(!vp || vp.width > 640, "只在窄屏生效");

  await page.goto("/admin");
  await settle(page);

  await expect(page.locator("#users .mcard").first()).toBeVisible();
  await expect(page.locator("#users table.wide-only")).toBeHidden();

  const padding = await page
    .locator("#users")
    .evaluate((el) => getComputedStyle(el).paddingLeft);
  expect(parseFloat(padding), "#users 应有内边距，卡片不该贴边").toBeGreaterThan(0);
});
