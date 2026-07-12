# 更新日志

本项目遵循语义化版本(SemVer)。`0.2.x` 主线为 alpha 验证期。

## 0.2.0-alpha.4

### 修复 — 让 Vue 3 + vue-page-scope 0.2 消费者可以干净安装

此前 `0.1.1`(npm `latest`)与 `0.2.0-alpha.3`(npm `alpha`)的 `peerDependencies` 都把
`vue` 锁死在 `^2.6.0`,并**无条件**要求 `vue-page-store`,`vue-page-scope` 又只写 `^0.1.0`。
Vue 3 项目正常 `npm install` 会因此产生 `ERESOLVE`,且被迫安装不需要的 `vue-page-store`。

本版仅调整包元数据(源码/构建产物不含任何宿主的静态 import,无需改动):

- **peerDependencies**
  - `vue`: `^2.6.0` → `^2.6.0 || ^3.0.0`
  - `vue-page-scope`: `^0.1.0` → `^0.1.0 || ^0.2.0`
  - `vue-page-store`: 保持 `^0.5.0`
- **新增 peerDependenciesMeta** —— 将 `vue-page-store` 与 `vue-page-scope` 标记为
  `optional: true`。两套宿主适配器互斥且按需:Vue 3 只需 `vue-page-scope`,Vue 2 只需
  `vue-page-store`,未使用的一套不再被 npm 强制安装,也不参与运行时模块解析。
- **包入口对齐** —— `main` → `dist/index.cjs`、`module` → `dist/index.mjs`,与 `exports`
  一致,消除 `main/module` 与 `exports` 的路径漂移。
- **类型声明** —— `install` 的第三参从 Vue2 专属的 `{ Vue: any }` 改为 `RuntimeHostContext`
  (`framework?` 与 `Vue?` 均可选),Vue 3 消费者不安装 `vue-page-store` 也能通过 typecheck。

### 兼容性

- **Vue 3 + vue-page-scope 0.2.0**:干净 `npm install`,无 `ERESOLVE`,无需 `vue-page-store`,
  无需 `--force` / `--legacy-peer-deps`。已过消费端 tgz 安装 + 核心 Gate(注册 / tasks /
  loading / abort / 生命周期,38 项)验证。
- **Vue 2 + vue-page-store 0.5.x**:行为不变,回归 Gate(12 项)通过。**未放弃 Vue 2 支持**,
  无破坏性改动。

### 破坏性改动

无。任务语义(`trigger` / `canRun` / `reset` / `deps` / `$task` / `$loading`)与 0.2.0-alpha.3 完全一致。

### OfferFlow 接入入口

- 显式版本:`npm install vue-page-runtime@0.2.0-alpha.4`
- 或跟随:`npm install vue-page-runtime@alpha`
- 公开 API:`import taskPlugin from 'vue-page-runtime'` +
  `vue-page-scope` 的 `registerPlugin` / `definePageScope`
- ⚠️ 不要用无 tag 的 `npm install vue-page-runtime`(会命中 `latest = 0.1.1`)。
