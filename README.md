# POPOMO Terminal

大屏选型、扫码传图、支付与开印接入见 [大屏定制与打印](docs/KIOSK_CHECKOUT.md)。

后端直连联调（跳过供应商）：`npm run dev:direct`，操作说明见 [docs/DIRECT_DEBUG.md](docs/DIRECT_DEBUG.md)。
[下载编译包 · Releases](https://github.com/kcmplus/aicase-terminal/releases) · [构建记录 · Actions](https://github.com/kcmplus/aicase-terminal/actions/workflows/build-terminal.yml)

POPOMO 设备端独立前端项目。设备屏只读展示扫码入口、订单预览图、待确认列表及打印/出货进度；顾客在手机端完成操作，点击“本机订单”可滚动查看全部订单。V6 界面说明见 [docs/UI_V6.md](docs/UI_V6.md)。

本仓库由我方维护终端界面，由供应商负责 **Tauri 2 / Rust 核心、硬件驱动、最终打包、签名与分发**。新增 `supplier-host/`，基于供应商提供的 `phonecase-diy-gy.zip` 接入 POPOMO 首页并保留系统、支付、货道、打印管理后台。原包依赖的 `phonecase-core` 及其配套模块未交付，最终应用仍须在供应商的完整工程中构建。

**集成版交付**：[供应商交接说明](docs/SUPPLIER_HANDOFF.md)。首次执行 `npm --prefix supplier-host ci`，之后 `npm run package:supplier` 生成包含完整前端、界面源码和 Tauri 入口的供应商集成 ZIP；它不是安装包。`npm run package` 继续生成原独立首页 ZIP，不含供应商管理后台。

**当前约定（2026-11-06）**：客户在 H5 确认，H5 及其服务端完成后续放行。设备首页只读取并展示二维码、订单和打印状态，不调用 `select_order_payment`，不领取服务器放行许可，也不需要 `POPOMO_TERMINAL_API` 凭证。流程见 [订单展示说明](docs/CLOUD_ORDER_FLOW.md)。

## 本地开发

### 真机日志离线回放

`npm run build:log-replay` 生成 `release/popomo-log-replay-2026-11-07.html`，可直接用浏览器打开并切换日志时间节点。需要接口日志时在执行构建命令前设置环境变量 `VITE_DEVICE_DEBUG=1`。页面禁止联网，二维码使用 example.invalid，不用于真实下单。

当前数据从用户提供的 2026-11-07 日志提取，包含设备 789 / 商家 351、两笔订单和 25 个节点。只保存白名单字段，不打包原始日志、凭证、联系人或客户图片。本页按日志重建 IPC mock，累计保留出现的订单；原日志没有 get_order_list 的完整返回、库存列表或百分比进度，不能把重建结果当作真实 IPC 抓包。缺失库存明确显示未记录，百分比不编造。日志中开启了模拟打印，阶段成功不证明真实硬件打印成功。

更新该数据集可执行 `python3 scripts/import_device_log.py /path/to/log`，然后重新构建。提取后的数据位于 `supplier-host/src/mock/log-session.json`，不影响正式展示版和供应商调试入口。

推荐 Node.js 22 LTS（至少 22.12），使用随附的锁文件。

```sh
npm ci
npm run dev
```

- 浏览器示例预览：<http://127.0.0.1:4180/?preview=1&lang=zh-CN>。顶部明确标注「示例数据」，通过 URL 的 `scenario=printing|queue|ready|delivered|offline|empty|locked|error` 选择场景，设备页没有操作按钮。二维码指向测试站，编号使用联调设备 401 / 商家 146。
- 正常入口：<http://127.0.0.1:4180/>。在普通浏览器中提示等待终端，不会自动使用模拟数据。
- Tauri 内始终优先真实宿主。生产构建不包含浏览器模拟入口；`preview=1` 不能开启模拟桥接。
- `npm test`：协议、二维码隔离、状态与事件生命周期测试。
- `npm run build`：类型检查并构建。

## 已接入

1. `get_machine_info` 读取当前设备和商家身份。设备身份不接受 URL 参数覆盖。
2. 打印机、机械臂、网络代理（WebSocket）的独立连接状态只从宿主 `device_state_changed` 事件更新，不调用或轮询 `get_device_info`。尚未收到状态时显示“等待状态通知”，不影响有效二维码。
3. `get_setting_options` / `get_setting_option_config` 读取设备名称、锁定状态与 H5 入口开关；不显示、保存或记录设置密码。
4. `get_stock_list` 统计未禁用且有货的终端机型与库存。终端库存不代表手机商城中已启用且模板完整的可购买机型；以手机端校验为准。
5. `get_print_order` / `get_print_progress` 展示宿主当前任务状态。打印完成与出货完成分开；出货成功显示「已出货」，不推断已取件。
6. `get_order_list` 展示设备已排序订单，保持原顺序；区分到场待确认、待打印、打印中、已出货、退款和异常。订单列表暂不可读时单独提示，不误报空队列。
7. 先订阅供应商事件，再调用 `ui_inited`；硬件状态事件直接合并到页面，不触发查询。身份、配置、库存、订单等数据仍按相关事件重读并每 15 秒核对。设备身份或扫码配置读取失败时收起二维码，库存、订单和打印读取失败独立提示，卸载清理监听，恢复页面时重新同步。

首页没有“开始打印”、付款、核销、维护或调整库存按钮。当前所有业务命令均为读取，唯一通知命令是 `ui_inited`。宿主已有自动打印行为应由供应商确认。

首页分别展示打印机、机械臂、网络（WebSocket）连接状态。离线、缺货和打印告警只显示提示，不再隐藏扫码入口；后台锁定设备或关闭 H5 入口仍暂停展示。二维码显示不代表设备已就绪，订单确认和打印条件仍由手机端、服务端及供应商核心判断。

## 编译与交付

### 供应商真实设备调试

交付包在 `phonecase-diy-gy/` 安装依赖后执行 `npm run dev:device`，即可启动真实 Tauri 宿主和 Vite 界面。需要供应商完整核心、Rust/平台编译环境、驱动及设备配置；不会启用 mock。可用 `npm run dev:device -- --device-config "D:/device/config-dev.toml"` 指定已有配置，`--check` 只做文件预检。详细步骤见 [供应商运行说明](supplier-host/README.md)。

在本仓库开发时，安装两层依赖后从根目录运行同名的 `npm run dev:device`：它先生成 POPOMO 首页模块，再启动 `supplier-host/` 中的调试入口。供应商收到的集成 ZIP 已带首页模块，不依赖本仓库的上级目录。

点击底栏设备编号可查看打印机、机械臂和网络状态。开发和正式环境默认隐藏订单接口统计和调试日志入口。仅当启动或构建时设置 `VITE_DEVICE_DEBUG=1`，才会显示“显示调试日志”复选框。勾选后开始采集，取消勾选停止采集并清空日志。改变变量后需重启开发服务或重新构建。

临时开启示例（macOS/Linux）：`VITE_DEVICE_DEBUG=1 npm run dev:mock`。也可以在 `supplier-host/.env.development.local` 写入 `VITE_DEVICE_DEBUG=1`，仅供供应商开发服务使用。独立预览和直连模式读取根目录的 Vite 环境。调试交付用 `npm run package:supplier:debug`，供应商调试安装包用 `npm run tauri:build:debug`，这些命令会显式设置开关。

### 无核心包的浏览器调试

安装依赖后，在仓库根目录运行：

```sh
npm ci
npm --prefix supplier-host ci
npm run dev:mock
```

打开 `http://127.0.0.1:1423/?lang=zh-CN`。默认使用 2026-11-07 真机日志的两笔订单，顶部可切换 25 个日志节点；节点选择会保存，旧后台配置和自定义扫码编号保留。需要恢复日志的设备 789 / 商家 351 时点击“使用日志设备编号”。日志模式下百分比为空、图片占位，库存管理使用独立模拟值；并非真实 IPC 抓包。顶部展开 **MOCK 调试**，可切换待机、订单队列、打印中、已出货、离线、缺货、锁定，并模拟新订单。按 F8 或连续点击右下角 8 次，用 `168168` 进入管理后台。MOCK 面板的有效扫码编号、场景切换和新增模拟订单会自动保存；后台设置点击保存后，和库存编辑一起保存在当前浏览器的本地存储中，刷新、返回或打开同一地址的新页面仍保留；点击“恢复默认模拟设置”可清除。二维码使用 `example.invalid`，不能用于真实下单；硬件操作只显示模拟提示，未覆盖的命令会明确报错。

此命令只启动 Vite，不运行 Rust/Tauri，不需要 `phonecase-core`。mock 仅在 `DEV` 且 `VITE_MOCK=1` 时启用，正式构建不会加载 mock。供应商拿到集成 ZIP 后，也可在 `phonecase-diy-gy/` 执行 `npm ci` 和 `npm run dev:mock`。原生工程及真实核心的打包入口保持原样。

扫码联调时，除了在后台设置 H5 地址，还需在 MOCK 面板填写后台已登记的 `device_id` / `shop_id` 并点“保存扫码目标”，然后重新扫码。例如已验证的设备/商家组合为 `401` / `146`。默认编号为日志中的 `789` / `351`，默认 H5 仍为 example.invalid；不据此保证当前线上设备登记状态。编号保存在当前浏览器；该设置只改变扫码目标，不会让 mock 接收真实订单或控制打印。真实设备仍直接读取供应商宿主的设备与商家编号，不使用此覆盖设置。

管理后台源码修改支持 Vite 热更新；修改根目录 `src/` 的 POPOMO 首页后，另开终端执行 `npm run build:embedded`，再刷新预览。浏览器回归测试使用 `npm run test:mock`（需要本地 Playwright 浏览器）。

已配置 [Build supplier integration package](.github/workflows/build-terminal.yml)：推送 `main`、`v*` 标签、向 main 提交 PR 或手动运行时，安装主项目与 `supplier-host` 的锁定依赖、运行接口测试、执行 `npm run package:supplier`，成功后上传一个供应商集成 ZIP，保留 30 天。构建使用 Node.js 24，不需要供应商私有核心或 Rust 编译环境。

下载位置：

- 版本交付包：仓库首页右侧 **Releases** → 版本 → **Assets** → `aicase-terminal-supplier-display-only-*.zip`。不要选 GitHub 自动生成的 `Source code` 源码包。
- 日常构建包：**Actions → Build supplier integration package → 成功运行 → Artifacts**，保留 30 天。Actions 附件下载可能需要登录 GitHub；公开 Release 附件可直接下载。

推送 `v*` 标签或手动填写发布版本时，构建与测试成功后自动创建 Release，发布同一构建的集成 ZIP 并核对 SHA256。普通 main 推送、PR、版本号留空的手动构建只保存 Artifacts，不创建版本。旧版本中的 `aicase-terminal-web-*.zip` 不会被覆盖。当前仓库公开，Release 附件也公开；流程不部署设备、不替供应商生成安装包。

已有成功构建时，直接在 GitHub 网页发布原包，无需再次安装依赖或构建：

1. 打开 **Actions → Release existing build → Run workflow**，选择 **main**。
2. `run_id` 填原构建链接末尾的数字，例如 `42194105926`。
3. `release_tag` 填新标签，或需要补齐附件的已有标签，例如 `v0.1.10`，点击运行。
4. 流程核对原构建来源及 build job 已成功、下载未过期的 ZIP、校验 SHA256 和包内提交号，然后发布到 **Releases → Assets**。正常来源为成功的 main 推送构建；如果标签运行仅发布步骤失败，也可填写该运行的 ID 和相同标签补发原 ZIP。

此入口原样发布 ZIP，标签指向原构建的提交，不修改 main 或包内版本。例如运行 `42194105926` 的包内版本仍为 `0.1.1`，即使交付标签是 `v0.1.2`，发布说明也会明确列出两者。需要包内版本同步更新时，使用下方“构建新版本”入口。已有标签必须指向产物的同一提交，流程不会移动标签。已有 Release 会保留标题和说明，只补传缺失的 ZIP；同名附件的 SHA256 相同则直接通过，不同则报错且不覆盖。新 Release 先建草稿、验证上传后再公开。PR 构建、build job 失败、来源不符或过期产物不能发布。

如果先在 GitHub 网页创建 Release，随后 Actions 报 `a release with the same tag name already exists`，说明旧流程重复创建了 Release。修复后的自动发布和上述手动入口均可补齐已有 Release 的附件，无需换版本号。旧运行仍使用旧流程，应在修复合入 main 后用 **Release existing build** 补发。例如 run `48239857616`、tag `v0.1.10` 可直接使用已成功的 build 产物，不重新构建。

之后的 main 构建摘要也提供 **Release existing build** 入口及当前 `run_id`。已经结束的旧运行不会补上新按钮，直接从 Actions 左侧选择该流程即可。

需要更新版本号并构建新版本时：

1. 打开 **Actions → Build supplier integration package → Run workflow**。
2. 分支选择 **main**，`release_version` 填新版本，例如 **0.1.2**（不加 `v`），选择默认语言。
3. 点击 **Run workflow**。流程会从最新 main 自动更新根目录的 `package.json` / `package-lock.json`、提交版本号、创建并推送 `v0.1.2` 标签，然后在同一次运行中测试、打包、发布 Release。
4. 全部成功后，在 **Releases → v0.1.2 → Assets** 下载供应商集成 ZIP。

网页入口只接受比当前版本更高的正式版本号；已有标签不覆盖。若版本准备成功，但后续构建或发布失败，修复外部问题后用该运行的 **Re-run failed jobs** 重试；需要改代码时请发布更高版本。仓库规则需允许 Actions 向 main 提交版本号和创建标签；推送失败会停止发布，不绕过保护规则。

也可直接在待发布提交上创建新的 `v*` 标签并推送。标签构建以标签作为交付包版本，不要求提前修改源码版本：例如源码为 `0.1.2`、标签为 `v0.1.9` 时，生成 `0.1.9` 的 ZIP，`BUILD_INFO.json` 同时记录 `version: 0.1.9`、`source_version: 0.1.2` 和 `release_tag: v0.1.9`。校验仍会拒绝非法标签、源码版本与锁文件版本不一致的情况；带 `-beta.1` 等后缀的标签标为 Pre-release。此操作不改供应商 Tauri 应用版本，也不修改源码或锁文件。普通 main/PR 构建和版本留空的手动构建仍使用源码版本。已发布版本不覆盖，如需修改请发新版本。

如果旧标签运行停在 `Check release tag matches package version`，先将流程修复合入 main，再基于修复后的提交创建新标签；重跑旧标签仍使用旧提交中的流程，无法带入这次修复。

可在仓库 Actions 的变量或手动构建参数中设置 `VITE_DEFAULT_LANGUAGE`，默认 en-US。二维码商城入口读取宿主 `h5_base_url`，在设备管理后台设置；不接受 `VITE_STOREFRONT_URL` 覆盖。

本地完整交付（Node.js 24 与 Python 3）：

```sh
npm ci
npm --prefix supplier-host ci
npm test
npm run package:supplier
```

浏览器界面测试改为本地按需运行，不再阻塞自动构建：

```sh
npx playwright install chromium
npm run test:supplier
```

输出 `release/aicase-terminal-supplier-display-only-版本-提交号.zip`。工作区有未提交改动时文件名附带 `-dirty`。解压后的 `phonecase-diy-gy/` 含编译后的 `dist/`、集成 UI 源码、Tauri 入口、`BUILD_INFO.json` 和交接文档；不含依赖目录、原始压缩包、设备凭证或签名私钥。包内记录提交号和文件校验值，本地另生成 ZIP 的 `.sha256` 文件，CI 构建摘要和 Release 说明也记录校验值。

供应商按包内 `docs/SUPPLIER_HANDOFF.md` 接入其完整核心、驱动和设备配置，完成签名、安装包和真机验收。当前仓库缺供应商核心，无法独立构建 Windows/Linux 设备安装包。

`npm run package` 保留为本地独立首页打包命令，仅输出 `aicase-terminal-web-*.zip`，不包含管理后台，不再作为自动构建或新版本发布的交付物。

## 手机端入口

入口读取宿主 `get_machine_info().h5_base_url`。在设备管理后台「系统设置 → 账户配置 → Widermatrix H5 地址」设置商城地址（如 `https://aicase.chunpat.cc/`）并保存，无需重新编译前端。该设置写入 `configs.api.h5_base_url`；供应商核心需把保存后的值反映到 `get_machine_info()`。配置变化事件或 15 秒轮询会重新读取。设备和商家身份仍由宿主提供。

二维码保留入口路径，重新生成仅含 `device_id`、`shop_id`、`lang` 的查询参数及 `#home`。拒绝本机回环地址、带账号密码的链接和非 HTTP(S) 协议。该码只是访问入口，不是设备身份认证或打印授权。

## 与现有 aicase 项目的边界

| 项目 | 职责 |
| --- | --- |
| `aicase` | 手机端设计、商城、支付、后台、订单及库存同步 |
| `aicase-terminal` | 设备屏 UI、Tauri IPC 适配、设备状态和打印进度展示 |
| 供应商 Tauri / Rust 宿主 | 原生命令、硬件控制、文件下载、驱动、安装包及分发 |

本仓库不依赖 `aicase` 的源码路径，不包含其 `.env`、后台、支付配置或商家凭证。主项目原有 `device.html` 暂时保留兼容；后续终端前端在本仓库维护。

详细交接：[供应商集成说明](docs/INTEGRATION.md)。原始接口参考：[来源记录](docs/vendor-api/SOURCE.txt)。

## 订单接口复核与模拟联调

[压缩包接口复核](docs/INTERFACE_AUDIT.md) 保留早期接口分析。`src/order-api.ts`、`src/cloud-orders.ts` 和 `src/native-order-api.ts` 作为历史适配与测试参考保留，不被独立首页或集成首页导入，不进入首页运行逻辑。客户确认和放行已转交 H5 及其服务端。本仓库不代表 H5 侧已部署或验收。

`npm test` 包含展示逻辑和历史适配器测试；`npm run test:supplier` 验证集成页、维护入口和只读边界，包括即使存在旧设备凭证也不会发起云端轮询或支付放行。

设备日志开关见上文「供应商真实设备调试」。MOCK 场景控制位于顶部。
