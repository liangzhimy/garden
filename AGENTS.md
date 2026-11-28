# Agent Collaboration & Delivery Rules

## 1. 每次任务完成后必须自动 Commit & Push（强制）
- 每次完成代码、资源或配置修改并通过构建/测试校验后，**必须主动执行 `git status`、`git add`、`git commit` 与 `git push`** 将改动提交并推送到远端仓库（默认当前分支 `origin/main`，如遇分支保护则推送新分支并创建 PR）。
- **严禁等待用户再次提醒 Commit & Push**。提交信息需清晰、规范（如 `feat: ...` / `fix: ...`）。

## 2. 反重力（Antigravity）远程环境原生实时预览（强制）
- 当前项目运行在反重力远程容器环境中，用户的浏览器无法直接访问容器内的 `localhost` 端口。
- 每次涉及画面、UI 或交互效果改动时，必须同步生成**自包含的 `.html` 预览制品**（内联所需贴图 Data URI 与脚本，设置 `ArtifactMetadata: { UserFacing: true, RequestFeedback: false }`，紧凑组件可使用 `<agent-embed>` 内嵌），确保用户直接在反重力对话流和右侧预览栏即可实时查看与交互。
