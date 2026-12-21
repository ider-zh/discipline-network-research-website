<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { loadJson } from "../data";
import { auditMode, demoMode, liveMode, finalBfs, charts, layerHelp, layerNames, root, type Network } from "../data/v2Charts";
import type { Index, Layer } from "../data/v2";
import V2Trend from "../components/V2Trend.vue";

const xpac = ref(true),
  clean = ref(false),
  layer = ref<Layer>("c0");
const g = computed(() => (xpac.value ? 0 : 2) + Number(clean.value));
const index = shallowRef<Index>(),
  net = shallowRef<Network>(),
  error = ref("");
const format = (n: number | null) => n?.toLocaleString("zh-CN") ?? "缺测";
watch(
  g,
  async (id, _, cleanup) => {
    let current = true;
    cleanup(() => {
      current = false;
    });
    net.value = undefined;
    error.value = "";
    try {
      const [metadata, network] = await Promise.all([
        loadJson<Index & { demo: boolean }>(root + "index.json"),
        loadJson<Network>(root + id + "/network.json"),
      ]);
      if (Boolean(metadata.demo) !== demoMode || (auditMode && location.hostname !== "127.0.0.1"))
        throw new Error("数据版本不符");
      if (current) {
        index.value = metadata;
        net.value = network;
      }
    } catch {
      if (current) error.value = "序列文件缺失或版本不符。未使用旧版数据填充。";
    }
  },
  { immediate: true },
);
</script>
<template>
  <div class="v2">
    <div class="top">
      <RouterLink to="/charts/openalex-foundations">← 返回原版基础统计</RouterLink>
      <strong>{{ liveMode ? "OpenAlex · V2 年度统计" : auditMode ? "V2 隔离联调 · 未验收" : "V2 本地预览 · 合成数据" }}</strong>
    </div>
    <h1>作品与学科的年度变化</h1>
    <p class="lead">
      以 OpenAlex 2026-10-14 快照为回溯口径。{{
        liveMode
          ? "作品路径为分层抽样的探索性估计。CD5 采用五个完整自然年的观察窗口。"
          : auditMode
            ? "候选序列仅供本地核对，尚未验收。" +
              (finalBfs ? "作品路径为分层抽样的探索性估计。" : "年度作品路径另行核验。")
            : "所有图表均为教学样例，未接入正式测算值。"
      }}
    </p>
    <section class="filters" aria-label="三个筛选条件">
      <div>
        <label>
          <input v-model="xpac" type="checkbox" aria-describedby="xpac-note" />
          XPAC
        </label>
        <p id="xpac-note">开启时包含核心和扩展作品，关闭时仅保留核心作品（is_xpac 为 false）。</p>
      </div>
      <div>
        <label>
          <input v-model="clean" type="checkbox" aria-describedby="type-note" />
          排除图书类及类型缺失作品
        </label>
        <p id="type-note">原 NoBook_NoTypeNull。开启时排除类型缺失、仅含空白或忽略大小写后含 book 的作品。</p>
      </div>
      <div>
        <label for="discipline">学科定义</label>
        <select id="discipline" v-model="layer" aria-describedby="layer-note">
          <optgroup label="Concepts">
            <option value="c0">{{ layerNames.c0 }}</option>
            <option value="c1">{{ layerNames.c1 }}</option>
          </optgroup>
          <optgroup label="Topics">
            <option value="f">{{ layerNames.f }}</option>
            <option value="s">{{ layerNames.s }}</option>
          </optgroup>
        </select>
        <p id="layer-note">{{ layerHelp[layer] }}每个学科全计数，缺少标签不影响作品全网。</p>
      </div>
    </section>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-else-if="net && index">
      <div class="audit" aria-live="polite">
        <b>
          组合 {{ g }} · {{ xpac ? "含扩展" : "仅核心" }} ·
          {{ clean ? "排除图书类及缺失类型" : "不限类型" }}
        </b>
        <span>缺年另列 {{ format(net.unknownNodes) }} 部作品、{{ format(net.unknownEdges) }} 条边</span>
        <span v-if="net.futureNodes != null">2026 年后另列 {{ format(net.futureNodes) }} 部作品、{{
          format(net.futureEdges ?? null)
        }}
          条边</span>
      </div>
      <p class="context">
        按发表年逐年重建年末网络，不代表当年原始快照。年度累计含更早存量，两端均进入当期图后才计入引用。2026
        年仅统计至 10 月 14 日。展开图例可搜索并比较学科。聚焦图后按左右键查看同年各线数值，Home 和 End
        跳到首尾。
      </p>
      <nav aria-label="图表索引">
        <a
          v-for="item in [
            ['works', '作品增长'],
            ['coverage', '学科覆盖'],
            ['degree', '学科引用'],
            ['gd', '入向距离'],
            ['entropy', '熵与幂律'],
            ['reach', '作品路径'],
            ['cd', 'CD5'],
          ]"
          :key="item[0]"
          :href="'#' + item[0]"
        >
          {{ item[1] }}
        </a>
      </nav>
      <V2Trend
        v-for="spec in charts"
        :key="g + '-' + spec.id"
        :spec="spec"
        :g="g"
        :layer="layer"
        :labels="index.layers[layer]"
        :network="net"
        :types="index.types ?? []"
        :axis="spec.source === 'cd5' ? index.cohorts : index.years"
      />
    </template>
    <p v-else role="status">正在读取年度序列…</p>
  </div>
</template>
<style scoped>
.v2 {
  max-width: 1440px;
  margin: auto;
  padding: 42px clamp(14px, 4vw, 64px) 72px;
  overflow-wrap: anywhere;
}
.top,
.audit,
nav {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  align-items: center;
  font-size: 14px;
}
.top strong {
  background: #f9e5ce;
  color: #834207;
  padding: 8px 12px;
}
h1 {
  font-size: clamp(28px, 4.4vw, 60px);
  line-height: 1.16;
  margin: 32px 0 12px;
  letter-spacing: -0.04em;
}
.lead,
.context {
  color: #52606b;
  line-height: 1.7;
  margin: 10px 0 22px;
}
.filters {
  display: grid;
  grid-template-columns: 1fr 1.4fr 1.1fr;
  gap: clamp(18px, 3vw, 46px);
  background: white;
  border-top: 3px solid #076c5a;
  padding: 22px;
}
label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 650;
  cursor: pointer;
}
input {
  accent-color: #066754;
  width: 21px;
  height: 21px;
  flex-shrink: 0;
  margin: 0;
}
select {
  max-width: 100%;
  width: 100%;
  margin-top: 8px;
  padding: 9px;
  border: 1px solid #bacac3;
  background: #f5faf7;
  color: var(--ink);
}
.filters p {
  font-size: 14px;
  line-height: 1.65;
  margin: 8px 0 0;
  color: #475866;
}
.audit {
  margin: 20px 0 10px;
  color: #075948;
}
.context {
  font-size: 14px;
}
nav {
  justify-content: flex-start;
  gap: 4px 22px;
}
nav a {
  padding: 7px 0;
  color: #096351;
  text-underline-offset: 5px;
}
.v2 :deep(:focus-visible) {
  outline: 3px solid #b9540d;
  outline-offset: 3px;
  scroll-margin-block: 92px;
}
@media (max-width: 800px) {
  .filters {
    grid-template-columns: 1fr;
    padding: 16px;
  }
  .v2 {
    padding-top: 22px;
  }
}
</style>
