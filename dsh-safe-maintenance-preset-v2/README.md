# DSH 安全维护预设 v2

本目录提供独立的本地 bundle 插件。生成器继承当前 DSH 的 Web standard 的工具组合，仅替换 persona；不再通过用户 profile 补丁安装。

## 安装

先启动一次 DSH 初始化目标 profile，然后完全退出。独立 CLI 默认使用 `web`，旧 Electron 桌面版默认使用 `desktop`。在本目录执行以下命令。

```bash
npm run generate
less dist/bundle/cordis.patch.yml
npm run install
npm run check
```

安装器将 bundle 复制到 `~/.dsh/local-bundles/dsh-safe-maintenance-preset-v2/`，通过安装版本的 CLI 执行 `plugin --profile <profile> add <绝对路径>`。依赖、锁文件及 `dsh.profile.bundles` 由 DSH 插件管理器维护；安装可能需要联网。正常安装和卸载不写 `cordis.patch.yml`。请普通用户执行，不要使用 root。

也可以运行生成命令后，在 DSH 的 **Plugins** 页面输入 `dist/bundle` 的绝对路径，检查并安装、启用 bundle（不是只读 Settings 插件列表）。GUI 安装依赖源目录持续存在；建议使用稳定路径。若从 GUI 安装，静态检查同样适用。

重启 DSH 并新建会话，在 Agent 预设中选择安全维护模式。科研 bundle 包含通用、调研、模拟、写作四种预设；维护 bundle 包含安全维护预设。`npm run check` 检查实际安装副本的版本声明、依赖登记和启用状态。工具加载与会话仍需运行验证。

## 从旧补丁迁移

若之前安装过本仓库的受管理区块，先完全退出 DSH，再执行以下命令。

```bash
node scripts/migrate-legacy.mjs
npm run install
npm run check
```

迁移命令是唯一主动修改 profile 补丁的脚本：先创建时间戳备份，只删除本预设完整标记区块，保留其余内容。缺失或重复标记会停止；未带本仓库标记的手工预设不会自动删除，请先人工备份并处理重复 ID。迁移后安装若失败，不要把它视为完成：修正原因后重试，或在应用退出时恢复脚本打印的备份。

## 更新、卸载和回滚

当前仓库附带 DSH `0.4.0-alpha.1` 生成物，`engines.dsh` 与 peer 均为 `>=0.4.0-alpha.1 <0.5.0-0`。从 0.3 生成时使用 `>=0.3.0-rc.1 <0.4.0-0`。从 0.2 运行时生成时，两者均为 `>=0.2.0-rc.2 <0.3.0-0`。升级 DSH 后应重新生成并检查工具组合。生成器遇到未注册的 `{{cwd}}` 会停止，工作目录由 working-directory 服务提供。

修改 persona 或升级 DSH 后，退出 DSH，运行 `npm run generate` 并检查生成物，再执行 `npm run install` 和 `npm run check`。当目标 profile 已启用插件且仍链接到本安装器管理的目录时，安装命令就地更新这两个 bundle 文件，保留原登记和锁文件。从 GUI 安装至其他本地路径的副本，可在原来源目录更新或通过插件管理器重新安装。重启后新建会话确认预设可用。

卸载：

```bash
npm run uninstall
```

依赖和 bundle 登记由插件管理器移除，本地源文件保留。重启后确认预设消失。回滚人格版本时恢复仓库中先前的 persona，再重新生成安装；不要覆盖整个 profile 或锁文件。仅回滚旧补丁迁移时，使用迁移脚本打印的备份路径复制回原文件（先卸载新 bundle，避免重复注册）。

## 路径与边界

- `DSH_DIR` 显式指定运行时根目录。Arch 安装通常由 PATH 中的 `dsh` 可执行文件定位到 `/usr/lib/node_modules/@deepseek-ai/dsh`。标准预设位于根目录的 `node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml`。
- `DSH_HOME` 指定配置根目录，默认为 `~/.dsh`。`DSH_PROFILE` 指定目标 profile，生成、安装和检查应使用同一套运行时配置。独立 CLI 使用系统 Node.js 和 PATH 中的 pnpm。
- `DSH_SUPPORT_DIR` 和 `DSH_DESKTOP_EXECUTABLE` 用于旧桌面版。若 support 的 `primary-runtime/runtime.json` 声明 `pnpmMode: "system"` 且未指定 Electron 可执行文件，使用 support 下的 `cli/bin/dsh`；其余旧桌面布局使用 desktop-host、Electron 与随包 pnpm。
- `DSH_CLI` 可覆盖安装和卸载使用的 CLI 可执行文件。若自定义包装脚本无法定位对应的运行时，请同时设置 `DSH_DIR`。

`dist/bundle/package.json` 是插件清单，`dist/bundle/cordis.patch.yml` 是插件自身的配置层；此文件不同于用户 profile 的补丁。无需发布 npm 包即可本地安装。脚本不读取凭据，不安装 Codex skills，也不修改原 DSH 预设。人格规则不会改变 DSH 权限或沙箱。

## 当前验证与接续

DSH `0.4.0-alpha.1` 的隔离 Web profile 已通过安装、启用、配置合成与卸载测试。Web 后端启动后，五个 ID 均通过新建会话绑定验证。验证详情见 [验证记录](../docs/dsh-bundle-validation.md)。
