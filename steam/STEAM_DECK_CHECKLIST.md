# 杭城风云 VI：西湖霓虹 | Hangzhou Vice VI: West Lake Drift
# Steam Deck 绿标（Verified）技术验证清单 (Steam Deck Verification Checklist)

> **适用架构**：Electron 桌面封装（`electron/main.cjs`）+ Chromium WebGL2 / Three.js 渲染管线（`src/Game.ts`）+ `steamworks.js` 原生 SDK 桥接 + W3C Standard Gamepad 轮询驱动（`src/platform/steamBridge.ts`）。
>
> **目标评级**：**Steam Deck Verified（绿标 / 完全兼容）** —— 严格对照 Valve 官方四大验证维度（输入、显示、无缝体验、系统支持）逐项核验。

---

## 一、1280 × 800（16:10）掌机原生分辨率与显示适配

Steam Deck（LCD 与 OLED）的原生屏幕分辨率为 **`1280 × 800`（16:10，DPR = 1.0）**。Valve 绿标要求游戏默认即以 `1280 × 800` 全屏无黑边运行，且所有 UI 元素不裁切、不重叠。

### 代码现状与验证项
- [ ] **全屏启动检测（Gamescope 适配）**：
  - 当前 `electron/main.cjs` 默认创建 `1440 × 860` 窗口（`minWidth: 1024, minHeight: 640`，`autoHideMenuBar: true`，`backgroundColor: '#090d16'`）。
  - **验证要点**：在 SteamOS Gaming Mode 下，Gamescope 会强制将主窗口拉伸至 `1280 × 800`；建议实机确认启动瞬间无窗口标题栏闪烁、无灰白闪屏，且无顶部/底部 16:9 黑边（Letterboxing）。
  - **可选加固**：若桌面模式或某些 Gamescope 版本出现非全屏现象，可在 `electron/main.cjs` 中检测 `process.env.SteamDeck === '1' || process.env.SteamGamepadUI === '1'` 时直接传入 `fullscreen: true`。
- [ ] **WebGL2 画布自适应（16:10 Aspect Ratio）**：
  - 验证 `src/Game.ts` 在 `1280 × 800` 下正确更新 `camera.aspect = 1280 / 800`（`1.6`）与 `renderer.setSize(window.innerWidth, window.innerHeight)`，画面无横向拉伸变形。
  - 验证 `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))` 在 Steam Deck 原生 `1.0` DPR 下精确以 1:1 像素渲染（不浪费 GPU 填满率）。
- [ ] **HUD 安全区与防重叠检查（`1280 × 800` 实测）**：
  - 左下角雷达小地图（Minimap）与任务目标文字不重叠。
  - 右下角速度表（Vehicle Speedometer / On-Foot 状态）与氮气条、EMP 冷却提示间距充足。
  - 右上角通缉星级（1★–5★）、现金 `¥`、声望与当前杭州城区名完整显示。
  - 顶部居中事件横幅（地标发现、测速纪录、漂移连击、电台切换 `radio-toast`、Steam 成就弹窗）互不遮挡。
  - 暂停菜单（`M` / `Start`）五标签页（杭州全景地图、主线任务、车库改装、Steam 成就、系统设置）及全屏地图快速传送列表在 `800px` 高度内可正常滚动且按钮不溢出底边。

---

## 二、完整 Standard Gamepad 手柄键位映射与 Steam Input 验证

`src/platform/steamBridge.ts` 实现了完整的 W3C Standard Gamepad API 轮询（自动优先选取 `mapping === 'standard'` 设备，径向摇杆死区 `STICK_DEADZONE = 0.16`，线性扳机死区 `TRIGGER_DEADZONE = 0.05`，支持上升沿防连触及 `dual-rumble` 双马达震动）。

### 1. 内置代码键位映射表（对应 `src/platform/steamBridge.ts`）

