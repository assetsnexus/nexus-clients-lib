<template>
  <select
    class="nexus-work-visibility"
    :value="value || 'org_internal'"
    :disabled="disabled"
    @change="$emit('change', $event.target.value)"
  >
    <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
  </select>
</template>

<script>
export default {
  name: 'VisibilityPicker',
  props: {
    value: { type: String, default: null },
    disabled: { type: Boolean, default: false },
  },
  data() {
    return {
      options: [
        { value: 'org_internal', label: 'Org members' },
        { value: 'self', label: 'Only me' },
        { value: 'shared_orgs', label: 'Org + shared orgs' },
        { value: 'public', label: 'Public' },
      ],
    }
  },
}
</script>
