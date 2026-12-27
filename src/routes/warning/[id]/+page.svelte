<script lang="ts">
  import ExternalLink from '#lib/components/ExternalLink.svelte';
  import Meta from '#lib/components/Meta.svelte';
  import Plaque from '#lib/components/Plaque.svelte';
  import { ago, clock, date, severityLabel } from '#lib/format.js';
  import { useFeed } from '#lib/live.svelte.js';
  import { name, official } from '#lib/meta.js';

  let { data } = $props();

  const feed = useFeed();
  const current = $derived(feed.live?.warnings.find((w) => w.id === data.warning.id));
  const warning = $derived(current ?? data.warning);
  // the live copy can be older than the page, so a new warning might not be in it yet
  const lifted = $derived(!current && !!feed.live && feed.live.fetchedAt >= data.fetchedAt);
  const status = $derived(lifted ? 'No longer in force' : severityLabel[warning.severity]);
  const since = $derived(warning.changed ?? warning.raised);
</script>

<Meta
  title="{status}: {warning.label} | {name}"
  description="{severityLabel[
    warning.severity
  ]} in force for {warning.label}, from the Environment Agency."
/>

<article class="warning">
  <a class="back" href="/">All rivers</a>
  <h1>{warning.label}</h1>
  <p class="severity">
    {#if !lifted}<Plaque severity={warning.severity} />{/if}<span class="carved">{status}</span>
  </p>
  <p class="where">{[warning.water, warning.county, warning.area].filter(Boolean).join(' · ')}</p>
  {#if lifted}
    <p class="when">The Environment Agency has lifted this warning.</p>
  {:else}
    <p class="when">In force since {clock(since)} on {date(since)} ({ago(since, feed.now)})</p>
    {#if warning.message}<p class="message">{warning.message}</p>{/if}
  {/if}
  <p class="links">
    <ExternalLink href="{official}/target-area/{warning.id}">
      This warning on Check for flooding
    </ExternalLink>
  </p>
  {#if !lifted}
    <p class="note">
      The outline on the map is the area this warning covers, not where the water actually is.
    </p>
  {/if}
</article>

<style>
  .warning {
    display: grid;
    gap: var(--space-4);
  }

  .back {
    justify-self: start;
    font-size: 0.875rem;
    color: var(--ink-soft);
  }

  .severity {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: 0.8125rem;
  }

  h1 {
    font-size: 1.5rem;
    font-weight: 750;
  }

  .where,
  .when,
  .note {
    font-size: 0.875rem;
    color: var(--ink-soft);
  }

  .message {
    white-space: pre-line;
    padding: var(--space-4);
    background: var(--stone-sunk);
    border-radius: var(--radius);
  }

  .links {
    font-weight: 600;
  }
</style>
