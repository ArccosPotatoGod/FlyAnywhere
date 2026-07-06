# 主题系统组件架构 (Theme)

> 关联文档：[architecture.md](architecture.md) | [shared-module.md](shared-module.md)

---

## 1. 系统概述

主题系统是贯穿全应用的基础设施。所有 UI 组件的颜色**必须**从主题中获取，严禁硬编码颜色值。

核心能力：
- 预设主题（亮色 + 暗色 + 若干彩色主题）
- 自定义主题编辑
- 主题 JSON 导入/导出

---

## 2. 数据模型

### 2.1 AppThemeData

```dart
@freezed
class AppThemeData with _$AppThemeData {
  const factory AppThemeData({
    required String name,
    @Default(ThemeMode.system) ThemeMode themeMode,

    // 基础色
    required Color primaryColor,
    required Color backgroundColor,
    required Color surfaceColor,
    required Color textColor,
    required Color secondaryTextColor,
    required Color dividerColor,
    required Color shadowColor,

    // 状态色
    required Color queuedColor,        // 排队中 ⏳
    required Color loadingColor,       // 生成中 🔄
    required Color successColor,       // 成功 ✅
    required Color timeoutColor,       // 超时 ⏰
    required Color failedColor,        // 失败 ❌

    // 聊天气泡
    required Color userBubbleBg,       // 用户气泡背景
    required Color userBubbleText,     // 用户气泡文字
    required Color assistantBubbleBg,  // 助手气泡背景
    required Color assistantBubbleText, // 助手气泡文字

    // 输入区
    required Color inputBg,            // 输入框背景
    required Color inputBorder,        // 输入框边框
    required Color sendButtonBg,       // 发送按钮背景
    required Color sendButtonFg,       // 发送按钮前景

    // 边栏
    required Color sidebarBg,          // 边栏背景
    required Color sidebarItemSelected, // 边栏选中项
  }) = _AppThemeData;

  factory AppThemeData.fromJson(Map<String, dynamic> json) => _$AppThemeDataFromJson(json);

  // 序列化时将 Color 转为 int (ARGB)
}
```

---

## 3. Material Theme 映射

```dart
// app_theme.dart
ThemeData buildMaterialTheme(AppThemeData appTheme) {
  return ThemeData(
    useMaterial3: true,
    brightness: appTheme.themeMode == ThemeMode.dark ? Brightness.dark : Brightness.light,
    colorScheme: ColorScheme(
      brightness: /* ... */,
      primary: appTheme.primaryColor,
      surface: appTheme.surfaceColor,
      // ...
    ),
    extensions: [
      // 自定义颜色扩展，供 shared/widgets 使用
      StatusColors(
        queued: appTheme.queuedColor,
        loading: appTheme.loadingColor,
        success: appTheme.successColor,
        timeout: appTheme.timeoutColor,
        failed: appTheme.failedColor,
      ),
      ChatBubbleColors(
        userBubbleBg: appTheme.userBubbleBg,
        userBubbleText: appTheme.userBubbleText,
        assistantBubbleBg: appTheme.assistantBubbleBg,
        assistantBubbleText: appTheme.assistantBubbleText,
      ),
      InputColors(
        inputBg: appTheme.inputBg,
        inputBorder: appTheme.inputBorder,
        sendButtonBg: appTheme.sendButtonBg,
        sendButtonFg: appTheme.sendButtonFg,
      ),
      SidebarColors(
        sidebarBg: appTheme.sidebarBg,
        selectedItemBg: appTheme.sidebarItemSelected,
      ),
    ],
  );
}
```

---

## 4. ThemeExtensions 定义

```dart
// StatusColors - 供 StatusIcon 使用
class StatusColors extends ThemeExtension<StatusColors> {
  final Color queued, loading, success, timeout, failed;
  // + copyWith, lerp
}

// ChatBubbleColors - 供 PromptBubble, ImageBubble 使用
class ChatBubbleColors extends ThemeExtension<ChatBubbleColors> {
  final Color userBubbleBg, userBubbleText, assistantBubbleBg, assistantBubbleText;
  // + copyWith, lerp
}

// InputColors - 供 InputArea, PromptInputField 使用
class InputColors extends ThemeExtension<InputColors> {
  final Color inputBg, inputBorder, sendButtonBg, sendButtonFg;
  // + copyWith, lerp
}

// SidebarColors - 供 AppDrawer, SessionListTile 使用
class SidebarColors extends ThemeExtension<SidebarColors> {
  final Color sidebarBg, selectedItemBg;
  // + copyWith, lerp
}
```

