# LINE 活动报名 Bot

一个面向 LINE LIFF 的活动报名前端，后端使用 Google Apps Script + Google Sheets。项目支持真实 GAS API 与浏览器本地 Demo 两种运行模式，并提供中文、日文、英文界面。

## 功能概览

- 活动列表、报名、取消、确认参加、候补与递补
- 管理员创建、编辑、预留名额、手动中止与删除活动
- 最低成团人数、人数判定时间、定员和取消/变更截止
- 到点人数不足时进入紧急补位状态；人数不足不会自动中止
- 只有管理员手动中止才进入 `ABORTED`
- 18:30 取消/变更截止与人数判定时间相互独立
- 中文、日文、英文三语界面与文案
- 类别标签隔离活动与个人状态；类的最小人数和黑名单开关由 GAS 共享
- 用户页状态汇总仅统计未结束、未中止活动中的已确认和候补报名；预留与待确认不计入
- 用户页状态汇总可展开查看各场次报名状态；活动卡片以印章区分本人报名状态
- 顶部篮球按钮在用户页和管理员页之间切换；管理员验证规则不变
- 浏览器本地 Demo，可跳转时间、切换用户并重置数据
- Functional Neo-Brutalism 视觉：粗黑描边、硬投影、等宽数字、有限红/橙/绿/琥珀色板

## 目录结构

```text
.
├── index.html          # 用户报名页
├── admin.html          # 管理员后台
├── settings.html       # GAS Web App URL 设置页
├── Code.gs             # Apps Script 后端与 Sheets 数据层
├── assets/
│   ├── app.js          # 页面初始化、LIFF 与 API 运输选择
│   ├── api.js          # GAS 请求与状态加载
│   ├── activity.js     # 活动判定时间、阶段与紧急状态
│   ├── auth.js         # LIFF 登录与管理员验证
│   ├── config.js       # API、LIFF、localStorage 与状态配置
│   ├── demo.js         # 本地 Demo 数据与模拟 API
│   ├── format.js       # 日期、标题与显示格式
│   ├── i18n.js         # 中文/日文/英文文案
│   ├── notes.js        # 活动备注缓存
│   ├── roster.js       # 用户与管理员共用的参加者名单
│   ├── style.css       # 全局视觉与响应式样式
│   ├── sync.js         # Demo 状态同步缓存
│   ├── transitions.js  # 紧急解除与延迟回位状态
│   └── ui.js           # 头部、状态徽章、人数与通用 UI
├── tests/              # 状态、候补、名单与过渡回归测试
└── README.md
```

## 运行模式

### 真实 GAS 模式

前端通过 `localStorage` 保存 Apps Script Web App URL，调用 `Code.gs` 提供的 JSON API。

### 本地 Demo 模式

管理员后台可开启 Demo。Demo 数据保存在浏览器 `localStorage`，不写入 Google Sheets；支持：

- 指定 Demo 时间并触发人数判定
- 创建、编辑、报名、取消、确认、预留和手动中止
- 切换或生成 Demo 用户
- 重置 Demo 数据

Demo 开启后，前端会使用 `assets/demo.js` 的本地模拟 API。

## 快速开始

### 1. 部署 Apps Script 后端

1. 创建 Google Sheets，并记录 Spreadsheet ID。
2. 打开该表的“扩展程序 → Apps Script”，把 `Code.gs` 内容复制到脚本编辑器。
3. 在 Apps Script 的“项目设置 → 脚本属性”中添加：

| 属性 | 必填 |说明 |
|---|---:|---|
| `SHEET_ID` | 是 | Google Sheets 的 Spreadsheet ID |
| `LINE_TOKEN` | 否 | LINE Messaging API Channel Access Token |
| `ADMIN_IDS` | 否 | 可使用 LINE 管理功能的用户 ID，逗号分隔 |
| `CLASS_ADMIN_PASSWORD` | 类别管理必填 | 服务端验证类别写入的独立强密码 |

4. 在 Apps Script 项目中启用高级 Google Sheets 服务，并在关联的 Google Cloud 项目中启用 Google Sheets API。类别变更及其黑名单重排使用 Sheets API 单次批量写入和脚本锁。

5. 在 Apps Script 中执行一次 `initSheets('RESET_ALL_SHEETS')` 初始化工作表。

