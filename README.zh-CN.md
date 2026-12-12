# New Chat Profile

[English](./README.md) | 简体中文

在 Hermes Desktop 新对话或空会话的居中区域显示当前配置名（例如 `Profile default`）。点击按钮即可展开当前连接后端提供的所有 profile 及其配置的模型；选择其他项会在目标 profile 下打开新草稿。

![New Chat Profile 预览](./docs/preview.png)

## 功能特性

- 在已有会话 ID 的空对话中通过 `chat.empty` 居中显示；在尚未分配会话 ID 的新草稿中通过 `composer.underside` 在输入框卡片外下方居中显示。
- 切换到有消息的会话后自动隐藏。
- 列表每行显示 profile 原始名及对应模型副标题，当前项带勾且禁用防重复点击。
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
- **数据访问**：仅读取 `host.state` 中的当前会话与 profile 状态，通过 `host.profiles.list()` 获取 profile 列表，通过 `host.newChat(name)` 打开新草稿。
- **网络、凭据与遥测**：不发起任何外部网络请求，不读取或存储任何凭据，不执行外部命令，不发送任何遥测数据。

## 许可证

[MIT](./LICENSE)
