<template>
  <pre class="md-word-diff"><template v-for="(p, i) in parts"><span
    :key="i"
    :class="{
      'md-word-diff__eq': p.type === 'equal',
      'md-word-diff__ins': p.type === 'insert',
      'md-word-diff__del': p.type === 'delete',
    }"
  >{{ p.text }}</span></template></pre>
</template>

<script>
import { diffWords } from '@nexus/notes-core'

export default {
  name: 'MarkdownWordDiff',
  props: {
    oldText: { type: String, default: '' },
    newText: { type: String, default: '' },
  },
  computed: {
    parts() {
      return diffWords(this.oldText || '', this.newText || '')
    },
  },
}
</script>

<style scoped>
.md-word-diff {
  white-space: pre-wrap;
  word-break: break-word;
  margin: 0;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.45;
  background: #f8f9fa;
  border-radius: 6px;
  max-height: 180px;
  overflow: auto;
}
.md-word-diff__ins {
  background: #d4edda;
  text-decoration: none;
}
.md-word-diff__del {
  background: #f8d7da;
  text-decoration: line-through;
}
</style>
