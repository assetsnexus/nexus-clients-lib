<template>
  <div class="nexus-work-trash">
    <div v-if="!view.items.length" class="nexus-work-trash--empty">
      {{ emptyLabel || 'Trash is empty' }}
    </div>
    <ul v-else class="nexus-work-trash__list">
      <li v-for="row in view.items" :key="row.id" class="nexus-work-trash__row">
        <span class="nexus-work-trash__label">{{ row.label }}</span>
        <span class="nexus-work-trash__badge">{{ row.identityBadge }}</span>
        <button v-if="row.canRestore && onRestore" type="button" @click="onRestore(row.id)">
          Restore
        </button>
        <button v-if="row.canPurge && onPurge" type="button" @click="onPurge(row.id)">
          Delete forever
        </button>
      </li>
    </ul>
  </div>
</template>

<script>
import { buildTrashView } from '@nexus/work-core'

export default {
  name: 'WorkTrashList',
  props: {
    rows: { type: Array, default: () => [] },
    actor: { type: Object, required: true },
    orgName: { type: String, default: undefined },
    onRestore: { type: Function, default: undefined },
    onPurge: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
  computed: {
    view() {
      return buildTrashView(this.rows, this.actor, this.orgName)
    },
  },
}
</script>
