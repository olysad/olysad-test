# olysad-test

`olysad-relay` 的**端到端测试**：无头浏览器（Playwright）+ GitHub Actions，直接打线上站点。

## 为什么有这个仓库

2026-12-01 踩了一串「本地看起来对、线上就是不好使」的问题：

- 管理页点「保存」建用户**没反应**
- 用户搜索框**打字不筛**

共同点：**接口 200、HTML 有元素、Console 又看不到报错**（控制台是页面加载后才打开的，
加载期的错误早没了）。

所以需要能在**页面加载前就挂监听、像真人一样点击输入、断言界面真的变了**的测试。
Playwright 干这个。

## 测什么

| 文件 | 内容 |
| --- | --- |
| `tests/smoke.spec.ts` | 不登录的部分：首页能开、侧边栏有首页入口、`/api/ping`、匿名被拒、注册已关 |
| `tests/admin.spec.ts` | 管理页：加载无 JS 异常、列表渲染、**搜索能筛**、**新建用户有反应**、限额弹窗、窄屏卡片 |

每个页面都带 **fault 收集器**（`tests/fixtures.ts`）：页面加载**之前**就监听
`pageerror` / `console.error` / `requestfailed`。测试直接断言「不该有 pageerror」——
脚本一崩 CI 当场红。

## 首次使用：必须先配 Secrets

仓库 → **Settings → Secrets and variables → Actions → New repository secret**：

| Secret | 说明 |
| --- | --- |
| `RELAY_USER` | 线上账号，**必须是管理员**（管理页测试要用） |
| `RELAY_PASS` | 对应密码 |

**没配的话 job 会在「检查凭据」那步直接失败并说明原因。**

## 怎么跑

### GitHub Actions

- 推到 `main` 自动跑
- 或 **Actions → E2E → Run workflow** 手动触发，可指定被测地址、用 `--grep` 只跑部分

### 本地

```bash
pnpm install
pnpm exec playwright install chromium

RELAY_USER=xxx RELAY_PASS=yyy pnpm test

# 只跑某几条
pnpm exec playwright test --grep 搜索
```

## 会不会改线上数据

「新建用户」那条会**真的建一个 `e2e` 开头的账号**（额度 $0），测完在页面上点删除。
中途失败可能留残留，去 `/admin` 手动删一下。其余全是只读。

> 特意不给测试账号设额度：设正数会触发「总额校核」（查上游余额），
> 测试会变慢、还可能因余额不足被拒，把测试搞脆弱。

## 失败时看什么

Artifacts → **playwright-report**：`index.html` 报告 + 失败用例的**截图 / 录屏 / trace**。
`npx playwright show-trace` 能逐步回放。

## desktop / mobile 两个项目

管理页窄屏（≤640px）走**卡片**、宽屏走**表格**，两套 DOM。
只跑桌面会漏一半问题，所以每条都在两种视口各跑一遍。

## 换成别的站点

`BASE_URL` 环境变量控制，默认 `https://olysad-relay.site`。

## 和主仓库的关系

只读来测**线上行为**，不 import 主仓库代码——主仓库怎么重构都不会让测试假绿。
断言全靠可见文字和 aria 角色。
