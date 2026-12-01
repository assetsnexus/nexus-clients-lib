<template>
  <div v-if="reachable.length" class="p2p-route-cards">
    <button
      v-for="route in reachable"
      :key="route.url"
      type="button"
      class="p2p-route-card"
      :class="{ 'is-active': route.active, 'is-primary': route.primary }"
      :title="route.url"
      @click="$emit('select', route.url)"
    >
      <span class="p2p-route-card__label">{{ label(route) }}</span>
      <span class="p2p-route-card__url">{{ route.url }}</span>
      <span v-if="route.active" class="p2p-route-card__badge">active</span>
    </button>
  </div>
</template>

<script>
import { reachableRoutes, routeLabel } from './route-picker.util';

/**
 * Shared P2P route cards: one card per route the probe already confirmed
 * reachable (mixed-content-blocked and unreachable routes are hidden). Emits
 * `select` with the chosen url so the caller can pin/switch to it.
 */
export default {
  name: 'P2pRouteCards',
  props: {
    routes: { type: Array, default: () => [] },
  },
  computed: {
    reachable() {
      return reachableRoutes(this.routes);
    },
  },
  methods: {
    label(route) {
      return routeLabel(route);
    },
  },
};
</script>

<style scoped>
.p2p-route-cards {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.p2p-route-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.15rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid #d6d6d6;
  border-radius: 0.5rem;
  background: #fff;
  cursor: pointer;
  text-align: left;
  min-width: 12rem;
}
.p2p-route-card:hover {
  border-color: #51bcda;
}
.p2p-route-card.is-active {
  border-color: #6bd098;
  box-shadow: 0 0 0 1px #6bd098 inset;
}
.p2p-route-card__label {
  font-weight: 600;
  font-size: 0.85rem;
}
.p2p-route-card__url {
  font-size: 0.72rem;
  color: #6c757d;
  word-break: break-all;
}
.p2p-route-card__badge {
  font-size: 0.65rem;
  text-transform: uppercase;
  color: #2c2c2c;
  background: #6bd098;
  border-radius: 0.25rem;
  padding: 0 0.3rem;
}
</style>
