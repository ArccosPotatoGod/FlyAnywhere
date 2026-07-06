# Fly Anytime

AI 图像生成客户端，连接 ComfyUI 后端，通过对话式界面远程控制工作流并生成图片。

## 功能

- 从 ComfyUI 加载工作流列表，自动识别可填充提示词的组件
- 对话式交互：输入提示词 → 选择目标组件 → 发送 → 查看生成结果
- 实时追踪生成状态（排队中 / 生成中 / 成功 / 超时 / 失败）
- 多会话管理，每个会话绑定一个工作流
- 黑白名单过滤组件
- 主题系统（浅色/深色，JSON 导入导出）
- localStorage 持久化

## 技术栈

React 18 + TypeScript + Vite + Zustand + Capacitor (Android)

## 快速开始

```bash
npm install
npm run dev        # 开发服务器 http://localhost:5173
npm run build      # 生产构建
```

## 连接 ComfyUI

启动 ComfyUI 时需开启 CORS：

```bash
python main.py --enable-cors-header --listen 0.0.0.0 --port 8188
```

## 打包 Android APK

```bash
npm run build
npx cap sync android
npx cap open android    # 在 Android Studio 中 Build → Build APK
```

## 项目结构

```
src/
├── components/          通用组件
├── features/            功能模块
│   ├── conversation/    对话主页
│   ├── chat_detail/     聊天详情
│   ├── sidebar/         侧边栏
│   ├── settings/        设置
│   └── workflow_selector/ 工作流选择器
├── services/            业务逻辑 (ComfyUI API)
├── store/               状态管理 (Zustand)
└── types/               类型定义
```
