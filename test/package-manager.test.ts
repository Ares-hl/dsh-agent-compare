import { afterAll, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { inspectProject, installArgv, isBound, managerVersionIssue } from '../src/core/project.ts'
import { createHash } from 'node:crypto'
import { MANAGED_NODE_VERSION, downloadVerified, nodeAsset, runtimeAdvice, supportedNodeVersion } from '../src/host/managed-node.ts'
import { createProjectProcess, projectCommandArgv } from '../src/host/project-process.ts'

const root = await mkdtemp(path.join(os.tmpdir(), 'ac-manager-'))
let serial = 0
afterAll(async () => { if (!path.relative(os.tmpdir(), root).startsWith('..')) await rm(root, { recursive: true, force: true }) })
async function project(manager?: unknown, locks: Record<string, string> = {}) {
  const dir = path.join(root, String(++serial)); await mkdir(dir)
  await writeFile(path.join(dir, 'package.json'), JSON.stringify({ devDependencies: { vite: 'latest' }, ...(manager === undefined ? {} : { packageManager: manager }) }))
  for (const [file, content] of Object.entries(locks)) await writeFile(path.join(dir, file), content)
  return inspectProject(dir)
}


describe('private Node.js runtime', () => {
  const runtime = { root: path.join(root, 'node'), bin: path.join(root, 'node', 'bin'), node: path.join(root, 'node', 'bin', 'node'), npm: path.join(root, 'node', 'bin', 'npm'), corepack: path.join(root, 'node', 'corepack'), version: MANAGED_NODE_VERSION }

  it('selects release assets with the official checksum built in', () => {
    expect(MANAGED_NODE_VERSION).toBe('24.23.0')
    expect(nodeAsset('win32', 'x64')).toMatchObject({ filename: 'node-v24.23.0-win-x64.zip', windows: true, sha256: '7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772' })
    expect(nodeAsset('darwin', 'arm64')?.filename).toBe('node-v24.23.0-darwin-arm64.tar.gz')
    expect(nodeAsset('linux', 'x64', true)?.filename).toBe('node-v24.23.0-linux-x64-musl.tar.gz')
    expect(nodeAsset('linux', 'arm64', true)).toBeUndefined()
    expect(nodeAsset('freebsd', 'x64')).toBeUndefined()
    expect(supportedNodeVersion('v24.23.0\n')).toBe(true)
    expect(supportedNodeVersion('v24.23.1')).toBe(false)
  })

  it('offers the install only when the package manager is missing and the install would help', () => {
    expect(runtimeAdvice({ packageManager: 'npm', commandFound: true, installable: true })).toEqual({ supported: true })
    expect(runtimeAdvice({ packageManager: 'npm', commandFound: true, runtime, installable: true })).toEqual({ supported: true, runtimeVersion: '24.23.0' })
    expect(runtimeAdvice({ packageManager: 'yarn', commandFound: false, installable: true })).toMatchObject({ supported: false, runtimeMissing: true })
    expect(runtimeAdvice({ packageManager: 'yarn', commandFound: false, installable: false })).not.toHaveProperty('runtimeMissing')
    expect(runtimeAdvice({ packageManager: 'yarn', commandFound: false, runtime, installable: true })).not.toHaveProperty('runtimeMissing')
  })

  it('falls back to the next source and accepts only the official checksum', async () => {
    const good = new TextEncoder().encode('archive')
    const asset = { filename: 'node.zip', rootName: 'node', windows: true, sha256: createHash('sha256').update(good).digest('hex') }
    const seen: string[] = []
    const progress: number[] = []
    const fetcher = (async (url: string) => {
      seen.push(url)
      if (url.startsWith('https://mirror.test')) return new Response('busy', { status: 503 })
      return new Response(good, { headers: { 'content-length': String(good.byteLength) } })
    }) as typeof fetch
    const bytes = await downloadVerified(asset, { sources: ['https://mirror.test/v', 'https://official.test/v'], fetch: fetcher, onProgress: value => progress.push(value.received) })
    expect(new TextDecoder().decode(bytes)).toBe('archive')
    expect(seen).toEqual(['https://mirror.test/v/node.zip', 'https://official.test/v/node.zip'])
    expect(progress.at(-1)).toBe(good.byteLength)

    const tampered = (async () => new Response('changed')) as unknown as typeof fetch
    await expect(downloadVerified(asset, { sources: ['https://mirror.test/v', 'https://official.test/v'], fetch: tampered })).rejects.toThrow(/mirror\.test.*校验码.*official\.test.*校验码/)
  })

  it('runs pnpm and Yarn through Corepack only when no other copy is found', () => {
    const resolution = { path: path.join(root, 'empty-path'), node: runtime.node, corepack: runtime.corepack }
    expect(projectCommandArgv(['yarn', 'install'], root, 'linux', resolution)).toEqual([runtime.node, path.join(runtime.corepack, 'yarn.js'), 'install'])
    expect(projectCommandArgv(['pnpm', '--version'], root, 'linux', resolution)).toEqual([runtime.node, path.join(runtime.corepack, 'pnpm.js'), '--version'])
    expect(() => projectCommandArgv(['yarn', 'install'], root, 'linux', { path: resolution.path })).toThrow(/没有找到项目命令 yarn/)
  })

  it('routes only project child commands through the private runtime', async () => {
    let confined: readonly string[] = []
    const prepare = createProjectProcess(
      () => ({ confine: async argv => { confined = [...argv]; return { argv: [...argv], enforcement: 'partial' } } }),
      async () => ({ PATH: 'host-path' }), undefined, () => undefined, 'auto', async () => runtime,
    )
    const result = await prepare({ argv: ['node', '--version'], cwd: root })
    expect(confined[0]).toBe(runtime.node)
    expect(result.argv[0]).toBe(runtime.node)
    expect(result.env.PATH).toBe([runtime.bin, 'host-path'].join(path.delimiter))
    expect(result.env.COREPACK_ENABLE_DOWNLOAD_PROMPT).toBe('0')
  })
})

describe('project package-manager selection', () => {
  it('requires the declared version and the correct Yarn generation', async () => {
    const modern = await project('yarn@4.18.1')
    expect(managerVersionIssue(modern, '4.18.1')).toBeUndefined()
    expect(managerVersionIssue(modern, '1.22.22')).toMatch(/未请求模型/)
    expect(managerVersionIssue(modern, undefined)).toMatch(/未报告/)
    expect(managerVersionIssue(await project(undefined, { 'yarn.lock': '__metadata:\n  version: 8\n' }), '1.22.22')).toMatch(/格式/)
  })
  it('reports the native Windows pnpm lock limitation without blocking Linux', async () => {
    const pnpm = await project('pnpm@12.16.1')
    expect(managerVersionIssue(pnpm, '12.16.1', 'win32')).toMatch(/存储锁.*不会放宽/)
    expect(managerVersionIssue(pnpm, '12.16.1', 'linux')).toBeUndefined()
  })
  it('uses an explicit supported declaration when several lockfiles remain', async () => {
    expect(await project('pnpm@12.16.1+sha512.abc123', { 'pnpm-lock.yaml': 'lockfileVersion: 9', 'package-lock.json': '{}' })).toMatchObject({ kind: 'vite', packageManager: 'pnpm', packageManagerVersion: '12.16.1', packageManagerSpec: 'pnpm@12.16.1+sha512.abc123', lockfile: 'pnpm-lock.yaml' })
  })
  it('rejects ambiguous locks and declared-manager conflicts', async () => {
    expect(await project(undefined, { 'pnpm-lock.yaml': '', 'yarn.lock': '' })).toMatchObject({ kind: 'unsupported', reason: expect.stringMatching(/多个/) })
    expect(await project('yarn@4.18.1', { 'package-lock.json': '{}' })).toMatchObject({ kind: 'unsupported', reason: expect.stringMatching(/yarn.lock/) })
  })
  it.each([null, 4, {}, 'bun@1.3.0', 'pnpm@latest', 'yarn@https://example.invalid/tool.js'])('does not silently reinterpret unsupported declaration %j', async manager => {
    expect(await project(manager)).toMatchObject({ kind: 'unsupported' })
  })
  it('distinguishes modern and classic Yarn locks without requiring a declaration', async () => {
    const modern = await project(undefined, { 'yarn.lock': '# Yarn lock\n__metadata:\n  version: 8\n' })
    const classic = await project(undefined, { 'yarn.lock': '# yarn lockfile v1\n' })
    expect(installArgv(modern)).toEqual({ argv: ['yarn', 'install', '--immutable'], frozen: true })
    expect(installArgv(classic)).toEqual({ argv: ['yarn', 'install', '--frozen-lockfile'], frozen: true })
  })
  it('warns about unverified modern dependency layouts before task submission', async () => {
    expect((await project('yarn@4.18.1', { 'yarn.lock': '__metadata:\n  version: 8\n' })).warning).toMatch(/PnP.*TypeScript 7/)
    expect((await project('yarn@4.18.1', { 'yarn.lock': '__metadata:\n  version: 8\n', '.yarnrc.yml': 'nodeLinker: node-modules\n' })).warning).toBeUndefined()
  })
  it('rejects a lock from another Yarn generation before installation', async () => {
    expect(await project('yarn@1.22.22', { 'yarn.lock': '__metadata:\n  version: 8\n' })).toMatchObject({ kind: 'unsupported', reason: expect.stringMatching(/格式/) })
    expect(await project('yarn@4.18.1', { 'yarn.lock': '# yarn lockfile v1\n' })).toMatchObject({ kind: 'unsupported' })
  })
  it('does not claim a lockless installation is frozen', async () => {
    const pnpm = installArgv(await project('pnpm@12.16.1')), yarn = installArgv(await project('yarn@4.18.1'))
    expect(pnpm.frozen).toBe(false); expect(pnpm.argv).not.toContain('--frozen-lockfile')
    expect(yarn.frozen).toBe(false); expect(yarn.argv).not.toContain('--immutable')
  })
  it.each(['pnpm-workspace.yaml', '.npmrc', '.yarnrc.yml', '.yarn/releases/yarn-4.cjs', '.yarn/plugins/custom.cjs', '.yarn/patches/library.patch'])('binds execution policy %s to the shared acceptance', file => {
    expect(isBound(file)).toBe(true)
  })
})
