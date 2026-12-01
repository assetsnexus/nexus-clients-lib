<template>
  <div v-if="normalizedRoutes.length" class="p2p-route-cards">
    <button
      v-for="route in normalizedRoutes"
      :key="route.url"
      type="button"
      class="p2p-route-card"
      :class="['is-' + state(route), { 'is-active': route.active, 'is-primary': route.primary }]"
      :title="title(route)"
      :disabled="!selectable(route)"
      @click="selectable(route) && $emit('select', route.url)"
    >
      <span class="p2p-route-card__label">{{ label(route) }}</span>
      <span class="p2p-route-card__url">{{ route.url }}</span>
      <span class="p2p-route-card__badge" :class="'badge-' + state(route)">{{ badge(route) }}</span>
    </button>
  </div>
</template>

<script>
import { normalizeRoutes, routeLabel, routeState, isSelectableRoute } from './route-picker.util';

/**
 * Shared P2P route cards: one card per advertised route, including routes the
 * probe could not reach or that the browser blocks as mixed content. The state
 * badge explains why a route is not selectable; only probe-confirmed,
 * non-blocked routes emit `select`.
 */
export default {
  name: 'P2pRouteCards',
  props: {
    routes: { type: Array, default: () => [] },
  },
  computed: {
    normalizedRoutes() {
      return normalizeRoutes(this.routes);
    },
  },
  methods: {
    label(route) {
      return routeLabel(route);
    },
    state(route) {
      return routeState(route);
    },
    selectable(route) {
      return isSelectableRoute(route);
    },
    badge(route) {
      switch (routeState(route)) {
        case 'active':
          return 'active';
        case 'blocked':
          return 'TLS blocked';
        case 'unreachable':
          return 'unreachable';
        default:
          return 'reachable';
      }
    },
    title(route) {
      const state = routeState(route);
      if (state === 'blocked') {
        return 'HTTPS portal cannot reach an HTTP edge (mixed content) — serve the edge over HTTPS and accept its cert';
      }
      if (state === 'unreachable') {
        return 'Probe could not reach this route';
      }
      return route.url;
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
.p2p-route-card:hover:not(:disabled) {
  border-color: #51bcda;
}
.p2p-route-card:disabled {
  cursor: not-allowed;
  opacity: 0.75;
}
.p2p-route-card.is-active {
  border-color: #6bd098;
  box-shadow: 0 0 0 1px #6bd098 inset;
}
.p2p-route-card.is-blocked,
.p2p-route-card.is-unreachable {
  border-style: dashed;
  border-color: #c9a227;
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
.p2p-route-card__badge.badge-blocked,
.p2p-route-card__badge.badge-unreachable {
  background: #f0d98a;
}
</style>
