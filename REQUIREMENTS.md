# 行为约定

- 新对话中央显示当前 profile 的原始名称，包括根配置 `default`。
- 打开按钮后，从当前后端读取 profile 列表。当前项带勾且不可重复选择，其他项按名称切换。
- 选择其他 profile 时调用 Hermes Desktop 的 `host.newChat(name)`，在目标 profile 下打开新草稿。
- 无 session 的草稿使用 `composer.top`，已有 session 的空消息区使用 `chat.empty`。有消息的会话隐藏选择器。
- 选择器支持中文和英文，使用键盘可以展开、选择或按 Esc 收起。
