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

<script setup lang="ts">
import { computed } from 'vue';
import { buildTrashView, type WorkActor, type WorkRowLike } from '@nexus/work-core';

const props = defineProps<{
  rows: WorkRowLike[];
  actor: WorkActor;
  orgName?: string;
  onRestore?: (id: string) => void;
  onPurge?: (id: string) => void;
  emptyLabel?: string;
}>();

const view = computed(() => buildTrashView(props.rows, props.actor, props.orgName));
</script>
