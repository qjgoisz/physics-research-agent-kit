import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, chmodSync, cpSync, symlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

import { bundleCompatibility, resolveDshRuntime } from '../dsh-research-preset-v2/scripts/desktop-cli.mjs'

const runtime = resolveDshRuntime()
const runtimeRequire = createRequire(runtime.manifest)
const bundleIds = ['dsh-research-preset-v2', 'dsh-safe-maintenance-preset-v2']
const presetIds = ['research', 'research-explore', 'research-numerics', 'research-writing', 'safe-maintenance']
const { satisfies } = runtimeRequire('semver')
const yaml = runtimeRequire('js-yaml')
const schema = yaml.JSON_SCHEMA.extend([new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: value => value })])

for (const id of bundleIds) {
  test(id + ': generated persona and series-specific compatibility', () => {
    const patch = readFileSync(resolve(id, 'dist/bundle/cordis.patch.yml'), 'utf8')
    assert.doesNotMatch(patch, /\{\{\s*cwd\s*\}\}|^\s*suffix:/m)
    const presets = yaml.load(patch, { schema })[0].insert
    const ids = id === 'dsh-research-preset-v2'
      ? ['research', 'research-explore', 'research-numerics', 'research-writing']
      : ['safe-maintenance']
    assert.deepEqual(presets.map(row => row.config.id), ids)
    for (const preset of presets) {
      const subagents = preset.config.plugins.flatMap(row => Array.isArray(row.config) ? row.config : [row])
      assert.equal(subagents.filter(row => row.name === '@deepseek-ai/dsh-tool-subagent-control').length, 1)
      const personas = preset.config.plugins.filter(row => row.id === 'persona')
      assert.equal(personas.length, 1)
      assert.ok(personas[0].config.prefix.length > 100)
    }
    assert.doesNotMatch(patch, /dsh-tool-subagent-control\/list-agents|tool-subagent-list-agents/)
    const pkg = JSON.parse(readFileSync(resolve(id, 'dist/bundle/package.json')))
    const range = pkg.dsh.engines.dsh
    assert.equal(pkg.peerDependencies['@deepseek-ai/dsh'], range)
    const supportedRanges = ['0.2.0-rc.2', '0.3.0-rc.1', '0.4.0-alpha.1']
      .map(version => bundleCompatibility({ ...runtime, version }))
    assert.ok(supportedRanges.includes(range), range)
  })
  test(id + ': reject inherited unregistered cwd before writing dist', () => {
    const runtime = mkdtempSync(resolve('tests/.dsh-test-'))
    writeFileSync(join(runtime, 'package.json'), '{"name":"@deepseek-ai/dsh","version":"0.3.0-rc.1"}')
    const presets = join(runtime, 'node_modules/@deepseek-ai/dsh-web-app/presets')
    mkdirSync(presets, { recursive: true })
    writeFileSync(join(presets, 'standard.patch.yml'), 'suffix: Your working directory is {{cwd}}.\n')
    const before = readFileSync(resolve(id, 'dist/bundle/cordis.patch.yml'), 'utf8')
    const result = spawnSync(process.execPath, [resolve(id, 'scripts/regenerate.mjs')], {
      env: { ...process.env, DSH_DIR: runtime }, encoding: 'utf8',
    })
    assert.ifError(result.error)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /standard 预设含未注册变量/)
    assert.equal(readFileSync(resolve(id, 'dist/bundle/cordis.patch.yml'), 'utf8'), before)
  })
  test(id + ': CLI matches the discovered installation', async () => {
    const { desktopCliInvocation, dshProfile } = await import('../' + id + '/scripts/desktop-cli.mjs')
    const env = { ...process.env, DSH_PROFILE: '' }
    const call = desktopCliInvocation(['--help'], env)
    assert.equal(dshProfile(env), runtime.desktop ? 'desktop' : 'web')
    if (!runtime.desktop) {
      assert.equal(call.executable, runtime.executable)
      assert.deepEqual(call.args, ['--help'])
      const pnpm = spawnSync('pnpm', ['--version'], { env, encoding: 'utf8' })
      assert.equal(pnpm.status, 0, pnpm.stderr)
    } else if (call.env.ELECTRON_RUN_AS_NODE === '1') {
      assert.match(call.args.at(-1), /runDesktopCli/)
      assert.ok(!call.args.at(-1).includes('/resources/app/runtime'))
    }
    const result = spawnSync(call.executable, call.args, { env: call.env, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /plugin/)
    assert.throws(() => desktopCliInvocation([], { DSH_DIR: '/nonexistent-dsh' }), /找不到 DSH 运行时清单/)
  })
  test(id + ': isolated migration and plugin CLI delegation', () => {
    const home = mkdtempSync(resolve('tests/.dsh-test-'))
    const profile = join(home, 'profiles/desktop')
    mkdirSync(profile, { recursive: true })
    writeFileSync(join(profile, 'package.json'), '{}')
    const target = join(profile, 'cordis.patch.yml')
    const retained = '# user config\n- unrelated: true\n'
    writeFileSync(target, retained + '# BEGIN ' + id + ' — generated\n- insert: []\n# END ' + id + '\n')
    const cli = join(home, 'mock-cli.mjs')
    writeFileSync(cli, '#!/usr/bin/env node\nimport {writeFileSync} from "node:fs";writeFileSync(process.env.DSH_HOME+"/args.json",JSON.stringify(process.argv.slice(2)));')
    chmodSync(cli, 0o755)
    const preset = join(home, id)
    cpSync(resolve(id), preset, { recursive: true })
    const run = (script, args = []) => spawnSync(process.execPath, [join(preset, 'scripts', script), ...args], {
      env: { ...process.env, DSH_HOME: home, DSH_PROFILE: 'desktop', DSH_CLI: cli }, encoding: 'utf8',
    })
    assert.notEqual(run('install.mjs').status, 0)
    assert.equal(run('migrate-legacy.mjs').status, 0)
    assert.equal(readFileSync(target, 'utf8'), retained)
    assert.equal(readdirSync(profile).filter(x => x.endsWith('.bak')).length, 1)
    assert.equal(run('migrate-legacy.mjs').status, 0)
    assert.equal(readdirSync(profile).filter(x => x.endsWith('.bak')).length, 1)
    assert.equal(run('install.mjs').status, 0)
    assert.deepEqual(JSON.parse(readFileSync(join(home, 'args.json'))), ['plugin', '--profile', 'desktop', 'add', join(home, 'local-bundles', id)])
    const pkg = JSON.parse(readFileSync(join(home, 'local-bundles', id, 'package.json')))
    assert.equal(pkg.name, '@local/' + id)
    assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
    assert.equal(readFileSync(target, 'utf8'), retained)
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { [pkg.name]: 'file:test' }, dsh: { profile: { bundles: [pkg.name] } } }))
    const packageDir = join(profile, 'node_modules', '@local')
    mkdirSync(packageDir, { recursive: true })
    symlinkSync(join(home, 'local-bundles', id), join(packageDir, id))
    assert.equal(run('check.mjs').status, 0)
    const bundleManifest = join(home, 'local-bundles', id, 'package.json')
    writeFileSync(bundleManifest, JSON.stringify({ ...pkg, dsh: { ...pkg.dsh, engines: { dsh: '1.0.0' } } }))
    assert.match(run('check.mjs').stderr, /当前 DSH 为/)
    writeFileSync(join(home, 'args.json'), '[]')
    assert.equal(run('install.mjs').status, 0)
    assert.deepEqual(JSON.parse(readFileSync(join(home, 'args.json'))), [])
    assert.equal(run('check.mjs').status, 0)
    assert.equal(run('install.mjs', ['--uninstall']).status, 0)
    assert.deepEqual(JSON.parse(readFileSync(join(home, 'args.json'))), ['plugin', '--profile', 'desktop', 'remove', pkg.name])
    assert.equal(readFileSync(target, 'utf8'), retained)
    writeFileSync(target, retained + '# BEGIN ' + id + '\n')
    assert.notEqual(run('migrate-legacy.mjs').status, 0)
    assert.equal(readFileSync(target, 'utf8'), retained + '# BEGIN ' + id + '\n')
  })
}

