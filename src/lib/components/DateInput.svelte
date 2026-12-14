<script lang="ts">
	import { onMount } from 'svelte';
	import { Calendar, Popover } from 'bits-ui';
	import { parseDate, today as todayIn, type DateValue } from '@internationalized/date';

	/**
	 * Date field. Pointer devices (macOS, Windows) get a Folio calendar popover;
	 * touch devices and the no-JS page keep the native picker (iOS wheel), which is excellent there.
	 * The submitted value is always an ISO date (YYYY-MM-DD) under `name`.
	 */
	let {
		name,
		value = $bindable(''),
		min,
		max,
		required = false,
		id,
		invalid = false,
		placeholder = 'Choisir une date',
		onchange
	}: {
		name: string;
		value?: string;
		min?: string;
		max?: string;
		required?: boolean;
		id?: string;
		invalid?: boolean;
		placeholder?: string;
		onchange?: (value: string) => void;
	} = $props();

	let enhanced = $state(false);
	let open = $state(false);

	onMount(() => {
		enhanced = matchMedia('(pointer: fine)').matches;
	});

	const toDate = (iso: string | undefined) => {
		if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
		try {
			return parseDate(iso);
		} catch {
			return undefined;
		}
	};

	const selected = $derived(toDate(value));
	const minValue = $derived(toDate(min));
	const maxValue = $derived(toDate(max));
	const label = new Intl.DateTimeFormat('fr-BE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
	const display = $derived(selected ? label.format(new Date(`${value}T00:00:00Z`)) : '');

	function set(next: string) {
		value = next;
		onchange?.(next);
	}

	function choose(date: DateValue | undefined) {
		if (!date) return;
		set(date.toString());
		open = false;
	}

	const now = todayIn('Europe/Brussels');
	const todayAllowed = $derived(!(minValue && now.compare(minValue) < 0) && !(maxValue && now.compare(maxValue) > 0));
</script>

{#if enhanced}
	<input type="hidden" {name} {value} />
	<Popover.Root bind:open>
		<div class="date-field" class:invalid class:empty={!selected}>
			<Popover.Trigger {id} class="date-trigger" aria-invalid={invalid || undefined} aria-label={selected ? `Date : ${display}. Modifier` : placeholder}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
				<span class="text">{selected ? display : placeholder}</span>
			</Popover.Trigger>
			{#if selected && !required}
				<button type="button" class="clear" aria-label="Effacer la date" onclick={() => set('')}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8l8 8M16 8l-8 8" /></svg>
				</button>
			{/if}
		</div>
		<Popover.Content
			class="date-popover"
			side="bottom"
			align="start"
			sideOffset={6}
			collisionPadding={12}
			strategy="fixed"
			onEscapeKeydown={(event) => { event.preventDefault(); open = false; }}
		>
			<Calendar.Root
				type="single"
				value={selected}
				onValueChange={choose}
				placeholder={selected ?? minValue}
				{minValue}
				{maxValue}
				locale="fr-BE"
				weekStartsOn={1}
				weekdayFormat="short"
				fixedWeeks
				initialFocus
				class="calendar"
			>
				{#snippet children({ months, weekdays })}
					<Calendar.Header class="cal-header">
						<Calendar.Heading class="cal-heading" />
						<div class="cal-nav">
							<Calendar.PrevButton class="cal-nav-btn" aria-label="Mois précédent">
								<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
							</Calendar.PrevButton>
							<Calendar.NextButton class="cal-nav-btn" aria-label="Mois suivant">
								<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
							</Calendar.NextButton>
						</div>
					</Calendar.Header>
					{#each months as month (month.value.toString())}
						<Calendar.Grid class="cal-grid">
							<Calendar.GridHead>
								<Calendar.GridRow class="cal-row">
									{#each weekdays as day, index (index)}
										<Calendar.HeadCell class="cal-head-cell">{day.slice(0, 2)}</Calendar.HeadCell>
									{/each}
								</Calendar.GridRow>
							</Calendar.GridHead>
							<Calendar.GridBody>
								{#each month.weeks as week, index (index)}
									<Calendar.GridRow class="cal-row">
										{#each week as date (date.toString())}
											<Calendar.Cell {date} month={month.value} class="cal-cell">
												<Calendar.Day class="cal-day" />
											</Calendar.Cell>
										{/each}
									</Calendar.GridRow>
								{/each}
							</Calendar.GridBody>
						</Calendar.Grid>
					{/each}
				{/snippet}
			</Calendar.Root>
			{#if todayAllowed}
				<div class="cal-footer">
					<button type="button" class="link" onclick={() => choose(now)}>Aujourd’hui</button>
				</div>
			{/if}
		</Popover.Content>
	</Popover.Root>
{:else}
	<input type="date" {id} {name} bind:value {min} {max} {required} aria-invalid={invalid || undefined} onchange={() => onchange?.(value)} />
{/if}

<style>
	.date-field { position: relative; display: flex; align-items: center; }
	.date-field :global(.date-trigger) { display: flex; align-items: center; gap: 8px; width: 100%; height: 40px; padding: 0 34px 0 11px; border: 1px solid transparent; border-radius: 9px; color: var(--text); background: var(--fill); font-size: 15px; text-align: left; transition: background var(--duration-fast) ease, border-color var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
	.date-field :global(.date-trigger:hover) { background: var(--fill-strong); }
	.date-field :global(.date-trigger:focus-visible), .date-field :global(.date-trigger[data-state="open"]) { border-color: var(--focus); outline: none; background: var(--surface); box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus) 22%, transparent); }
	.date-field.invalid :global(.date-trigger) { border-color: var(--danger); }
	.date-field :global(.date-trigger svg) { width: 17px; height: 17px; flex: 0 0 17px; fill: none; stroke: var(--text-tertiary); stroke-width: 1.7; stroke-linecap: round; }
	.text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.text::first-letter { text-transform: uppercase; }
	.empty .text { color: var(--text-tertiary); }
	.clear { position: absolute; right: 6px; display: grid; width: 24px; height: 24px; place-items: center; padding: 0; border: 0; border-radius: 50%; color: var(--text-secondary); background: var(--fill-strong); }
	.clear:hover { color: var(--text); }
	.clear svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; }

	:global(.date-popover) { z-index: 200; width: 288px; padding: 12px 12px 8px; border: 1px solid var(--material-border); border-radius: 14px; background: var(--bg-elevated); box-shadow: var(--shadow-l); transform-origin: var(--bits-popover-content-transform-origin, top left); animation: date-pop 180ms var(--ease-spring); }
	:global(.date-popover:focus-visible) { outline: none; }
	:global(.date-popover .cal-header) { display: flex; justify-content: space-between; align-items: center; margin: 0 2px 8px 6px; }
	:global(.date-popover .cal-heading) { font-size: 15px; font-weight: 650; letter-spacing: -.01em; }
	:global(.date-popover .cal-heading)::first-letter { text-transform: uppercase; }
	:global(.date-popover .cal-nav) { display: flex; gap: 2px; }
	:global(.date-popover .cal-nav-btn) { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 7px; color: var(--accent); background: transparent; }
	:global(.date-popover .cal-nav-btn:hover) { background: var(--fill); }
	:global(.date-popover .cal-nav-btn[data-disabled]) { opacity: .3; cursor: default; background: none; }
	:global(.date-popover .cal-nav-btn svg) { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
	:global(.date-popover .cal-grid) { width: 100%; border-collapse: collapse; }
	:global(.date-popover .cal-row) { display: grid; grid-template-columns: repeat(7, 1fr); }
	:global(.date-popover .cal-head-cell) { padding: 2px 0 6px; color: var(--text-tertiary); font-size: 11px; font-weight: 600; text-align: center; text-transform: capitalize; }
	:global(.date-popover .cal-cell) { display: grid; place-items: center; padding: 1px 0; }
	:global(.date-popover .cal-day) { display: grid; width: 34px; height: 34px; place-items: center; border-radius: 50%; color: var(--text); font-size: 14px; font-variant-numeric: tabular-nums; cursor: pointer; transition: background var(--duration-fast) ease, color var(--duration-fast) ease; }
	:global(.date-popover .cal-day:hover) { background: var(--fill); }
	:global(.date-popover .cal-day[data-today]) { color: var(--accent); font-weight: 700; }
	:global(.date-popover .cal-day[data-selected]) { color: #fff; background: var(--accent-action); font-weight: 650; }
	:global(.date-popover .cal-day[data-outside-month]) { color: var(--text-tertiary); opacity: .5; }
	:global(.date-popover .cal-day[data-disabled]), :global(.date-popover .cal-day[data-unavailable]) { color: var(--text-tertiary); opacity: .35; cursor: default; background: none; }
	:global(.date-popover .cal-day:focus-visible) { outline: 2px solid var(--focus); outline-offset: 1px; }
	:global(.date-popover .cal-footer) { display: flex; justify-content: center; margin-top: 4px; padding-top: 8px; border-top: 1px solid var(--separator); font-size: var(--text-footnote); }
	@keyframes date-pop { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: none; } }
</style>
