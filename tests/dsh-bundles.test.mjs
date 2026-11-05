import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, chmodSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const runtimeRequire = createRequire('/usr/lib/deepseek-harness/resources/app/dsh/node_modules/noop.js')
const { satisfies } = runtimeRequire('semver')
const yaml = runtimeRequire('js-yaml')
const schema = yaml.JSON_SCHEMA.extend([new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: value => value })])

for (const id of ['dsh-research-preset-v2', 'dsh-safe-maintenance-preset-v2']) {
  test(id + ': generated persona and compatibility across 0.2 releases', () => {
    const patch = readFileSync(resolve(id, 'dist/bundle/cordis.patch.yml'), 'utf8')
    assert.doesNotMatch(patch, /\{\{\s*cwd\s*\}\}|^\s*suffix:/m)
    const presets = yaml.load(patch, { schema })[0].insert
    const ids = id === 'dsh-research-preset-v2'
      ? ['research', 'research-explore', 'research-numerics', 'research-writing']
      : ['safe-maintenance']
    assert.deepEqual(presets.map(row => row.config.id), ids)
    for (const preset of presets) {
      const subagents = preset.config.plugins.flatMap(row => Array.isArray(row.config) ? row.config : [])
      assert.equal(subagents.filter(row => row.name === '@deepseek-ai/dsh-tool-subagent-control').length, 1)
      const personas = preset.config.plugins.filter(row => row.id === 'persona')
      assert.equal(personas.length, 1)
      assert.ok(personas[0].config.prefix.length > 100)
    }
    assert.doesNotMatch(patch, /dsh-tool-subagent-control\/list-agents|tool-subagent-list-agents/)
    const pkg = JSON.parse(readFileSync(resolve(id, 'dist/bundle/package.json')))
    const range = pkg.dsh.engines.dsh
    assert.equal(pkg.peerDependencies['@deepseek-ai/dsh'], range)
    for (const version of ['0.2.0-rc.2', '0.2.0', '0.2.1-rc.2', '0.2.1', '0.2.2-rc.1']) {
      assert.ok(satisfies(version, range, { includePrerelease: true }), version)
    }
    for (const version of ['0.2.0-rc.1', '0.3.0-alpha.1', '0.3.0', '1.0.0']) {
      assert.ok(!satisfies(version, range, { includePrerelease: true }), version)
    }
  })
  test(id + ': reject inherited unregistered cwd before writing dist', () => {
    const runtime = mkdtempSync(resolve('tests/.dsh-test-'))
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
  test(id + ': explicit desktop support path', async () => {
    const { desktopCliInvocation } = await import('../' + id + '/scripts/desktop-cli.mjs')
    const call = desktopCliInvocation(['--help'])
    assert.ok(call.args.at(-1).includes(process.env.DSH_SUPPORT_DIR || '/resources/runtime'))
    assert.ok(!call.args.at(-1).includes('/resources/app/runtime'))
    const result = spawnSync(call.executable, call.args, { env: call.env, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /plugin/)
    const version = spawnSync(call.executable, ['--expose-internals', join(process.env.DSH_SUPPORT_DIR || '/usr/lib/deepseek-harness/resources/runtime', 'pnpm/bin/pnpm.mjs'), '--version'], { env: call.env, encoding: 'utf8' })
    assert.equal(version.status, 0, version.stderr)
    assert.match(version.stdout, /\d+\.\d+/)
    assert.throws(() => desktopCliInvocation([], { DSH_SUPPORT_DIR: '/nonexistent-support' }), /找不到桌面运行时/)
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
    const run = (script, args = []) => spawnSync(process.execPath, [resolve(id, 'scripts', script), ...args], {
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
    assert.equal(run('check.mjs').status, 0)
    assert.equal(run('install.mjs', ['--uninstall']).status, 0)
    assert.deepEqual(JSON.parse(readFileSync(join(home, 'args.json'))), ['plugin', '--profile', 'desktop', 'remove', pkg.name])
    assert.equal(readFileSync(target, 'utf8'), retained)
    writeFileSync(target, retained + '# BEGIN ' + id + '\n')
    assert.notEqual(run('migrate-legacy.mjs').status, 0)
    assert.equal(readFileSync(target, 'utf8'), retained + '# BEGIN ' + id + '\n')
  })
}
