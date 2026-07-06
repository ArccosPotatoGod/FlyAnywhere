# ComfyApp 总体架构文档

> 关联文档：[code-conventions.md](code-conventions.md) | [shared-module.md](shared-module.md)

---

## 1. 架构概览

ComfyApp 采用 **四层架构**（UI → State → Service → Data/Network），基于 **Riverpod** 做状态管理和依赖注入，**Drift** 做本地持久化，**GoRouter** 管理路由。

```
┌──────────────────────────────────────────────────────┐
│                    UI Layer                           │
│  Pages / Widgets  ←── Riverpod ConsumerWidget        │
│  (conversation_page, chat_detail_page, etc.)         │
├──────────────────────────────────────────────────────┤
│                 State Layer                           │
│  Riverpod Providers / Notifiers                      │
│  (conversationProvider, sidebarProvider, etc.)       │
├──────────────────────────────────────────────────────┤
│                Service Layer                          │
│  SessionService / TaskService / ImageService          │
│  WorkflowService                                     │
│  (business logic, orchestration)                     │
├──────────────────────┬───────────────────────────────┤
│   Data Layer          │   Network Layer               │
│   Drift Database      │   ComfyUIApi (dio)            │
│   DAOs               │   ComfyUIWS (WebSocket)       │
│   File Storage        │                               │
└──────────────────────┴───────────────────────────────┘
```

### 各层职责

| 层 | 职责 | 依赖方向 |
|---|---|---|
| **UI** | 页面和组件渲染，用户交互 | → State |
| **State** | 持有 UI 状态，响应事件，调用 Service | → Service |
| **Service** | 业务逻辑编排，协调 Data + Network | → Data / Network |
| **Data** | 本地数据库读写，文件存储 | 无 |
| **Network** | HTTP 请求，WebSocket 连接 | 无 |

**核心原则**：上层依赖下层，下层不感知上层。UI 永远不直接调用 Network 或 Data。

---

## 2. 技术栈

| 决策点 | 选型 | 版本约束 |
|---|---|---|
| 框架 | Flutter | ≥3.22 |
| 语言 | Dart | ≥3.4 |
| 状态管理 | **flutter_riverpod** | ^2.x |
| 数据库 | **drift** (SQLite) | ^2.x |
| 路由 | **go_router** | ^14.x |
| HTTP | **dio** | ^5.x |
| WebSocket | **web_socket_channel** | ^2.x |
| 序列化 | **freezed** + **json_serializable** | latest |
| 图片 | **cached_network_image** + **photo_view** | latest |
| 文件 | **path_provider** | latest |
| UUID | **uuid** | latest |
| 代码生成 | **build_runner** | latest |

---

## 3. 项目目录结构

```
lib/
├── main.dart
├── app.dart
│
├── core/                  # 基础设施层
│   ├── config/            # 应用配置持久化
│   ├── theme/             # 主题系统
│   ├── network/           # HTTP + WebSocket
│   ├── database/          # Drift 数据库
│   └── di/                # 全局 Provider 注册
│
├── services/              # 业务逻辑层
│
├── features/              # 功能模块（按功能分包）
│   ├── conversation/      # 对话页
│   ├── chat_detail/       # 聊天详情页
│   ├── sidebar/           # 侧边栏
│   ├── settings/          # 配置页
│   └── workflow_selector/ # 工作流选择器
│
└── shared/                # 复用模块 (utils)
    ├── models/            # 共享数据模型
    ├── widgets/           # 可复用 UI 组件
    ├── extensions/        # Dart 扩展
    ├── helpers/           # 工具函数
    └── constants/         # 常量
```

---

## 4. 数据流

### 4.1 发送提示词（核心流程）

```
User 点击发送
  → InputProvider 读取 selectedComponent + promptText
  → TaskService.sendPrompt(sessionId, componentId, prompt)
      → DB: INSERT TaskGroup (status: queued)
      → ComfyUIApi.postPrompt(workflow, nodeId, promptText)
      → DB: UPDATE TaskGroup (comfyuiTaskId)
  → ComfyUIWS 监听 WebSocket 消息
      → executing  → DB: UPDATE (status: loading)
      → progress   → (可选) 更新进度
      → executed   → ImageService.downloadImages(filenames)
                    → 保存到本地文件系统
                    → DB: INSERT ImageFile (多条)
                    → DB: UPDATE (status: success)
      → error      → DB: UPDATE (status: failed, errorMessage)
  → taskListProvider (Stream) 自动通知 UI 刷新
```

