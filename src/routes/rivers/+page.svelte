<script lang="ts">
  import Meta from '#lib/components/Meta.svelte';
  import { plural } from '#lib/format.js';
  import { name } from '#lib/meta.js';

  let { data } = $props();

  const total = $derived(data.letters.reduce((sum, [, rivers]) => sum + rivers.length, 0));
  const count = $derived(total.toLocaleString('en-GB'));
</script>

<Meta
  title="River levels across England, A to Z | {name}"
  description="All {count} rivers, brooks and becks with an Environment Agency gauge on them, A to Z. Pick one to see its levels right now, from source to sea."
/>

<article class="rivers">
  <a class="back" href="/">Overview</a>
  <h1>All rivers</h1>
  <p>{count} of them have a gauge, and here they are from A to Z.</p>
  <nav aria-label="Jump to a letter">
    {#each data.letters as [letter] (letter)}
      <a href="#{letter}">{letter}</a>
    {/each}
  </nav>
  {#each data.letters as [letter, rivers] (letter)}
    <section aria-labelledby={letter}>
      <h2 class="carved rule" id={letter}>{letter}</h2>
      <ul class="list">
        {#each rivers as river (river.slug)}
          <li>
            <a href="/river/{river.slug}">
              <span>
                <strong>{river.name}</strong>
                <small>
                  {[plural(river.gauges, 'gauge'), river.where].filter(Boolean).join(', ')}
                </small>
              </span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</article>

<style>
  .rivers {
    display: grid;
    gap: var(--space-4);
  }

  p {
    margin-top: calc(var(--space-3) * -1);
    color: var(--ink-soft);
  }

  nav {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--tap), 1fr));

    a {
      display: grid;
      place-items: center;
      min-height: var(--tap);
      font-weight: 600;
      text-decoration: none;
      border-radius: var(--radius);

      &:hover {
        background: var(--stone-sunk);
      }
    }
  }

  section {
    display: grid;
    gap: var(--space-3);
  }

  section + section {
    margin-top: var(--space-4);
  }

  h2 {
    scroll-margin-top: var(--space-4);
  }
</style>