| Steam Deck 实体按键 | W3C Standard 索引 | 步行功能 (On Foot) | 载具 / 快艇功能 (Vehicle / Boat) | 触发方式 / 备注 |
| :--- | :--- | :--- | :--- | :--- |
| **左摇杆 (Left Stick)** | `axes[0]`, `axes[1]` | 人物 360° 移动 | 载具 / 快艇左右转向 | 径向死区 `0.16` |
| **右摇杆 (Right Stick)** | `axes[2]`, `axes[3]` | 第三人称自由视角 | 第三人称自由环绕视角 | 径向死区 `0.16` |
| **RT（右扳机）** | `buttons[7]` | — | 线性油门加速 | 线性输入，死区 `0.05` |
| **LT（左扳机）** | `buttons[6]` | — | 线性刹车 / 倒车 | 线性输入，死区 `0.05` |
| **A（下键）** | `buttons[0]` | 跳跃 | 手刹漂移 (Handbrake Drift) | 持续按住 |
| **Y（上键）** | `buttons[3]` | 上车 / 抢车 / 登西湖快艇 | 下车 / 离艇 | 上升沿触发 (`F`) |
| **B（右键） / RB** | `buttons[1]` / `buttons[5]` | 释放 EMP 电磁脉冲 | 释放 EMP 电磁脉冲 | 上升沿触发 (`Q`) |
| **X（左键） / LB / L3** | `buttons[2]` / `buttons[4]` / `buttons[10]` | 冲刺跑 (Sprint) | 氮气加速 (Nitro Boost) | 持续按住 (`Shift`) |
| **十字键 上 (D-Pad Up)** | `buttons[12]` | 切换时间与天气 | 切换时间与天气（落日/霓虹/烟雨/晨曦） | 上升沿触发 (`T`) |
| **十字键 右 (D-Pad Right)** | `buttons[15]` | 切换杭州 FM 电台 | 切换 FM 91.8 / 95.0 / 102.2 / 静音 | 上升沿触发 (`R`) |
| **Menu / Start（三横线）** | `buttons[9]` | 打开/关闭暂停菜单与全景地图 | 打开/关闭暂停菜单与全景地图 | 上升沿触发 (`M` / `Esc`) |
| **双马达震动 (Haptics)** | `vibrationActuator` | EMP 释放反馈 | 碰撞、特技落地、漂移、EMP | `dual-rumble` 自动适配 |

### 2. 建议补充的 Steam Input 官方默认配置（零代码覆盖其余快捷键）

为了确保玩家**全程无需触碰键盘或虚拟软键盘**，建议在 Steamworks 后台 `Application -> Steam Input` 发布一份官方默认配置（`Gamepad with Joystick Trackpad` 模板），并将以下辅助功能绑定至空闲按键及背键：

| Steam Deck 按键 | 映射键盘 / 动作 | 对应游戏功能 |
| :--- | :--- | :--- |
| **View（双矩形键）** | 键盘 `P` | 一键开关摄影模式（Photo Mode） |
| **十字键 左 (D-Pad Left)** | 键盘 `G` | 驾驶出租车 / 小电驴时一键接单闪送 |
| **十字键 下 (D-Pad Down)** | 键盘 `B`（短按）/ `H`（长按） | 改装厂免费喷漆消星 / 鸣笛与警笛切换 |
| **右触控板 (Right Trackpad)** | `As Mouse` + 按下为鼠标左键 | 流畅点击全景地图地标传送、菜单标签页与车库改装按钮 |
| **L4 / R4 背键** | `C`（摄影切滤镜）/ `Enter`（摄影拍照） | 摄影模式一键换滤镜与导出 PNG 截图 |

### 3. 输入体验核验项
- [ ] **Steamworks 控制器声明**：在后台将控制器支持设为 **Full Controller Support（完全支持控制器）**，并上传上述官方 Steam Deck 配置。
- [ ] **全流程无键鼠通关测试**：仅使用 Steam Deck 实体按键 + 右触控板/触屏，完成“标题页开始游戏 → 序章断桥逃逸 → 暂停地图快速传送 → 车库换漆升级 → 退出游戏”全闭环。
- [ ] **动态手柄按键提示（Glyphs）检查**：确认连接手柄（`GamepadState.connected === true`）时，屏幕交互提示（上车、接单、改装、EMP）可清晰辨识手柄对应按键，避免误导玩家去按物理键盘 `F/G/B/Q`（Valve 绿标对此项抽查严格）。
- [ ] **无强制软键盘弹窗**：确认新建存档、主线游玩、车库改装全流程均不要求输入文本（无需唤出 SteamOS 屏幕键盘）。
- [ ] **震动正常无报错**：确认 `steamBridge.vibrate()` 在 Steam Deck 原生 Linux Chromium 与 Proton 模式下均可安全执行，不支持时静默降级不抛异常。

