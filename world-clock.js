(() => {
	'use strict';

	const storageKey = 'world-clock-state-v1';
	const defaultZones = {
		'San Francisco': 'America/Los_Angeles',
		London: 'Europe/London',
		Tokyo: 'Asia/Tokyo',
		Sydney: 'Australia/Sydney',
		Dubai: 'Asia/Dubai',
		'New York': 'America/New_York'
	};
	const grid = document.querySelector('.clock-grid');
	const search = document.querySelector('.search');
	const sort = document.querySelector('select[aria-label="Sort clocks"]');
	const toolbar = document.querySelector('.toolbar');
	const main = document.querySelector('main');

	if (!grid || !search || !sort || !toolbar || !main) return;

	const initialCities = Array.from(grid.querySelectorAll('.clock-card')).map((card, index) => {
		const city = card.querySelector('.city')?.textContent.trim() || `City ${index + 1}`;
		const timezoneLabel = card.querySelector('.timezone')?.textContent.trim() || '';
		const [country] = timezoneLabel.split(' · ');
		return {
			id: city.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-') || `city-${index}`,
			city,
			country: country === city ? '' : country,
			timezone: defaultZones[city] || 'UTC',
			hour12: null
		};
	});

	function isValidZone(timezone) {
		try {
			new Intl.DateTimeFormat('en', { timeZone: timezone });
			return true;
		} catch {
			return false;
		}
	}

	function readState() {
		try {
			const stored = JSON.parse(localStorage.getItem(storageKey));
			if (stored && Array.isArray(stored.cities)) {
				return {
					cities: stored.cities.filter(city => city && typeof city.city === 'string' && isValidZone(city.timezone)),
					use24Hour: Boolean(stored.use24Hour)
				};
			}
		} catch { }
		return { cities: initialCities, use24Hour: false };
	}

	const savedState = readState();
	let cities = savedState.cities;
	let use24Hour = savedState.use24Hour;
	let detailsCityId = null;

	function saveState() {
		try {
			localStorage.setItem(storageKey, JSON.stringify({ cities, use24Hour }));
		} catch {
			setMessage('Your browser could not save these clock settings.');
		}
	}

	function setMessage(message) {
		const note = document.querySelector('.footer-note');
		if (note) note.textContent = message;
	}

	function formatForCity(city) {
		if (city.hour12 === true) return true;
		if (city.hour12 === false) return false;
		return !use24Hour;
	}

	function formatTime(timezone, date, hour12) {
		return new Intl.DateTimeFormat(undefined, {
			timeZone: timezone,
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hour12
		}).format(date);
	}

	function timezoneOffset(timezone, date) {
		const label = new Intl.DateTimeFormat('en', {
			timeZone: timezone,
			timeZoneName: 'shortOffset'
		}).formatToParts(date).find(part => part.type === 'timeZoneName')?.value || 'GMT';
		return label.replace('GMT', 'UTC');
	}

	function offsetMinutes(timezone, date) {
		const match = timezoneOffset(timezone, date).match(/UTC([+-])(\d{1,2})(?::(\d{2}))?/);
		if (!match) return 0;
		const minutes = Number(match[2]) * 60 + Number(match[3] || 0);
		return match[1] === '+' ? minutes : -minutes;
	}

	function localMinutes(timezone, date) {
		const parts = new Intl.DateTimeFormat('en', {
			timeZone: timezone,
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		}).formatToParts(date);
		const hour = Number(parts.find(part => part.type === 'hour').value);
		const minute = Number(parts.find(part => part.type === 'minute').value);
		return hour * 60 + minute;
	}

	function statusFor(timezone, date) {
		const hour = Math.floor(localMinutes(timezone, date) / 60);
		if (hour >= 9 && hour < 17) return { text: 'Working hours', className: '' };
		if (hour >= 6 && hour < 21) return { text: 'Daytime', className: 'away' };
		return { text: 'Night time', className: 'night' };
	}

	function makeElement(tag, className, text) {
		const element = document.createElement(tag);
		if (className) element.className = className;
		if (text !== undefined) element.textContent = text;
		return element;
	}

	function createCard(city, now) {
		const card = makeElement('article', 'clock-card');
		card.tabIndex = 0;
		card.dataset.cityId = city.id;

		const head = makeElement('div', 'card-head');
		const location = makeElement('div');
		location.append(
			makeElement('div', 'city', city.city),
			makeElement('div', 'timezone', `${city.country ? `${city.country} · ` : ''}${timezoneOffset(city.timezone, now)}`)
		);
		head.append(location);

		const time = makeElement('div', 'time', formatTime(city.timezone, now, formatForCity(city)));
		const date = makeElement('div', 'date', new Intl.DateTimeFormat(undefined, {
			timeZone: city.timezone,
			weekday: 'long',
			month: 'long',
			day: 'numeric',
			year: 'numeric'
		}).format(now));
		const status = statusFor(city.timezone, now);
		const badge = makeElement('span', `status ${status.className}`.trim(), status.text);
		card.append(head, time, date, badge);
		return card;
	}

	function render() {
		const now = new Date();
		const query = search.value.trim().toLocaleLowerCase();
		const sortMode = sort.value;
		const filtered = cities.filter(city =>
			[city.city, city.country, city.timezone].join(' ').toLocaleLowerCase().includes(query)
		);

		filtered.sort((first, second) => {
			if (sortMode === 'city') return first.city.localeCompare(second.city);
			if (sortMode === 'offset') return offsetMinutes(first.timezone, now) - offsetMinutes(second.timezone, now);
			return localMinutes(first.timezone, now) - localMinutes(second.timezone, now);
		});

		grid.replaceChildren();
		if (filtered.length === 0) {
			grid.append(makeElement('p', 'empty-state', cities.length ? 'No matching cities.' : 'No saved clocks.'));
		} else {
			filtered.forEach(city => grid.append(createCard(city, now)));
		}

		if (detailsCityId && detailsDialog.open) updateDetails();
	}

	function createDialog(id, title) {
		const dialog = makeElement('dialog');
		dialog.id = id;
		dialog.setAttribute('aria-labelledby', `${id}-title`);
		const heading = makeElement('h2', '', title);
		heading.id = `${id}-title`;
		dialog.append(heading);
		document.body.append(dialog);
		return dialog;
	}

	const detailsDialog = createDialog('city-details-dialog', 'City details');
	const detailsTime = makeElement('div', 'details-time');
	const detailsCopy = makeElement('p', 'details-copy');
	const detailsFormat = document.createElement('select');
	[
		['default', 'Use global setting'],
		['12', '12-hour time'],
		['24', '24-hour time']
	].forEach(([value, label]) => {
		const option = makeElement('option', '', label);
		option.value = value;
		detailsFormat.append(option);
	});
	const detailsFormatLabel = makeElement('label', 'dialog-field');
	detailsFormatLabel.append(document.createTextNode('Time display'), detailsFormat);
	const detailsClose = makeElement('button', 'secondary', 'Done');
	detailsClose.type = 'button';
	detailsClose.addEventListener('click', () => detailsDialog.close());
	detailsDialog.append(detailsTime, detailsCopy, detailsFormatLabel, detailsClose);

	function updateDetails() {
		const city = cities.find(item => item.id === detailsCityId);
		if (!city) {
			detailsDialog.close();
			return;
		}
		const now = new Date();
		detailsTime.textContent = formatTime(city.timezone, now, formatForCity(city));
		detailsCopy.textContent = `${city.country ? `${city.country} · ` : ''}${city.timezone} · ${timezoneOffset(city.timezone, now)}`;
		detailsFormat.value = city.hour12 === null ? 'default' : city.hour12 ? '12' : '24';
	}

	detailsFormat.addEventListener('change', () => {
		const city = cities.find(item => item.id === detailsCityId);
		if (!city) return;
		city.hour12 = detailsFormat.value === 'default' ? null : detailsFormat.value === '12';
		saveState();
		render();
	});

	function addStyles() {
		const style = document.createElement('style');
		style.textContent = `
			:root { --ink:#172033; --muted:#68748a; --line:#dfe4ec; --panel:#fff; --blue:#3157d5; --blue-light:#edf2ff; --background:#f4f6fa; }
			* { box-sizing:border-box; }
			body { color:var(--ink); background:var(--background); }
			.app { max-width:1180px; min-height:calc(100vh - 48px); margin:24px auto; overflow:hidden; border:1px solid var(--line); border-radius:16px; background:var(--panel); box-shadow:0 10px 30px rgba(23,32,51,.08); }
			.app-header { display:flex; align-items:center; gap:18px; padding:20px 28px; border-bottom:1px solid var(--line); }
			.app-brand { margin-right:auto; font-size:20px; font-weight:800; }
			.clock-card[hidden] { display:none; }
			.clock-card:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible { outline:3px solid #91a8ff; outline-offset:2px; }
			.empty-state { grid-column:1/-1; color:var(--muted); text-align:center; }
			dialog { width:min(460px,calc(100% - 32px)); border:1px solid var(--line); border-radius:12px; padding:24px; color:var(--ink); box-shadow:0 18px 60px rgba(23,32,51,.2); }
			dialog::backdrop { background:rgba(23,32,51,.4); }
			dialog h2 { margin:0 0 18px; }
			.dialog-field { display:grid; gap:7px; color:var(--muted); font-size:14px; }
			.dialog-field input, .dialog-field select { width:100%; min-height:44px; border:1px solid var(--line); border-radius:8px; padding:0 12px; color:var(--ink); background:white; }
			.secondary { min-height:42px; border:1px solid var(--line); border-radius:8px; padding:0 14px; background:white; cursor:pointer; }
			.details-time { font-size:30px; font-weight:800; }
			.details-copy { color:var(--muted); line-height:1.6; }
			@media(max-width:620px) { .app { min-height:100vh; margin:0; border:0; border-radius:0; } .app-header { padding:16px; } main { padding:18px; } .clock-grid,.toolbar { grid-template-columns:1fr; } .primary { grid-column:auto; } }
		`;
		document.head.append(style);
	}

	function enhancePage() {
		addStyles();
		const app = makeElement('div', 'app');
		const header = makeElement('header', 'app-header');
		const brand = makeElement('div', 'app-brand', 'World Clock');
		const formatToggle = makeElement('button', 'icon-button', use24Hour ? '24h' : '12h');
		formatToggle.type = 'button';
		formatToggle.setAttribute('aria-label', `Switch to ${use24Hour ? '12' : '24'}-hour time`);
		formatToggle.addEventListener('click', () => {
			use24Hour = !use24Hour;
			formatToggle.textContent = use24Hour ? '24h' : '12h';
			formatToggle.setAttribute('aria-label', `Switch to ${use24Hour ? '12' : '24'}-hour time`);
			saveState();
			render();
		});
		header.append(brand, formatToggle);

		Array.from(sort.options).forEach(option => {
			const label = option.textContent.toLocaleLowerCase();
			option.value = label.includes('city') ? 'city' : label.includes('utc') || label.includes('offset') ? 'offset' : 'local';
		});
		if (!Array.from(sort.options).some(option => option.value === 'city')) {
			const cityOption = makeElement('option', '', 'Sort: City name');
			cityOption.value = 'city';
			sort.append(cityOption);
		}

		document.body.insertBefore(app, main);
		app.append(header, main);
	}

	grid.addEventListener('click', event => {
		const card = event.target.closest('.clock-card');
		if (!card) return;
		const city = cities.find(item => item.id === card.dataset.cityId);
		if (!city) return;
		detailsCityId = city.id;
		updateDetails();
		detailsDialog.showModal();
	});

	grid.addEventListener('keydown', event => {
		if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.clock-card')) {
			event.preventDefault();
			event.target.click();
		}
	});

	search.addEventListener('input', render);
	sort.addEventListener('change', render);
	document.querySelector('.footer-note')?.replaceChildren(document.createTextNode('Times update automatically. Select a city for details and display settings.'));

	enhancePage();
	render();
	window.setInterval(render, 1000);
})();