---

## 5. ThemeProvider

```dart
final themeProvider = StateNotifierProvider<ThemeNotifier, AppThemeData>((ref) {
  return ThemeNotifier(ref.read(databaseProvider));
});

class ThemeNotifier extends StateNotifier<AppThemeData> {
  // 初始化时从 SharedPreferences 加载上次保存的主题
  // 如果无保存，使用预设 defaultLight

  Future<void> setTheme(AppThemeData theme);
  Future<void> setPreset(String presetName);
  Future<void> importFromJson(String jsonString);
  String exportToJson();     // 返回 JSON 字符串
  Future<void> exportToFile(); // 保存到文件系统，可分享
}
```

---

## 6. 预设主题

```dart
// theme_presets.dart
class ThemePresets {
  static const defaultLight = AppThemeData(/* 浅色默认 */);
  static const defaultDark = AppThemeData(/* 深色默认 */);
  static const oceanBlue = AppThemeData(/* 蓝色系 */);
  static const forestGreen = AppThemeData(/* 绿色系 */);
  static const sunsetOrange = AppThemeData(/* 橙色系 */);

  static const List<AppThemeData> all = [
    defaultLight, defaultDark, oceanBlue, forestGreen, sunsetOrange,
  ];
}
```

---

## 7. ThemeSerializer

```dart
class ThemeSerializer {
  /// 序列化 AppThemeData → JSON String
  static String serialize(AppThemeData theme);

  /// 反序列化 JSON String → AppThemeData
  /// 抛出 FormatException 如果格式不合法
  static AppThemeData deserialize(String jsonString);

  /// 导出到文件
  static Future<File> exportToFile(AppThemeData theme);

  /// 从文件导入
  static Future<AppThemeData> importFromFile();
}
```

JSON 格式示例：
```json
{
  "name": "My Custom Theme",
  "themeMode": "light",
  "colors": {
    "primaryColor": 4280391411,
    "backgroundColor": 4294967295,
    "surfaceColor": 4293848814,
    "textColor": 4279834900,
    "secondaryTextColor": 4286611584,
    "dividerColor": 4289375090,
    "shadowColor": 1073741824,
    "queuedColor": 4294944000,
    "loadingColor": 4294967040,
    "successColor": 4283272448,
    "timeoutColor": 4293853440,
    "failedColor": 4294947840,
    "userBubbleBg": 4280391411,
    "userBubbleText": 4294967295,
    "assistantBubbleBg": 4293848814,
    "assistantBubbleText": 4279834900,
    "inputBg": 4294967295,
    "inputBorder": 4291746524,
    "sendButtonBg": 4280391411,
    "sendButtonFg": 4294967295,
    "sidebarBg": 4294833663,
    "sidebarItemSelected": 4291746740
  }
}
```

> 颜色在 JSON 中以 ARGB int (32-bit) 形式存储。

---

## 8. ThemeManager Widget

```dart
class ThemeManager extends ConsumerWidget {
  // 预设主题网格
  // 每一项是一个 ColoredBox (显示 primaryColor)
  // 选中项有边框高亮
  // + 按钮：导入主题
  // + 按钮：导出当前主题
  // + 按钮：自定义编辑（进入主题编辑器子页面）
}
```

---

## 9. 复用提醒

| 场景 | 组件/函数 | 位置 |
|---|---|---|
| 主题色获取 | `context.themeExtension<T>()` | `shared/extensions/context_ext.dart` |
| Toast 提示 | `ToastExt.showToast()` | `shared/widgets/toast_overlay.dart` |
| JSON 序列化 | `ThemeSerializer` | `core/theme/theme_serializer.dart` |
| 文件操作 | `file_helper.dart` | `shared/helpers/file_helper.dart` |

> ⚠️ 全应用范围内，**任何 Widget 都不得硬编码颜色**。必须通过 `Theme.of(context)` 或 `context.themeExtension<T>()` 获取颜色。
