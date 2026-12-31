# 杭城风云 VI：西湖霓虹 | Hangzhou Vice VI: West Lake Drift

> **中国 · 浙江杭州开放世界 3D 飞车动作沙盒游戏（Web 网页版 + Steam 桌面/Steam Deck 打包就绪）**

![Hangzhou Vice VI Key Art](./steam/assets/header_capsule.jpg)

## 游戏特色 Highlights

- **全景 3D 杭州六大城区**：
  - **西湖风景区**：断桥残雪、苏堤垂柳、三潭印月石塔、雷峰夕照塔、西湖音乐喷泉、湖滨游船码头
  - **湖滨银泰 & 延安路商圈**：霓虹地标、步行商业街、繁华车流
  - **河坊街 & 南宋御街**：粉墙黛瓦、飞檐翘角、悬空红灯笼、古街牌坊与夜市改装厂
  - **钱江新城 CBD**：杭州大金球（洲际酒店）、杭州大剧院新月穹顶、市民中心双塔、霓虹摩天楼群
  - **钱塘江 & 奥体中心**：双跨钱塘江大桥、江滨极速大道、奥体中心「大莲花」体育场
  - **滨江高新科技城**：云谷科技园区、江南大道宽幅漂移弯道
- **陆水双栖 6 款杭州特色载具**：
  - `蔚驰 GT-X 纯电超跑`（浙A绿牌）、`浙A经典出租车`、`西湖爆改小电驴`、`杭城铁骑巡逻车`、`钱塘旗舰 SUV`、`西湖夜航电动快艇`（可直接在西湖水域开艇巡航！）
- **完整 GTA 核心循环**：
  - 步行探索 + 随时按 `F` 抢车/登艇 + 电磁脉冲技能 `Q`
  - 1★–5★ 杭城通缉度与铁骑追捕（含改装喷漆厂免费消星修理）
  - **6 章完整杭州主线剧情**（断桥逃逸、龙井闪送、大金球潜行骇入、西湖夜航快艇赛、钱塘江地下飙车、终章雷峰塔登顶）
  - **丰富开放世界支线**：出租车/小电驴随时接单 (`G`)、6 座霓虹飞车特技跳台、12 处地标「龙井秘匣」收集、10 处杭州人文地标发现图鉴、漂移连击奖金、GTA 经典键盘秘籍
- **动态天光与江南天气 (`T`)**：西湖落日 / 钱江霓虹夜 / 江南烟雨 / 钱塘晨曦
- **100% 程序化 Web Audio 音效 + 4 套杭州 FM 电台 (`R`)**：`FM 91.8 钱塘霓虹`、`FM 95.0 西湖古韵`、`FM 102.2 滨江电音`、`静音`
- **摄影模式 (`P`)**：自由环绕镜头、4 种电影滤镜、一键导出 PNG 截图
- **Steam 上架就绪**：
  - 内置 Electron 桌面封装 + `steamworks.js` 桥接（Steam Overlay、Steam Cloud 云存档、10 项 Steam 成就、Steam Rich Presence 实时状态）
  - 原生 Xbox / PlayStation DualSense / **Steam Deck** 手柄支持与震动反馈
  - 完整 `steam/` SteamPipe VDF 脚本、成就 Schema JSON、三套 Steam 商店视觉素材与中文上架指南

## 操作说明 Controls

| 按键 | 功能 |
| :--- | :--- |
| `W A S D` / 方向键 | 步行移动 / 载具加速、刹车、转向 |
| 鼠标拖动 | 自由旋转第三人称视角 |
| `Shift` | 步行冲刺 / 载具氮气加速 (Nitro) |
| `Space` | 步行跳跃 / 载具手刹漂移 (Drift) |
| `F` / `E` | 上下车 / 登西湖快艇 / 抢车 |
| `Q` | 释放 EMP 电磁脉冲（瘫痪附近铁骑巡逻车） |
| `G` | 驾驶出租车或小电驴时随时开启闪送接单 |
| `B` | 驶入改装喷漆厂后免费修复、换漆并消除通缉 |
| `R` | 切换杭州 FM 车载电台 |
| `T` | 切换时间与天气（落日 / 霓虹夜 / 烟雨 / 晨曦） |
| `H` | 鸣笛 / 切换警笛 |
| `P` | 摄影模式（`C` 换滤镜 / `Enter` 拍照下载） |
| `M` / `Esc` | 暂停菜单（全景快速传送地图 / 任务 / 车库 / Steam成就 / 设置） |

**经典 GTA 彩蛋秘籍（游戏中直接键盘输入字母）：**
`JINQIU` (+¥50,000) · `XIHU` (消除通缉) · `WEICHI` (召唤超跑) · `FENGYUN` (5星风暴) · `LAOWEI` (满血满车况) · `NITRO` (满氮气)

## 快速启动与 Steam 打包

```bash
# 安装依赖
npm install

# 网页版开发启动
npm run dev

# 网页版生产构建
npm run build

# 世界数据完整性校验
node scripts/verify-world.ts

# 打包 Steam Windows / Linux (SteamOS) 桌面版
npm run steam:build:win
npm run steam:build:linux
```

详细 Steam 上架流程（Steam Direct AppID、SteamPipe `steamcmd` 上传、成就与云存档配置、Steam Deck 绿标检查清单）见 [`steam/STEAM_RELEASE_GUIDE.md`](./steam/STEAM_RELEASE_GUIDE.md)。
