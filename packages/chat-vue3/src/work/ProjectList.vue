<template>
  <div class="nexus-work-project-list">
    <div v-if="!projects.length" class="nexus-work-project-list--empty">{{ emptyLabel || 'No projects' }}</div>
    <ul v-else>
      <li
        v-for="p in projects"
        :key="p.id"
        class="nexus-work-project-list__row"
        :style="{ cursor: onOpen ? 'pointer' : undefined }"
        @click="onOpen && onOpen(p.id)"
      >
        <span class="nexus-work-project-list__name">{{ p.name }}</span>
        <span v-if="p.key" class="nexus-work-project-list__key">{{ p.key }}</span>
        <span class="nexus-work-project-list__type">{{ p.projectType || 'general' }}</span>
        <span :class="['nexus-work-project-list__status', `nexus-work-project-list__status--${p.status || 'active'}`]">{{ p.status || 'active' }}</span>
        <span v-if="typeof p.tasksCount === 'number'" class="nexus-work-project-list__count">{{ p.tasksCount }} tasks</span>
        <span v-if="p.identityLabel" class="nexus-work-project-list__identity">{{ p.identityLabel }}</span>
      </li>
    </ul>
  </div>
</template>

<script>
export default {
  name: 'ProjectList',
  props: {
    projects: { type: Array, default: () => [] },
    onOpen: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
}
</script>
