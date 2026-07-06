# 配置页面组件架构 (Settings)

> 关联文档：[architecture.md](architecture.md) | [shared-module.md](shared-module.md) | [component-theme.md](component-theme.md)

---

## 1. 页面定位

从边栏底部设置入口进入，负责管理应用配置：
- 超时时间
- 组件过滤器
- 服务器 IP + 端口
- 清空缓存
- 主题管理（选择/导入/导出）

---

## 2. Widget 树

```
SettingsPage (route: /settings)
└── BasePage
    └── Scaffold
        ├── AppBar
        │   ├── BackButton
        │   └── Title: "设置"
        └── Body: ListView
            ├── Section: "连接"
            │   ├── ServerSetting       ← IP 输入
            │   └── ServerPortSetting   ← 端口输入
            │
            ├── Section: "生成"
            │   ├── TimeoutSetting      ← 超时时间选择
            │   └── FilterSetting       ← 正则表达式输入
            │
            ├── Section: "主题"  (详见 component-theme.md)
            │   └── ThemeManager
            │       ├── 预设主题选择 (GridView of color swatches)
            │       ├── 自定义主题 (打开主题编辑器)
            │       ├── 导出主题 (保存 JSON 到文件)
            │       └── 导入主题 (从文件加载 JSON)
            │
            └── Section: "数据"
                └── ListTile
                    ├── leading: Icon(Icons.delete_sweep)
                    ├── title: "清空缓存"
                    ├── subtitle: "删除所有对话记录和已下载图片"
                    └── onTap → _showClearCacheDialog
```

---

## 3. Provider 关联

```
settings_page
  ├── ref.watch(appConfigProvider)
  │     → AppConfig (当前配置值)
  │     → 回填各设置项的初始值
  │
  ├── ref.watch(themeProvider)
  │     → AppThemeData (当前主题)
  │     → ThemeManager 状态
  │
  └── 事件:
       修改配置 → ref.read(appConfigProvider.notifier).updateXxx(value)
       清空缓存 → ref.read(appConfigProvider.notifier).clearCache()
       切换主题 → ref.read(themeProvider.notifier).setTheme(theme)
       导出主题 → ThemeSerializer.export(theme)
       导入主题 → ThemeSerializer.import() → ref.read(themeProvider.notifier).setTheme(newTheme)
```

### appConfigProvider

```dart
final appConfigProvider = StateNotifierProvider<AppConfigNotifier, AppConfig>((ref) {
  return AppConfigNotifier(ref.read(databaseProvider));
});

class AppConfigNotifier extends StateNotifier<AppConfig> {
  // updateTimeout(int minutes)
  // updateFilter(String regex)
  // updateServerHost(String host)
  // updateServerPort(int port)
  // clearCache()
}
```

---

## 4. 交互流程

### 4.1 修改配置

```
用户在设置项中修改值
  → 实时调用对应的 updateXxx 方法
  → AppConfigNotifier 更新状态 + 持久化到数据库
  → 相关 Provider (如 ComfyUIApi) 自动响应配置变更
```

### 4.2 清空缓存

```
点击 "清空缓存"
  → showDialog:
    "确定要清空所有缓存吗？"
    "这将删除所有对话记录和已下载的图片，此操作不可撤销。"
  → 确认:
      → AppConfigNotifier.clearCache()
        → 删除 task_groups 表所有记录
        → 删除 sessions 表所有记录
        → 删除图片目录下所有文件
        → 重置配置为默认值
      → 各 Provider 自动刷新
      → Toast: "缓存已清空"
  → 取消: 什么都不做
```

---

## 5. 关键 Widget 设计

### 5.1 TimeoutSetting

```dart
class TimeoutSetting extends ConsumerWidget {
  // 下拉选择: [1, 2, 5, 10, 15, 20, 30, 60] 分钟
  // 或者 Slider: 1-60 分钟
}
```

### 5.2 FilterSetting

```dart
class FilterSetting extends ConsumerWidget {
  // TextField
  // 实时验证正则合法性 (regex_validator.dart)
  // 显示验证错误提示
  // debounce 300ms 保存
}
```

### 5.3 ServerSetting

```dart
class ServerSetting extends ConsumerWidget {
  // IP: TextField with keyboardType: TextInputType.url
  // debounce 保存
}
```

---

## 6. 复用提醒

| 场景 | 组件/函数 | 位置 |
|---|---|---|
| 页面骨架 | `BasePage` | `shared/widgets/base_page.dart` |
| Toast | `ToastExt.showToast()` | `shared/widgets/toast_overlay.dart` |
| 防抖保存 | `Debouncer` | `shared/helpers/debouncer.dart` |
| 正则验证 | `validateRegex()` | `shared/helpers/regex_validator.dart` |
| 间距 | `spacingMd` | `shared/constants/ui_constants.dart` |
