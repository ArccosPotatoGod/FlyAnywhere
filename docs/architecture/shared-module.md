# ComfyApp 复用模块设计 (shared/)

> 关联文档：[architecture.md](architecture.md) | [code-conventions.md](code-conventions.md)

## 模块定位

`shared/` 是项目中最基础的模块，存放**跨功能复用的代码**。所有其他模块都可以依赖 `shared/`，`shared/` 不依赖任何 feature。

```
shared/
├── models/        # 共享数据模型
├── widgets/       # 可复用 UI 组件
├── extensions/    # Dart 扩展方法
├── helpers/       # 工具函数
└── constants/     # 常量
```

> ⚠️ **复用提醒**：编写任何新组件/函数之前，先在这里查找是否已有可复用的实现。

---

## 1. 共享数据模型 (`shared/models/`)

### 1.1 Workflow (`workflow.dart`)

ComfyUI 工作流模型，从 ComfyUI API 返回的 object_info 中解析。

```dart
@freezed
class Workflow with _$Workflow {
  const factory Workflow({
    required String id,
    required String name,
    required List<WorkflowNode> nodes,
  }) = _Workflow;

  factory Workflow.fromJson(Map<String, dynamic> json) => _$WorkflowFromJson(json);
}
```

### 1.2 WorkflowNode (`workflow_node.dart`)

工作流中的单个节点。

```dart
@freezed
class WorkflowNode with _$WorkflowNode {
  const factory WorkflowNode({
    required String id,
    required String title,
    required String type,         // e.g. "CLIPTextEncode"
    @Default([]) List<dynamic> widgetValues,
    @Default({}) Map<String, dynamic> inputs,
  }) = _WorkflowNode;

  factory WorkflowNode.fromJson(Map<String, dynamic> json) => _$WorkflowNodeFromJson(json);
}

extension WorkflowNodeExt on WorkflowNode {
  /// 判断该节点是否可填充文本提示词
  bool get isPromptFillable =>
      widgetValues.isNotEmpty &&
      widgetValues.every((v) => v is String);
}
```

### 1.3 TaskStatus (`task_status.dart`)

```dart
enum TaskStatus {
  queued,    // 排队中
  loading,   // 生成中
  success,   // 成功
  timeout,   // 超时
  failed,    // 失败
}
```

### 1.4 QueueStatus (`queue_status.dart`)

```dart
@freezed
class QueueStatus with _$QueueStatus {
  const factory QueueStatus({
    @Default([]) List<String> queueRunning,
    @Default([]) List<String> queuePending,
  }) = _QueueStatus;

  factory QueueStatus.fromJson(Map<String, dynamic> json) => _$QueueStatusFromJson(json);
}
```

### 1.5 使用方

| 模型 | 使用者 |
|---|---|
| `Workflow` | WorkflowService, WorkflowBottomSheet, ConversationPage |
| `WorkflowNode` | ComponentSelector, InputArea, TaskService |
| `TaskStatus` | StatusIcon, TaskListTile, ChatDetailPage |
| `QueueStatus` | ComfyUIWS, TaskService |

---

## 2. 可复用 UI 组件 (`shared/widgets/`)

### 2.1 StatusIcon

根据 `TaskStatus` 渲染对应的图标和主题色。

```dart
class StatusIcon extends StatelessWidget {
  const StatusIcon({
    required this.status,
    this.size = 24.0,
    super.key,
  });

  final TaskStatus status;
  final double size;

  // 内部从 Theme.extension<StatusColors>() 获取颜色
  // queued:   ⏳ 排队色
  // loading:  🔄 加载色 (带动画)
  // success:  ✅ 成功色
  // timeout:  ⏰ 超时色
  // failed:   ❌ 失败色
}
```

**使用者**: TaskListTile, ChatDetailPage, ImageBubble

### 2.2 AnimatedLoading

统一加载动画组件（旋转或脉冲动画）。

```dart
class AnimatedLoading extends StatelessWidget {
  const AnimatedLoading({
    this.size = 32.0,
    this.color,  // null 时使用主题主色
    super.key,
  });

  final double size;
  final Color? color;
}
```

**使用者**: TaskListTile (loading/queued 状态), ImageBubble (等待图片加载)

### 2.3 CapsuleButton

胶囊形（圆角矩形 + 两端半圆）按钮，多处复用。

