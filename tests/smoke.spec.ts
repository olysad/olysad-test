import { test, expect, settle } from "./fixtures";

/**
 * 冒烟测试：不需要登录的部分。
 * 这些挂了说明站点本身有问题，后面的测试都不用看了。
 */

test("首页能打开，且没有 JS 报错", async ({ page, faults }) => {
  const res = await page.goto("/");
  expect(res?.status(), "首页应当 200").toBe(200);
  await settle(page);

  expect(faults, "首页不该有 JS 报错").toEqual([]);
});

test("侧边栏有「首页」入口", async ({ page }) => {
  await page.goto("/");
  await settle(page);

  await page.getByRole("button", { name: /菜单/ }).click();
  const drawer = page.locator("#sh-drawer");
  await expect(drawer).toBeVisible();

  const home = drawer.locator('.sh-nav a[href="/"]');
  await expect(home).toBeVisible();
  await expect(home).toContainText("首页");
});

test("/api/ping 健康检查", async ({ request }) => {
  const res = await request.get("/api/ping");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
  expect(body.stats, "stats 是 disabled 说明 Supabase 没配好").toBe("enabled");
});

test("受保护接口匿名访问被拒绝", async ({ request }) => {
  for (const path of ["/api/admin/users", "/api/billing", "/api/me/quota"]) {
    const res = await request.get(path);
    expect(res.status(), `${path} 匿名不该返回 200`).not.toBe(200);
  }
});

test("注册接口已关闭", async ({ request }) => {
  const res = await request.post("/api/auth/register", {
    data: { username: "whatever", password: "12345678" },
  });
  expect(res.status()).toBe(403);
});
