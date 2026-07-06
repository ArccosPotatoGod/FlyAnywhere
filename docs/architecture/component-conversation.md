# 对话页面组件架构 (Conversation)

> 关联文档：[architecture.md](architecture.md) | [shared-module.md](shared-module.md)

---

## 1. 页面定位

对话页面是 App 的**主页面**，用户在此：
- 切换/新建会话（通过 AppBar 和边栏）
- 查看当前会话的任务列表（虚拟滚动）
- 输入提示词并发送
- 选择要填充的工作流组件

---

## 2. Widget 树

```
ConversationShell (ShellRoute builder)
└── Scaffold
    ├── AppBar
    │   ├── CapsuleButton (☰) → 打开 AppDrawer
    │   ├── CapsuleButton (+) → 新建会话
    │   └── GestureDetector (会话名) → 重命名
    │
    ├── Drawer → AppDrawer  (见 component-sidebar.md)
    │
    └── Body: ConversationPage
        ├── EmptySessionView          ← 空会话时显示
        │   └── EmptyPlaceholder
        │       ├── Icon: chat_bubble_outline
        │       ├── Title: "选择一个工作流开始创作"
        │       └── Action: "选择工作流" → 打开 WorkflowBottomSheet
        │
        ├── TaskListView              ← 有任务时显示
        │   └── ListView.builder
        │       └── TaskListTile (×N)
        │           ├── StatusIcon(status)
        │           ├── Text(promptText.truncate())
        │           └── onTap → /chat/:groupId
        │
        └── InputArea                 ← 底部固定
            ├── ComponentFeedbackLabel  ← "▸ 将填充到: {title}"
            ├── Row
            │   ├── CapsuleButton (▾)  → ComponentSelector
            │   ├── PromptInputField   ← 胶囊形 TextField
            │   └── CapsuleButton (→)  → 发送
            └── ComponentSelector      ← BottomSheet (按需弹出)
```

---

## 3. Provider 关联

```
conversation_page
  ├── 读取 ref.watch(currentSessionProvider)
  │     → Session?  (null 时显示 EmptySessionView)
  │
  ├── 读取 ref.watch(taskListProvider(TaskListParams(sessionId, offset, limit)))
  │     → AsyncValue<List<TaskGroup>>
  │     → 构建 TaskListView 或显示加载/错误
  │
  ├── 读取 ref.watch(inputStateProvider)
  │     → InputState
  │     → 控制输入框文本、选中组件、ComponentFeedbackLabel 显示
  │
  └── 读取 ref.watch(workflowListProvider)
        → AsyncValue<List<Workflow>>
        → 给 WorkflowBottomSheet 使用
```

### TaskListParams

```dart
@freezed
class TaskListParams with _$TaskListParams {
  const factory TaskListParams({
    required String sessionId,
    required int offset,
    @Default(20) int limit,
  }) = _TaskListParams;
}
```

---

## 4. 交互流程

### 4.1 新建会话

```
点击 [+] CapsuleButton
  → currentSessionProvider.state = null (清空)
  → 显示 EmptySessionView
  → 自动弹出 WorkflowBottomSheet
  → 用户选择 Workflow
  → SessionService.createSession(workflowId, workflowName)
  → currentSessionProvider.state = newSession
  → 隐藏 EmptySessionView，显示输入区
```

### 4.2 发送提示词

```
用户输入提示词 → InputNotifier.updateText(text)
用户选择组件   → InputNotifier.selectComponent(node)
用户点击发送   → ConversationPage._onSend()
                 → inputStateProvider 校验（文本非空 + 组件已选）
                 → TaskService.sendPrompt(sessionId, componentId, promptText)
                 → InputNotifier.reset()           (清空输入)
                 → ListView 滚动到底部              (动画)
```

### 4.3 虚拟滚动加载

```
上滑到顶端
  → TaskListView._onScrollToTop()
  → 增加 offset (+10)，limit 保持 20
  → taskListProvider.refresh(params)
  → 卸载尾部 10 条 + 加载头部 10 条

下滑到底端
  → 减少 offset (-10, min 0)，limit 保持 20
  → taskListProvider.refresh(params)
  → 卸载头部 10 条 + 加载尾部 10 条
```

### 4.4 点击任务列表项

```
点击 TaskListTile
  → GoRouter.push('/chat/$groupId')
  → Hero 动画过渡（如果有配置）
```

---

## 5. 状态管理细节

### InputState

```dart
@freezed
class InputState with _$InputState {
  const factory InputState({
    WorkflowNode? selectedComponent,
    @Default('') String promptText,
  }) = _InputState;

  factory InputState.empty() => const InputState();
}

class InputNotifier extends StateNotifier<InputState> {
  InputNotifier() : super(InputState.empty());

  void selectComponent(WorkflowNode node) => state = state.copyWith(selectedComponent: node);
  void updateText(String text) => state = state.copyWith(promptText: text);
  void reset() => state = InputState.empty();
  bool get canSend => state.selectedComponent != null && state.promptText.trim().isNotEmpty;
}
```

### 发送校验

```dart
Future<void> _onSend(WidgetRef ref) async {
  final input = ref.read(inputStateProvider);
  if (!input.canSend) return;

  final session = ref.read(currentSessionProvider);
  if (session == null) {
    // 没有会话 → 引导用户创建工作流
    return;
  }

  await ref.read(taskServiceProvider).sendPrompt(
    sessionId: session.id,
    componentId: input.selectedComponent!.id,
    promptText: input.promptText.trim(),
  );
  ref.read(inputStateProvider.notifier).reset();
}
```

---

## 6. 复用提醒

| 场景 | 组件/函数 | 位置 |
|---|---|---|
| [+] 按钮 | `CapsuleButton` | `shared/widgets/capsule_button.dart` |
| 发送按钮 | `CapsuleButton` | 同上 |
| 组件选择按钮 | `CapsuleButton` | 同上 |
| 状态图标 | `StatusIcon` | `shared/widgets/status_icon.dart` |
| 空状态引导 | `EmptyPlaceholder` | `shared/widgets/empty_placeholder.dart` |
| 页面骨架 | `BasePage` | `shared/widgets/base_page.dart` |
| 字符串截断 | `StringExt.truncate()` | `shared/extensions/string_ext.dart` |
| 窗口切片 | `ListExt.windowSlice()` | `shared/extensions/list_ext.dart` |