> `initSheets` 仅在目标工作表没有现有数据时执行。它会创建 `Activities`、`Registrations`、`Blacklist`、`Seq`、`Classes` 和 `ClassAudit` 表。已有部署不要重新初始化；首次使用时会添加活动的 `classId` 列，并在首次写入类别时创建类别和审计表。

6. 部署为“网页应用”：
   - 执行身份：本人
   - 访问权限：任何人
   - 复制执行地址，格式类似 `https://script.google.com/macros/s/XXXX/exec`

### 2. 发布静态前端

可使用 GitHub Pages、Cloudflare Pages、静态服务器或本地 HTTP 服务。不要直接用 `file://` 打开，因为浏览器模块和 LIFF 登录需要 HTTP(S) 环境。

前端入口：

- `index.html`：用户报名页
- `admin.html`：管理员后台
- `settings.html`：设置 GAS URL

在管理员后台或 `settings.html` 中保存 Web App URL。URL 会写入 `localStorage` 的 `signup_bot_api_url`。

### 3. 配置 LIFF

`assets/config.js` 中包含：

```js
LIFF_ID: '2013327202-nWirKp67'
```

部署到自己的 LINE LIFF 时，请替换为自己的 LIFF ID。

### 4. 管理员密码

管理员后台的前端密码由 `assets/config.js` 的 `ADMIN_PASSWORD` 控制，默认是 `admin`。

> 生产环境必须修改该值，并将管理员权限设计为服务端校验。当前前端密码仅用于页面交互保护，不是安全认证。

类别的创建、修改和删除另由 GAS 服务端校验脚本属性 `CLASS_ADMIN_PASSWORD`。请在 Apps Script 的“项目设置 → 脚本属性”中设置独立的强密码；管理弹窗每次写入时输入该密码，不保存在前端代码或浏览器存储中。真实模式要求 HTTPS。现有其他管理接口的鉴权方式不因这一功能而改变。

## 类别与旧活动

- 初始没有类别，管理员可在顶部的 `+` 按钮创建；管理设置入口仍可用于配置 API 和 Demo。
- 类别名最多 30 字，去除首尾空白后严格区分大小写和全半角；活动创建后不能更换所属类别。
- 存量活动不会自动分配类别，也不会出现在新标签下。请在部署新版前使用旧版管理页手动删除不需要的旧活动。
- 类别存在未结束活动时不能删除；历史活动不会因删除类别而删除。
- 最小人数关闭时不进行成团判定。黑名单关闭时不因该类的晚取消新增黑名单，也不执行黑名单重排；开启后仅在有非黑名单候补时替换黑名单正选，并记录审计，不发送 LINE 通知。
- Demo 数据和状态缓存与真实 GAS 模式隔离。

## LINE 聊天命令

- `一覧`（别名 `列表`）：显示活动列表及类名。
- `確定 イベントID`（别名 `确认 活动ID`）：确认待确认的报名。
- `確認`（别名 `我的`）：显示本人的有效报名、类名及候补顺位。

回复语言为日文；无归属的旧活动显示为 `未分類`，找不到所属类时显示 `クラス不明`。其他写操作和管理操作已停用聊天入口，请使用报名 Bot 或管理页面；未识别文本返回日语帮助。

## 人数判定状态机

动态变量：

- `{min}`：管理员配置的最低成团人数，默认 10
- `{max}`：活动定员
- `{current}`：当前有效人数
- `{gap} = max(0, min - current)`
- `{time}`：活动人数判定时间，默认 15:30

| 条件 | 状态 | 行为 |
|---|---|---|
| `now < cutoffTime` | `OPEN / 报名中 / 受付中` | 即使人数不足，也不置顶、不显示紧急状态 |
| `now >= cutoffTime && current < min` | `EMERGENCY / 追加募集中 / Recruiting` | 卡片置顶、加图钉、左侧红线，继续允许补位 |
| `now >= cutoffTime && current >= min` | 普通达标状态 | 不置顶；未截止时可继续报名 |
| 补足到 `current >= min` | 解除紧急 | 原位降级普通卡并显示轻提示；下一次刷新按原排序回位 |
| 补足到 `current >= max` | 满员 | 解除紧急；未截止时可加入候补队列 |
| 再次跌破 `current < min` | 重新进入紧急 | 立即置顶加图钉，不执行回落动画 |
| 管理员手动中止 | `ABORTED / 已中止` | 取消置顶、转灰态/历史区、禁用报名、确认与递补 |

