# Hermes Profile Switcher

在 Hermes Desktop 新对话的居中区域显示 `Profile default` 等当前配置名。点击名称即可展开本机后端提供的 profile，选择另一项会在该 profile 下打开新草稿。每行同时显示其配置的模型，当前项带勾。

## 安装

在本仓库执行 `./install.sh`。脚本将 `plugin.js` 安装到 `${HERMES_HOME:-$HOME/.hermes}/desktop-plugins/profile-switcher/`。Hermes Desktop 支持热加载，也可使用命令面板中的 **Reload desktop plugins**。

## 验证

运行 `node test_suite.mjs` 进行独立的 SDK 模拟测试。客户端检查方法是在新草稿中展开按钮，选择另一项，确认新草稿上的 profile 名已更新，然后切回原 profile。打开有消息的会话时，选择器应消失。

## 布局

空对话的按钮在聊天空白区域居中。草稿尚未分配会话 ID 时，按钮在输入框卡片下方单独居中，列表也在卡片外展开。使用 Hermes Desktop 插件 SDK，无需构建或安装 Node 依赖。
