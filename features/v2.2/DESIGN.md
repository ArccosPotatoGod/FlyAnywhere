# v2.2 — 持久化存储迁移至外部固定路径

## 目标

将数据迁移到应用卸载后仍保留的外部固定路径，防止用户卸载应用后数据丢失。

## 总体架构

```
┌─────────────────────────────────────────────────────────┐
│                    持久化层                              │
├───────────────┬─────────────────────────────────────────┤
│  配置文件       │  图片文件                                │
│  (会话/任务/    │                                         │
│   收藏/主题)    │                                         │
├───────────────┼─────────────────────────────────────────┤
│ 主存储：        │  存储：                                  │
│  localStorage  │  Directory.ExternalStorage +             │
│  (应用私有目录)  │  FlyAnytime/images/                     │
│               │                                         │
│ 备份：          │  路径映射：                               │
│  Directory.    │  FlyAnytime/images/_pathmap.json         │
│  ExternalStorage│  { oldPrivatePath → newExternalPath }   │
│  +             │                                         │
│  FlyAnytime/   │  迁移：                                  │
│  backup/       │  用户点击"检查兼容性"时，将私有目录中的      │
│  同步写入       │  图片复制到外部存储并更新路径映射            │
└───────────────┴─────────────────────────────────────────┘
```

### 核心原则

- **配置文件**：本地私有目录（localStorage）为主，外部备份为镜像。每次写入同时更新两份
- **图片文件**：新图片直接写入外部存储。旧图片通过兼容性检查按需迁移
- 备份恢复由用户手动触发（Settings 页面按钮）

---

## 一、配置文件：Dual Storage（双写）方案

### 1.1 存储路径

| 角色 | 技术 | 路径 |
|------|------|------|
| 主存储 | localStorage | 应用私有 WebView 数据目录（不变） |
| 备份 | Capacitor Filesystem | `{ExternalStorage}/FlyAnytime/backup/` |

外部备份目录结构：
```
/storage/emulated/0/FlyAnytime/backup/
  ├── sessions.json      ← 会话 + AppConfig
  ├── tasks.json          ← 任务 + 消息 + 队列
  ├── favorites.json      ← 收藏夹 + 条目
  └── theme.json          ← 主题配置
```

### 1.2 Dual StateStorage 实现

新增 `src/services/externalStorage.ts`，提供自定义 zustand `StateStorage`：

```ts
// 接口 —— zustand persist 中间件要求的格式
interface StateStorage {
  getItem(name: string): Promise<string | null> | string | null;
  setItem(name: string, value: string): Promise<void> | void;
  removeItem(name: string): Promise<void> | void;
}
```

**读**：只读 localStorage（主存储，同步，零延迟）
**写**：写 localStorage + 异步写外部备份文件（fire-and-forget，不阻塞 UI）
**删**：删 localStorage + 异步删外部备份文件

```ts
const dualStorage: StateStorage = {
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    localStorage.setItem(name, value);         // 主存储（同步）
    writeExternalBackup(name, value);           // 备份（异步，不阻塞）
  },
  removeItem: (name) => {
    localStorage.removeItem(name);
    deleteExternalBackup(name);
  },
};
```

每个 zustand store 的 persist 配置增加 `storage: () => dualStorage`。

### 1.3 外部备份读写

```ts
const BACKUP_DIR = Directory.ExternalStorage;
const BACKUP_PATH = 'FlyAnytime/backup';

// localStorage key → 备份文件名
const KEY_MAP: Record<string, string> = {
  'fly-anytime-sessions':   'sessions.json',
  'fly-anytime-tasks':      'tasks.json',
  'fly-anytime-favorites':  'favorites.json',
  'fly-anytime-theme':      'theme.json',
};

async function writeExternalBackup(key: string, value: string) {
  const filename = KEY_MAP[key];
  if (!filename) return;
  try {
    await Filesystem.writeFile({
      path: `${BACKUP_PATH}/${filename}`,
      data: value,
      directory: BACKUP_DIR,
      recursive: true,
    });
  } catch { /* 外部存储不可用时静默失败 */ }
}
```

### 1.4 手动恢复备份

Settings 页面新增"从备份恢复"按钮：

1. 检查外部备份文件是否存在
2. 读取并逐文件校验 JSON 格式
3. 弹出确认对话框，展示备份时间（从文件修改时间推断）
4. 用户确认后：覆盖 localStorage → zustand store 重新 hydrate
5. Toast 提示结果

### 1.5 权限要求

`Directory.ExternalStorage` 在 Android 13+ (API 33+) 需要 `MANAGE_EXTERNAL_STORAGE` 权限。

在 `AndroidManifest.xml` 中声明：
```xml
<uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />
```

写外部备份时如果因权限不足失败，静默降级（仅写 localStorage），下次成功授权后补写。

---

## 二、图片文件：迁移至外部存储

### 2.1 存储路径

| 类别 | 路径 |
|------|------|
| 新图片 | `{ExternalStorage}/FlyAnytime/images/img_<filename>` |
| 路径映射 | `{ExternalStorage}/FlyAnytime/images/_pathmap.json` |

### 2.2 新图片直接存外部

修改 `downloadToLocal()`：

