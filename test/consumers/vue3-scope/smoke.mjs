/**
 * Vue3 + vue-page-scope@0.2.0 消费端核心 Gate
 *
 * 关键：runtime 从 node_modules 解析（真实 .tgz 安装产物），
 * 不引用仓库内部 src 路径 —— 证明"发布出去的东西"能被 OfferFlow 直接用。
 *
 * 覆盖：registerPlugin / tasks(init,enter,manual) / canRun / reset /
 *       deps / $task.run / $task.abort / $loading 全路径恢复 /
 *       AbortSignal 透传与竞态 / 生命周期 enter,leave,destroy,重入。
 *
 * 运行：node smoke.mjs
 */
import './setup-dom.mjs'

import { createApp, h, watch, nextTick } from 'vue'
import { definePageScope, injectPageScope, registerPlugin } from 'vue-page-scope'
import taskPlugin from 'vue-page-runtime'

// ---- 断言 ----
let pass = 0, fail = 0
const failures = []
function check (label, cond, detail) {
  if (cond) { pass++; console.log('    ✓ ' + label) }
  else { fail++; failures.push({ label, detail }); console.log('    ✗ ' + label + (detail ? '  → ' + detail : '')) }
}

const onErrorLog = []
registerPlugin(taskPlugin.create({
  onError (err, key, host) { onErrorLog.push({ hostId: host && host.$id, key, msg: err && err.message }) }
}))

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
async function flush () { await nextTick(); await tick(); await tick(); await tick() }

// 可控延迟 + 可 abort 的异步任务（模拟 fetch(url,{signal})）
function abortableDelay (ms, signal, tag) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(makeAbortError()); return }
    const t = setTimeout(() => resolve(tag), ms)
    if (signal) signal.addEventListener('abort', () => {
      clearTimeout(t); reject(makeAbortError())
    })
  })
}
function makeAbortError () { const e = new Error('aborted'); e.name = 'AbortError'; return e }

function mountScope (useScope) {
  let scope = null
  const Page = { setup () { scope = useScope(); return () => h('div', 'page') } }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp(Page)
  app.mount(host)
  return { app, getScope: () => scope }
}

// ============================================================================
// A — 安装/注册 + trigger init/enter/manual + $loading 基础恢复
// ============================================================================
async function testA () {
  console.log('\nA — 注册 / trigger / loading 基础')
  const order = []
  let initSignalSeen = false
  const useScope = definePageScope('vpr-c-A', {
    source: () => ({ list: [] }),
    state: () => ({ kw: '' }),
    tasks: {
      boot:   { trigger: 'init',   async run () { order.push('init') } },
      search: { trigger: 'enter',  async run ({ signal }) { initSignalSeen = !!signal; order.push('enter'); this.$source.list = [this.kw] } },
      more:   { trigger: 'manual', async run () { order.push('manual'); this.$source.list = ['manual'] } }
    }
  })
  const { app, getScope } = mountScope(useScope)
  const scope = getScope()
  check('useScope 返回 scope 对象', !!scope && typeof scope === 'object')
  check('install 挂载 $task.run/$task.abort',
    typeof scope.$task.run === 'function' && typeof scope.$task.abort === 'function')

  const tr = []
  const stop = watch(() => scope.$loading.search, (v) => tr.push(v), { flush: 'sync' })
  await flush()

  check('trigger:init 执行一次', order.filter(x => x === 'init').length === 1, order.join(','))
  check('trigger:enter 执行', order.includes('enter'))
  check('init 在 enter 之前', order.indexOf('init') < order.indexOf('enter'))
  check('trigger:manual 不自动执行', !order.includes('manual'))
  check('run 收到 AbortSignal（非 null）', initSignalSeen === true)
  check('$loading.search 跳变 true→false', JSON.stringify(tr) === '[true,false]', JSON.stringify(tr))
  check('$loading.search 最终 false', scope.$loading.search === false)

  await scope.$task.run('more')
  await flush()
  check('$task.run(manual) 手动可触发', order.includes('manual') && JSON.stringify(scope.$source.list) === '["manual"]')
  check('无 onError', onErrorLog.filter(e => e.hostId === scope.$id).length === 0)
  stop(); app.unmount()
}