test('the 0.2, 0.3 and 0.4 compatibility ranges do not cross series', () => {
  const legacy = bundleCompatibility({ ...runtime, version: '0.2.2-rc.1' })
  for (const version of ['0.2.0-rc.2', '0.2.0', '0.2.1-rc.2', '0.2.2-rc.1']) {
    assert.ok(satisfies(version, legacy, { includePrerelease: true }), version)
  }
  for (const version of ['0.2.0-rc.1', '0.3.0-rc.1']) {
    assert.ok(!satisfies(version, legacy, { includePrerelease: true }), version)
  }
  const current = bundleCompatibility({ ...runtime, version: '0.3.0-rc.1' })
  for (const version of ['0.3.0-rc.1', '0.3.0', '0.3.1-rc.1']) {
    assert.ok(satisfies(version, current, { includePrerelease: true }), version)
  }
  for (const version of ['0.2.2-rc.1', '0.3.0-alpha.1', '0.4.0-rc.1', '0.4.0', '1.0.0']) {
    assert.ok(!satisfies(version, current, { includePrerelease: true }), version)
  }
  const next = bundleCompatibility({ ...runtime, version: '0.4.0-alpha.1' })
  assert.equal(next, '>=0.4.0-alpha.1 <0.5.0-0')
  assert.throws(() => bundleCompatibility({ ...runtime, version: '0.5.0' }), /未验证的 DSH 版本/)
})

