# vue-page-runtime

> Vue 页面任务编排插件 —— 在 `definePageScope`(Vue 3) / `definePageStore`(Vue 2)中声明 `tasks`,把页面数据流搬到一处声明出来。

## 它为什么存在

页面级状态容器(Vue 3 的 `vue-page-scope` / Vue 2 的 `vue-page-store`)已经能管理页面状态,但复杂页面真正难读的,往往不是状态本身,而是状态背后的数据流:

- 哪些请求进入页面就跑
- 哪些请求只初始化一次
- 哪些条件不满足时不该跑
- 上游条件变化后,下游状态怎么清理
- 哪些逻辑散落在 `init / enter / watch / actions` 里

如果这些逻辑分散在各处,新人接手必须读完整个页面,才能在脑子里重建一张"页面怎么跑"的图。

`vue-page-runtime` 的目的,就是把这张图搬到一处声明出来。

读 `tasks` 配置,应该能够知道这个页面的数据流如何启动、如何判断、如何跳过、如何清理。不用跳文件,不用脑内推演,不用问人。

这是 `vue-page-runtime` 存在的唯一理由。所有 API 设计都服务于这一点:

- `trigger` —— 这个任务什么时候被唤起
- `canRun` —— 这个任务当前有没有资格执行
- `reset` —— 这个任务被 skip 时,如何清理自己的旧结果
- `deps` —— 少数高级场景下,这个任务执行前每次必须先执行谁

能让页面数据流在声明层更可读的,就做。

---

## 0.2 在 0.1 上加了什么

| 新增 | 作用 |
|---|---|
| `canRun` | 声明式资格判断,在 abort previous 之后、deps 之前评估 |
| `reset` | task 被 skip 时同步触发的清理钩子 |
| `deps` 校验 | `deps` 必须是数组,且 key 必须存在;0.1 静默,0.2 抛错 |

**完全向后兼容 0.1**:不写 `canRun` / `reset` 的 task,行为和 0.1 一致。从 0.1 升级到 0.2 不需要改业务代码。

---

## 安装

> ⚠️ **验证期务必带上版本或 `@alpha`。** 当前 npm `latest` 仍指向早期的 `0.1.1`(仅 Vue 2 peer),
> 直接 `npm install vue-page-runtime`(不带 tag)会解析到 `0.1.1`,在 Vue 3 项目下产生 `ERESOLVE`。
> 支持 Vue 3 + `vue-page-scope@0.2` 的版本发布在 **`alpha` dist-tag** 上。

```bash
# Vue 3 —— 先装宿主，再装 Runtime(推荐显式版本，最稳)
npm install vue-page-scope@0.2.0
npm install vue-page-runtime@0.2.0-alpha.5

# 或跟随 alpha dist-tag
npm install vue-page-runtime@alpha

# 不要这样(会命中 latest=0.1.1 → Vue 3 下 ERESOLVE):
# npm install vue-page-runtime
```

无需 `--force`,无需 `--legacy-peer-deps`。Vue 3 项目**不需要**也**不会**被牵连安装 `vue-page-store`
(自 `0.2.0-alpha.5` 起,Runtime 根包不再声明任何宿主 peer，见下)。

发布产物:

- CommonJS:`dist/index.cjs.js`
- ESM:`dist/index.esm.js`
- UMD:`dist/index.umd.js`
- UMD min:`dist/index.umd.min.js`

package `exports` 入口指向 `dist/index.cjs`(require)与 `dist/index.mjs`(import),类型为 `dist/index.d.ts`。

构建:

```bash
npm run build
```

Host(二选一,任选其一作为运行宿主):

- **Vue 3** —— `vue-page-scope@^0.1.0 || ^0.2.0`(主要目标,本文档示例以 Vue 3 为主)
- **Vue 2.6** —— `vue-page-store@^0.5.0`

