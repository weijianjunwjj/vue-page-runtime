# 更新日志

本项目遵循语义化版本(SemVer)。`0.2.x` 主线为 alpha 验证期。

## 0.2.0-alpha.5

### 修复 — 彻底移除宿主 peer，Vue 3 消费者(OfferFlow)可真正干净安装

`0.2.0-alpha.4` 把 `vue-page-store` / `vue-page-scope` 标为 `optional` peer,以为这样 Vue 3
项目就不会被牵连。但实测在真实 OfferFlow 依赖树(Vue 3.5.x)下 `npm install` 仍然 `ERESOLVE`:

```
vue-page-runtime@0.2.0-alpha.4
→ peerOptional vue-page-store@"^0.5.0"
→ npm 解析 vue-page-store@0.5.3
→ vue-page-store 自身 peer vue@"^2.6.0"
→ 与 OfferFlow 的 vue@3.5.39 冲突 → ERESOLVE
```

根因:`peerDependenciesMeta.optional:true` 只表示"缺失时不报错",**并不阻止 npm 在解析 optional
peer 时评估其自身的传递 peer**(`vue@^2.6.0`),该传递 peer 与 Vue 3 冲突即失败。

修复(纯元数据,源码/产物零改动 —— Runtime 从不静态 import 任何宿主):

- **peerDependencies 收敛为**:`{ "vue": "^2.6.0 || ^3.0.0" }`
- **完全删除** `peerDependencies` 中的 `vue-page-store` 与 `vue-page-scope`
- **完全删除** `peerDependenciesMeta`
- 宿主适配器改由消费者自行安装:Vue 3 装 `vue-page-scope`,Vue 2 装 `vue-page-store`。
  Runtime 根包不再替消费者选择或校验宿主,也不会牵连出 `vue-page-store`。

### 验证

- **真实 OfferFlow 依赖树**(其 `package.json` + 干净 `package-lock.json` 临时副本):安装 alpha.5 tgz
  无 `ERESOLVE`、无 `--force`/`--legacy-peer-deps`,`vue-page-store` 未进入依赖树,`vue-page-scope@0.2.0`
  保留,Vue 3.5.x 树正常;`typecheck` / `build` / `test` 通过。
- Vue 3 fixture(tgz 安装,不装 store)与 Vue 2 fixture(tgz 安装,不装 scope)回归通过。

### 破坏性改动

无运行时行为变化。仅要求消费者显式安装宿主(此前 optional peer 本就不保证自动安装,行为等价)。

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
