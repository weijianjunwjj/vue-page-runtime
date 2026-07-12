/**
 * Vue2 + vue-page-store@0.5.x 回归夹具
 *
 * 目的：证明本轮 metadata 修改（peer 放宽 + optional）没有破坏既有 Vue2 路径。
 * runtime 从 node_modules 解析（真实 .tgz 安装产物）。
 *
 * 驱动：new Vue({}) → useStore(vm) → vm.$emit('hook:mounted'/'hook:beforeDestroy')
 * 重点：ctx.Vue（Vue.set）适配分支、$loading 响应式、trigger/canRun/abort。
 *
 * 运行：node smoke.mjs
 */
import Vue from 'vue'
import { definePageStore, registerPlugin } from 'vue-page-store'
import taskPlugin from 'vue-page-runtime'

Vue.config.productionTip = false
Vue.config.devtools = false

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
async function flush () { await tick(); await tick(); await tick() }

let _uid = 0
function makeStore (options) {
  const id = 'vpr-v2-' + (++_uid)
  const useStore = definePageStore(id, options)
  const vm = new Vue({})
  const store = useStore(vm)
  return { id, vm, store }
}

// ============================================================================
async function run () {
  console.log('\nVue2 回归 — ctx.Vue 适配 / trigger / canRun / abort / loading')
  let enterRuns = 0, resetCount = 0, aborts = 0
  const { vm, store } = makeStore({
    state: () => ({ list: [], pid: '' }),
    tasks: {
      onEnter: { trigger: 'enter', async run () { enterRuns++; this.list = ['loaded'] } },
      guarded: { trigger: 'manual', canRun () { return Boolean(this.pid) },
        reset () { resetCount++; this.list = [] }, async run () { this.list = ['ok'] } },
      slow: { trigger: 'manual',
        async run ({ signal }) {
          return new Promise((resolve, reject) => {
            const t = setTimeout(() => resolve('done'), 30)
            if (signal) signal.addEventListener('abort', () => { clearTimeout(t); const e = new Error('a'); e.name = 'AbortError'; aborts++; reject(e) })
          })
        } }
    }
  })

  check('install 挂载 $task.run/$task.abort', typeof store.$task.run === 'function' && typeof store.$task.abort === 'function')

  // $loading 经 Vue.set 注册为响应式
  const tr = []
  const unwatch = store._vm ? store._vm.$watch(() => store.$loading.onEnter, (v) => tr.push(v)) : null
  vm.$emit('hook:mounted')
  await flush()

  check('trigger:enter 自动执行（Vue2 路径）', enterRuns === 1, 'enterRuns=' + enterRuns)
  check('run 内 this 写入 store.list', JSON.stringify(store.list) === '["loaded"]', JSON.stringify(store.list))
  check('$loading.onEnter 响应式跳变（Vue.set 生效）', tr.length >= 1, JSON.stringify(tr))
  check('$loading.onEnter 最终 false', store.$loading.onEnter === false)

  // canRun=false → reset
  const r1 = await store.$task.run('guarded')
  await flush()
  check('canRun=false → run skip + reset 执行', resetCount === 1 && JSON.stringify(store.list) === '[]')
  check('canRun=false → resolve undefined', r1 === undefined)

  // canRun=true
  store.pid = 'x'
  await store.$task.run('guarded'); await flush()
  check('canRun=true → run 执行 list=["ok"]', JSON.stringify(store.list) === '["ok"]')

  // abort：slow 跑到一半手动 abort
  const p = store.$task.run('slow')
  await tick(5)
  store.$task.abort('slow')
  await Promise.allSettled([p]); await flush()
  check('$task.abort 终止进行中任务', aborts === 1, 'aborts=' + aborts)
  check('abort 后 $loading.slow 恢复 false', store.$loading.slow === false)

  // destroy 不炸
  vm.$emit('hook:beforeDestroy')
  await flush()
  check('beforeDestroy 后 $disposed=true', store.$disposed === true)
  check('全程无意外 onError', onErrorLog.filter(e => e.hostId === store.$id).length === 0,
    JSON.stringify(onErrorLog.filter(e => e.hostId === store.$id)))
  if (unwatch) unwatch()
}

await run()
console.log('\n' + '='.repeat(64))
const vueVer = Vue.version
const rtVer = (await import('vue-page-runtime/package.json', { with: { type: 'json' } })).default.version
const storeVer = (await import('vue-page-store/package.json', { with: { type: 'json' } })).default.version
console.log('VUE2 REGRESSION: ' + pass + ' passed, ' + fail + ' failed')
console.log('vue@' + vueVer + ' | vue-page-store@' + storeVer + ' | vue-page-runtime@' + rtVer + ' (from node_modules)')
if (failures.length) { console.log('\nFAILURES:'); failures.forEach(f => console.log('  ' + f.label + (f.detail ? '\n      ' + f.detail : ''))) }
console.log('='.repeat(64))
process.exit(fail === 0 ? 0 : 1)
