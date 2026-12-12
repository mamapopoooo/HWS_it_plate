<template><span class="shield-orb" aria-hidden="true" /></template>

<style scoped>
.shield-orb {
  width: var(--battle-shield-size, 86%);
  aspect-ratio: 1;
  position: absolute;
  left: 50%;
  top: var(--battle-shield-top, 50%);
  transform: translate(-50%, -50%);
  border: 1px solid #f3c561;
  border-radius: 50%;
  background:
    radial-gradient(ellipse at 5% 48%, #fff2bf 0%, transparent 21%),
    radial-gradient(ellipse at 95% 48%, #fff2bf 0%, transparent 21%),
    radial-gradient(circle, transparent 32%, #eab63b25 72%, #ffe7a76b 98%);
  box-shadow: inset 0 0 15px #ffce59ad, 0 0 12px #ffcb47ac;
  pointer-events: none;
  overflow: hidden;
}
.shield-orb::before {
  content: '';
  position: absolute;
  inset: 0;
  opacity: 0.42;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='28' viewBox='0 0 32 28'%3E%3Cpath d='M0 7h8L12 0M8 7l4 7h8l4-7h8m-8 0-4-7m0 14 4 7h8M0 21h8l4-7m-4 7 4 7m12-7-4 7' fill='none' stroke='%23d89d28'/%3E%3C/svg%3E");
}
</style>
