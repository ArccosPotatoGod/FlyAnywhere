# ComfyApp 代码规范

> 关联文档：[architecture.md](architecture.md) | [shared-module.md](shared-module.md)

---

## 1. 命名规范

### 1.1 文件命名

| 类型 | 规范 | 示例 |
|---|---|---|
| Dart 文件 | `snake_case.dart` | `task_list_tile.dart` |
| 页面文件 | `*_page.dart` | `conversation_page.dart` |
| Provider 文件 | `*_provider.dart` | `input_provider.dart` |
| Service 文件 | `*_service.dart` | `session_service.dart` |
| 测试文件 | `*_test.dart` | `task_service_test.dart` |
| 资源文件 | `snake_case.ext` | `default_theme.json` |

### 1.2 标识符命名

| 类型 | 规范 | 示例 |
|---|---|---|
| 类名 | `PascalCase` | `TaskGroupService` |
| 变量/函数 | `camelCase` | `currentSession`, `fetchWorkflows()` |
| 常量 | `camelCase`（非 SCREAMING_CASE） | `defaultTimeoutMinutes` |
| 枚举值 | `camelCase` | `TaskStatus.queued` |
| Provider 变量 | `camelCase` + `Provider` 后缀 | `sessionListProvider` |
| Notifier 类 | `PascalCase` + `Notifier` 后缀 | `InputNotifier` |
| 私有成员 | 下划线前缀 | `_selectedComponent`, `_handleTap()` |
| 扩展 | `PascalCase` + `Ext` 后缀 | `StringExt`, `BuildContextExt` |
| Widget 类 | `PascalCase`（无特殊后缀） | `StatusIcon`, `CapsuleButton` |

---

## 2. 文件结构

### 2.1 功能模块内部结构

```
feature_name/
├── providers/          # Riverpod Provider 和 Notifier
│   └── xxx_provider.dart
├── pages/              # 页面级 Widget（Route 入口）
│   └── xxx_page.dart
└── widgets/            # 页面内部组件
    └── xxx_widget.dart
```

### 2.2 文件内容顺序

```dart
// 1. Dart SDK 导入
import 'dart:async';
import 'dart:io';

// 2. Flutter SDK 导入
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

// 3. 第三方包导入（按字母序）
import 'package:dio/dio.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

// 4. 项目内部导入（按字母序）
import 'package:comfy_app/core/network/comfyui_api.dart';
import 'package:comfy_app/shared/models/workflow.dart';

// 5. 相对路径导入（仅限同目录或子目录）
import 'widgets/task_list_tile.dart';
```

---

## 3. Widget 编写规范

### 3.1 优先使用 ConsumerWidget

```dart
// ✅ 推荐：使用 ConsumerWidget，通过 ref 访问 Provider
class TaskListTile extends ConsumerWidget {
  const TaskListTile({required this.groupId, super.key});

  final String groupId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final group = ref.watch(chatDetailProvider(groupId));
    return group.when(
      data: (data) => _buildContent(context, data),
      loading: () => const AnimatedLoading(),
      error: (e, _) => const StatusIcon(status: TaskStatus.failed),
    );
  }
}

// ❌ 避免：使用 StatefulWidget 手动管理生命周期和订阅
```

### 3.2 提取私有 build 方法

```dart
// ✅ 推荐：复杂 build 逻辑拆分为小方法
@override
Widget build(BuildContext context, WidgetRef ref) {
  return Column(
    children: [
      _buildHeader(context),
      _buildTaskList(context, ref),
      _buildInputArea(context, ref),
    ],
  );
}

// ❌ 避免：build 方法超过 50 行，嵌套层级超过 4 层
```

### 3.3 Widget 参数规范

```dart
// ✅ 推荐：必需参数用 required，可选参数有默认值
class StatusIcon extends StatelessWidget {
  const StatusIcon({
    required this.status,
    this.size = 24.0,
    super.key,
  });

  final TaskStatus status;
  final double size;
  // ...
}

// ❌ 避免：使用 positional 参数（除了极端简单的场景如 Text, SizedBox）
```

---

## 4. Riverpod 规范

### 4.1 Provider 声明

```dart
// 命名: {功能名}Provider
// 全局 Provider 放在 core/di/providers.dart
// 功能 Provider 放在对应 feature 的 providers/ 目录

// 基础设施 Provider: 使用 Provider (单例，不需要 state)
final databaseProvider = Provider<AppDatabase>((ref) {
  throw UnimplementedError('Must be overridden in main.dart');
});

// 状态 Provider: 使用 StateNotifierProvider
final inputStateProvider = StateNotifierProvider<InputNotifier, InputState>((ref) {
  return InputNotifier();
});

// 异步 Provider: 使用 FutureProvider / StreamProvider
final workflowListProvider = FutureProvider<List<Workflow>>((ref) {
  return ref.read(workflowServiceProvider).fetchWorkflows();
});

// 参数化 Provider: 使用 family
final taskListProvider = StreamProvider.family<List<TaskGroup>, TaskListParams>((ref, params) {
  return ref.read(taskServiceProvider).watchTaskGroups(
    sessionId: params.sessionId,
    offset: params.offset,
    limit: params.limit,
  );
});
```

