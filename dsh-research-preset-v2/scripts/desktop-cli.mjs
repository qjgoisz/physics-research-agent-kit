import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const desktopRuntime = '/usr/lib/deepseek-harness/resources/app/dsh'
const cliPackage = '@deepseek-ai/dsh'

function readRuntime(root) {
  const manifest = [join(root, 'node_modules', cliPackage), root]
    .map(path => join(path, 'package.json'))
    .find(path => existsSync(path) && JSON.parse(readFileSync(path, 'utf8')).name === cliPackage)
  if (!manifest) return
  const { version, bin } = JSON.parse(readFileSync(manifest, 'utf8'))
  const desktop = manifest !== join(root, 'package.json')
  return { root, manifest, version, desktop, executable: bin?.dsh && resolve(dirname(manifest), bin.dsh) }
}

export function resolveDshRuntime(env = process.env) {
  if (env.DSH_DIR || env.DSH_SUPPORT_DIR || env.DSH_DESKTOP_EXECUTABLE) {
    const root = resolve(env.DSH_DIR || desktopRuntime)
    const runtime = readRuntime(root)
    if (runtime) return runtime
    throw new Error('找不到 DSH 运行时清单：' + root + '；请检查 DSH_DIR 和桌面运行时路径。')
  }

  const executables = [env.DSH_CLI, env.DSH_REAL_BIN,
    ...(env.PATH || '').split(delimiter).map(path => resolve(path, 'dsh'))]
  for (const executable of executables) {
    if (!executable || !existsSync(executable)) continue
    const path = realpathSync(executable)
    const runtime = readRuntime(dirname(dirname(path)))
    if (runtime?.executable === path) return runtime
  }

  for (const root of [desktopRuntime, '/usr/lib/node_modules/@deepseek-ai/dsh',
    '/usr/local/lib/node_modules/@deepseek-ai/dsh',
    join(homedir(), '.local/lib/node_modules/@deepseek-ai/dsh'),
    join(homedir(), '.npm-global/lib/node_modules/@deepseek-ai/dsh')]) {
    const runtime = readRuntime(root)
    if (runtime) return runtime
  }
  throw new Error('找不到 DSH 运行时；请将 dsh 加入 PATH 或设置 DSH_DIR。')
}

export function dshProfile(env = process.env) {
  return env.DSH_PROFILE || (resolveDshRuntime(env).desktop ? 'desktop' : 'web')
}

export function bundleCompatibility(runtime) {
  const { satisfies } = createRequire(runtime.manifest)('semver')
  const ranges = ['>=0.2.0-rc.2 <0.3.0-0', '>=0.3.0-rc.1 <0.4.0-0', '>=0.4.0-alpha.1 <0.5.0-0']
  const range = ranges.find(range => satisfies(runtime.version, range, { includePrerelease: true }))
  if (!range) throw new Error('未验证的 DSH 版本：' + runtime.version + '；请检查兼容范围后再生成。')
  return range
}

// Use the exported host entry with explicit paths. Its standalone entry infers
// resources/app/runtime for this unpacked Linux layout, but support lives in
// resources/runtime. Do not modify the installed application to correct it.
export function desktopCliInvocation(args, env = process.env) {
  const installation = resolveDshRuntime(env)
  if (!installation.desktop) {
    if (!installation.executable || !existsSync(installation.executable)) {
      throw new Error('找不到 DSH CLI；请检查 DSH_DIR，或通过 DSH_CLI 指定可执行文件。')
    }
    return { executable: installation.executable, args, env }
  }

  const runtime = installation.root
  const support = env.DSH_SUPPORT_DIR || join(dirname(dirname(runtime)), 'runtime')
  const manifest = join(support, 'primary-runtime/runtime.json')
  if (existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).pnpmMode === 'system'
      && !env.DSH_DESKTOP_EXECUTABLE) {
    const executable = join(support, 'cli/bin/dsh')
    for (const path of [executable, '/usr/bin/node', '/usr/bin/pnpm']) {
      if (!existsSync(path)) throw new Error('找不到桌面运行时文件：' + path)
    }
    return { executable, args, env }
  }

  const cli = join(runtime, 'node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js')
  const electron = env.DSH_DESKTOP_EXECUTABLE || '/usr/lib/deepseek-harness/deepseek-harness'
  const pnpm = join(support, 'pnpm/bin/pnpm.mjs')
  for (const path of [cli, electron, pnpm]) {
    if (!existsSync(path)) throw new Error('找不到桌面运行时文件：' + path + '；请检查 DSH_DIR、DSH_SUPPORT_DIR、DSH_DESKTOP_EXECUTABLE，或使用 Plugins 页面。')
  }
  const code = 'const {runDesktopCli} = await import(' + JSON.stringify(pathToFileURL(cli).href) + ');'
    + 'process.argv = ' + JSON.stringify([electron, cli, ...args]) + ';'
    + 'await runDesktopCli(' + JSON.stringify(runtime) + ',' + JSON.stringify(support) + ');'
  return { executable: electron, args: ['--expose-internals', '--input-type=module', '--eval', code],
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }
}
