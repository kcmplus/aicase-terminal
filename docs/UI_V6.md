# 设备页 V6

> 目标硬件屏幕规格：**27 寸 1080 × 1920 竖屏**（全屏展示，对应 `tauri.conf.json` 与 Playwright 视口 `1080×1920`）。界面容器（`.kiosk-screen`）固定为 `1080 × 1920` 比例，在非目标分辨率窗口下由 `.kiosk-viewport` 自动居中并等比缩放。

V6 采用「上方浅冰薄荷渐变主画布 + 底部三段式共享固定坞」结构，所有设备编号、实时连接态、库存摘要、二维码链接、订单队列与打印进度均来自真实宿主 IPC 数据，不使用写死的示例设备或静态假二维码。

## 只读边界与数据原则

- **严格只读**：页面不提供“开始打印”、支付、核销、维护或调整库存按钮；选款传图、付款下单与“确认到场”均在手机端 H5 完成。
- **单向初始化通知**：所有业务命令均为只读查询（`get_machine_info`、`get_setting_options`、`get_setting_option_config`、`get_stock_list`、`get_print_order`、`get_print_progress`、`get_order_list`），唯一通知命令为 `ui_inited`；先订阅宿主事件再初始化，并按事件及 15 秒周期同步状态。
- **绝不编造数据**：缺失打印进度显示 `--` 与“进度同步中”，不编造百分比；库存不可读时明确提示“库存暂不可读”，不伪造机型或数量；未知型号使用通用退化标识。
- **出货不等于取件**：宿主报告 `deliver_success` 仅表示机械臂已完成出货，界面提示“已出货 · 请下方取件”，不推断客户已实际取走手机壳。

## 上方主画布三视图（`.poster-hero`）

顶部导航栏包含点击回首页的 `POPOMO` Logo、子视图返回胶囊（`← 返回首页` / `← Back`）、中英文切换（`EN` / `中文`），以及仅在存在异常时插入流内的非遮挡告警条（`.station-warning-bar`，不覆盖主标题）。

### 1. 首页海报（`home`）

- 3 卡位 3D 轮播舞台（4.5 秒自动切换，手动点按/滑动后暂停 15 秒恢复），统一使用官方壳框 `shell-iphone-16-pro.png` 承载效果预览图。
- 左侧拍立得小卡联动展示 3 组「用户实拍原图 → AI 定制效果」官方对照样例：`official-star`、`official-cat`、`official-couples`。

### 2. 实时打印（`printing`）

- **诚实空闲态**：当宿主无活跃打印任务且无待取件任务时，展示 `.print-idle-card`（显示“设备空闲中”或当前排队单数，提供“浏览案例样式”与“查看订单队列”跳转），不渲染虚假进度。
- **实时 UV 喷印预览**：有活跃任务时，将真实订单的 `effect_image` 嵌入官方 `16-pro` 壳框（`.uv-real-case-shell`）；未完成区域由同步 UV 遮罩（`.uv-unprinted-veil`）按喷印百分比逐步揭开，并在 `printing` 阶段驱动打印前沿局部龙门光束往复扫描（`.uv-gantry`），配合右上角进度贴纸、左侧工艺/队列卡及底部 3 阶段进度条（`1. 抓取 → 2. 喷印 → 3. 出货`）同步更新。
- **全背隐私模糊开关**：底部“隐藏图案 / 显示图案”按钮切换 `.uv-privacy-overlay`（与摄像头视图 `.cam-privacy-overlay`），对壳背定制图进行整背磨砂遮挡保护，同时联动模糊订单列表缩略图。
- **物理摄像头切换**：仅当 `navigator.mediaDevices.enumerateDevices()` 检测到真实 `videoinput` 物理摄像头时显示“切换摄像头实时画面”按钮；无物理摄像头时自动隐藏，不展示假摄像头画面。
- **异常暂停态（`*_failed`）**：当 `print_status` 为 `grab_failed`、`print_failed` 或 `deliver_failed` 时，切换警示红/琥珀视觉（`.printing-failed`），暂停龙门动画并在壳面叠加暂停提示遮罩（`.uv-failed-overlay`），引导联系现场工作人员。
- 当宿主新进入活跃打印阶段且用户未手动锁定其他视图时，自动切入 `printing` 视图。