### 4.2 Notifier 规范

```dart
// ✅ 推荐: Notifier 只包含业务状态变更逻辑，不包含 UI 逻辑
class InputNotifier extends StateNotifier<InputState> {
  InputNotifier() : super(InputState.empty());

  void selectComponent(WorkflowNode node) {
    state = state.copyWith(selectedComponent: node);
  }

  void updateText(String text) {
    state = state.copyWith(promptText: text);
  }

  void reset() {
    state = InputState.empty();
  }
}

// ❌ 避免: 在 Notifier 中调用 Navigator 或显示 Dialog
```

### 4.3 autoDispose

```dart
// 功能 Provider 默认 autoDispose（不再使用的 Provider 自动回收）
// 全局基础设施 Provider 不 autoDispose
```

---

## 5. 主题颜色使用

```dart
// ✅ 推荐：一律从 Theme.of(context) 获取颜色
Container(
  color: Theme.of(context).colorScheme.surface,
  child: Text(
    'Hello',
    style: Theme.of(context).textTheme.bodyLarge,
  ),
)

// ✅ 推荐：使用主题扩展获取自定义颜色
final statusColors = Theme.of(context).extension<StatusColors>()!;

// ❌ 严禁：硬编码颜色
// Container(color: const Color(0xFF1A1A2E))   ← 禁止
// Text('Hello', style: TextStyle(color: Colors.white))  ← 禁止
```

---

## 6. 常量管理

```dart
// 所有常量提取到 shared/constants/
// app_constants.dart: 业务常量
// ui_constants.dart: UI 相关常量

// ✅ 推荐
static const windowSize = 20;
static const windowStep = 10;
static const defaultTimeoutMinutes = 10;

// ❌ 避免：魔法数字
ListView.builder(itemCount: 20)  // 这个 20 是什么？窗口大小？
```

---

## 7. 复用原则

> 在执行任何新建操作之前，先确认要新建的东西是否已经存在于 `shared/` 中。

| 场景 | 行动 |
|---|---|
| 需要一个按钮 | 先查 `shared/widgets/`，尤其在多个页面出现的胶囊形按钮 → `CapsuleButton` |
| 需要状态图标 | 使用 `shared/widgets/status_icon.dart` |
| 需要截断字符串 | 使用 `shared/extensions/string_ext.dart` |
| 需要生成 UUID | 使用 `shared/helpers/uuid_generator.dart` |
| 需要防抖 | 使用 `shared/helpers/debouncer.dart` |
| 需要格式化时间 | 使用 `shared/extensions/datetime_ext.dart` |
| 相同逻辑出现第 2 次 | **必须**提取到 `shared/` |

---

## 8. 错误处理规范

```dart
// ✅ 推荐：Service 层抛出类型化异常
class NetworkException implements Exception {
  final String message;
  final int? statusCode;
  const NetworkException(this.message, {this.statusCode});
}

// Service 层捕获并转换
try {
  final result = await _api.postPrompt(workflow);
  // ...
} on DioException catch (e) {
  throw NetworkException(e.message ?? 'Network error', statusCode: e.response?.statusCode);
}

// Provider 层传给 UI 展示
// UI 层捕获 FutureProvider 的 error 状态并显示 Toast
```

---

## 9. 测试规范

### 9.1 文件位置

```
test/
├── unit/
│   ├── services/
│   │   ├── session_service_test.dart
│   │   └── task_service_test.dart
│   └── shared/
│       ├── helpers/
│       └── extensions/
├── widget/
│   ├── shared/
│   │   ├── status_icon_test.dart
│   │   └── capsule_button_test.dart
│   └── features/
│       ├── conversation/
│       └── sidebar/
└── integration/
    └── send_prompt_test.dart
```

### 9.2 命名

```dart
// 测试描述: 'should <expected behavior> when <condition>'
test('should return TaskGroup with queued status when sendPrompt is called', () async {
  // ...
});

test('should emit failed status when API throws NetworkException', () async {
  // ...
});
```

### 9.3 覆盖目标

| 层 | 覆盖目标 |
|---|---|
| Service 层 | ≥ 80% |
| Provider/Notifier | ≥ 80% |
| Shared widgets | 关键交互路径 |
| Integration | 核心用户流程 |

---

## 10. Git 提交规范

```
<type>: <subject>

feat: 新功能
fix: 修复
refactor: 重构
docs: 文档
style: 代码格式
test: 测试
chore: 构建/工具

示例:
feat: add session creation flow with workflow selector
fix: handle WebSocket disconnect during generation
refactor: extract CapsuleButton to shared widgets
```
