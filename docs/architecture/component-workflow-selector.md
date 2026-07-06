# 工作流选择器组件架构 (Workflow Selector)

> 关联文档：[architecture.md](architecture.md) | [shared-module.md](shared-module.md) | [component-conversation.md](component-conversation.md)

---

## 1. 组件定位

工作流选择器是一个 **BottomSheet**，出现在两个场景：
1. **新建会话时**：自动弹出，要求用户选择一个工作流
2. **首次使用**：引导结束后弹出

工作流一旦选定，该会话即绑定到此工作流，**不可更改**。

---

## 2. Widget 树

```
WorkflowBottomSheet
└── SlidePanel (direction: fromBottom)
    └── DraggableScrollableSheet
        └── Container
            ├── HandleBar (可拖拽指示条)
            │
            ├── Padding
            │   └── Text("选择工作流", style: headline)
            │
            ├── Expanded
            │   └── ref.watch(workflowListProvider).when(
            │         data: ListView.builder
            │           └── WorkflowListTile (×N)
            │               ├── Icon(workflow_type_icon)
            │               ├── Text(workflow.name)
            │               ├── Text(workflow.nodeCount)
            │               └── onTap → 选择此工作流
            │
            │         loading: AnimatedLoading
            │         error: EmptyPlaceholder(
            │           icon: Icons.error_outline,
            │           title: "无法加载工作流列表",
            │           subtitle: "请检查服务器连接",
            │           actionLabel: "重试",
            │           onAction: ref.refresh(workflowListProvider)
            │         )
            │       )
            │
            └── Divider
            └── TextButton("取消")
```

---

## 3. Provider 关联

```
workflow_bottom_sheet
  └── ref.watch(workflowListProvider)
      → AsyncValue<List<Workflow>>

点击工作流:
  → SessionService.createSession(workflowId, workflowName)
  → currentSessionProvider.state = newSession
  → Navigator.pop (关闭 BottomSheet)
```

### workflowListProvider

```dart
final workflowListProvider = FutureProvider<List<Workflow>>((ref) async {
  return ref.read(workflowServiceProvider).fetchWorkflows();
});
```

---

## 4. 交互流程

```
BottomSheet 弹出
  → workflowListProvider 发起 API 请求
  → loading: 显示 AnimatedLoading
  → error:   显示 EmptyPlaceholder(重试按钮)
  → data:    显示工作流列表

用户点击工作流:
  → showDialog 确认: "绑定工作流 '{name}' 到此会话？选定后不可更改。"
  → 确认:
      → SessionService.createSession(workflowId, name)
      → currentSessionProvider.state = newSession
      → Navigator.pop (关闭 BottomSheet)
      → 进入正常对话状态
  → 取消: 什么都不做，留在 BottomSheet

用户点击取消:
  → Navigator.pop (关闭 BottomSheet)
  → 留在空会话页面（EmptySessionView）
```

---

## 5. 关键 Widget 设计

### 5.1 WorkflowBottomSheet

```dart
class WorkflowBottomSheet extends ConsumerWidget {
  const WorkflowBottomSheet({super.key});

  static Future<Session?> show(BuildContext context) {
    return showModalBottomSheet<Session>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const WorkflowBottomSheet(),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workflows = ref.watch(workflowListProvider);
    // ... 渲染 UI 的三态 (loading / error / data)
  }
}
```

### 5.2 WorkflowListTile

```dart
class WorkflowListTile extends StatelessWidget {
  const WorkflowListTile({
    required this.workflow,
    required this.onTap,
    super.key,
  });

  final Workflow workflow;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: const Icon(Icons.account_tree),
      title: Text(workflow.name),
      subtitle: Text('${workflow.nodes.length} 个节点'),
      trailing: const Icon(Icons.chevron_right),
      onTap: onTap,
    );
  }
}
```

---

## 6. 边界情况处理

| 情况 | 处理 |
|---|---|
| 服务器不可达 | `workflowListProvider` 返回 error → EmptyPlaceholder("无法加载工作流列表", 重试按钮) |
| 工作流列表为空 | data 为 [] → EmptyPlaceholder("未找到任何工作流", "请在 ComfyUI 中创建工作流") |
| API 返回非预期格式 | `WorkflowService.fetchWorkflows()` 内部 try-catch，返回空列表 + Toast 警告 |
| 用户在加载中关闭 | BottomSheet dismiss → Provider 继续加载但 UI 不响应 |

---

## 7. 复用提醒

| 场景 | 组件/函数 | 位置 |
|---|---|---|
| 滑出动画 | `SlidePanel` (fromBottom) | `shared/widgets/slide_panel.dart` |
| 加载动画 | `AnimatedLoading` | `shared/widgets/animated_loading.dart` |
| 错误/空状态 | `EmptyPlaceholder` | `shared/widgets/empty_placeholder.dart` |
| 圆角 | `borderRadiusLarge` | `shared/constants/ui_constants.dart` |
| 间距 | `spacingMd`, `spacingLg` | `shared/constants/ui_constants.dart` |