### 4.2 取消任务

```
User 长按/取消
  → TaskService.cancelTask(taskGroupId)
      → ComfyUIApi.cancelTask(comfyuiTaskId)
      → DB: DELETE TaskGroup (级联删除 ImageFile + 本地图片文件)
  → UI 自动刷新列表
```

### 4.3 切换会话

```
User 点击边栏会话
  → currentSessionProvider.state = selectedSession
  → taskListProvider 自动切换查询 (family: sessionId)
  → UI 重建对话列表 + 输入区上下文
```

---

## 5. 状态管理架构

### 5.1 Provider 图谱

```
// ===== 基础设施层 =====
databaseProvider              Provider<AppDatabase>
comfyuiApiProvider            Provider<ComfyUIApi>
comfyuiWSProvider             Provider<ComfyUIWS>

// ===== Service 层 =====
sessionServiceProvider        Provider<SessionService>
taskServiceProvider           Provider<TaskService>
imageServiceProvider          Provider<ImageService>
workflowServiceProvider       Provider<WorkflowService>

// ===== 配置 =====
appConfigProvider             StateNotifierProvider<AppConfigNotifier, AppConfig>
themeProvider                 StateNotifierProvider<ThemeNotifier, AppThemeData>

// ===== 功能状态 =====
currentSessionProvider        StateProvider<Session?>
sessionListProvider           StreamProvider<List<Session>>
taskListProvider              StreamProvider.family<List<TaskGroup>, TaskListParams>
chatDetailProvider            FutureProvider.family<TaskGroup?, String>
workflowListProvider          FutureProvider<List<Workflow>>
componentListProvider         Provider<List<WorkflowNode>>
inputStateProvider            StateNotifierProvider<InputNotifier, InputState>
```

### 5.2 Provider 作用域

- **全局 Provider**（`core/di/providers.dart`）：database, api, ws, services, config, theme
- **功能 Provider**：各 `features/*/providers/` 下，仅在使用时创建（autoDispose）
- **family Provider**：接受参数（如 sessionId），不同参数返回不同实例，自动缓存

---

## 6. 路由设计

```dart
GoRouter(
  initialLocation: '/',
  routes: [
    ShellRoute(
      builder: (context, state, child) => ConversationShell(child: child),
      routes: [
        GoRoute(path: '/', builder: (_, __) => const ConversationPage()),
        GoRoute(path: '/settings', builder: (_, __) => const SettingsPage()),
      ],
    ),
    GoRoute(
      path: '/chat/:groupId',
      builder: (_, state) => ChatDetailPage(groupId: state.pathParameters['groupId']!),
    ),
  ],
)
```

- **ShellRoute**：包裹对话页和配置页，提供持久化的 AppBar + Drawer
- **`/chat/:groupId`**：独立路由，不在 Shell 内，页面切换有 Hero 动画

---

## 7. 数据库设计

### 7.1 ER 图

```
Session (1) ──── (N) TaskGroup (1) ──── (N) ImageFile
```

### 7.2 表结构

```sql
CREATE TABLE sessions (
  id            TEXT PRIMARY KEY,   -- UUID v4
  workflow_id   TEXT NOT NULL,
  workflow_name TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  created_at    INTEGER NOT NULL,   -- epoch ms
  updated_at    INTEGER NOT NULL
);

CREATE TABLE task_groups (
  id              TEXT PRIMARY KEY,  -- UUID v4
  session_id      TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  prompt_text     TEXT NOT NULL,
  component_id    TEXT NOT NULL,
  component_title TEXT NOT NULL,
  comfyui_task_id TEXT,
  status          TEXT NOT NULL DEFAULT 'queued',
  queue_position  INTEGER,
  error_message   TEXT,
  created_at      INTEGER NOT NULL,
  completed_at    INTEGER
);

CREATE TABLE image_files (
  id          TEXT PRIMARY KEY,  -- UUID v4
  group_id    TEXT NOT NULL REFERENCES task_groups(id) ON DELETE CASCADE,
  local_path  TEXT NOT NULL,
  filename    TEXT NOT NULL,
  width       INTEGER,
  height      INTEGER,
  order_index INTEGER NOT NULL DEFAULT 0
);
```