```dart
class CapsuleButton extends StatelessWidget {
  const CapsuleButton({
    required this.onTap,
    required this.child,
    this.backgroundColor,
    this.foregroundColor,
    this.elevation = 0,
    this.padding,
    super.key,
  });

  final VoidCallback onTap;
  final Widget child;          // 可以是 Icon 或 Text
  final Color? backgroundColor;
  final Color? foregroundColor;
  final double elevation;
  final EdgeInsetsGeometry? padding;
}
```

**使用者**:
- AppBar 的 [+] 新建会话按钮 → `CapsuleButton(onTap: createSession, child: Icon(Icons.add))`
- 输入区发送按钮 → `CapsuleButton(onTap: send, child: Icon(Icons.send))`
- 组件选择按钮 → `CapsuleButton(onTap: openSelector, child: Icon(Icons.arrow_drop_up))`

### 2.4 SlidePanel

滑出面板动画包装器，复用给 Drawer 和 BottomSheet。

```dart
class SlidePanel extends StatefulWidget {
  const SlidePanel({
    required this.isVisible,
    required this.onDismiss,
    required this.child,
    this.direction = SlideDirection.fromLeft,  // fromLeft | fromBottom | fromRight
    this.duration = const Duration(milliseconds: 300),
    super.key,
  });

  final bool isVisible;
  final VoidCallback onDismiss;
  final Widget child;
  final SlideDirection direction;
  final Duration duration;
}

enum SlideDirection { fromLeft, fromBottom, fromRight }
```

**使用者**: AppDrawer, WorkflowBottomSheet

### 2.5 EmptyPlaceholder

空状态占位组件（图标 + 提示文字 + 可选操作按钮）。

```dart
class EmptyPlaceholder extends StatelessWidget {
  const EmptyPlaceholder({
    required this.icon,
    required this.title,
    this.subtitle,
    this.actionLabel,
    this.onAction,
    super.key,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;
}
```

**使用者**:
- 空会话页：`EmptyPlaceholder(icon: Icons.chat_bubble_outline, title: '选择一个工作流开始创作', actionLabel: '选择工作流', onAction: showWorkflowSheet)`
- 无历史记录：`EmptyPlaceholder(icon: Icons.inbox, title: '暂无历史记录')`
- 无工作流：`EmptyPlaceholder(icon: Icons.error_outline, title: '无法获取工作流列表', subtitle: '请检查服务器连接')`

### 2.6 ToastOverlay

统一 Toast 提示组件。

```dart
// 通过 extension 在任意 BuildContext 中调用
extension ToastExt on BuildContext {
  void showToast(String message, {ToastType type = ToastType.info});
}

enum ToastType { info, error, success, warning }
```

**使用者**: 全应用各处需要提示的地方（服务端不可达、任务失败、操作成功等）

### 2.7 BasePage

基础页面脚手架，统一 SafeArea + 主题背景 + 可选 AppBar。

```dart
class BasePage extends StatelessWidget {
  const BasePage({
    this.appBar,
    required this.body,
    this.backgroundColor,        // null 时使用主题背景色
    this.resizeToAvoidBottomInset = true,
    super.key,
  });

  final PreferredSizeWidget? appBar;
  final Widget body;
  final Color? backgroundColor;
  final bool resizeToAvoidBottomInset;
}
```

**使用者**: ConversationPage, SettingsPage, ChatDetailPage

### 2.8 ImageViewer

图片大图查看器（基于 photo_view，支持 pinch-zoom + 下载/分享）。

```dart
class ImageViewer extends StatelessWidget {
  const ImageViewer({
    required this.imagePath,
    this.tag,  // Hero animation tag
    super.key,
  });

  final String imagePath;
  final String? tag;
}
```

**使用者**: ChatDetailPage (点击图片进入大图模式)

---

## 3. 扩展方法 (`shared/extensions/`)

### 3.1 StringExt

```dart
extension StringExt on String {
  /// 截断到指定长度，超出部分用省略号
  String truncate(int maxLength, {String ellipsis = '...'});

  /// 判断是否匹配正则表达式
  bool matches(String pattern);

  /// 首字母大写
  String capitalize();
}
```

### 3.2 DateTimeExt

```dart
extension DateTimeExt on DateTime {
  /// 相对时间描述（刚刚 / 5分钟前 / 3小时前 / 昨天 / 3天前）
  String get relativeTime;

  /// 格式化: yyyy-MM-dd HH:mm
  String get formatted;

  /// 格式化: HH:mm
  String get timeOnly;
}
```

