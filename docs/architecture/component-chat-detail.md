# 聊天详情页组件架构 (Chat Detail)

> 关联文档：[architecture.md](architecture.md) | [shared-module.md](shared-module.md) | [component-conversation.md](component-conversation.md)

---

## 1. 页面定位

从对话列表点入，以**聊天气泡**形式展示一次生成任务的详情：
- 上方的用户提示词气泡（右侧）
- 下方的 ComfyUI 返回图片气泡（左侧）
- 多图时纵向堆叠
- 点击图片进入大图查看

---

## 2. Widget 树

```
ChatDetailPage (route: /chat/:groupId)
└── BasePage
    └── Scaffold
        ├── AppBar
        │   ├── BackButton
        │   └── Title: promptText.truncate(30)
        └── Body: SingleChildScrollView
            └── Column
                ├── PromptBubble
                │   └── Container (右对齐，圆角，用户气泡色)
                │       └── Text(promptText)
                │
                └── ImageBubble
                    └── Container (左对齐，圆角，助手气泡色)
                        ├── if status in [loading, queued]:
                        │   └── AnimatedLoading
                        │
                        ├── if status == failed / timeout:
                        │   └── Column
                        │       ├── StatusIcon(failed/timeout)
                        │       └── Text(errorMessage)
                        │
                        └── if status == success:
                            └── ImageGrid
                                └── Column (纵向堆叠)
                                    └── GestureDetector (×N, 每张图)
                                        ├── Hero(tag: imageId)
                                        ├── ClipRRect
                                        │   └── Image.file(localPath)
                                        └── onTap → ImageViewer
```

---

## 3. Provider 关联

```
chat_detail_page
  └── ref.watch(chatDetailProvider(groupId))
      → AsyncValue<TaskGroup?>
      → data:   构建 PromptBubble + ImageBubble
      → loading: 显示 AnimatedLoading
      → error:   显示错误信息
```

### chatDetailProvider

```dart
// StreamProvider: 监听单个 TaskGroup 的状态变化
final chatDetailProvider = StreamProvider.family<TaskGroup?, String>((ref, groupId) {
  return ref.read(taskServiceProvider).watchTaskGroup(groupId);
});
```

---

## 4. 交互流程

### 4.1 进入详情页

```
从 TaskListTile 点击
  → GoRouter.push('/chat/$groupId')
  → ChatDetailPage 创建
  → chatDetailProvider(groupId) 开始监听
  → 加载 TaskGroup 数据（含 ImageFile 列表）
  → 渲染气泡
```

### 4.2 实时状态更新

```
WebSocket 状态变更
  → TaskService 更新 DB
  → chatDetailProvider (Stream) 自动 emit 新数据
  → UI 重建：
     queued → loading:    AnimatedLoading 切换状态
     loading → success:   AnimatedLoading 消失 → ImageGrid 出现
     loading → failed:    AnimatedLoading → 错误状态图标
```

### 4.3 查看大图

```
点击 ImageGrid 中的图片
  → showDialog / Navigator.push
  → ImageViewer(imagePath: localPath, tag: imageId)
  → Hero 动画
  → photo_view 提供 pinch-to-zoom
```

---

## 5. 关键 Widget 设计

### 5.1 PromptBubble

```dart
class PromptBubble extends StatelessWidget {
  const PromptBubble({
    required this.promptText,
    required this.timestamp,
    super.key,
  });

  final String promptText;
  final DateTime timestamp;

  // 渲染右侧气泡（用户侧）
  // 背景色: Theme.extension<ChatBubbleColors>()!.userBubbleBg
  // 文字色: Theme.extension<ChatBubbleColors>()!.userBubbleText
  // 圆角: 左上 16, 左下 16, 右下 4
  // 对齐: Align(alignment: Alignment.centerRight)
}
```

### 5.2 ImageBubble

```dart
class ImageBubble extends StatelessWidget {
  const ImageBubble({
    required this.taskGroup,
    super.key,
  });

  final TaskGroup taskGroup;

  // 渲染左侧气泡（助手侧）
  // 根据 status 渲染不同内容
  // 背景色: Theme.extension<ChatBubbleColors>()!.assistantBubbleBg
}
```

### 5.3 ImageGrid

```dart
class ImageGrid extends StatelessWidget {
  const ImageGrid({
    required this.images,  // List<ImageFile>
    super.key,
  });

  // 纵向堆叠排列
  // 每张图之间有 spacingMd 间距
  // 每张图包裹在 GestureDetector + ClipRRect 中
  // 支持 Hero 动画
}
```

---

## 6. 复用提醒

| 场景 | 组件/函数 | 位置 |
|---|---|---|
| 状态图标 | `StatusIcon` | `shared/widgets/status_icon.dart` |
| 加载动画 | `AnimatedLoading` | `shared/widgets/animated_loading.dart` |
| 大图查看 | `ImageViewer` | `shared/widgets/image_viewer.dart` |
| 页面骨架 | `BasePage` | `shared/widgets/base_page.dart` |
| 时间格式化 | `DateTimeExt.formatted` | `shared/extensions/datetime_ext.dart` |
| 字符串截断 | `StringExt.truncate()` | `shared/extensions/string_ext.dart` |
| 间距常量 | `spacingMd`, `spacingSm` | `shared/constants/ui_constants.dart` |

> ⚠️ ChatDetailPage 中的气泡颜色不允许硬编码。必须使用 `Theme.extension<ChatBubbleColors>()`。
