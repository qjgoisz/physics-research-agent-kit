#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { createRequire } from 'node:module'
import { dshProfile, resolveDshRuntime } from './desktop-cli.mjs'
const root = dirname(dirname(fileURLToPath(import.meta.url)))
const bundle = JSON.parse(readFileSync(join(root, 'dist/bundle/package.json')))
const profile = dshProfile()
if (!/^[a-zA-Z0-9_-]+$/.test(profile)) throw new Error('非法 profile')
const dir = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'profiles', profile)
const manifest = JSON.parse(readFileSync(join(dir, 'package.json')))
if (!manifest.dependencies?.[bundle.name] || !manifest.dsh?.profile?.bundles?.includes(bundle.name)) throw new Error('插件未同时登记依赖并启用')
const patch = join(dir, 'cordis.patch.yml')
if (existsSync(patch) && readFileSync(patch, 'utf8').includes('# BEGIN ' + bundle.name.slice(7))) throw new Error('仍存在旧补丁')
const installedManifest = join(dir, 'node_modules', bundle.name, 'package.json')
if (!existsSync(installedManifest)) throw new Error('找不到已登记插件的实际文件：' + installedManifest)
const installed = JSON.parse(readFileSync(installedManifest, 'utf8'))
const runtime = resolveDshRuntime()
const { satisfies } = createRequire(runtime.manifest)('semver')
const range = installed.dsh?.engines?.dsh
if (!range || !satisfies(runtime.version, range, { includePrerelease: true })) {
  throw new Error(`已登记的 ${bundle.name} 声明兼容 ${range || '未知版本'}，当前 DSH 为 ${runtime.version}；请重新安装或更新本地 bundle。`)
}
console.log('版本兼容、已登记并启用：' + bundle.name + '；静态检查不代表加载成功，请新建会话验证。')