---

## 三、Electron + WebGL2 GPU 启动参数与 SteamOS（原生 Linux vs. Proton）验证

### 1. 当前主进程 GPU 标志（`electron/main.cjs`）
当前项目已在 `electron/main.cjs` 中配置以下 Chromium 参数以兼容 WebGL2 与 Steam Overlay：
```js
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('disable-direct-composition');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
```
并启用 `steamworks.electronEnableSteamOverlay()` 与 `webPreferences.backgroundThrottling = false`。

### 2. SteamOS 原生 Linux 构建（推荐首选，Depot `482` / `depot_build_linux.vdf`）验证清单
- [ ] **确认走 AMD 硬件加速（严禁回退至 SwiftShader 软渲染）**：
  - 在 Steam Deck 桌面模式打开终端或日志，验证 WebGL `UNMASKED_RENDERER_WEBGL` 返回 **`AMD Radeon Graphics (RADV VANGOGH)`**（或同类 AMD RADV 驱动），而非 `Google SwiftShader`。
  - 若遇到 Linux 上 Chromium GPU 沙盒因 Steam Linux Runtime 容器权限导致的渲染降级，实测是否需要追加启动参数 `--no-sandbox` 或 `--ozone-platform=x11`（Gamescope XWayland 下 X11 模式对 `steamworks.js` Steam Overlay 钩子最稳定）。
- [ ] **Steam Overlay（`STEAM` 键 / `Shift + Tab`）渲染验证**：
  - 在 Steam Deck Gaming Mode 中按实体 **`STEAM`** 键与 **`···`（快速访问）** 键，确认菜单流畅弹出、关闭后 WebGL2 画面不卡死、不黑屏、音频不中断。
- [ ] **Steam 成就弹窗验证**：
  - 首次按 `Y` 驾驶载具触发 `FIRST_WHEELS`（浙A上路），确认右下角弹出原生 SteamOS 成就解锁通知与提示音。
- [ ] **无残留僵尸进程（Clean Exit）**：
  - 通过游戏菜单或 SteamOS `STEAM -> 退出游戏` 关闭应用后，确认 `electron` 主进程与所有 Chromium GPU/Renderer 子进程在 3 秒内完全终止，不出现 Steam 卡在「正在停止…」状态。
- [ ] **休眠 / 唤醒恢复测试（Sleep / Resume）**：
  - 在游戏行驶途中按下 Steam Deck 电源键休眠 30 秒再唤醒，验证：
    1. WebGL2 上下文未丢失黑屏（建议确认 `webglcontextlost` 不导致死机）；
    2. Web Audio API（发动机声 + 杭州 FM 电台）自动恢复正常发声，无爆音或静音卡死；
    3. 手柄输入立即重新响应。

### 3. Windows 构建通过 Proton 运行（备用方案，Depot `481` / `depot_build_win.vdf`）验证清单
- [ ] 若仅发布 Windows Depot 或玩家手动勾选 Proton 兼容层（推荐测试 **Proton 9.0 / Proton Experimental**）：
  - 验证 `disable-direct-composition` 生效，无 DXGI 合成器透明/黑屏问题。
  - 验证 `steam_api64.dll` 与 `steamworks.js` 原生 `.node` 模块正常加载，游戏内 HUD 显示「Steamworks 已连接」。
  - 验证无中文字体缺失（Proton 前缀默认可能缺少微软雅黑，需测试界面汉字显示是否完整）。

---

## 四、Steam Cloud 云存档与跨平台 Auto-Cloud 路径验证

`electron/main.cjs` 与 `src/platform/steamBridge.ts` 采取**三层双保险持久化架构**：
1. **优先**：通过 Steamworks Cloud API 直接读写 `hangzhou_vice_save.json`（`steamClient.cloud.writeFile` / `readFile`）。
2. **本地文件回退**：`path.join(app.getPath('userData'), 'hangzhou_vice_save.json')`。
3. **前端镜像**：`localStorage` 键名 `hangzhou_vice_save_v1`。

### 1. 各平台实际存档路径对照表

