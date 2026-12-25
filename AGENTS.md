# POPOMO 设备端开发规范

适用于本仓库的开发者和编码助手。除特别注明外，命令均在仓库根目录执行。

## 1. 从最新 main 开始

每个新任务都从最新的 `origin/main` 新建独立开发分支。不要从上一个功能分支、发布标签或未同步的本地 `main` 继续分支，也不要直接在 `main` 上开发。

```sh
git status --short --branch
git fetch origin main
git switch --no-track -c codex/short-task-name origin/main
```

将 `short-task-name` 换成本次任务名。若有其他任务的未提交改动，先保留在原工作区，可用 `git worktree add --no-track -b codex/short-task-name ../aicase-terminal-task origin/main` 在独立目录开发。不要清除或混入他人的改动。提交后用 `git push -u origin HEAD` 推送开发分支，向 `main` 提 PR。

## 2. 改源码，确认看的是最新页面

使用与 CI 一致的 Node.js 24、npm 和 Python 3。首次使用或锁文件变化后，分别安装两层依赖。

```sh
npm ci
npm --prefix supplier-host ci
npm run dev:mock
```

打开 [供应商嵌入页](http://127.0.0.1:1423/?lang=en-US)，无需私有核心。用 `?lang=zh-CN` 检查中文。切换分支后重新启动，避免加载上一个分支生成的首页。

| 要修改的内容 | 源码入口 |
| --- | --- |
| 首页、轮播、打印、队列、帮助、设备状态 | `src/terminal.ts`、`src/style.css`、`src/assets/`、`src/fonts.ts` |
| 独立网页、供应商嵌入入口 | `src/main.ts`、`src/embedded.ts` |
| 供应商首页挂载和调试开关 | `supplier-host/src/skins/default/pages/Home.vue` |
| 宿主事件、设备数据、订单展示 | `src/bridge.ts`、`src/controller.ts`、`src/domain.ts`、`src/queue.ts` |

- `npm run dev` 的 [独立页](http://127.0.0.1:4180/?preview=1&scenario=ready&lang=en-US&dock=0) 适合快速调整。**独立页看起来正常，仍须验证供应商嵌入页。**
- `npm run dev:mock` 只在启动时构建一次嵌入模块。修改根目录 `src/` 后，在另一终端执行 `npm run build:embedded`，完成后刷新 1423 页面。只刷新浏览器可能仍显示旧版。
- `supplier-host/src/popomo/terminal.js`、两层 `dist/` 和 `release/` 均为生成产物。不要手改或提交。嵌入构建会清空 `supplier-host/src/popomo/`，不要在里面放源码。

## 3. 让独立页和 Shadow DOM 使用同一套样式

独立页直接加载 `src/style.css`。供应商的 `Home.vue` 调用 `mountPopomo`，由 `src/embedded.ts` 把同一份 CSS 注入 Shadow DOM。曾经只在 `:root` 声明主题变量，导致嵌入页扫码区和底栏背景透明、按钮文字难以辨认。

- 在 `src/style.css` 现有的 `:root, :host` 规则内定义共享变量。页面尺寸、基础字体、文字颜色和背景的公共规则保留 `html, body, :host`。不要用字符串替换 CSS 选择器。
- 组件样式用终端内部的类名和变量。不要依赖宿主全局 CSS、外层 `body` 选择器或 Vue 的局部样式穿透 Shadow DOM，也不要在管理后台再复制一套主题。
- 图片和字体从源码导入，沿用 `src/fonts.ts` 的字体注册方式。嵌入构建关闭了 `publicDir`，不要只在独立页的 `public/` 放必需资源。
- 排查时展开 `.popomo-terminal` 的 `#shadow-root`，检查元素的 **Computed**。待机时 `.qr-dock` 应为 `#30B7B9`，`.thin-footer` 应为 `#E44592`，帮助按钮应为奶油底 `#FDF4E8`、粉色字 `#C62B77`。如设计明确调整配色，同步更新本规范和对应的浏览器断言。

## 4. 界面改动如何验收

先构建供应商页面，再执行回归测试。首次运行浏览器测试可用 `npx playwright install chromium`，已有兼容浏览器可设置 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`。当前 CI 不执行浏览器测试。

```sh
npm test
npm run build:supplier
npm run test:supplier -- --grep "embedded kiosk renders"
```

最后一条会启动 4182 端口，使用模拟设备接口加载已构建的 `supplier-host/dist/`，检查真实渲染颜色。它不会重新构建。修改挂载、交互或设备状态时，运行 `npm run test:supplier` 检查相关流程；修改 Mock 时运行 `npm run test:mock`。

在 **1080 × 1920 竖屏**下对照同一语言、同一设备状态和同一张轮播图。检查中英文标题和底栏不截断、按钮可读、二维码完整且不被浮层遮挡。按改动范围检查打印中、订单队列、帮助、设备状态和异常提示。UI 的 PR 附嵌入页截图及实际验证结果，注明使用 Mock 还是真机；未验证项如实说明。

## 5. 正式交付与调试边界

- 设备首页只展示。确认订单、付款和到场确认由手机 H5 处理。二维码读取宿主配置的 `h5_base_url` 和设备、店铺信息。不要写死域名、编号或增加设备端支付放行。硬件状态沿用 `device_state_changed` 事件，先注册监听再发送 `ui_inited`。
- 全部入口默认隐藏调试日志。只有显式设置 `VITE_DEVICE_DEBUG=1` 才显示复选框，勾选后才采集。不要用开发模式自动启用。供应商升级时同步更新 `Home.vue`、`src/popomo.d.ts` 和 `src/popomo/terminal.js`。正式页面点击底栏设备编号仍可查看状态，但不应出现日志开关、接口原始返回值或 Mock 控件。
- 交付前确认目标提交已合入 `main`。从干净的目标提交执行 `npm run package:supplier` 或使用相应 GitHub Actions 构建。交付 `supplier-display-only` ZIP；`npm run package` 只打独立页，`package:supplier:debug` 只用于调试。不要提交密钥、设备凭证或原始日志。
- 解压后核对 `phonecase-diy-gy/BUILD_INFO.json` 的 `commit`、`local_changes: false`、`debug_panel: false`，按 `sha256` 比对 `src/popomo/terminal.js` 和 `dist/`。不要仅凭标签、文件名或 MB 大小判断版本。
- 供应商在 `phonecase-diy-gy/` 补齐私有核心后执行 `npm run tauri:build:default`。Tauri 的 `beforeBuildCommand` 会重新执行 `npm run build`，只复制 `dist/` 会被旧源码覆盖。同步同一包内的 `src/popomo/terminal.js`、有关的宿主源码和配置，保留供应商的核心、驱动和签名文件。

详见 [界面说明](docs/UI_V6.md)、[供应商交接](docs/SUPPLIER_HANDOFF.md) 和 [宿主运行说明](supplier-host/README.md)。