```ts
// 修改前
await Filesystem.writeFile({ path: safeName, data: base64, directory: Directory.Data, ... });
const { uri } = await Filesystem.getUri({ path: safeName, directory: Directory.Data });

// 修改后
await Filesystem.writeFile({
  path: `FlyAnytime/images/${safeName}`,
  data: base64,
  directory: Directory.ExternalStorage,
  recursive: true,
});
const { uri } = await Filesystem.getUri({
  path: `FlyAnytime/images/${safeName}`,
  directory: Directory.ExternalStorage,
});
const webUrl = Capacitor.convertFileSrc(uri);
```

### 2.3 兼容性检查增强

现有 `checkCompatibility()` 函数（在 [src/services/migrateImages.ts](src/services/migrateImages.ts)）当前处理：
- 远程 HTTP URL → 下载到本地
- 陈旧 `file://` URL → re-resolve
- 已有 `capacitor_file` URL → 跳过

v2.2 增加第四种处理：**私有路径图片 → 迁移至外部**

```ts
// 新增：加载路径映射
async function loadPathMap(): Promise<Record<string, string>> { ... }

// 新增：保存路径映射
async function savePathMap(map: Record<string, string>): Promise<void> { ... }

// 在 process() 中增加：
if (isPrivateStoragePath(url)) {
  // 已迁移过 → 直接用映射路径
  const mapped = pathMap[url];
  if (mapped) { migrated++; return mapped; }

  // 未迁移 → 复制到外部存储
  const externalPath = await moveImageToExternal(url, filename);
  if (externalPath) {
    pathMap[url] = externalPath;
    await savePathMap(pathMap);
    migrated++;
    return externalPath;
  }
  errors++;
  return url;
}
```

### 2.4 图片迁移具体步骤

1. 从 `_capacitor_file_` URL 中解析出实际文件路径
2. 读取私有路径中的文件（base64）
3. 写入外部存储 `FlyAnytime/images/`
4. 用 `convertFileSrc` 生成新 WebView URL
5. 记录到 `_pathmap.json`
6. 更新 message 的 `imagePath`

### 2.5 路径映射格式

`_pathmap.json`:
```json
{
  "http://localhost/_capacitor_file_/data/user/0/com.flyanytime.app/files/img_xxx.png":
    "http://localhost/_capacitor_file_/storage/emulated/0/FlyAnytime/images/img_xxx.png",
  ...
}
```

映射在内存中保持（`Map<string, string>`），每次修改后异步写回文件。迁移开始时加载一次。

---

## 三、改动文件清单

| 文件 | 改动 |
|------|------|
| `src/services/externalStorage.ts` | **新建** — Dual StateStorage + 备份/恢复逻辑 |
| `src/store/sessionStore.ts` | persist 改用 `dualStorage` |
| `src/store/favoriteStore.ts` | persist 改用 `dualStorage` |
| `src/store/themeStore.ts` | persist 改用 `dualStorage` |
| `src/services/imageStorage.ts` | `downloadToLocal` 图片存储路径改为外部 |
| `src/services/migrateImages.ts` | `checkCompatibility` 增加私有路径迁移逻辑 |
| `src/features/settings/SettingsPage.tsx` | 增加"从备份恢复"入口 |
| `src/store/storage.ts` | 可移除 Preferences 备份（已被外部备份替代） |
| `src/main.tsx` | 移除 `backupToPreferences()` 调用和定时器 |
| `android/.../AndroidManifest.xml` | 增加 `MANAGE_EXTERNAL_STORAGE` 权限 |
| `android/.../MainActivity.java` | 无需改动 |

---

## 四、数据流总结

### 配置写入
```
zustand state 变更
  → persist 中间件调用 dualStorage.setItem()
    → localStorage.setItem()               [同步，主存储]
    → Filesystem.writeFile(外部备份路径)     [异步，备份]
```

### 配置恢复
```
用户点击"从备份恢复"
  → Filesystem.readFile(外部备份路径) × 4
  → JSON.parse 校验
  → localStorage.setItem() × 4
  → store rehydrate
  → Toast "恢复完成"
```

### 新图片存储
```
ComfyUI 返回图片
  → downloadToLocal() 下载
  → Filesystem.writeFile(FlyAnytime/images/, Directory.ExternalStorage)
  → Capacitor.convertFileSrc(外部路径 uri)
  → 返回 WebView URL → 存入 message.imagePath
```

### 旧图片迁移
```
用户点击"检查兼容性"
  → 遍历所有 image messages
  → 检测 imagePath 是否为私有路径
  → 读取私有文件 → 写入外部 → 更新路径映射
  → 更新 message.imagePath
```

---

## 五、风险与边界情况

| 风险 | 处理方式 |
|------|----------|
| 用户拒绝权限 | 外部写入静默失败，localStorage 正常工作，图片使用远程 URL 兜底 |
| 外部存储不可用（SD 卡未挂载） | try-catch 静默降级 |
| 备份文件损坏 | 恢复前 JSON 校验，失败则跳过并提示用户 |
| 路径映射文件丢失 | 视为未迁移，重新执行迁移逻辑 |
| 外部存储空间满 | 写入失败 → 记录错误日志 → 静默降级 |
| `convertFileSrc` 不支持外部路径 | 迁移后首位图片做加载测试，失败则回退到远程 URL（此项需实测验证） |
