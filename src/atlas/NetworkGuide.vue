<script setup lang="ts">
import { translator, type Language } from "./catalog";
const props = defineProps<{ lang: Language }>();
const t = (words: string) => translator(props.lang)(words);
</script>

<template>
  <details class="network-guide">
    <summary>{{ t("认识引用网络、年份与筛选条件|Citation networks, years and filters|引用ネットワーク・年・絞り込み条件") }}</summary>
    <p>{{ t("把每部作品画成一个点。A → B 表示 A 引用了 B。若 B 又引用 C，从 A 沿箭头走两步就能找到 C。|Each dot represents a work. A → B means A cites B. If B cites C, you can reach C from A in two steps.|点は一つの研究成果を表します。A → B は A が B を引用したという意味です。B が C を引用していれば、A から矢印を2回たどると C に着きます。") }}</p>
    <p>{{ t("用 2026 年 10 月 14 日的快照按发表年回溯。2000 年的网络只含当年及以前发表的作品和它们之间的引用。1900 年含此前存量，缺年作品不入年度曲线，2026 年尚不完整。历史补录可能改变早年数据。CD5 按发表年分组。|We reconstruct each year from publication dates in the 14 October 2026 snapshot. The 2000 network includes works published through 2000 and citations between them. The 1900 point includes older works. Undated works are excluded, 2026 is partial and later indexing can change historical counts. CD5 groups works by publication year.|2026年10月14日時点のデータを出版年でさかのぼります。2000年のネットワークには同年までの成果とその間の引用を含みます。1900年にはそれ以前の成果も含め、年不明の成果は年次集計から除きます。2026年は途中集計で、遡及収録により過去の値も変わります。CD5 は出版年別です。") }}</p>
    <p><strong>XPAC</strong>&#12288;{{ t("开启时包含核心和扩展作品，关闭时仅保留核心作品。排除图书类及类型缺失作品时，移除类型为空或含 book 的记录，包括图书、章节和书评。被排除作品的相关引用也会移除。|Include both core and extended works when on, core only when off. The type filter removes missing or blank types and any type containing book, including chapters and book reviews. Citations involving removed works are excluded too.|オンでは基本・拡張両方、オフでは基本の成果のみを含めます。種類の絞り込みでは未設定・空白・book を含む種類（書籍、章、書評など）と、それらに関わる引用を除きます。") }}</p>
    <p><strong>Concepts</strong>&#12288;{{ t("一级 19 科，二级 284 科。直接标签得分须至少 0.3。二级达标时还计入所有上级学科。例如人工智能得分 0.85，即使计算机科学仅得 0.21，仍计入计算机科学。|19 broad and 284 narrower disciplines. Direct labels require a score of at least 0.3. Qualifying narrower labels add all their parents. An AI score of 0.85 includes computer science even if its own score is 0.21.|第1層は19分野、第2層は284分野。直接の判定は0.3以上です。第2層が基準を満たせば全親分野も含めます。人工知能が0.85なら、計算機科学が0.21でも計算機科学に含めます。") }}</p>
    <p><strong>Topics</strong>&#12288;{{ t("将全部主题映射到 26 个领域或 252 个子领域。同层同科只计一次。两套分类都采用全计数，一部作品可给数学和物理学各加 1，全网只加 1。|All topics map to 26 fields or 252 subfields. Count each label once per work. Both systems use full counting. One work can add one each to mathematics and physics while counting once globally.|全トピックを26分野または252の下位分野に対応させ、同じ分野の重複を除きます。どちらの分類でも数学と物理学に属する成果は各分野で1件ずつ、全体では1件と数えます。") }}</p>
  </details>
</template>

<style scoped>
.network-guide { max-width: 72ch; line-height: 1.75; font-size: 16px; margin: 1em 0; }
summary { color: var(--green); font-weight: 600; cursor: pointer; }
</style>
