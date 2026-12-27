<script lang="ts">
  import { goto } from '$app/navigation';
  import { kindLabel, plural } from '#lib/format.js';
  import type { Feed } from '#lib/live.svelte.js';
  import { riverNames } from '#lib/rivers.js';
  import { find, index, plain } from '#lib/search.js';
  import type { RiverName } from '#lib/types.js';

  let { feed }: { feed: Feed } = $props();

  const MOST = 8;
  const RIVERS = 3;
  let query = $state('');
  let active = $state(0);
  let open = $state(false);
  let rivers = $state.raw<RiverName[]>([]);

  // the river list only comes down once someone starts looking
  const fetchRivers = () =>
    riverNames()
      .then((list) => (rivers = list))
      .catch(() => {});

  const byRiver = $derived(
    index(
      rivers.filter((river) => river.gauges).sort((a, b) => b.gauges - a.gauges),
      ({ name }) => [name.replace(/^(River|Afon) /, ''), name]
    )
  );
  const byGauge = $derived(
    index(feed.live?.gauges ?? [], ({ name, river, town, id }) => [name, river, town, id])
  );

  const matches = $derived.by(() => {
    const found = find(byRiver, query)
      .slice(0, RIVERS)
      .map((river) => ({
        href: `/river/${river.slug}`,
        title: river.name,
        meta: [`River, ${plural(river.gauges, 'gauge')}`, river.into && `into the ${river.into}`]
      }));
    const gauges = find(byGauge, query)
      .slice(0, MOST - found.length)
      .map((g) => ({
        href: `/station/${g.id}`,
        title: g.name,
        meta: [g.river, g.town, `${kindLabel[g.kind]} gauge`]
      }));
    return [...found, ...gauges];
  });
  const nothing = $derived(open && feed.live && plain(query).length > 1 && !matches.length);

  function pick(href: string) {
    open = false;
    query = '';
    goto(href, { reset: false });
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') open = false;
    if (!matches.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open = true;
      active = (active + (event.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      pick(matches[Math.min(active, matches.length - 1)].href);
    }
  }
</script>

<div class="search">
  <label class="visually-hidden" for="find">Find a river, town or gauge</label>
  <input
    id="find"
    type="search"
    role="combobox"
    autocomplete="off"
    placeholder={feed.live ? 'Find a river, town or gauge' : 'Loading the gauges...'}
    aria-expanded={open && matches.length > 0}
    aria-controls="found"
    aria-activedescendant={open && matches.length ? `found-${active}` : undefined}
    bind:value={query}
    onfocus={fetchRivers}
    oninput={() => ((open = true), (active = 0))}
    onblur={() => (open = false)}
    {onkeydown}
  />
  {#if open && matches.length}
    <ul id="found" role="listbox" aria-label="Matching rivers and gauges">
      {#each matches as match, i (match.href)}
        <li
          id="found-{i}"
          role="option"
          aria-selected={i === active}
          onpointerdown={(event) => (event.preventDefault(), pick(match.href))}
        >
          <strong>{match.title}</strong>
          <span>{match.meta.filter(Boolean).join(' · ')}</span>
        </li>
      {/each}
    </ul>
  {/if}
  <p class:nothing role="status">
    {#if nothing}No river, town or gauge matches that{/if}
  </p>
</div>

<style>
  .search {
    grid-column: 1 / -1;
    position: relative;
  }

  input {
    width: 100%;
    min-height: var(--tap);
    padding: 0 var(--space-3);
    background: var(--stone-sunk);
    border: 1px solid var(--incise);
    border-radius: var(--radius);

    &::placeholder {
      color: var(--ink-soft);
    }
  }

  ul,
  .nothing {
    position: absolute;
    inset: calc(100% + var(--space-1)) 0 auto;
    z-index: 2;
    padding: var(--space-1);
    list-style: none;
    background: var(--stone);
    border: 1px solid var(--incise);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px var(--incise);
  }

  .nothing {
    padding: var(--space-3);
    font-size: 0.875rem;
    color: var(--ink-soft);
  }

  li {
    display: grid;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    cursor: pointer;

    span {
      font-size: 0.8125rem;
      color: var(--ink-soft);
    }

    &[aria-selected='true'],
    &:hover {
      background: var(--stone-sunk);
    }
  }
</style>