test('standalone 0.3/0.4 installs, refreshes and removes both bundles in an isolated Web profile', {
  skip: runtime.desktop || !satisfies(runtime.version, '>=0.3.0-rc.1 <0.5.0-0', { includePrerelease: true }),
}, () => {
  const home = mkdtempSync(resolve('tests/.dsh-test-'))
  const env = {
    ...process.env,
    DSH_DIR: runtime.root,
    DSH_HOME: home,
    DSH_PROFILE: '',
    DSH_CLI: '',
    XDG_CONFIG_HOME: join(home, 'config'),
    XDG_CACHE_HOME: join(home, 'cache'),
    XDG_DATA_HOME: join(home, 'data'),
    XDG_STATE_HOME: join(home, 'state'),
    XDG_RUNTIME_DIR: join(home, 'run'),
    PNPM_HOME: join(home, 'pnpm'),
    npm_config_store_dir: join(home, 'pnpm-store'),
  }
  mkdirSync(env.XDG_RUNTIME_DIR, { mode: 0o700 })
  const run = (command, args) => {
    const result = spawnSync(command, args, { encoding: 'utf8', env, timeout: 30000 })
    assert.ifError(result.error)
    assert.equal(result.status, 0, result.stderr || result.stdout)
    return result.stdout
  }
  const dump = () => run(runtime.executable, ['--profile', 'web', '--dump-config'])
  dump()
  const profilePatch = join(home, 'profiles/web/cordis.patch.yml')
  const original = readFileSync(profilePatch, 'utf8')
  for (const id of bundleIds) {
    cpSync(resolve(id), join(home, id), { recursive: true })
    run(process.execPath, [join(home, id, 'scripts/install.mjs')])
    run(process.execPath, [join(home, id, 'scripts/check.mjs')])
  }
  const installed = dump()
  for (const id of presetIds) assert.match(installed, new RegExp(`^- id: preset-${id}$`, 'm'))

  const profileFiles = ['package.json', 'pnpm-lock.yaml'].map(file => join(home, 'profiles/web', file))
  const beforeRefresh = profileFiles.map(file => readFileSync(file, 'utf8'))
  for (const id of bundleIds) {
    const bundlePath = join(home, 'local-bundles', id, 'package.json')
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'))
    bundle.dsh.engines.dsh = bundle.peerDependencies['@deepseek-ai/dsh'] =
      bundleCompatibility({ ...runtime, version: '0.2.2-rc.1' })
    writeFileSync(bundlePath, JSON.stringify(bundle))
  }
  const incompatible = dump()
  for (const id of presetIds) assert.doesNotMatch(incompatible, new RegExp(`^- id: preset-${id}$`, 'm'))
  for (const id of bundleIds) {
    run(process.execPath, [join(home, id, 'scripts/install.mjs')])
    run(process.execPath, [join(home, id, 'scripts/check.mjs')])
  }
  assert.deepEqual(profileFiles.map(file => readFileSync(file, 'utf8')), beforeRefresh)
  const refreshed = dump()
  for (const id of presetIds) assert.match(refreshed, new RegExp(`^- id: preset-${id}$`, 'm'))

  for (const id of bundleIds) {
    run(process.execPath, [join(home, id, 'scripts/install.mjs'), '--uninstall'])
    assert.ok(existsSync(join(home, 'local-bundles', id, 'package.json')))
  }
  const removed = dump()
  for (const id of presetIds) assert.doesNotMatch(removed, new RegExp(`^- id: preset-${id}$`, 'm'))
  assert.equal(readFileSync(profilePatch, 'utf8'), original)
})