// ============================================================================
// B — canRun / reset(幂等) / deps 语义
// ============================================================================
async function testB () {
  console.log('\nB — canRun / reset / deps')
  let runCount = 0, resetCount = 0, childRun = 0
  const useScope = definePageScope('vpr-c-B', {
    source: () => ({ opts: ['stale'], child: null }),
    state: () => ({ pid: '' }),
    tasks: {
      prereq: { trigger: 'manual', canRun () { return Boolean(this.pid) }, async run () { childRun++; this.$source.child = 'ready' } },
      load:   { trigger: 'manual', deps: ['prereq'],
        canRun () { return Boolean(this.pid) },
        reset () { resetCount++; this.$source.opts = [] },
        async run () { runCount++; this.$source.opts = ['v1'] } }
    }
  })
  const { app, getScope } = mountScope(useScope)
  const scope = getScope()
  await flush()

  const r1 = await scope.$task.run('load')
  await flush()
  check('canRun=false → run 不执行', runCount === 0, 'run=' + runCount)
  check('canRun=false → reset 执行', resetCount === 1, 'reset=' + resetCount)
  check('canRun=false → opts 被 reset 清空', JSON.stringify(scope.$source.opts) === '[]')
  check('canRun=false → $task.run resolve undefined', r1 === undefined)
  check('canRun=false → 不触发 onError', onErrorLog.filter(e => e.hostId === scope.$id).length === 0)

  // reset 幂等：再 skip 一次不炸、opts 仍 []
  await scope.$task.run('load'); await flush()
  check('reset 幂等（再 skip opts 仍 []）', JSON.stringify(scope.$source.opts) === '[]' && resetCount === 2)

  // 满足条件：deps(prereq) 先跑，再跑 load
  scope.pid = 'p1'
  const r2 = await scope.$task.run('load')
  await flush()
  check('canRun=true → deps(prereq) 先执行', childRun === 1 && scope.$source.child === 'ready')
  check('canRun=true → load.run 执行', runCount === 1, 'run=' + runCount)
  check('canRun=true → opts=["v1"]', JSON.stringify(scope.$source.opts) === '["v1"]')
  check('$loading.load 最终 false', scope.$loading.load === false)
  check('$task.run 返回 run 结果透传', r2 === undefined) // run 无返回

  app.unmount()
}

// ============================================================================
// C — AbortSignal 透传 / 重复 run 终止旧任务 / 迟到 Promise 不污染 / loading 恢复
// ============================================================================
async function testC () {
  console.log('\nC — AbortSignal / 竞态 / loading 全路径')
  let latest = null, aborts = 0
  const useScope = definePageScope('vpr-c-C', {
    source: () => ({ data: null }),
    state: () => ({ q: 'a' }),
    tasks: {
      fetchData: { trigger: 'manual',
        async run ({ signal }) {
          const q = this.q
          check.signalSeen = check.signalSeen || (signal instanceof (globalThis.AbortSignal || Object))
          try {
            const res = await abortableDelay(30, signal, q)
            latest = res
            this.$source.data = res       // 迟到 Promise 若被 abort 会 reject，不会走到这里
            return res
          } catch (e) { if (e.name === 'AbortError') aborts++; throw e }
        } }
    }
  })
  const { app, getScope } = mountScope(useScope)
  const scope = getScope()
  await flush()

  // 快速连发两次：第一次应被 abort，第二次生效
  scope.q = 'first'; const p1 = scope.$task.run('fetchData')
  await tick(5)
  scope.q = 'second'; const p2 = scope.$task.run('fetchData')
  await Promise.allSettled([p1, p2]); await flush()

  check('run 收到真实 AbortSignal 实例', check.signalSeen === true)
  check('重复 run 终止旧任务（旧 fetch 被 abort）', aborts >= 1, 'aborts=' + aborts)
  check('迟到(被abort)的 Promise 不污染 $source.data', scope.$source.data === 'second', String(scope.$source.data))
  check('竞态后 $loading.fetchData 恢复 false', scope.$loading.fetchData === false)

  // leave 终止：run 中途 leave
  scope.q = 'onleave'; const p3 = scope.$task.run('fetchData')
  await tick(5)
  scope.$leave()
  await Promise.allSettled([p3]); await flush()
  check('leave 终止进行中的任务', aborts >= 2, 'aborts=' + aborts)
  check('leave 后 $loading 恢复 false', scope.$loading.fetchData === false)

  // destroy 终止
  scope.$enter() // 重新进入以便再次运行
  scope.q = 'ondestroy'; const p4 = scope.$task.run('fetchData')
  await tick(5)
  app.unmount() // → destroy
  await Promise.allSettled([p4]); await flush()
  check('destroy 终止进行中的任务', aborts >= 3, 'aborts=' + aborts)
  check('destroy 后 $loading 恢复 false', scope.$loading.fetchData === false)
  check('destroy 后 $disposed=true', scope.$disposed === true)
}

