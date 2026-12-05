import { test, expect, login } from "./fixtures";

/**
 * 探测 2：`deepseek-v4-flash` 打上游到底回什么、稳不稳。
 *
 * ## 为什么要测
 *
 * 生产用量表里有 7 条 400 和 3 条 200 混在一起（同一个模型名），
 * 而库里的 400 记录**不保存上游响应正文**，所以从数据层面无法区分
 * 「模型名不被认」和「上游偶发失败」。唯一出路是**现场重复打**。
 *
 * ## 钱
 *
 * 每次请求都是真实的上游调用（几分钱级），走线上 relay 的 `/api/chat`，
 * 记在测试账号名下。次数由 Actions 输入 `ROUNDS` 控制，默认每模型 10 次。
 *
 * ## 怎么判读
 *
 * - **全成功** → 模型名没问题，那 7 条 400 是上游偶发 / 别的原因。
 * - **全失败** → 名字确实不被认（注意：和「偶尔成功过」的历史矛盾，要再查）。
 * - **成功失败混着** → 上游不稳定 / 路由到坏后端，**要记录失败率**。
 *
 * 每一次都记录：状态码、耗时、上游错误正文（`/api/chat` 会把错误包成
 * `{error, detail}` 回给前端，这是我们**唯一**能看到上游报错原文的途径）。
 */

const MODELS = (process.env.PROBE_MODELS || "deepseek-v4-flash,deepseek-v4-1-flash-260910")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const ROUNDS = Number(process.env.PROBE_ROUNDS || "10");

/** 和 `/chat` 页面发的一样：一个短问题 */
function body(model: string) {
  return {
    model,
    messages: [{ role: "user", content: "只回复两个字：收到" }],
  };
}

interface Result {
  round: number;
  status: number;
  ms: number;
  detail: string;
}

test.describe.configure({ mode: "serial" });

test(`上游模型可用性：${MODELS.join(" / ")} × ${ROUNDS} 次`, async ({ page }) => {
  test.setTimeout(Math.max(120_000, ROUNDS * MODELS.length * 20_000));
  await login(page);

  // 先从白名单接口确认这些模型在不在生效名单里（不在的话请求会被 relay 自己 400 挡住，
  // 那测的就不是上游了）
  const modelsRes = await page.request.get("/api/me/models");
  const info = (await modelsRes.json()) as { models: string[]; open: boolean };
  console.log("[probe] 生效白名单:", JSON.stringify(info.models));
  expect(info.open, "网页对话当前是关闭的（白名单为空），测不了上游").toBe(true);

  for (const model of MODELS) {
    const inList = info.models.includes(model);
    console.log(`[probe] ${model} 在白名单里: ${inList}`);

    const results: Result[] = [];

    for (let i = 1; i <= ROUNDS; i++) {
      const t0 = Date.now();
      let status = 0;
      let detail = "";

      try {
        const res = await page.request.post("/api/chat", {
          data: body(model),
          headers: { Origin: new URL(page.url() || "https://olysad-relay.site").origin },
          timeout: 60_000,
        });
        status = res.status();
        const text = await res.text();
        // 成功时是 SSE / JSON，正文很长；失败时是 {error, detail}
        detail =
          status === 200
            ? text.slice(0, 160).replace(/\s+/g, " ")
            : text.slice(0, 600).replace(/\s+/g, " ");
      } catch (e) {
        status = -1;
        detail = e instanceof Error ? e.message : String(e);
      }

      const ms = Date.now() - t0;
      results.push({ round: i, status, ms, detail });
      console.log(`[probe] ${model} #${i}  status=${status}  ${ms}ms  ${detail.slice(0, 200)}`);
    }

    const ok = results.filter((r) => r.status === 200);
    const bad = results.filter((r) => r.status !== 200);
    const codes = [...new Set(results.map((r) => r.status))].sort();

    console.log(`[probe] ══════ ${model} 汇总 ══════`);
    console.log(`[probe] 成功 ${ok.length}/${results.length}，失败 ${bad.length}/${results.length}`);
    console.log(`[probe] 出现过的状态码: ${JSON.stringify(codes)}`);
    if (ok.length) {
      const times = ok.map((r) => r.ms);
      console.log(
        `[probe] 成功耗时: min=${Math.min(...times)}ms max=${Math.max(...times)}ms ` +
          `avg=${Math.round(times.reduce((a, b) => a + b, 0) / times.length)}ms`,
      );
    }
    if (bad.length) {
      const details = [...new Set(bad.map((r) => r.detail))];
      console.log(`[probe] 失败正文（去重 ${details.length} 种）:`);
      details.forEach((d) => console.log(`[probe]   - ${d}`));
      const times = bad.map((r) => r.ms);
      console.log(
        `[probe] 失败耗时: min=${Math.min(...times)}ms max=${Math.max(...times)}ms`,
      );
    }

    // 不设 PASS/FAIL 门槛：这一批是取证，不是门禁。
    // 只要请求真的发出去了，这个用例就应当通过，数据看日志。
    expect(results.length).toBe(ROUNDS);
  }
});
