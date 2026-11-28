---
trigger: always_on
description: 每次完成修改验证后自动执行 git commit 与 git push，并在反重力远程环境中提供自包含实时预览制品
---

# Mandatory Workflow Rules

1. **自动 Commit & Push**：每次完成代码、贴图或配置修改并通过构建/测试校验后，必须立即执行 `git add`、`git commit` 和 `git push` 推送至远端仓库，不得要求或等待用户重复提醒。
2. **反重力内原生预览**：在反重力远程环境中，完成界面或动效改动后，直接生成自包含 `.html` 预览制品（及紧凑 `<agent-embed>` 实时组件），让用户直接在反重力界面内查看实时效果，不要仅提供无法直连的 `localhost` 地址。