### 7.3 查询策略

| 查询 | DAO 方法 | SQL |
|---|---|---|
| 会话列表（排序） | `getAllSessions()` | `SELECT * FROM sessions ORDER BY updated_at DESC` |
| 任务列表（分页） | `getTaskGroups(sessionId, offset, limit)` | `SELECT * FROM task_groups WHERE session_id=? ORDER BY created_at DESC LIMIT ? OFFSET ?` |
| 单个任务 | `getTaskGroup(id)` | `SELECT * FROM task_groups WHERE id=?` |
| 任务图片 | `getImages(groupId)` | `SELECT * FROM image_files WHERE group_id=? ORDER BY order_index ASC` |

---

## 8. 网络层设计

### 8.1 ComfyUIApi (REST)

```dart
class ComfyUIApi {
  final Dio _dio;

  Future<List<Workflow>> fetchWorkflows();
  Future<PromptResponse> postPrompt(Map<String, dynamic> workflow);
  Future<void> cancelTask(String taskId);
  Future<QueueStatus> getQueueStatus();
  Future<Uint8List> downloadImage(String filename, {String type = 'output'});
}
```

- 通过 `appConfigProvider` 动态获取 baseUrl
- dio 拦截器处理超时（`SendTimeout` / `ReceiveTimeout` / `ConnectTimeout`）
- 统一异常转换为 `NetworkException`

### 8.2 ComfyUIWS (WebSocket)

```dart
class ComfyUIWS {
  final WebSocketChannel _channel;

  Stream<WSMessage> get messageStream;
  Future<void> connect(String url);
  Future<void> disconnect();
}
```

- 监听 `ws://{host}:{port}/ws`
- 解析 ComfyUI 原生 WS 消息格式，转换为 `WSMessage` 类型
- 自动重连（指数退避，最多 5 次）

### 8.3 错误处理策略

| 错误类型 | 处理方式 |
|---|---|
| 连接超时 | 标记任务 failed → Toast "无法连接到服务器" |
| 读取超时 | 进入超时计时 → 超时后标记 timeout |
| HTTP 4xx | 标记 failed → Toast 具体错误 |
| HTTP 5xx | 标记 failed → Toast "服务器内部错误" |
| WS 断连 | 自动重连 + Toast 提示 |

---

## 9. 主题系统架构

详见 [component-theme.md](component-theme.md)。

```
ThemeData (JSON)
  → ThemeSerializer.deserialize(json)
  → AppThemeData (freezed model)
  → ThemeNotifier (StateNotifier)
  → buildMaterialTheme(AppThemeData) → ThemeData
  → MaterialApp(theme: ...)

导出: AppThemeData → ThemeSerializer.serialize() → JSON 文件
导入: JSON 文件 → ThemeSerializer.deserialize() → AppThemeData
```

---

## 10. 复用策略

详见 [shared-module.md](shared-module.md)。

**核心原则**：
1. 新增任何 Widget 前，先检查 `shared/widgets/` 是否有可复用的
2. 新增任何工具函数前，先检查 `shared/helpers/` 和 `shared/extensions/`
3. 相同逻辑出现第二次时，提取到 shared/
4. 所有魔法数字和字符串提取为常量

---

## 11. 实施顺序

| 阶段 | 内容 | 预估工作量 |
|---|---|---|
| 1 | 项目初始化、目录结构、依赖 | 搭建 |
| 2 | Theme 系统（模型 + 序列化 + Provider + 预设） | 基础设施 |
| 3 | Database（表定义 + DAO + Migration） | 基础设施 |
| 4 | Network（dio 客户端 + WS + API 封装） | 基础设施 |
| 5 | Service 层（Session/Task/Image/Workflow） | 核心逻辑 |
| 6 | Shared 模块（所有可复用 Widget + 工具） | 复用沉淀 |
| 7 | 功能模块（sidebar → conversation → chat_detail → selector → settings） | UI 实现 |
| 8 | 集成联调和端到端测试 | 验证 |