“首次未达标”和“达标后回落”共用同一紧急分支。系统不会因人数不足自动中止；只有管理员手动中止才进入 `ABORTED`。

18:30 是报名、确认及用户取消/变更的截止时间，不是自动中止时间；活动提前开始不会把报名截止提前。
截止前满员报名进入候补，不占正选名额；正选取消后按候补顺位递补。截止后用户页禁用报名与取消操作。
管理员预留计入正选人数；同一活动中的有效报名不能重复加入，其他活动的预留不构成冲突。

## 紧急卡片结构

紧急卡沿用 Functional Neo-Brutalism 视觉：

- 卡片置顶，顶部中心加入图钉
- 图钉与卡片上边框之间预留 12–16px
- 左侧红/橙警戒条仅作用于本卡容器
- 左上显示 `#编号 EMERGENCY`
- 右上显示 `■ 追加募集中 / 补位中 / RECRUITING`
- 状态方块与普通绿色状态方块使用相同闪烁节奏
- 进度与风险合并为一个粗黑框容器，中间使用水平虚线分隔
- 0 人时参与者列表仍显示空态
- 解除紧急时原位降级；普通重绘保留位置，下一次成功刷新使用 380ms Y 轴 FLIP 回原排序位

刷新时再次跌破最低人数会直接置顶，不播放回落动画；`prefers-reduced-motion` 会禁用 FLIP 动画。

## 多语言

界面支持：

- `zh`：中文
- `ja`：日文
- `en`：英文

语言选择保存在 `localStorage` 的 `signup_bot_lang`。文案集中于 `assets/i18n.js`。
默认备注和特别日预设会随语言显示；自定义备注保持原样。Demo 操作提示随界面语言切换。

## 数据与状态

主要 `localStorage` 键：

| 键 | 用途 |
|---|---|
| `signup_bot_api_url` | GAS Web App URL |
| `signup_bot_current_user` | 当前用户 ID |
| `signup_bot_lang` | 当前语言 |
| `signup_bot_demo_enabled_v1` | Demo 开关 |
| `signup_bot_demo_db_v2` | Demo 数据 |
| `signup_bot_demo_users_v1` | Demo 用户列表 |
| `adminAuth` | 管理员会话验证 |

Google Sheets 工作表：

- `Activities`：活动、判定时间、最低人数、定员、备注与中止状态
- `Registrations`：报名状态、候补序号与用户信息
- `Blacklist`：黑名单及到期时间
- `Seq`：候补序号

## Apps Script API

前端向 Web App URL 提交 `POST` JSON：

```json
{
  "action": "state"
}
```

主要 action：

- `state`
- `signup`
- `cancel`
- `confirm`
- `reserve`
- `tick`
- `blacklist`
- `removeBlacklist`
- `createActivity`
- `updateActivity`
- `abortActivity`
- `deleteActivity`
- `openchatSummary`

`doGet()` 返回服务运行状态；`doPost()` 返回 JSON。

## 开发与校验

项目没有包管理器或构建步骤。修改后可直接使用 Node.js 检查模块语法：

```powershell
node --check assets/activity.js
node --check assets/i18n.js
node --check assets/demo.js
node --test tests\header.test.mjs tests\roster-render.test.mjs tests\waitlist.test.mjs tests\transitions.test.mjs
```

页面内的 module script 可先提取为 `.mjs` 再检查。提交前建议执行：

```powershell
git diff --check
```

静态资源使用版本参数和页面 no-cache meta；当前仓库没有注册或提供 Service Worker。

## 安全说明

- 不要把真实 LINE Channel Access Token、密码或敏感用户数据提交到仓库。
- `ADMIN_PASSWORD` 是前端交互密码，不应作为生产环境权限边界。
- Apps Script 的 `SHEET_ID`、`LINE_TOKEN` 和 `ADMIN_IDS` 应使用 Script Properties。
- `initSheets` 需要明确的确认令牌，避免误清空已有数据。
- 生产环境应在服务端校验管理员身份，并限制可写操作。
