# 杭城风云 VI：西湖霓虹（Hangzhou Vice VI）— Steam 上架发布指南

> 本指南提供从零注册 Steamworks、打包 Windows / SteamOS (Steam Deck) 桌面端、配置 Steam Cloud 与 10 项成就、准备商店页美术资产，到使用 `steamcmd` 上传 SteamPipe 构建并通过 Steam Deck 绿标验证的完整实操流程。

---

## 一、Steam Direct 注册与获取正式 AppID（替换 `480`）

当前项目默认使用 Valve 官方测试 ID `480`（Spacewar）以便本地调试 Steamworks API，**正式发布前必须替换为您的专属 AppID**。

1. **注册 Steamworks 合作伙伴账号**
   - 前往 [Steamworks Partner](https://partner.steamgames.com/) 完成公司/个人主体认证、银行税务信息审核（W-8BEN / W-9）。
   - 支付 **\$100 USD** 的 Steam Direct 产品提交费（游戏净收入达 \$1,000 后 Valve 全额退还），获取正式 **AppID**（例如 `2888880`）。
2. **创建 Depot（内容仓库）**
   - 进入 Steamworks 后台：`SteamPipe -> Depots`：
     - **Windows x64 Depot**（如 `2888881`）：OS 选择 `Windows`，架构选择 `64-bit`。
     - **Linux / SteamOS Depot**（如 `2888882`）：OS 选择 `Linux + SteamOS`，架构选择 `64-bit`。
3. **全局替换测试 AppID（`480`）与 DepotID（`481` / `482`）**
   - `electron/main.cjs`：将 `const STEAM_APP_ID = Number(process.env.STEAM_APP_ID || 480);` 中的 `480` 替换为正式 AppID。
   - `steam/app_build.vdf`：替换 `"appid"` 以及 `"depots"` 下的 Windows / Linux DepotID。
   - `steam/depot_build_win.vdf`：替换 `"DepotID"` 为正式 Windows DepotID。
   - `steam/achievements_schema.json`：更新 `"appId"` 便于归档留存。
4. **本地联调技巧**
   - 本地运行 `npm run desktop:dev` 时，需保持本机 Steam 客户端处于登录状态；可在项目根目录临时放置仅包含一行正式 AppID 的 `steam_appid.txt` 进行测试。
   - **切勿将 `steam_appid.txt` 打包上传至 Steam**（`steam/depot_build_win.vdf` 已通过 `"FileExclusion" "steam_appid.txt"` 自动过滤）。

---

## 二、安装 Electron + `steamworks.js` 并打包 Windows & SteamOS / Steam Deck

项目已内置完整的 Electron 主进程（`electron/main.cjs`）、预加载桥接（`electron/preload.cjs`）、前端 Steamworks 桥接（`src/platform/steamBridge.ts`）以及打包配置（`electron-builder.json`）。

### 1. 安装桌面端打包与 Steamworks SDK 依赖

```bash
# 安装 Electron 与 electron-builder（开发依赖）
npm install --save-dev electron electron-builder

# 安装 steamworks.js（原生 Rust/N-API Steamworks SDK 绑定）
npm install steamworks.js
```

> **说明**：`electron/main.cjs` 已自动开启 Steam Overlay 兼容所需 Chromium WebGL2 参数（`in-process-gpu`、`disable-direct-composition`、`enable-webgl`、`ignore-gpu-blocklist`），并启用 `steamworks.electronEnableSteamOverlay()`，确保玩家在游戏中按 `Shift + Tab` 正常唤出 Steam 社区覆盖层。

### 2. 本地桌面端调试

```bash
# 先构建前端生产包
npm run build

# 启动 Electron 桌面客户端验证 Steam 连接、云存档与手柄
npm run desktop:dev
```

### 3. 打包各平台发行版

```bash
# Windows x64（输出 release/win-unpacked/ 及 NSIS 安装包）
npm run steam:build:win

# Linux / SteamOS / Steam Deck x64（输出 release/linux-unpacked/ 与 AppImage）
npm run steam:build:linux

# macOS（可选，输出 .dmg）
npm run steam:build:mac
```

> **SteamPipe 打包建议**：Steam 平台分发无需嵌套安装程序（`.exe` Setup），直接上传 `electron-builder` 生成的免安装解包目录 `release/win-unpacked/`（以及 Linux 下的 `release/linux-unpacked/` 或 `AppImage`），即可让 Steam 客户端直接安装与差分更新。

---

## 三、配置 Steam Cloud 与 10 项 Steam 成就

### 1. Steam Cloud 云存档配置

`electron/main.cjs` 优先通过 `steamClient.cloud.writeFile('hangzhou_vice_save.json', jsonText)` 直接写入 **Steam Cloud API**；若处于离线或独立桌面模式，则回退到本地用户目录 `hangzhou_vice_save.json`。

在 Steamworks 后台 `Application -> Steam Cloud` 建议同时完成以下配置：

- **启用 Steam Cloud**：勾选 `Enable Steam Cloud support for application`。
- **配额设置**：
  - Byte Quota Per User：`10485760`（10 MB，存档 JSON 仅数 KB，绰绰有余）
  - Number of Files Allowed Per User：`10`
- **Auto-Cloud 同步路径（双保险，兼容本地回退存档跨设备同步）**：
  - **Root**：`WinAppDataRoaming` → 子目录：`Hangzhou Vice VI` → 匹配模式：`hangzhou_vice_save.json` → 平台：`Windows`
  - **Root**：`LinuxXdgConfigHome` → 子目录：`Hangzhou Vice VI` → 匹配模式：`hangzhou_vice_save.json` → 平台：`Linux`
- **发布设置**：在 `Publish` 页签点击 `Publish` 使云配置生效。

### 2. Steam 成就配置（直接对照 `steam/achievements_schema.json`）

在 Steamworks 后台进入 `Stats & Achievements -> Achievements`，逐一新增以下 **10 项成就**（`API Name` 必须与 `src/types.ts` 及 `steam/achievements_schema.json` 完全一致，区分大小写；`Set By` 保持默认的 `Client`）：

| # | API Name | 中文标题 (`schinese`) | 英文标题 (`english`) | 解锁条件 |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `FIRST_WHEELS` | 浙A上路 | Zhejiang-A Wheels | 首次在杭州街头驾驶载具 |
| 2 | `WEST_LAKE_DRIFT` | 西湖漂移王 | West Lake Drift King | 累计漂移距离达到 300 米 |
| 3 | `LAKE_CAPTAIN` | 三潭船长 | West Lake Captain | 驾驶西湖快艇畅游西湖水域 |
| 4 | `STUNT_ACE` | 飞跃钱塘 | Qiantang Stunt Ace | 完成任意一次飞车特技跳台 |
| 5 | `ESCAPE_ARTIST` | 逃出生天 | Neon Ghost | 在通缉状态下成功甩掉铁骑或通过改装厂消星 |
| 6 | `GOLDEN_GLOBE_HEIST` | 大金球潜行者 | Golden Globe Phantom | 完成第三章「大金球之夜」行动 |
| 7 | `STREET_KING` | 高架车神 | Viaduct Street King | 赢得第五章钱塘江地下飙车赛 |
| 8 | `JADE_HUNTER` | 龙井寻宝人 | Longjing Collector | 收集至少 4 个杭州地标「龙井秘匣」 |
| 9 | `TAXI_HUSTLER` | 浙A金牌司机 | Hangzhou Fare Legend | 完成一次出租车或小电驴闪送订单 |
| 10 | `KING_OF_HANGZHOU` | 杭城风云主宰 | King of Hangzhou | 通关全部 6 章主线剧情 |

- 每个成就需上传 **解锁彩色图标** 与 **未解锁灰阶图标**（均为 `256×256 px` JPG/PNG，系统会自动缩放为 `64×64 px`）。
- 保存后务必在 `Publish` 页签发布成就变更，客户端才可正常触发弹窗。

---

## 四、Steam 商店页与库资产清单

项目已预生成主视觉封面图：**`steam/assets/header_capsule.jpg`**（可直接作为商店页 Header Capsule 源文件使用，并衍生裁切其余胶囊图）。

### 必填商店页与 Steam 库美术尺寸清单

| 资产名称 | 用途 | 推荐分辨率 (px) | 格式 / 要求 | 当前状态 |
| :--- | :--- | :--- | :--- | :--- |
| **Header Capsule** | 商店页顶部主图、搜索结果 | `920 × 430` | JPG / PNG，含清晰游戏 Logo | ✅ 已生成 `steam/assets/header_capsule.jpg` |
| **Small Capsule** | 商店列表、推荐栏缩略图 | `462 × 174` | JPG / PNG，Logo 居中醒目 | 待基于主视觉裁切 |
| **Main Capsule** | 首页精选轮播图 | `1232 × 706` | JPG / PNG，避免边缘文字 | 待基于主视觉裁切 |
| **Vertical Capsule** | 特卖页、发现队列竖版封面 | `748 × 896` | JPG / PNG | 待基于主视觉裁切 |
| **Page Background** | 商店详情页氛围背景 | `1438 × 810` | JPG（暗色调霓虹西湖夜景） | 待导出 |
| **Library Capsule** | Steam 游戏库竖版封面 | `600 × 900` | JPG / PNG | 待导出 |
| **Library Header** | Steam 游戏库近期动态横幅 | `920 × 430` | JPG / PNG（可复用 Header） | ✅ 可复用主视觉 |
| **Library Hero** | 游戏库详情顶部超宽背景 | `3840 × 1240` | JPG / PNG（**不含文字 Logo**） | 待导出 |
| **Library Logo** | 叠加于 Library Hero 的透明标题 | `1280 × 720` | **透明底 PNG** | 待导出 |
| **Client / App Icon** | 客户端与桌面图标 | `184×184` & `32×32` | JPG + `.ico` / `.png` | 待导出 |
| **游戏实机截图** | 商店页画廊（至少 5 张） | `1920 × 1080` | 16:9 JPG/PNG（展示西湖/钱江新城/漂移/飞跃） | 待实机截取 |
| **宣传片 Trailer** | 商店页首屏视频（强烈推荐） | `1920 × 1080` 60fps | MP4 / H.264，30–90 秒 | 待录制 |

> **Valve 审核红线提醒**：所有胶囊图中**严禁**出现促销价格、折扣标签、评分徽章或非官方引语；文字内容仅保留游戏标题与副标题。

---

## 五、使用 `steamcmd` 通过 `app_build.vdf` 上传构建并提交审核

### 1. 准备 Steamworks 构建账号与 SteamCMD

1. 在 Steamworks 后台 `Users & Permissions` 中创建一个专用的 **Builder 账号**（仅授予 `Edit App Metadata` 与 `Publish App Changes to Steam` 权限，安全合规）。
2. 从 Valve 官方下载并解压 **Steamworks SDK**（内含 `tools/ContentBuilder/builder/steamcmd.exe` 或 Linux 版 `steamcmd.sh`）。

### 2. （可选）补充 Linux / SteamOS Depot 配置

若需同步发布原生 SteamOS / Linux 构建，先运行 `npm run steam:build:linux`，再创建 `steam/depot_build_linux.vdf` 并取消 `steam/app_build.vdf` 中 `"482"` 一行的注释：

```vdf
"DepotBuildConfig"
{
	"DepotID" "482"
	"FileMapping"
	{
		"LocalPath" "release/linux-unpacked/*"
		"DepotPath" "."
		"recursive" "1"
	}
	"FileExclusion" "*.log"
	"FileExclusion" "steam_appid.txt"
}
```

### 3. 执行 SteamPipe 上传命令

先干跑校验（可选：临时将 `steam/app_build.vdf` 中 `"preview"` 设为 `"1"`），确认无误后设回 `"0"` 执行正式上传：

```bash
# Windows (PowerShell / CMD)
steamcmd.exe +login <YOUR_BUILDER_ACCOUNT> +run_app_build "C:\path\to\hangzhou-vice\steam\app_build.vdf" +quit

# Linux / macOS
./steamcmd.sh +login <YOUR_BUILDER_ACCOUNT> +run_app_build "/home/antigravity/hangzhou-vice/steam/app_build.vdf" +quit
```

### 4. 配置启动项与发布审核

1. **设置启动项（Launch Options）**：进入 `Installation -> General Installation`：
   - Windows x64：Executable 填 `Hangzhou Vice VI.exe`，OS 选 `Windows (64-bit)`。
   - Linux / SteamOS：Executable 填 `hangzhou-vice`（对应 `linux-unpacked` 主可执行文件），OS 选 `Linux + SteamOS`。
2. **绑定分支**：进入 `SteamPipe -> Builds`，将刚上传的 Build ID 设为 `default`（或先在 `beta` 分支用 Steam 客户端下载实测），随后在 `Publish` 页签发布配置。
3. **提交 Valve 审核**：
   - 先完成 **Store Presence（商店页审核）** 并将游戏设为「即将推出 / Coming Soon」（需保持至少 14 天展示期以积累愿望单）。
   - 再提交 **Build Review（构建审核）**（通常 3–5 个工作日），审核通过后即可点击 Release 正式发售！

---

## 六、Steam Deck 绿标（Verified）验证要点

本项目架构已从底层面向 **Steam Deck Verified（绿标）** 设计，确保掌机玩家开箱即享主机级体验：

1. **内置原生手柄驱动（开箱即用，支持 Steam Input / Xbox / DualSense / Steam Deck）**
   - `src/platform/steamBridge.ts` 实现了完整的 W3C Standard Gamepad 轮询驱动，带 `0.16` 径向摇杆死区防漂移、线性油门/刹车扳机、按键上升沿防连触及双马达触觉震动反馈（`vibrate()`）：
     - **左摇杆**：人物移动 / 载具转向
     - **右摇杆**：360° 自由视角控制
     - **RT / LT 扳机**：线性加速 / 刹车倒车
     - **LB / X / L3**：冲刺 / 氮气加速（Nitro）
     - **A（下键）**：跳跃 / 手刹漂移
     - **Y（上键）**：上车 / 下车 / 登艇
     - **B（右键） / RB**：释放 EMP 电磁脉冲
     - **方向键右**：切换杭州电台（FM 91.8 / 95.0 / 102.2）
     - **方向键上**：切换时间与天气（西湖落日 / 钱江霓虹 / 江南烟雨 / 钱塘晨曦）
     - **Menu / Start**：打开暂停菜单与杭城全景地图
   - 在 Steamworks 后台 `Application -> Steam Input` 中将控制器支持设为 **Full Controller Support（完全支持控制器）**。
2. **`1280 × 800`（16:10）掌机分辨率原生适配**
   - `electron/main.cjs` 最小窗口支持至 `1024 × 640`，Three.js 渲染器与霓虹 HUD 自适应 `1280 × 800` 全屏无黑边，中英文字号清晰可读，无需额外放大镜。
3. **无第三方启动器，直入游戏**
   - 启动后直接进入《杭城风云 VI》主标题画面，全程无需鼠标点击任何外部 Launcher 或二次登录账号，完全符合 Valve 绿标规范。
4. **跨端云存档与离线畅玩**
   - 通过 Steam Cloud（`hangzhou_vice_save.json`）在 PC 与 Steam Deck 之间无缝同步金钱、声望、主线进度、龙井秘匣与成就。
   - 断网/飞行模式下仍可正常游玩与本地存档，联网后由 Steam 客户端自动同步。
5. **Steam Deck 实机提审前自检清单**
   - [ ] SteamOS 下确认默认以全屏启动且帧率稳定（建议在 Steam Deck 验证 40Hz / 60Hz 流畅度）。
   - [ ] 验证所有界面（主菜单、暂停地图、任务列表、车库改装、设置页）均可通过手柄或触屏完成操作。
   - [ ] 确认退出游戏后进程完全终止，无残留 Chromium 子进程。
   - [ ] 确认游戏内首次进入无需弹出系统软键盘即可开始游玩。
