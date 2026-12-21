<script setup lang="ts">
import { computed } from "vue";
import katex from "katex";
import "katex/dist/katex.min.css";
const props = defineProps<{ expression: string }>();
// Expressions come exclusively from the bundled chart definitions.
const html = computed(() => katex.renderToString(props.expression, { trust: false, throwOnError: true }));
</script>
<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div class="equation" v-html="html" />
</template>
<style scoped>
.equation {
  font-size: clamp(12px, 3.4vw, 16px);
  color: #075848;
  margin: 14px 0 10px;
}
</style>
