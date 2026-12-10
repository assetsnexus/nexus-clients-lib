<template>
  <div class="nexus-work-search-preview">
    <div class="nexus-work-search-preview__list">
      <input
        class="nexus-work-search-preview__input"
        type="search"
        :value="query || ''"
        placeholder="Search…"
        @input="$emit('query-change', $event.target.value)"
      />
      <div v-if="loading" class="nexus-work-search-preview__loading">Loading…</div>
      <div v-else-if="!results.length" class="nexus-work-search-preview__empty">{{ emptyLabel || 'No results' }}</div>
      <ul v-else>
        <li
          v-for="r in results"
          :key="r.id"
          :class="['nexus-work-search-preview__row', { 'nexus-work-search-preview__row--active': r.id === selectedId }]"
          @click="$emit('select', r.id)"
        >
          <div class="nexus-work-search-preview__row-title">{{ r.title }}</div>
          <div v-if="r.snippet" class="nexus-work-search-preview__row-snippet">{{ r.snippet }}</div>
          <div class="nexus-work-search-preview__row-meta">
            <span class="nexus-work-search-preview__kind">{{ r.kind }}</span>
            <span v-if="r.status">{{ r.status }}</span>
            <span v-if="r.priority">{{ r.priority }}</span>
          </div>
        </li>
      </ul>
    </div>
    <div class="nexus-work-search-preview__preview">
      <slot>
        <div class="nexus-work-search-preview__preview-empty">{{ previewEmptyLabel || 'Select an item to preview' }}</div>
      </slot>
    </div>
  </div>
</template>

<script>
export default {
  name: 'WorkSearchPreview',
  props: {
    results: { type: Array, default: () => [] },
    selectedId: { type: String, default: null },
    query: { type: String, default: '' },
    loading: { type: Boolean, default: false },
    emptyLabel: { type: String, default: undefined },
    previewEmptyLabel: { type: String, default: undefined },
  },
}
</script>
