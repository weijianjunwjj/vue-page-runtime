/**
 * TypeScript Gate（Vue3 消费端，未安装 vue-page-store）
 *
 * 证明：只装 vue + vue-page-scope@0.2.0 + vue-page-runtime，
 *   - 能正常引用 runtime 的公开类型
 *   - 类型解析不无条件要求 vue-page-store 的类型
 *   - 对外 API 声明与真实产物一致
 *
 * 运行：npx tsc --noEmit -p tsconfig.json
 */
import taskPlugin from 'vue-page-runtime'
import type {
  RuntimeTaskDefinition,
  RuntimeTaskMap,
  RuntimePlugin,
  RuntimeHostContext,
  RuntimePluginConfig
} from 'vue-page-runtime'

// 默认导出是插件，且带 create 工厂
const plugin: RuntimePlugin = taskPlugin
const cfg: RuntimePluginConfig = { onError: (_e, _k, _h) => {} }
const custom: RuntimePlugin = taskPlugin.create(cfg)
void plugin
void custom

// 任务定义类型可用（OfferFlow 的 loadJobBundle 形态）
const loadJobBundle: RuntimeTaskDefinition = {
  trigger: 'enter',
  canRun () { return true },
  reset () {},
  async run ({ signal }) {
    // signal 是 AbortSignal | null，可透传给 fetch
    const s: AbortSignal | null = signal
    void s
    return { ok: true }
  }
}

const tasks: RuntimeTaskMap = { loadJobBundle }
void tasks

// host context 两套字段都可选（不强制 Vue2 的 { Vue }）
const vue3ctx: RuntimeHostContext = { framework: 'vue3' }
void vue3ctx

export {}
