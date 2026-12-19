# New Chat Profile

[English](./README.md) | 简体中文

在 Hermes Desktop 新对话或空会话的居中区域显示当前配置名（例如 `Profile default`）和 Project 选择按钮。选择 profile 会在对应后端创建新草稿；选择 Project 会在该项目目录下开始新会话。

![New Chat Profile 预览](./docs/preview.png)

以下截图使用通用名称，不包含个人对话内容、账号标识或本地文件系统路径。

| Profile 选择器 | Project 选择器 |
| --- | --- |
| ![Profile 选择器](./docs/profile-picker.png) | ![Project 选择器](./docs/project-picker.png) |

## 功能特性

- Profile 和 Project 选择器通过 chat overlay 定位在输入框左上方，适用于新草稿和空会话，不再显示在输入框内部或页面中央。
- 切换到有消息的会话后自动隐藏。
- 列表每行显示 profile 原始名及对应模型副标题，当前项带勾且禁用防重复点击。
- 新增 Project 按钮，从当前后端加载项目列表；选择后使用该项目目录作为明确的 `cwd` 创建新会话。
- 纯 `@hermes/plugin-sdk` 实现，支持中英文和键盘操作（含 `Esc` 收起），无需构建步骤或 Node 依赖。

## 安装

### 通过 Hermes CLI 或 Desktop 安装

直接从 GitHub 仓库安装：

```bash
hermes plugins install https://github.com/DedSecer/hermes-new-chat-profile
```

或上架官方目录后通过 **Hermes Market → Plugins** / CLI 安装：

```bash
hermes plugins install new-chat-profile
```

### 本地开发安装

在仓库根目录执行：

```bash
./install.sh
```

脚本会将 `desktop/plugin.js` 安装到 `${HERMES_HOME:-$HOME/.hermes}/desktop-plugins/new-chat-profile/plugin.js`。Hermes Desktop 支持热加载，也可通过命令面板执行 **Reload desktop plugins**。

## 验证

运行独立的 SDK 模拟测试：

```bash
node test_suite.mjs
```

运行 Hermes 官方插件准入校验：

```bash
hermes plugins validate .
```

## 权限与行为说明

- **纯 Desktop SDK 插件**：仅通过 `desktop/plugin.js` 运行于 Hermes Desktop，只导入 `@hermes/plugin-sdk`、`react` 与 `react/jsx-runtime`，不注册任何 agent 工具、hook、中间件或环境变量。
- **数据访问**：读取 `host.state` 中的会话、profile 和 cwd 状态，通过 `host.profiles.list()` 获取 profile，通过 `host.request('projects.tree')` 获取 Project；profile 使用 `host.newChat(name)`，Project 使用 `session.create` 加 `host.openSession()` 创建会话。
- **网络、凭据与遥测**：不发起任何外部网络请求，不读取或存储任何凭据，不执行外部命令，不发送任何遥测数据。

## 许可证

[MIT](./LICENSE)