### 3.3 BuildContextExt

```dart
extension BuildContextExt on BuildContext {
  /// 快捷访问主题
  ThemeData get theme;
  ColorScheme get colorScheme;
  TextTheme get textTheme;

  /// 快捷访问自定义主题扩展
  T? themeExtension<T>();

  /// 屏幕尺寸
  Size get screenSize;
  double get screenWidth;
  double get screenHeight;
}
```

### 3.4 ListExt

```dart
extension ListExt<T> on List<T> {
  /// 分页窗口切片
  /// [offset] 起始索引，[limit] 窗口大小
  List<T> windowSlice(int offset, int limit);
}
```

---

## 4. 工具函数 (`shared/helpers/`)

### 4.1 uuid_generator.dart

```dart
String generateUuid(); // 使用 uuid 包生成 UUID v4
```

### 4.2 regex_validator.dart

```dart
/// 检查 [pattern] 是否为合法正则表达式
/// 返回 null 表示合法，返回 String 表示错误信息
String? validateRegex(String pattern);
```

### 4.3 file_helper.dart

```dart
/// 获取图片存储目录
Future<Directory> getImageDirectory();

/// 删除指定文件
Future<void> deleteFile(String path);

/// 计算文件大小 (bytes)
Future<int> getFileSize(String path);

/// 生成唯一文件名
String generateImageFilename(String originalFilename);
```

### 4.4 debouncer.dart

```dart
class Debouncer {
  /// [milliseconds] 防抖延迟
  Debouncer({int milliseconds = 300});

  /// 调用 [action]，在延迟时间内重复调用会重置计时器
  void run(VoidCallback action);

  /// 取消待执行的 action
  void cancel();
}
```

---

## 5. 常量 (`shared/constants/`)

### 5.1 app_constants.dart

```dart
/// 对话列表滑动窗口大小
const int conversationWindowSize = 20;

/// 滑动窗口步长
const int conversationWindowStep = 10;

/// 默认超时时间（分钟）
const int defaultTimeoutMinutes = 10;

/// WebSocket 最大重连次数
const int maxReconnectAttempts = 5;

/// WebSocket 重连基础延迟
const Duration reconnectBaseDelay = Duration(seconds: 2);

/// HTTP 请求超时
const Duration httpConnectTimeout = Duration(seconds: 10);
const Duration httpReceiveTimeout = Duration(seconds: 30);
```

### 5.2 ui_constants.dart

```dart
/// 圆角
const double borderRadiusSmall = 8.0;
const double borderRadiusMedium = 16.0;
const double borderRadiusLarge = 24.0;

/// 间距
const double spacingXs = 4.0;
const double spacingSm = 8.0;
const double spacingMd = 16.0;
const double spacingLg = 24.0;
const double spacingXl = 32.0;

/// 动画时长
const Duration animationFast = Duration(milliseconds: 150);
const Duration animationNormal = Duration(milliseconds: 300);
const Duration animationSlow = Duration(milliseconds: 500);

/// 输入框
const double inputFieldWidthRatio = 2 / 3;

/// 图标
const double iconSizeSmall = 16.0;
const double iconSizeNormal = 24.0;
const double iconSizeLarge = 32.0;
```

---

## 6. 复用检查清单

在编写新代码之前，依次检查：

- [ ] 需要 Button → `CapsuleButton` 是否适用？
- [ ] 需要状态指示 → `StatusIcon` 是否适用？
- [ ] 需要加载效果 → `AnimatedLoading` 是否适用？
- [ ] 需要滑出动画 → `SlidePanel` 是否适用？
- [ ] 需要空状态 → `EmptyPlaceholder` 是否适用？
- [ ] 需要 Toast → `ToastExt.showToast()` 是否适用？
- [ ] 需要页面骨架 → `BasePage` 是否适用？
- [ ] 需要大图查看 → `ImageViewer` 是否适用？
- [ ] 需要字符串操作 → `StringExt` 有无对应方法？
- [ ] 需要时间格式化 → `DateTimeExt` 有无对应方法？
- [ ] 需要 Context 属性 → `BuildContextExt` 有无对应 getter？
- [ ] 需要列表切片 → `ListExt.windowSlice()` 是否适用？
- [ ] 需要 UUID → `generateUuid()` 就行？
- [ ] 需要防抖 → `Debouncer` 就行？
- [ ] 有魔法数字 → 先检查 `app_constants.dart` / `ui_constants.dart`
