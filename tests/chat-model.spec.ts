import { test, expect, settle, login } from "./fixtures";

/**
 * 探测 1：`/chat` 的模型选择在刷新后还在不在。
 *
 * ## 要回答的问题
 *
 * 用户报告：「之前选的是 Claude，关掉页面再打开，下拉框显示回了 DeepSeek，
 * 但实际发出去的还是 Claude。」
 *
 * ## 为什么用浏览器测而不是读代码
 *
 * 读代码只能证明「某个 state 初值是空字符串」，证明不了**用户到底看到什么**。
 * 这里就在真实页面上做：选一个非默认模型 → 记下来 → 刷新 → 看它还在不在。
 *
 * ## 断言写成「记录事实」而不是「必须通过」
 *
 * 这一批是**探测**不是回归门禁：我们本来就预期它现在会失败。
 * 所以关键信息（刷新前后的下拉值、localStorage 快照）一律 `console.log` 出来，
 * 断言只钉住「刷新后应该还是原来选的那个」这一条——
 * 它失败 = 问题复现；它通过 = 问题不存在，两种结果都有价值。
 */

const KEY = "relay-chat-history-v1";
const MODEL_KEY_CANDIDATES = ["relay-chat-model-v1", "relay-chat-model", "relay-chat-selected-model"];

/** 读出当前下拉框选中的值 */
async function selectedModel(page: import("@playwright/test").Page): Promise<string> {
  const sel = page.locator("#ch-model");
  await expect(sel).toBeVisible({ timeout: 15_000 });
  return await sel.inputValue();
}

/** 把 dropdown 里所有可选值列出来，方便判断「默认」到底是哪个 */
async function allModels(page: import("@playwright/test").Page): Promise<string[]> {
  return await page.locator("#ch-model option").evaluateAll((els) =>
    els.map((e) => (e as HTMLOptionElement).value),
  );
}

test("chat：刷新后模型选择是否保留", async ({ page }) => {
  await login(page);
  await page.goto("/chat");
  await settle(page);

  const models = await allModels(page);
  console.log("[probe] 白名单模型数:", models.length);
  console.log("[probe] 名单顺序:", JSON.stringify(models));

  const before = await selectedModel(page);
  console.log("[probe] 首次进入的默认选中:", before);

  // 挑一个**不是默认**的模型：如果只有一个模型，说明白名单被配成单条了，
  // 这个探测就没意义，直接跳过并说明原因
  const target = models.find((m) => m !== before && /claude/i.test(m)) ?? models.find((m) => m !== before);
  test.skip(!target, "白名单里只有一个模型，测不出「选择是否被保留」");

  await page.locator("#ch-model").selectOption(target!);
  await settle(page);
  const afterSelect = await selectedModel(page);
  console.log("[probe] 手动选了:", afterSelect);

  // 选完立刻看本地存储里有没有任何「模型」相关的键
  const storage = await page.evaluate(
    (keys) => {
      const out: Record<string, string | null> = {};
      for (const k of keys) out[k] = localStorage.getItem(k);
      // 顺带把所有键名列出来，防止键名和我们猜的不一样
      out["__allKeys__"] = Object.keys(localStorage).join(",");
      return out;
    },
    [KEY, ...MODEL_KEY_CANDIDATES],
  );
  console.log("[probe] 选完后 localStorage:", JSON.stringify(storage));

  // 真正「关掉网页再打开」：新开一个页面上下文，复用同一份 storageState
  // （同一浏览器用户重开标签页 / 重进页面就是这个效果）
  const state = await page.context().storageState();
  const fresh = await page.context().browser()!.newContext({
    BASE_URL: state.origins[0]?.origin,
    storageState: state,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
  } as any);
  const p2 = await fresh.newPage();
  await p2.goto("/chat");
  await settle(p2);

  const afterReload = await selectedModel(p2);
  const models2 = await allModels(p2);
  const storage2 = await p2.evaluate(
    (keys) => {
      const out: Record<string, string | null> = {};
      for (const k of keys) out[k] = localStorage.getItem(k);
      out["__allKeys__"] = Object.keys(localStorage).join(",");
      return out;
    },
    [KEY, ...MODEL_KEY_CANDIDATES],
  );

  console.log("[probe] ══════ 结果 ══════");
  console.log("[probe] 名单是否一致:", JSON.stringify(models) === JSON.stringify(models2));
  console.log("[probe] 刷新前选中:", afterSelect);
  console.log("[probe] 刷新后选中:", afterReload);
  console.log("[probe] 是否回到默认:", afterReload === models2[0] ? "是（= 名单第一个）" : "否");
  console.log("[probe] 刷新后 localStorage:", JSON.stringify(storage2));

  await fresh.close();

  expect(
    afterReload,
    `选了 ${afterSelect}，刷新后却变成 ${afterReload}（名单第一个是 ${models2[0]}）`,
  ).toBe(afterSelect);
});

test("chat：下拉框的默认值就是白名单第一个", async ({ page }) => {
  await login(page);
  await page.goto("/chat");
  await settle(page);

  const models = await allModels(page);
  const sel = await selectedModel(page);
  console.log("[probe] 名单第一个:", models[0], "/ 实际默认:", sel);

  expect(sel, "默认选中应当是名单第一个").toBe(models[0]);
});
