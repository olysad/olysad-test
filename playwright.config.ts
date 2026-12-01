import { defineConfig, devices } from "@playwright/test";

/**
 * 无头浏览器端到端测试配置。
 *
 * 为什么盯线上而不是本地起服务：这次踩的坑（点了没反应、搜索不生效）
 * 全部是「本地 build 通过、线上不好使」，所以测试对象就是线上那版。
 *
 * 项目拆分：
 *  - desktop：1280 宽，桌面布局（管理页走表格）
 *  - mobile：Pixel 7 尺寸，手机布局（管理页走卡片）——这两套 DOM 不一样，
 *    只在桌面跑会漏掉一半问题
 */

const BASE_URL = process.env.BASE_URL || "https://olysad-relay.site";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  // CI 上不许有 .only，避免误提交把别的测试跳过
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // 线上服务有并发上限，别把并发拉太高
  workers: process.env.CI ? 2 : 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },

  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["json", { outputFile: "test-results/results.json" }],
  ],

  use: {
    baseURL: BASE_URL,
    // 失败时留下现场：trace 能一步步回放，截图和录屏最直观
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    ignoreHTTPSErrors: false,
  },

  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
    },
  ],

  outputDir: "test-results/artifacts",
});