> `vue-page-runtime` 自身不直接依赖 vue / vue-page-scope / vue-page-store,它通过 host 在 install 时注入的
> ctx(`{ framework:'vue3', ... }` 或 `{ Vue }`)在运行时探测宿主——源码零静态 import 任一宿主。
>
> **因此 Runtime 根包只声明一个 peer:`vue: "^2.6.0 || ^3.0.0"`,不声明 `vue-page-store` /
> `vue-page-scope`(自 `0.2.0-alpha.5` 起)。** 宿主适配器是**消费者的选择**,由消费者自行安装:
>
> - **Vue 3 消费者**自行安装 `vue-page-scope`(OfferFlow 使用 `vue-page-scope@0.2.0`)。
> - **Vue 2 消费者**自行安装 `vue-page-store`(`^0.5.0`)。
> - Runtime 根包**不替消费者选择、也不校验**适配器宿主,更不会要求 Vue 3 项目安装 `vue-page-store`。
>
> 早期版本(≤ `0.2.0-alpha.4`)曾把两个宿主写成 `optional` peer,但 npm 在解析 optional peer 时
> 仍会拉取其自身的 `vue@^2.6.0` peer,与 Vue 3 冲突而 `ERESOLVE`。`alpha.5` 通过**彻底移除**宿主 peer 修复。
>
> **任务语义(`trigger` / `canRun` / `reset` / `deps` / `$task` / `$loading`)在两个 host 上完全一致**,
> 只有"如何定义、如何在组件里获取实例"不同(见[Vue 2 用法](#vue-2-用法辅助))。
>
> **成熟度**:任务语义已在 Vue 2 真实页面 Lab 验证通过;Vue 3 + `vue-page-scope@0.2.0` 适配已过
> 消费端 tgz 安装 + 真实 OfferFlow 依赖树安装 + 核心 Gate(注册 / tasks / loading / abort / 生命周期)验证。

---

## 接入(3 步)

**1. 全局注册一次**

Vue 3(`vue-page-scope`):

```js
import { registerPlugin } from 'vue-page-scope'
import taskPlugin from 'vue-page-runtime'

registerPlugin(taskPlugin)
```

Vue 2(`vue-page-store`):

```js
import { registerPlugin } from 'vue-page-store'
import taskPlugin from 'vue-page-runtime'

registerPlugin(taskPlugin)
```

两边 `registerPlugin(taskPlugin)` 写法完全一致,只是 `registerPlugin` 的来源不同。放在入口文件(`main.js` / `main.ts`)顶部即可。

**2. 声明 tasks**(Vue 3 用 `definePageScope`;Vue 2 用 `definePageStore`,`tasks` 配置一字不差)

```js
// scopes/order-list.js
import { definePageScope } from 'vue-page-scope'

export const useOrderScope = definePageScope('orderList', {
  source: () => ({ list: null, versionOptions: [] }),
  state: () => ({ keyword: '', productId: '' }),

  watch: {
    productId() {
      this.$task.run('loadVersionOptions')
    }
  },

  tasks: {
    search: {
      trigger: 'enter',
      async run ({ signal }) {
        this.$source.list = await api.search(this.keyword, { signal })
      }
    },
    loadVersionOptions: {
      trigger: 'manual',
      canRun () { return Boolean(this.productId) },
      reset () { this.$source.versionOptions = [] },
      async run ({ signal }) {
        this.$source.versionOptions = await api.getVersions({
          productId: this.productId
        }, { signal })
      }
    }
  }
})
```

**3. 在组件里获取实例 + 模板绑定**

Vue 3:`useXxxScope()` **必须在 `setup()` 内调用**(底层依赖 `getCurrentInstance`,enter / leave / destroy 生命周期自动接管):

```vue
<script setup>
import { useOrderScope } from './scopes/order-list'

const ps = useOrderScope()
</script>

<template>
  <button :disabled="ps.$loading.search" @click="ps.$task.run('search')">搜索</button>
</template>
```

### Vue 2 用法(辅助)

Vue 2 host(`vue-page-store`)与上面唯一的区别在外层接线,`tasks` 配置一字不差:

| 维度 | Vue 3 · `vue-page-scope` | Vue 2 · `vue-page-store` |
|---|---|---|
| import 来源 | `vue-page-scope` | `vue-page-store` |
| 定义 | `definePageScope(id, opts)` | `definePageStore(id, opts)` |
| 取实例 | `useXxxScope()`(在 `setup()` 内) | `useXxxStore(this)`(在 `created()` / `mounted()` 内) |
| `this` 指向 | scope | store |

`tasks` / `$task` / `$loading` / `$source` / `trigger` / `canRun` / `reset` / `deps` —— 两边完全相同。Vue 2 完整写法见[完整示例](#完整示例)末尾的组件接入。

---

## 最小 Vue 3 接入示例(只读拉取 + 手动重试)

以下示例只使用公开 API(`vue-page-scope` + `vue-page-runtime` 的 `registerPlugin` / `definePageScope` /
`$task` / `$loading`),不引用任何仓库内部路径,可直接照搬到 Vue 3 项目:

```js
// main.js —— 全局注册一次
import { registerPlugin } from 'vue-page-scope'
import taskPlugin from 'vue-page-runtime'
registerPlugin(taskPlugin)
```

```js
// scopes/job.js
import { definePageScope } from 'vue-page-scope'

export const useJobScope = definePageScope('job', {
  source: () => ({ bundle: null }),
  state: () => ({ jobId: '' }),

  tasks: {
    // trigger:enter —— 页面进入自动拉取;manual 重试走同一个 key
    loadJobBundle: {
      trigger: 'enter',
      canRun () { return Boolean(this.jobId) },   // 无 jobId 不发请求
      reset () { this.$source.bundle = null },     // 被 skip 时清理自身
      async run ({ signal }) {                     // run 必接 signal 并透传
        const res = await fetch(`/api/jobs/${this.jobId}/bundle`, { signal })
        this.$source.bundle = await res.json()
      }
    }
  }
})
```

```vue
<!-- JobPage.vue -->
<script setup>
import { useJobScope } from './scopes/job'
const job = useJobScope()   // 必须在 setup() 内
</script>

<template>
  <button :disabled="job.$loading.loadJobBundle" @click="job.$task.run('loadJobBundle')">
    重试
  </button>
  <button @click="job.$task.abort('loadJobBundle')">取消</button>
</template>
```

行为约定:

- `trigger:'enter'` 页面进入自动执行;`$task.run('loadJobBundle')` 手动重试用同一个 key,会先 abort 上一次再重跑。
- `run` 收到的 `signal` 透传给 `fetch`;**重复 run / leave / destroy 都会自动 abort** 进行中的请求。
- `$loading.loadJobBundle` 在 success / error / abort / skip 各路径下都会恢复为 `false`。
- 被 abort 的迟到 Promise 会 reject,不会把过期结果写回 `$source`(见 [abort 的边界](#abort-的边界--signal-必须透传))。
- 该示例不使用 `deps`、不处理写操作、不接管 SSE —— 这些都不是本插件的职责。

---

## 核心三件套:trigger / canRun / reset

90% 的页面只需要这三个字段配合 `run`。

心智模型:

```
trigger → canRun → deps → run
```

| 字段 | 回答的问题 |
|---|---|
| `trigger` | 谁叫醒我 |
| `canRun` | 我现在能不能跑 |
| `deps` | 我跑之前要先跑谁(高级,大多数场景用不到) |
| `run` | 我正式执行 |
| `reset` | 我被 skip 时清理什么 |

### trigger

| 值 | 行为 |
|------|------|
| `'enter'` | **默认**。每次 mounted / activated 时执行 |
| `'init'` | 仅首次执行(keep-alive 切回时不重复) |
| `'manual'` | 不自动执行,只能通过 `$task.run(key)` 手动触发 |

### canRun

声明式资格判断。

```js
loadVersionOptions: {
  canRun () {
    return Boolean(this.filters.productId)
  },
  reset () {
    this.$source.versionOptions = []
  },
  async run ({ signal }) {
    this.$source.versionOptions = await api.getVersions({
      productId: this.filters.productId
    }, { signal })
  }
}
```

规则:

- 必须**同步**,返回 boolean
- 在 abort previous 之后、deps 之前评估
- 返回 false 时:不进 run、不开新 loading、不触发 onError;若声明了 reset,同步调用 reset

#### canRun 不是 watcher

这是常见误解。

`canRun` 不会自动监听它读取的字段。它只在 task 被唤起时执行。

```
错误理解:filters.productId 一变,runtime 自动重新评估 canRun,自动 run / reset
正确理解:你需要叫醒 task,canRun 才会被评估
```

字段变化仍然要靠 watch / UI 事件 / trigger 来叫醒:

```js
watch: {
  'filters.productId' () {
    this.$task.run('loadVersionOptions')
  }
}
```

但 watch 的职责变薄了:

```
改造前:watch 监听 + 判断 + 清理 + 请求
改造后:
  watch  只负责叫醒
  canRun 负责判断
  reset  负责清理
  run    负责请求
```

这是 0.2 的核心价值。

### reset

`reset` 在 task 被 skip 时同步触发。

skip 的来源:

1. 自己的 `canRun` 返回 false
2. 自己的某个 dep 被 skip

```js
reset () {
  this.$source.versionOptions = []
  this.$source.channelOptions = []
}
```

约束:

- 必须**同步**
- 必须**幂等**(反复调用结果应一致)
- 只做 self cleanup,**不发请求**,不做复杂副作用

**不触发 reset 的场景**:

| 场景 | 走哪 |
|---|---|
| `leave` / `destroy` | 只 abort,不 reset |
| `$task.abort()` 手动取消 | 只 abort,不 reset |
| `run` 抛错 | onError,不 reset |

reset 不是生命周期清理垃圾桶。它的语义只有一条:**本轮 task 无法产生有效结果,清掉自己的旧结果**。

---

## loading / abort

| 调用 | 行为 |
|------|------|
| `$task.run(key)` | 运行任务。**如已在运行,先 abort 再重新运行**。返回 Promise(skip 时 resolve `undefined`) |
| `$task.abort(key)` | 中断任务。不抛错 |
| `$loading[key]` | 响应式 boolean。运行中为 true,结束/中断/skip 后为 false |

### loading 与 canRun / deps 的关系

- `canRun` 返回 false:不开新 loading;但执行前会先 abort previous,旧 loading 会被结束
- 进入 deps 阶段:loading=true(此时哪怕在等 deps 也算运行中)
- dep 被 skip:loading=false

### abort 的边界 —— signal 必须透传

**常见误解:以为 `abort` 之后状态就干净了。** 不是。abort(来自重复 run / `leave` / `destroy`)取消的是**本次 run 的外壳——返回值 + loading**,而**不是 run 函数体里已经发生的赋值**。runtime 能丢弃 run 的返回值、关掉 loading,但它没有能力回滚你在 run 里已经写进 `$source` 的那一行。

所以「离开页面后,慢响应不污染已离开的页面」这个保证**不是 runtime 单方面给的**,而是要求你在 `run` 里把 `signal` 透传给可中断的请求:

```js
async run ({ signal }) {
  // ✅ signal 透传 → abort 时请求 reject,await 抛出,下面这行不会执行
  this.$source.list = await api.fetch({ signal })
}

async run ({ signal }) {
  // ❌ 没透传 signal → 页面已离开,但慢响应回来仍会写入,污染状态
  this.$source.list = await api.fetch()
}
```

如果你的请求层不支持 `AbortSignal`,abort 只能停 loading,**挡不住赋值污染**——这种情况需要你在 run 内自行判断「是否仍在当前页面 / 本次请求是否仍有效」后再写入。

---

## 生命周期行为

```
mounted / activated
  └→ 首次:先跑所有 trigger === 'init' 的任务
  └→ 然后:跑所有 trigger === 'enter' 的任务

deactivated / beforeDestroy
  └→ abort 所有正在运行的任务(不调 reset)
```

> enter 钩子会先 **await 完所有** `trigger: 'init'` 任务,再开始跑 enter 任务。
> 因此首屏的 enter 任务会多等一个 init 往返(init 的请求回来后 enter 才启动)。
> 这是符合「先 init 后 enter」语义的预期行为,不是缺陷;若你不希望 enter 被某个慢 init 阻塞,就别把 enter 用不到的资源放进 init。

---

## 高级:deps

> **如果你不确定要不要用 deps,大概率不要用。**

`deps` 表示当前 task 每次执行前,都要先执行的前置 task。

```
deps = run-before
```

不是 `ready-check`,不是 `once`,不是 `cache`,不是初始化资源检查。

> ⚠️ **最容易踩的反直觉:`deps` 每次执行前都重跑。** 给 `fetchList` 写 `deps: ['initOptions']`,会让**每次查询都重拉一遍 options**——而不是"用一下已经加载好的 options"。init-once 的资源用 `trigger: 'init'`,ready 判断用 `canRun`,都别用 `deps`。详见下方[不适合的场景](#不适合的场景)。

### 适合的场景

只有这三种。

**1. 每次执行前都要 preflight**

```js
prepareExportTicket: {
  async run ({ signal }) {
    this.$source.exportTicket = await api.getExportTicket({ signal })
  }
},

exportExcel: {
  trigger: 'manual',
  deps: ['prepareExportTicket'],
  async run ({ signal }) {
    await api.exportExcel({ ticket: this.$source.exportTicket }, { signal })
  }
}
```

每次导出前都拿一次新 ticket。同类场景:`refreshToken` / `refreshPermissionContext` / `getTemporaryCredential` / `checkSession`。

**2. 后一个请求依赖前一个请求的本次新结果**

```js
loadDetailExtra: {
  deps: ['loadDetailBase'],
  async run ({ signal }) {
    this.$source.detailExtra = await api.getDetailExtra({
      relationId: this.$source.detailBase.relationId
    }, { signal })
  }
}
```

成立条件:`loadDetailExtra` 需要的是**本次** `loadDetailBase` 的最新结果。如果只是依赖已有状态,不要用 deps,用 canRun 判断状态是否存在。

**3. 多个 task 共享同一个每次都要跑的前置动作**

```js
loadSensitiveList:    { deps: ['refreshPermissionContext'], async run () {} },
exportSensitiveList:  { deps: ['refreshPermissionContext'], async run () {} }
```

把 run 里的 `await 前置动作()` 提升到声明层,谁依赖什么前置一目了然。

### 不适合的场景

**初始化字典 / 选项 / 首屏资源**(典型反例):

> **这是第一次接入时最容易顺手写错的一处**(作者本人首次真实接入即踩):写 `fetchList` 时会下意识加 `deps: ['initOptions']`,以为"查询前先确保选项就绪"。但 `deps = run-before,每次都跑`——结果是每次查询都重拉一遍 options。**init-once 的东西不是依赖,是前置一次性资源,用 `trigger: 'init'`;ready 判断用 `canRun`。**

```js
// ❌ 错误:每次拉版本前都重新拉一遍产品列表
loadVersionOptions: {
  deps: ['loadProductOptions']
}

// ✅ 正确:用 canRun 判断 ready
loadVersionOptions: {
  canRun () {
    return this.$source.productOptionsLoaded &&
      Boolean(this.filters.productId)
  }
}
```

ready 是状态判断,不是执行依赖。

**永远绑定的串行请求**:

如果两个请求永远绑定且不复用,直接写在一个 task 的 run 里更清楚:

```js
loadPageData: {
  async run ({ signal }) {
    const base = await api.getBase({ signal })
    const extra = await api.getExtra({ id: base.id }, { signal })
    this.$source.base = base
    this.$source.extra = extra
  }
}
```

不要为了 deps 而 deps。

### 校验

0.2 在 install 时校验:

- `deps` 必须是数组 → 否则 throw
- `deps` 中的 key 必须存在于当前 tasks → 否则 throw

仍然不做:循环依赖检测、去重、DAG 调度。

### dep skipped 传播

deps 是硬依赖。任一 dep 被 skip,当前 task 也会被 skip(并触发自身 reset)。

```js
loadVersionOptions: {
  canRun () { return Boolean(this.filters.productId) },
  reset () { this.$source.versionOptions = [] },
  async run () {}
},

loadChannelOptions: {
  deps: ['loadVersionOptions'],
  reset () { this.$source.channelOptions = [] },
  async run () {}
}
```

`productId` 为空时:

```
$task.run('loadChannelOptions')
  ↓ run dep: loadVersionOptions
  ↓ canRun=false → reset + skip
  ↓ loadChannelOptions 检测到 dep skipped → reset + skip
  ↓ run 不执行
```

链路上一次声明 canRun,下游自动正确。

---

## 错误处理

**不**触发 onError:

- canRun 返回 false
- dep skipped
- abort
- reset 正常执行

触发 onError:

- canRun 抛错
- reset 抛错
- run 抛错

注:canRun / reset 应该是同步、简单、低风险的逻辑。如果它们抛错,说明用户代码有问题。

默认行为是打印到 `console.error`。需要自定义处理时,用 `taskPlugin.create(config)`:

```js
import { registerPlugin } from 'vue-page-scope'
import taskPlugin from 'vue-page-runtime'

registerPlugin(taskPlugin.create({
  onError (error, key, host) {
    reportToSentry(error, { task: key, hostId: host.$id })
  }
}))
```

第三参 `host` 是当前运行宿主:在 `vue-page-store` 中是 store,在 `vue-page-scope` 中是 scope。`this` 在 `canRun` / `reset` / `run` 内同样指向该 host。

---

## 命名冲突

task 和 action 同名时,dev 环境会打印 warn:

```
[vue-page-runtime] task "search" has the same name as a function field on host. If this is an action, $loading.search may be shared.
```

因为 action 的 loading 和 task 的 loading 都写入 host 的 `$loading`,同名会相互覆盖。改一个名字即可。

---

## 完整示例

经典场景:列表页 + 上游筛选 → 下游版本选项级联。

```js
// scopes/order-list.js
import { definePageScope } from 'vue-page-scope'

export const useOrderScope = definePageScope('orderList', {
  source: () => ({
    list: null,
    productOptions: null,
    versionOptions: [],
  }),
  state: () => ({
    keyword: '',
    productId: '',
    versionId: '',
    page: 1,
  }),

  getters: {
    items () { return this.$source.list || [] }
  },

  watch: {
    // watch 只负责叫醒
    productId () {
      this.versionId = ''
      this.$task.run('loadVersionOptions')
    }
  },

  actions: {
    async batchDelete (ids) {
      await api.delete(ids)
      this.$task.run('search')
    }
  },

  tasks: {
    // 进入页面只跑一次:加载产品下拉选项
    loadProductOptions: {
      trigger: 'init',
      async run ({ signal }) {
        this.$source.productOptions = await api.getProductOptions({ signal })
      }
    },

    // 每次进入页面 + 用户主动搜索时跑
    search: {
      trigger: 'enter',
      async run ({ signal }) {
        this.$source.list = await api.search({
          keyword: this.keyword,
          productId: this.productId,
          versionId: this.versionId,
          page: this.page,
        }, { signal })
      }
    },

    // 产品变化时跑;没选产品就不跑 + 清空版本选项
    loadVersionOptions: {
      trigger: 'manual',
      canRun () { return Boolean(this.productId) },
      reset () { this.$source.versionOptions = [] },
      async run ({ signal }) {
        this.$source.versionOptions = await api.getVersions({
          productId: this.productId
        }, { signal })
      }
    },

    // 用户手动触发的导出
    exportExcel: {
      trigger: 'manual',
      async run ({ signal }) {
        await api.export({ keyword: this.keyword }, { signal })
      }
    }
  }
})
```

```html
<template>
  <div>
    <el-select v-model="ps.productId" :options="ps.$source.productOptions" />
    <el-select v-model="ps.versionId" :options="ps.$source.versionOptions" />

    <el-input v-model="ps.keyword" @change="ps.$task.run('search')" />

    <el-button :loading="ps.$loading.search" @click="ps.$task.run('search')">
      搜索
    </el-button>
    <el-button :loading="ps.$loading.exportExcel" @click="ps.$task.run('exportExcel')">
      导出
    </el-button>

    <el-table :data="ps.items" v-loading="ps.$loading.search" />
  </div>
</template>

<script setup>
// Vue 3:必须在 setup() 内调用
import { useOrderScope } from './scopes/order-list'

const ps = useOrderScope()
</script>
```

> Vue 2 等价写法(host = `vue-page-store`,模板完全相同):
>
> ```js
> import { useOrderStore } from './stores/order-list'
> export default {
>   created () { this.ps = useOrderStore(this) }
> }
> ```

读这一段 tasks 配置就能回答:

- 这个页面进来跑哪些请求? → `loadProductOptions` (init) + `search` (enter)
- 哪些请求是用户操作触发的? → `search` (搜索按钮) / `exportExcel` (导出按钮) / `loadVersionOptions` (产品变化)
- 上游条件没满足时下游怎么办? → `loadVersionOptions.canRun` + `reset`
- 用户能怎么干预? → `actions.batchDelete` 走业务流程

不需要再读 `enter` / 其他散落代码。

---

## 设计边界

`vue-page-runtime` 只声明页面数据流,不接管远程数据状态。

它**不会**做:

- 缓存
- stale 判断
- retry
- debounce / throttle
- background refetch
- queryKey
- 返回值存储
- 自动提交数据
- 自动监听 canRun 依赖字段
- 循环依赖检测 / 去重 / DAG 调度

判断一个能力要不要做,只问一句:**它会让"读 tasks 就知道页面怎么跑"变得更清楚,还是更模糊?**

让数据流藏进缓存、隐式重试、后台同步或黑盒调度的能力,都不做。

---

## 设计原则

- **API 表面最小**:对外只有 `$task.run` / `$task.abort` / `$loading`
- **this 就是 host**(Vue 3 是 scope,Vue 2 是 store):和 action 完全一致,零学习成本
- **action 与 task 职责分离**:action 是用户主动操作,task 是页面数据流
- **不做未来**:等真实案例再决定

---

## License

MIT
