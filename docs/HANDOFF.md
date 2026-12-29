# POPOMO 终端交接记录

## 2026-12-29 · 取件与排队展示待真机复核

分支 `codex/ui-review-fixes`，基于 `origin/main` 的 `2529598`。本轮修改 `src/terminal.ts` 的展示判断和双语指引。打印页只读 `groups.waiting.length` 显示排队数量。队列详情和回首页检查仍含待确认。取件只认当前单出货，不记录已领取。设备短号仍为四位。

- Node 24 下 `npm test` 63 项通过，`npm run build:supplier` 通过。运行 `npm run test:supplier -- --grep 'embedded kiosk renders|a verified empty|current pickup|printing counts only|mobile printing guidance'` 5 项通过。Chrome 模拟宿主复核 1080 × 1920 和 720 × 1280，两单末四位相同可用 #120001 和 #340001 区分。
- 全量 `npm run test:supplier` 10 通过、1 跳过、5 失败。与前序相同，仍在等待旧界面元素 `.brand`、`.device-status-notice`、`[data-device="printer"]`、`.order-counts` 和 `.current-job`。单独维护旧场景，不跳过或放宽检查。
- 未推送、交付或部署。待供应商实机核对冷启动已出货、手动浏览、清空当前单、只剩历史单、队列与待确认分开计数及离线扫码。没有调用真实支付、推单或开印。

## 2026-12-28 · 终端首页待真机验收

分支 `codex/idle-home`，对应主项目 `codex/print-experience`。仅处理 04。设备屏展示本地打包的官网首屏，素材在 `src/assets/case-*.png`，来源为主项目 `frontend/storefront/assets/plan-f/`。后续换图需同步终端再构建。03 为实物正确、队列图片偶发不符，仍须单独检查宿主的 `effect_image` 和缺图回退。

### 如何复验

1. 运行 `npm test`、`npm run build:supplier`，再运行 `npm run test:supplier -- --grep "embedded kiosk renders|a verified empty"`。使用本机 Chrome 时将 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指向浏览器可执行文件。
2. 嵌入页模拟打印 → 出货 → 当前单清除。仍有出货提示、排队、待确认、失败单，或订单列表无法读取、包含无效行时，不能自动返回。队列只剩历史完成单或已空时回到首页。手动浏览空队列不被下一次空刷新打断。继续来单可进入打印视图。
3. 本地 Google Chrome 已检查 1080 × 1920 和 720 × 1280，含中英文、二维码与底栏。模拟设备 815 和 816 的二维码解码结果不同，商家均为 351。二维码只用于识别，支付和开印仍在手机完成。

### 未通过与后续

`npm run test:supplier` 在基线和本分支均有 5 处失败。原测试依赖 `.brand`、`.device-status-notice`、`[data-device="printer"]`、`.order-counts`、`.current-job` 等旧元素或可见性。需另核对当前界面与旧用例，未删断言。调试面板用例在普通构建下跳过。

变更通过 Fork 提交审阅。尚未合并、打正式包或真机验收。正式交付按 [供应商交接](SUPPLIER_HANDOFF.md) 执行，在真机核对取件提示何时清除、异常恢复、下一单和实际扫码落点。回退时单独恢复前版终端包。


### 本地嵌入页截图

Chrome 159，1080 × 1920，英文界面。两次均使用模拟宿主，依次上报打印、出货、清空当前任务与队列。二维码使用演示域名和测试编号。

| 修改前停留在空闲卡片 | 修改后返回官网首屏 |
| --- | --- |
| ![原版打印空闲页](qa/idle-home/before.png) | ![新版设备首页](qa/idle-home/after.png) |