| 运行环境 | Steam Auto-Cloud Root | 实际磁盘目录与文件名 |
| :--- | :--- | :--- |
| **Steam Cloud API（首选）** | API Remote Storage | `<SteamCloud>/hangzhou_vice_save.json`（自动跨 Windows & Linux/SteamOS 互通） |
| **Windows 10/11（本地回退）** | `WinAppDataRoaming` | `%APPDATA%\Hangzhou Vice VI\hangzhou_vice_save.json` |
| **Linux / SteamOS 原生（本地回退）** | `LinuxXdgConfigHome` | `~/.config/Hangzhou Vice VI/hangzhou_vice_save.json` |
| **SteamOS + Proton（如走 Win 包）** | `WinAppDataRoaming` (mapped) | `~/.local/share/Steam/steamapps/compatdata/<APPID>/pfx/drive_c/users/steamuser/AppData/Roaming/Hangzhou Vice VI/hangzhou_vice_save.json` |

### 2. 云存档核验项
- [ ] **Steamworks 后台配额已发布**：
  - `Byte Quota Per User` = `10485760`（10 MB）
  - `Number of Files Allowed Per User` = `10`
  - Auto-Cloud 同步规则已配置 `WinAppDataRoaming`（子目录 `Hangzhou Vice VI`，文件 `hangzhou_vice_save.json`）与 `LinuxXdgConfigHome`（子目录 `Hangzhou Vice VI`，文件 `hangzhou_vice_save.json`），并已在 `Publish` 页签发布。
- [ ] **PC ↔ Steam Deck 跨端无缝同步测试**：
  - 在 Windows PC 完成序章「断桥逃逸」、收集 1 个「龙井秘匣」并更换车漆后退出，确认 Steam 显示「云状态：最新」。
  - 在 Steam Deck 启动游戏，确认现金 `¥`、声望、已完成任务、龙井秘匣、车漆、升级等级、语言与天气偏好完整同步，无覆盖丢失。
- [ ] **离线 / 飞行模式畅玩测试**：
  - 开启 Steam Deck 飞行模式，启动游戏 → 推进主线 → 保存退出；重新联网后确认 Steam 自动上传本地最新存档且无错误冲突弹窗。
- [ ] **重置存档同步测试**：
  - 在设置中点击「重置存档」，验证 `steamBridge.resetSave()` 同时清空本地与云端记录，重启后不会复活旧存档。

---

## 五、7 英寸掌机屏幕文字可读性审计（Font Legibility Audit）

Valve Steam Deck 绿标硬性标准要求：在 `1280 × 800` 分辨率、7 英寸屏幕（约 215 PPI）上，**所有必要界面文字的渲染高度必须 ≥ 9px（英文），中文等 CJK 复杂笔画文字强烈建议 ≥ 12px**，且具备高对比度底色，确保正常持握距离下无需放大镜即可轻松阅读。

### 基于 `src/styles.css` 的逐项体检结果
- [ ] **重点排查偏小字号（当前代码存在 `10px` 与 `11px` 样式）**：
  - `10px` 位置：`src/styles.css` 第 `944` 行、第 `1165` 行、第 `1847` 行（多为速度单位 / 徽章辅助小标签）。
  - `11px` 位置：`src/styles.css` 第 `93`、`347`、`520`、`570`、`852`、`866`、`927`、`1007`、`1422`、`1475`、`1481`、`1522`、`1544`、`1627`、`1973`、`2003`、`2018` 行。
  - **实机验证与优化建议**：在 Steam Deck 实机上分别以**简体中文**和**英文**检查上述标签（尤其是任务子目标、车库属性条标签、成就解锁描述、控制提示条）；若中文小字略显发虚，可在 `@media (max-width: 1300px)` 下将所有 `10px–11px` 文本统一提升至 **`12px`**，主体正文保持 **`13px–16px`**。
- [ ] **SteamOS 简体中文字体回退（防方块乱码 `□□□`）**：
  - SteamOS（Arch Linux 基底）默认不含 Windows 的 `Microsoft YaHei` 或 macOS 的 `PingFang SC`。
  - **验证要点**：务必在原生 SteamOS 环境实测简体中文界面与 3D 车牌/招牌 Canvas 纹理（`VehicleFactory.ts` / `textures.ts`），确认系统存在 `Noto Sans CJK SC` / `WenQuanYi` 字体或将轻量中文字体子集打包进 `public/fonts/`，杜绝任何汉字变方块现象。
