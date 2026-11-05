# DSH bundle 验证

两套预设保留本地人格，以 bundle 插件安装，由 DSH 插件管理器维护依赖与启用列表。正常安装不写用户 profile 补丁；旧版受管理区块只由显式迁移脚本备份并清理。

## 2026-10-18 修复与验证

使用本机 DSH 0.2.1-rc.2（`/usr/lib/deepseek-harness/resources/app/dsh`）重新生成已入库的 dist。两套生成器的 `engines.dsh` 和 `peerDependencies['@deepseek-ai/dsh']` 均输出 `>=0.2.0-rc.2 <0.3.0-0`，不再锁定生成时版本。该范围允许 0.2 系列及其后续预发布版本，排除未经验证的 0.3；兼容声明不等于 API 已在所有未来版本验证。

重新继承 0.2.1 标准插件列表后，科研四套和维护一套 persona 的旧 suffix 全部消失。生成器在写出 dist 前检查 standard，发现 `{{cwd}}`（含变量两侧空白）即停止，防止用旧源再次生成故障包。工作目录由 working-directory 服务提供。此变量的校验在 0.2.0 已存在，不应描述为 0.2.1 新增限制。

静态与回归结果：

- 两套 dist 无 `{{cwd}}`，无 `suffix:` 行；以 DSH 自带 js-yaml 的 JSON schema 加 `!!js` 标量类型解析，得到预期的四个科研 ID 和一个维护 ID，各有一条 persona。解析时将 `!!js` 作为字符串保留，不执行表达式。
- 使用 DSH 自带 semver，按运行时的 `includePrerelease: true` 验证两套 engine/peer 一致，接受 0.2.0-rc.2、0.2.0、0.2.1-rc.2、0.2.1、0.2.2-rc.1，拒绝 0.2.0-rc.1、0.3.0-alpha.1、0.3.0 和 1.0.0。
- 回归覆盖继承旧 cwd 时停止且不改 dist、桌面 CLI 帮助、pnpm 版本查询、旧补丁阻止安装、备份与精确清理、重复迁移不写入、异常标记拒绝、安装/卸载 CLI 参数、本地复制及 profile 两侧登记检查。共 8 项通过；安装/卸载流程使用 mock CLI，未执行真实 pnpm 安装。

本机新版 support 将 pnpm 放在 `runtime/primary-runtime/dependencies/pnpm`，使用已有环境参数，不修改安装包文件：

```bash
DSH_SUPPORT_DIR=/usr/lib/deepseek-harness/resources/runtime/primary-runtime/dependencies node --test tests/dsh-bundles.test.mjs
```

未设置该参数时，当前主机的旧默认 `resources/runtime/pnpm/bin/pnpm.mjs` 检查会失败。沙箱内子进程曾被 EPERM 阻止；上述完整回归是在获准的沙箱外执行。隔离测试临时文件保留在被忽略的 `tests/.dsh-test-*` 中。

## 真实 profile 状态及验收边界

已确认 desktop profile 的两个 `@local` 包都链接到对应 `~/.dsh/local-bundles/` 目录；备份原来的 package.json 和 cordis.patch.yml 后，仅同步这四个生成文件。不重新登记已有 bundle，不执行包管理器，不修改 profile 配置或锁文件；`minimumReleaseAge: 1440` 保持不变。未修改仓库外的一次性工作区副本或原始 DSH 源预设。

两套 `npm run check` 通过；只读运行 `/home/debian/Documents/deepseek-harness/default-workspace/check-plugins.mjs`，desktop 的 19 个 bundle 均兼容、无半安装残留。

尚未执行桌面重启及真实消息请求。最终验收仍需重启 DSH、新建会话、选择「科研 · 调研模式」并发送消息，确认正常回复。上述静态检查不能证明提示词实际组装或模型调用成功。

## 2026-11-05：DSH 0.2.2-rc.1 兼容修复

从当前 standard 重建两套 bundle，移除已不再导出的 `dsh-tool-subagent-control/list-agents` 独立条目；保留负责注册该工具的主模块及全部五个预设 ID。生成器也会排除旧 standard 中已知形状的独立条目，遇到无法识别的旧条目结构则停止。

使用上述 support 路径运行回归，8 项通过。正式 desktop profile 中两套 bundle 均已登记启用、与仓库产物一致：科研已一致，安全维护在备份后更新。未改动会话历史、profile 补丁或依赖登记。用户报告 GUI 验收通过，随后将本次部署备份及隔离测试临时目录移入回收站。
