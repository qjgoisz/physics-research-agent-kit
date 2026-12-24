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

## 2026-10-18 真实 profile 状态及验收边界（历史）

已确认 desktop profile 的两个 `@local` 包都链接到对应 `~/.dsh/local-bundles/` 目录；备份原来的 package.json 和 cordis.patch.yml 后，仅同步这四个生成文件。不重新登记已有 bundle，不执行包管理器，不修改 profile 配置或锁文件；`minimumReleaseAge: 1440` 保持不变。未修改仓库外的一次性工作区副本或原始 DSH 源预设。

两套 `npm run check` 通过；只读运行 `/home/debian/Documents/deepseek-harness/default-workspace/check-plugins.mjs`，desktop 的 19 个 bundle 均兼容、无半安装残留。

尚未执行桌面重启及真实消息请求。最终验收仍需重启 DSH、新建会话、选择「科研 · 调研模式」并发送消息，确认正常回复。上述静态检查不能证明提示词实际组装或模型调用成功。

## 2026-11-05：DSH 0.2.2-rc.1 兼容修复

从当前 standard 重建两套 bundle，移除已不再导出的 `dsh-tool-subagent-control/list-agents` 独立条目；保留负责注册该工具的主模块及全部五个预设 ID。生成器也会排除旧 standard 中已知形状的独立条目，遇到无法识别的旧条目结构则停止。

使用上述 support 路径运行回归，8 项通过。正式 desktop profile 中两套 bundle 均已登记启用、与仓库产物一致：科研已一致，安全维护在备份后更新。未改动会话历史、profile 补丁或依赖登记。用户报告 GUI 验收通过，随后将本次部署备份及隔离测试临时目录移入回收站。

## 2026-12-06：文档接续与当前环境

仓库现位于 `/home/arch/Documents/Codex/codex-tools/codex-skills/research-skills`。本次开始时已有未提交的系统运行时适配：两套 desktop-cli 支持 `pnpmMode: "system"`、生成器使用当前用户目录候选、测试适配入口分支，及 AGENTS 路径更新。本次保留这些改动，仅补正文档和交接。

当前脚本通过 `DSH_SUPPORT_DIR/primary-runtime/runtime.json` 识别系统 pnpm 布局，使用 support 下的 `cli/bin/dsh`，检查系统 Node.js/pnpm；否则走内置 Electron/包管理器分支。此描述来自工作区源码检查，不代表已成功运行。

本次在仓库根目录执行：

```bash
node --test tests/dsh-bundles.test.mjs
```

结果：初始化失败，`MODULE_NOT_FOUND: js-yaml`，解析来源为测试中固定的 `/usr/lib/deepseek-harness/resources/app/dsh/node_modules/noop.js`。Node.js 报告 v26.14.0；`/usr/bin/node` 与 `/usr/bin/pnpm` 可找到，但这不能证明 DSH 运行时可用。8 项用例未完成，不能标记为通过。当前测试依赖解析未跟随 `DSH_DIR`，仅设置该变量不能解决此处问题。

未重新生成 dist、安装依赖或更新正式 DSH profile，未查看或修改会话历史；未提交或推送。文档差异及相对文件链接已检查。下一会话应先确认实际 DSH 安装位置，再决定如何修正测试依赖定位，而不是用旧主机的通过记录替代当前回归。

## 2026-12-13：Arch DSH 0.3.0-rc.1

本机 Arch 包 `deepseek-harness 0.3.0.rc1-1` 的 `/usr/bin/dsh` 指向全局 Node 包。正式 `web` profile 中两套 bundle 均已登记，实际链接到 `~/.dsh/local-bundles/` 下声明仅兼容 0.2 的副本。

生成器、回归测试和安装脚本现共用各预设目录内的运行时定位。已从当前 Web standard 重建两套 bundle，保留原五个 preset ID。0.3 生成物的 engine 和 peer 均为 `>=0.3.0-rc.1 <0.4.0-0`；从 0.2 运行时重新生成时使用 0.2 范围。静态检查读取 profile 实际链接的清单。相同本地来源的已启用 bundle 可就地更新，依赖登记及锁文件由现有链接保留。

- `node --test tests/dsh-bundles.test.mjs` 共 10 项通过。覆盖旧补丁迁移、旧版本范围，以及真实 CLI 的安装、0.2 副本原地刷新、配置合成和卸载。刷新前后的 profile 清单与锁文件内容一致。pnpm 12.28.0 报告链接包的 peer 解析提示，安装成功。隔离 profile 的用户补丁内容一致。
- 单独启动隔离 Web 后端，预设注册表中五个目标 ID 均无加载错误。使用 Web 会话控制器按每个 ID 新建会话，均绑定到指定预设。本轮未发送模型请求。
- 上述回归使用独立 CLI 与 Web 后端。此前的 0.2 桌面验收见历史记录。

### 正式 Web profile 部署

确认 DSH 已退出，两套本地插件仍登记启用，链接指向脚本管理的目录。备份原 bundle 的四个文件后原地替换。对 profile 清单、锁文件、工作区配置、补丁、原安装链接和既有会话目录做了更新前后指纹比对，结果一致。两套正式安装的 `check` 均通过。

用正式 profile 的清单、锁文件、补丁与实际已安装依赖启动 Web 验证实例。测试会话写入单独的 DSH_HOME。通过 Web 会话控制器分别创建五个新会话，均绑定到选定预设。启动时也报告部分第三方插件被跳过或未加载，五个目标预设均可选用。本轮未调用模型。

## 2026-12-24 DSH 0.4.0-alpha.1

两套 bundle 继承新版 Web standard，子代理控制模块移至插件列表顶层。engine 与 peer 同为 `>=0.4.0-alpha.1 <0.5.0-0`。10 项回归通过。

正式 Web 链接的四个文件与仓库生成物逐字节一致。部署前后核对了登记、锁文件、工作区配置、补丁和会话文件的指纹。使用正式配置副本和已安装依赖的隔离 Web 后端为五个预设分别创建会话，均绑定成功。验证期间有四个第三方插件因版本限制跳过。测试目录及部署备份已移入回收站。