// ============================================================================
// D — 生命周期重入 / error 路径 loading 恢复 / canRun skip loading 不开
// ============================================================================
async function testD () {
  console.log('\nD — 重入 / error / skip loading')
  let enterRuns = 0
  const useScope = definePageScope('vpr-c-D', {
    source: () => ({ n: 0 }),
    state: () => ({ ok: true }),
    tasks: {
      onEnter: { trigger: 'enter', async run () { enterRuns++; this.$source.n++ } },
      willFail: { trigger: 'manual', async run () { throw new Error('boom') } },
      guarded: { trigger: 'manual', canRun () { return this.ok }, async run () {} }
    }
  })
  const { app, getScope } = mountScope(useScope)
  const scope = getScope()
  await flush()
  check('首次 enter 执行一次', enterRuns === 1, 'enterRuns=' + enterRuns)

  // 重入（leave→enter）不重复 init，但 enter 再跑
  scope.$leave(); await flush()
  scope.$enter(); await flush()
  check('重入后 enter 再次执行（无重复 lifecycle 泄漏）', enterRuns === 2, 'enterRuns=' + enterRuns)

  // error 路径：loading 恢复 + onError 收到
  const before = onErrorLog.length
  const rf = await scope.$task.run('willFail')
  await flush()
  check('run 抛错 → $loading.willFail 恢复 false', scope.$loading.willFail === false)
  check('run 抛错 → onError 收到', onErrorLog.length === before + 1 && onErrorLog[onErrorLog.length-1].msg === 'boom')
  check('run 抛错 → $task.run resolve undefined（不 reject）', rf === undefined)

  // canRun=false skip：loading 不开、最终 false
  scope.ok = false
  const trg = []
  const stop = watch(() => scope.$loading.guarded, v => trg.push(v), { flush: 'sync' })
  await scope.$task.run('guarded'); await flush()
  check('canRun=false skip：$loading.guarded 从不置 true', !trg.includes(true), JSON.stringify(trg))
  check('canRun=false skip：$loading.guarded 最终 false', scope.$loading.guarded === false)
  stop(); app.unmount()
}

// ============================================================================
await testA(); await testB(); await testC(); await testD()

console.log('\n' + '='.repeat(64))
const vueVer = (await import('vue/package.json', { with: { type: 'json' } })).default.version
const scopeVer = (await import('vue-page-scope/package.json', { with: { type: 'json' } })).default.version
const rtVer = (await import('vue-page-runtime/package.json', { with: { type: 'json' } })).default.version
console.log('VUE3 CONSUMER GATE: ' + pass + ' passed, ' + fail + ' failed')
console.log('vue@' + vueVer + ' | vue-page-scope@' + scopeVer + ' | vue-page-runtime@' + rtVer + ' (from node_modules)')
if (failures.length) { console.log('\nFAILURES:'); failures.forEach(f => console.log('  ' + f.label + (f.detail ? '\n      ' + f.detail : ''))) }
console.log('='.repeat(64))
process.exit(fail === 0 ? 0 : 1)
