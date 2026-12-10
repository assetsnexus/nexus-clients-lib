<template>
  <div class="nexus-work-project-detail">
    <header class="nexus-work-project-detail__header">
      <h3 class="nexus-work-project-detail__title">{{ project.name }}</h3>
      <span v-if="project.key" class="nexus-work-project-detail__key">{{ project.key }}</span>
      <span class="nexus-work-project-detail__type">{{ project.projectType || 'general' }}</span>
      <span :class="['nexus-work-project-detail__status', `nexus-work-project-detail__status--${project.status || 'active'}`]">{{ project.status || 'active' }}</span>
      <span v-if="typeof project.tasksCount === 'number'" class="nexus-work-project-detail__count">{{ project.tasksCount }} tasks</span>
    </header>

    <p v-if="project.description" class="nexus-work-project-detail__description">{{ project.description }}</p>

    <section class="nexus-work-project-detail__milestones">
      <h4>Milestones</h4>
      <p v-if="!project.milestones || !project.milestones.length" class="nexus-work-project-detail__empty">No milestones.</p>
      <ul v-else>
        <li v-for="m in project.milestones" :key="m.id" class="nexus-work-project-detail__milestone">
          <span>{{ m.name }}</span>
          <span v-if="m.status" class="nexus-work-project-detail__milestone-status">{{ m.status }}</span>
          <span v-if="m.dueDate" class="nexus-work-project-detail__milestone-due">{{ m.dueDate }}</span>
        </li>
      </ul>
    </section>

    <section class="nexus-work-project-detail__shares">
      <h4>Shared with</h4>
      <p v-if="!project.shares || !project.shares.length" class="nexus-work-project-detail__empty">Not shared.</p>
      <ul v-else>
        <li v-for="s in project.shares" :key="s.id" class="nexus-work-project-detail__share">
          <span>{{ (s.target && s.target.kind) || 'target' }}</span>
          <span v-if="s.access" class="nexus-work-project-detail__share-access">{{ s.access }}</span>
          <federation-badge :share="s" />
        </li>
      </ul>
    </section>
  </div>
</template>

<script>
import FederationBadge from './FederationBadge.vue'

export default {
  name: 'ProjectDetail',
  components: { FederationBadge },
  props: {
    project: { type: Object, required: true },
    onOpenTask: { type: Function, default: undefined },
  },
}
</script>
