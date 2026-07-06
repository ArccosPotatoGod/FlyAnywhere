# 侧边栏组件架构 (Sidebar / AppDrawer)

> 关联文档：[architecture.md](architecture.md) | [shared-module.md](shared-module.md) | [component-conversation.md](component-conversation.md)

---

## 1. 页面定位

侧边栏（Drawer）从对话页 AppBar 左上角汉堡图标打开，负责：
- 显示所有会话列表（按活跃时间排序）
- 支持长按删除会话
- 提供设置入口

---

## 2. Widget 树

```
AppDrawer
└── Drawer
    └── SlidePanel (direction: fromLeft)
        └── Container (主题边栏背景色)
            ├── DrawerHeader
            │   └── Column
            │       ├── Text("ComfyApp")
            │       └── Text("会话列表")
            │
            ├── Expanded
            │   └── SessionList
            │       └── ListView.builder
            │           └── SessionListTile (×N)
            │               ├── ListTile
            │               │   ├── leading: StatusIcon(最新任务状态?)
            │               │   ├── title: Text(displayName)
            │               │   ├── subtitle: Text(updatedAt.relativeTime)
            │               │   └── trailing: Icon(chevron_right)
            │               │
            │               └── onTap → 切换会话
            │               └── onLongPress → showMenu([删除])
            │
            └── Divider
            └── ListTile
                ├── leading: Icon(Icons.settings)
                ├── title: Text("设置")
                └── onTap → GoRouter.push('/settings')
```

---

## 3. Provider 关联

```
app_drawer
  ├── ref.watch(sessionListProvider)
  │     → AsyncValue<List<Session>>
  │     → 构建 SessionList 或显示加载/空状态
  │
  ├── ref.read(currentSessionProvider)
  │     → 高亮当前选中的会话
  │
  └── 事件:
       onTap(session)    → ref.read(currentSessionProvider.notifier).state = session
       onDelete(session) → ref.read(sessionServiceProvider).deleteSession(session.id)
```

### sessionListProvider

```dart
final sessionListProvider = StreamProvider<List<Session>>((ref) {
  return ref.read(sessionServiceProvider).watchAllSessions();
});
```

---

## 4. 交互流程

### 4.1 切换会话

```
点击 SessionListTile
  → currentSessionProvider.state = clickedSession
  → Drawer 关闭（Navigator.pop）
  → ConversationPage 根据 currentSessionProvider 重建 TaskListView
```

### 4.2 删除会话

```
长按 SessionListTile
  → showMenu(context, items: [PopupMenuItem("删除")])
  → 点击删除
  → showDialog 确认: "确定删除会话 '{displayName}' 及其所有对话记录？"
  → 确认:
      → SessionService.deleteSession(sessionId)
        → DB: DELETE session (级联删除 task_groups + image_files)
        → File: 删除该会话的所有图片文件
      → sessionListProvider 自动刷新
      → 如果删除的是当前会话:
          → currentSessionProvider.state = 列表中第一个会话（或 null）
  → 取消: 什么都不做
```

### 4.3 进入设置

```
点击 "设置" ListTile
  → GoRouter.push('/settings')
  → Drawer 关闭
```

---

## 5. 关键 Widget 设计

### 5.1 SessionListTile

```dart
class SessionListTile extends ConsumerWidget {
  const SessionListTile({
    required this.session,
    required this.isSelected,
    super.key,
  });

  final Session session;
  final bool isSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeExt = context.themeExtension<SidebarColors>()!;

    return ListTile(
      // 选中态: 背景色使用 themeExt.selectedItemBg
      tileColor: isSelected ? themeExt.selectedItemBg : null,
      title: Text(session.displayName.truncate(30)),
      subtitle: Text(session.updatedAt.relativeTime),
      onTap: () => ref.read(currentSessionProvider.notifier).state = session,
      onLongPress: () => _showDeleteMenu(context, ref),
    );
  }
}
```

---

## 6. 复用提醒

| 场景 | 组件/函数 | 位置 |
|---|---|---|
| 滑出动画 | `SlidePanel` | `shared/widgets/slide_panel.dart` |
| 空列表 | `EmptyPlaceholder` | `shared/widgets/empty_placeholder.dart` |
| 字符串截断 | `StringExt.truncate()` | `shared/extensions/string_ext.dart` |
| 相对时间 | `DateTimeExt.relativeTime` | `shared/extensions/datetime_ext.dart` |
| 主题色 | `context.themeExtension<T>()` | `shared/extensions/context_ext.dart` |
| 圆角常量 | `borderRadiusMedium` | `shared/constants/ui_constants.dart` |

> ⚠️ 注意：左滑手势保留给 Drawer 收起操作。会话删除只能通过**长按菜单**触发。