### 3. 实时订单队列（`orders`）

- **顶部固定重点区**：按优先级显示「已出货 · 请下方取件」（`.order-card-ready`）、「正在现场打印 / 打印暂停」（`.order-card-printing`，支持点击或键盘确认跳转至 `printing` 视图）以及「异常需协助」订单（`.order-card-attention`）。
- **排队与待确认区分**：中段双列网格严格区分已付款且已确认到场的打印队列（`waiting`，标记 `下一单` / `排队 #N`）与已下单但尚未在手机确认到场的订单（`confirmation`，标记 `待手机确认到场`）；当 `ordersAvailable === false` 时单独显示队列暂不可读提示，不误报为空队列。
- **真实溢出自动慢滚**：仅当队列内容实际超出有界视口（`scrollHeight > clientHeight + 8`）时显示“自动慢滚”提示胶囊与底部渐隐遮罩，并以 `34px/s` 自动向下滚动（触控或滚轮交互后暂停 12 秒，并遵循 `prefers-reduced-motion`）。
- **近期已出货条（`recentStrip`）**：底部展示最多 4 笔近期已出货/已完成单号，并提醒出货后下方取货口亮灯提示。

## 共享底部固定坞与全局浮层

- **奶油色信息带（`.ribbon-divider`）**：位于主画布与扫码坞之间，随当前视图与打印状态切换提示文案。
- **永久品牌青绿扫码坞（`.qr-dock`，`#30B7B9`）**：
  - 正常态左侧展示带纯白静区的 `296×296` 动态二维码，右侧展示扫码标题、品牌粉流程条与“免下载 App”标识。
  - 当后台锁定设备（`locked`）、关闭手机入口（`!showEntry`）、H5 入口地址无效（`invalid-url`）或终端连接异常（`host-missing` / `connection-failed`）时，隐藏二维码并展示对应的诚实占位图标与状态说明。
  - 离线（`offline`）、库存为空（`empty`）或硬件告警（`printer_offline` / `gripper_offline` / `shipping_full`）仅在顶部流内警告条（`.station-warning-bar`）及状态栏提示，不隐藏有效二维码。
- **品牌粉底栏（`.thin-footer`，`#E44592`）**：左侧为实时状态圆点与设备编号按钮（点击开关设备状态浮层），右侧为 `打印进度`、`订单队列 (N)` 与 `帮助` 按钮。
- **非阻塞设备状态浮层（`.status-popover`）**：定位在扫码坞上方（`bottom: 496px`），不遮挡二维码；展示打印机、机械臂、网络连接三项实时状态与异常摘要；订单接口计数与调试日志勾选框仅在显式设置 `VITE_DEVICE_DEBUG=1` 时展示。
- **结构化使用帮助弹窗（`.modal-mask`）**：包含 3 步扫码打印说明、实时设备编号与机内库存摘要（注明可买机型以手机端为准）、常见问题（FAQ）以及报障引导（含门店联系方式 `contact`）；打开时动态设置 `role="dialog"` 与 `aria-modal="true"`，支持 `Escape` 关闭并恢复触发焦点，且在弹窗内支持 `Tab` / `Shift+Tab` 键盘焦点循环。

## 本地预览与样式复用

- 本地预览：`npm run dev` 后打开 `http://127.0.0.1:4180/?preview=1&scenario=printing&lang=zh-CN`（可通过 `&view=home|printing|orders` 指定初始视图，或 `&dock=0` 隐藏左下角调试悬浮栏）。
- `scenario` 支持 11 种样例状态：`ready`、`queue`、`grabbing`、`printing`、`delivering`、`delivered`、`print_failed`、`offline`、`empty`、`locked`、`error`。此入口为样例数据，不代表真实设备状态。
- `src/style.css` 与组件逻辑共享于独立首页、供应商内嵌集成（`supplier-host`）、Vite mock（`npm run dev:mock`）及真机离线日志回放（`npm run build:log-replay`）。
