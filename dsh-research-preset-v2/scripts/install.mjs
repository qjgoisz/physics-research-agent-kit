#!/usr/bin/env node
import { existsSync, readFileSync, mkdirSync, mkdtempSync, copyFileSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { desktopCliInvocation, dshProfile } from './desktop-cli.mjs'
const root = dirname(dirname(fileURLToPath(import.meta.url)))
const id = JSON.parse(readFileSync(join(root, 'package.json'))).name
const home = process.env.DSH_HOME || join(homedir(), '.dsh')
const profile = dshProfile()
if (!/^[a-zA-Z0-9_-]+$/.test(profile)) throw new Error('非法 profile')
const profileDir = join(home, 'profiles', profile)
const patch = join(profileDir, 'cordis.patch.yml')
if (existsSync(patch) && readFileSync(patch, 'utf8').includes('# BEGIN ' + id)) throw new Error('发现旧补丁；先执行 node scripts/migrate-legacy.mjs。')
const profileManifest = join(profileDir, 'package.json')
if (!existsSync(profileManifest)) throw new Error(`请先启动 DSH 初始化 profile ${profile}，再完全退出。`)
const run = (cmd, args, env = process.env) => {
  const result = spawnSync(cmd, args, { stdio: 'inherit', env })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
const uninstall = process.argv.includes('--uninstall')
const dest = join(home, 'local-bundles', id)
const packageName = '@local/' + id
const installed = join(profileDir, 'node_modules', packageName)
const manifest = JSON.parse(readFileSync(profileManifest, 'utf8'))
const refresh = !uninstall && manifest.dependencies?.[packageName] && manifest.dsh?.profile?.bundles?.includes(packageName)
  && existsSync(installed) && existsSync(dest) && realpathSync(installed) === realpathSync(dest)
const args = ['plugin', '--profile', profile, uninstall ? 'remove' : 'add', uninstall ? packageName : dest]
let invocation
if (!refresh) {
  invocation = process.env.DSH_CLI
    ? { executable: process.env.DSH_CLI, args, env: process.env }
    : desktopCliInvocation(args)
}
if (!uninstall) {
  run(process.execPath, [join(root, 'scripts', 'regenerate.mjs')])
  mkdirSync(dest, { recursive: true })
  const staging = mkdtempSync(join(dest, '.update-'))
  const files = ['cordis.patch.yml', 'package.json']
  try {
    for (const file of files) copyFileSync(join(root, 'dist/bundle', file), join(staging, file))
    // Publish compatibility only after the corresponding patch is in place.
    for (const file of files) renameSync(join(staging, file), join(dest, file))
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}
if (refresh) {
  console.log('已更新登记在当前 profile 的本地 bundle；重启并新建会话验证。')
} else {
  run(invocation.executable, invocation.args, invocation.env)
  console.log('插件管理命令完成；重启并新建会话验证。卸载保留本地 bundle 文件。')
}