- [ ] **暗色毛玻璃底衬对比度**：
  - 验证在强光场景（`dawn` 钱塘晨曦 / `sunset` 西湖落日水面反光）下，HUD 霓虹文字、任务提示与按钮文本在半透明暗底上依然清晰锐利。

---

## 六、Steam Deck 性能、帧率与续航调优建议（Battery & FPS Tips）

Steam Deck 搭载 AMD Zen 2 + RDNA 2（8 CU）APU，最高 15W TDP。针对本作 WebGL2 + `PCFSoftShadowMap` + 粒子特效的渲染特性，建议在提审前于以下四大高负载场景实测帧时间（Frame Time）并给出推荐配置：

### 1. 四大高负载压力测试场景
- [ ] **钱江新城霓虹夜（`night`）**：大金球 + 大剧院 + 市民中心 + 周边摩天楼发光幕墙同屏，观察 GPU 占用率。
- [ ] **西湖烟雨夜航（`rain`）**：西湖动态水面 + 西湖音乐喷泉水柱 + 全屏雨丝粒子同屏，检查是否出现掉帧。
- [ ] **全城 5 星铁骑大追捕（输入秘籍 `FENGYUN`）**：多台铁骑巡逻车 + 警灯动态光源 + EMP 脉冲爆炸粒子 + 漂移烟雾同屏，测试最低 1% Low 帧率。
- [ ] **第五章钱塘江地下飙车**：高速（200+ km/h）穿越双跨大桥与大莲花，测试快速移动时的帧率稳定性与视野流式渲染有无卡顿。

### 2. 推荐续航与帧率挡位（可作为官方指南提供给玩家）

| 推荐模式 | SteamOS 刷新率 / 帧率上限 | 推荐 TDP 功耗上限 | 预估续航（LCD 40Wh） | 预估续航（OLED 50Wh） | 适用场景 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **丝滑电竞档（推荐）** | **60Hz / 60 FPS**（OLED 可试 90Hz） | 不限制或 `11W–12W` | 约 2.5 – 3.0 小时 | 约 3.5 – 4.5 小时 | 插电游玩、冲刺测速纪录与第五章飙车赛 |
| **黄金平衡档（最省电流畅）** | **40Hz / 40 FPS**（LCD）<br>**90Hz / 45 FPS**（OLED） | `7W – 8W` | 约 3.5 – 4.5 小时 | 约 5.5 – 6.5 小时 | 户外便携通勤、主线剧情、西湖漫游与摄影打卡 |
| **极致省电漫游档** | **30Hz / 30 FPS** | `5W – 6W` | 约 4.5 – 5.5 小时 | 约 7.0+ 小时 | 收集 12 龙井秘匣、听杭州 FM 电台自由兜风 |

### 3. 开发者性能保底自检
- [ ] 确认开启 Steam Deck 性能叠加层 Level 2 时，在 **1280 × 800 原生分辨率** 下默认开箱即可稳定 **45–60 FPS**（Valve 绿标最低底线为稳定 30+ FPS，但赛车动作类强烈建议默认稳 40–60 FPS）。
- [ ] 确认 `electron/main.cjs` 已设置 `backgroundThrottling: false`，防止 Chromium 误判窗口失焦而锁死 1 FPS。
- [ ] 确认暂停菜单打开时不会空跑过重的粒子或物理计算，帮助掌机在挂机查看地图时自动降低功耗与风扇噪音。

---

## 七、提交 Valve 绿标复核前最终签收表（Final Sign-Off）

- [ ] `electron/main.cjs`、`steam/app_build.vdf`、`steam/depot_build_win.vdf`、`steam/depot_build_linux.vdf` 已全部替换测试 ID `480/481/482` 为正式 AppID/DepotID。
- [ ] 打包目录中**不含** `steam_appid.txt` 与本地测试存档 `hangzhou_vice_save.json`。
- [ ] 已在 Steam Deck 实机（通过 Steam 客户端从 `beta` 分支下载安装，非本地侧载）完整通过上述第 1–6 项检查。
- [ ] 已在 Steamworks 后台完成 Steam Input 官方手柄配置发布与 Steam Cloud 跨端路径发布。
- [ ] 游戏启动直达主标题，**无任何第三方登录器、无额外鼠标确认框、无首次进入软键盘弹窗**，满足 Steam Deck Verified 绿标全部条款！
