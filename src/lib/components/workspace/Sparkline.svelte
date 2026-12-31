<script lang="ts">
  interface Props {
    values: number[];
    width?: number;
    height?: number;
    positive?: boolean | null;
  }

  let { values = [], width = 72, height = 22, positive = null }: Props = $props();

  let pathD = $derived.by(() => {
    if (!values || values.length < 2) return "";
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const stepX = width / (values.length - 1);
    return values
      .map((v, idx) => {
        const x = (idx * stepX).toFixed(1);
        const y = (height - 2 - ((v - min) / span) * (height - 4)).toFixed(1);
        return `${idx === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ");
  });

  let strokeColor = $derived.by(() => {
    if (positive === true) return "#30D158";
    if (positive === false) return "#FF453A";
    if (values.length >= 2) {
      return values[values.length - 1] >= values[0] ? "#30D158" : "#FF453A";
    }
    return "#d4d4d8";
  });
</script>

{#if pathD}
  <svg
    {width}
    {height}
    viewBox="0 0 {width} {height}"
    class="shrink-0 overflow-visible"
    aria-hidden="true"
  >
    <path
      d={pathD}
      fill="none"
      stroke={strokeColor}
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
{/if}
