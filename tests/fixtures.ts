import { test as base, expect, type Page } from "@playwright/test";

/**
 * 共用夹具与「故障收集器」。
 *
 * 这次的背景：管理页「点保存没反应、搜索不生效」，但用户打开 Console 时一片空白
 * ——因为 Console 是页面加载**之后**才打开的，加载期的报错早就被清掉了。
 *
 * 所以这里在 page 创建时就挂监听，**在页面加载前**就开始记录：
 *   - pageerror：未捕获异常（脚本崩了）
 *   - console.error / console.warning
 *   - requestfailed：请求没发出去 / 被中断
 *
 * 每个测试都拿得到这份 fault 列表，能直接断言「不该有错」，
 * 失败时报告里带完整信息，不用再让用户去开控制台。
 */

const USERNAME = process.env.RELAY_USER;
const PASSWORD = process.env.RELAY_PASS;

export type Fault = { type: string; text: string };

export function attachFaultCollector(page: Page): Fault[] {
  const faults: Fault[] = [];

  page.on("pageerror", (err) => {
    faults.push({ type: "pageerror", text: `${err.name}: ${err.message}` });
  });

  page.on("console", (msg) => {
    const t = msg.type();
    if (t !== "error" && t !== "warning") return;
    const text = msg.text();
    // 和业务无关的噪音
    if (/favicon|React DevTools|Download the React/i.test(text)) return;
    faults.push({ type: `console.${t}`, text });
  });

  page.on("requestfailed", (req) => {
    const url = req.url();
    if (/favicon|_next\/static|analytics|vercel\.live/i.test(url)) return;
    faults.push({ type: "requestfailed", text: `${req.method()} ${url} — ${req.failure()?.errorText}` });
  });

  return faults;
}

/** 等页面稳定：网络空闲 + 留一点时间给渲染 */
export async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

/**
 * 登录。
 *
 * 用 API 登录拿 Cookie 再跳页面，比填表单快也稳：
 * 表单要等元素、要等跳转，API 一步到位。
 * 登录态收进 storageState，同一次运行里其他测试复用，不用反复登录。
 */
export async function login(page: Page) {
  if (!USERNAME || !PASSWORD) {
    throw new Error("缺少 RELAY_USER / RELAY_PASS 环境变量（Actions 里从 Secrets 注入）");
  }
  const res = await page.request.post("/api/auth/login", {
    data: { username: USERNAME, password: PASSWORD },
  });
  if (!res.ok()) {
    throw new Error(`登录失败 HTTP ${res.status()}：${await res.text()}`);
  }
  await page.context().storageState({ path: "test-results/auth.json" }).catch(() => {});
}

export const test = base.extend<{ faults: Fault[] }>({
  faults: async ({ page }, use) => {
    const faults = attachFaultCollector(page);
    await use(faults);
  },
});

export { expect };
