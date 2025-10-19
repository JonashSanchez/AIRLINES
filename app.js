// Domain data using arrays and functions
const AIRPORTS = ["MNL", "CEB", "DVO", "ILO", "BCD", "KLO"];
const CITY_TO_CODE = {
    MNL: "MNL", MANILA: "MNL",
    CEB: "CEB", CEBU: "CEB",
    DVO: "DVO", DAVAO: "DVO",
    ILO: "ILO", ILOILO: "ILO",
    BCD: "BCD", BACOLOD: "BCD",
    KLO: "KLO", KALIBO: "KLO"
};

function normalizeAirport(input) {
    if (!input) return null;
    const key = input.trim().toUpperCase();
    return CITY_TO_CODE[key] || null;
}

// Predefined schedules. Each item represents one flight option.
// For round-trip, outbound and return are represented by two separate items with a shared key.
const SCHEDULES = (() => {
    const toPrice = (base) => ({ promo: base, regular: Math.round(base * 1.25) });
    const make = (id, from, to, date, departTime, arriveTime, hours, seats, flightNo, terminal, price) => ({
        id, from, to, date, departTime, arriveTime, hours, seats, flightNo, terminal, price
    });
    const data = [];
    let id = 1;
    const addDailyWithVariants = (from, to, startDate, days, basePrice, durationHours) => {
        // Three variants per day: morning, afternoon, evening
        const variants = [
            { h: 8, m: 0 },
            { h: 13, m: 30 },
            { h: 19, m: 15 }
        ];
        for (let i = 0; i < days; i++) {
            const date = new Date(startDate);
            date.setDate(date.getDate() + i);
            variants.forEach((v, vi) => {
                const departTime = `${String(v.h).padStart(2, "0")}:${String(v.m).padStart(2, "0")}`;
                const arrive = new Date(date);
                arrive.setHours(arrive.getHours() + durationHours);
                const arriveTime = `${String(arrive.getHours()).padStart(2, "0")}:${String(arrive.getMinutes()).padStart(2, "0")}`;
                const flightNo = `5J ${560 + ((i * 3 + vi) % 9) * 5}`;
                const terminal = (vi % 2 === 0) ? "T2" : "T3";
                const seats = 20 + ((i + vi) % 6) * 5;
                const price = toPrice(basePrice + (vi * 120) + i * 40);
                data.push(make(id++, from, to, toISO(date), departTime, arriveTime, durationHours, seats, flightNo, terminal, price));
            });
        }
    };
    const today = new Date();
    addDailyWithVariants("MNL", "CEB", today, 10, 2200, 1);
    addDailyWithVariants("CEB", "MNL", today, 10, 2300, 1);
    addDailyWithVariants("MNL", "DVO", today, 10, 2900, 2);
    addDailyWithVariants("DVO", "MNL", today, 10, 3000, 2);
    return data;
})();

// Route catalog to derive defaults (duration and base price)
const ROUTES = {
    "MNL-CEB": { duration: 1, base: 2200 },
    "CEB-MNL": { duration: 1, base: 2300 },
    "MNL-DVO": { duration: 2, base: 2900 },
    "DVO-MNL": { duration: 2, base: 3000 },
    "MNL-ILO": { duration: 1, base: 2100 },
    "ILO-MNL": { duration: 1, base: 2100 },
    "MNL-BCD": { duration: 1, base: 2050 },
    "BCD-MNL": { duration: 1, base: 2050 },
    "MNL-KLO": { duration: 1, base: 1900 },
    "KLO-MNL": { duration: 1, base: 1900 }
};

function getRouteInfo(from, to) {
    const key = `${from}-${to}`;
    return ROUTES[key] || { duration: 1.5, base: 2500 };
}

// Ensure we have at least 3 schedules for a given route and date.
function ensureSchedulesForDate(from, to, date) {
    let list = SCHEDULES.filter(f => f.from === from && f.to === to && f.date === date);
    if (list.length >= 3) return list;
    const { duration, base } = getRouteInfo(from, to);
    const variants = [ { h: 8, m: 0 }, { h: 13, m: 30 }, { h: 19, m: 15 } ];
    // Generate IDs continuing from current max
    let nextId = SCHEDULES.length ? Math.max(...SCHEDULES.map(f => f.id)) + 1 : 1;
    variants.forEach((v, idx) => {
        const departTime = `${String(v.h).padStart(2, "0")}:${String(v.m).padStart(2, "0")}`;
        const d = new Date(date);
        const arrive = new Date(d);
        arrive.setHours(arrive.getHours() + duration);
        const arriveTime = `${String(arrive.getHours()).padStart(2, "0")}:${String(arrive.getMinutes()).padStart(2, "0")}`;
        const seq = (new Date(date).getDate() + idx) % 9;
        const flightNo = `5J ${560 + seq * 5}`;
        const terminal = idx % 2 === 0 ? 'T2' : 'T3';
        const seats = 25 + (idx * 10);
        const price = { promo: base + idx * 120, regular: Math.round((base + idx * 120) * 1.25) };
        const fareType = idx < 2 ? 'Promo Fare' : 'None';
        SCHEDULES.push({ id: nextId++, from, to, date, departTime, arriveTime, hours: duration, seats, flightNo, terminal, price, fareType });
    });
    return SCHEDULES.filter(f => f.from === from && f.to === to && f.date === date);
}

// App state
const appState = {
    criteria: null,
    selectedFlights: { outbound: null, inbound: null },
    passengers: []
};

// Utilities
function toISO(d) { return new Date(d).toISOString().slice(0, 10); }
function qs(sel) { return document.querySelector(sel); }
function qsa(sel) { return Array.from(document.querySelectorAll(sel)); }
function show(id) { qsa(".view").forEach(v => v.classList.remove("visible")); qs(`#${id}`).classList.add("visible");
    qsa(".step-btn").forEach(b => b.classList.remove("active"));
    qsa(".step-btn").forEach(b => { if (b.dataset.target === id) b.classList.add("active"); });
}

// Modal helpers to replace alert()
let modalOnClose = null;
function showModal(message, variant = 'error', onClose) {
    const overlay = qs('#modalOverlay');
    const modal = qs('#modal');
    const msg = qs('#modalMessage');
    const icon = qs('#modalIcon');
    msg.textContent = message;
    icon.textContent = variant === 'error' ? '!' : (variant === 'success' ? '✓' : 'i');
    modal.classList.remove('is-error','is-info','is-success');
    modal.classList.add(variant === 'error' ? 'is-error' : variant === 'success' ? 'is-success' : 'is-info');
    overlay.classList.remove('hidden');
    modal.classList.remove('hidden');
    modalOnClose = typeof onClose === 'function' ? onClose : null;
}
function hideModal() {
    qs('#modalOverlay').classList.add('hidden');
    qs('#modal').classList.add('hidden');
    const cb = modalOnClose; modalOnClose = null; if (cb) cb();
}
document.addEventListener('click', (e) => {
    if (e.target && (e.target.id === 'modalClose' || e.target.id === 'modalOverlay')) hideModal();
});

// Home interactions
const bookFlightBtn = qs('#bookFlightBtn');
const bookingForm = qs('#bookingForm');
const tripType = qs('#tripType');
const returnDateWrap = qs('#returnDateWrap');
const returnDate = qs('#returnDate');
const departDate = qs('#departDate');

// init dates
const todayISO = toISO(new Date());
departDate.min = todayISO;
returnDate.min = todayISO;
qs('#year').textContent = new Date().getFullYear();

bookFlightBtn.addEventListener('click', () => {
    bookingForm.classList.toggle('hidden');
});

tripType.addEventListener('change', () => {
    const isOneWay = tripType.value === 'oneway';
    returnDateWrap.style.display = isOneWay ? 'none' : 'flex';
    returnDate.required = !isOneWay;
    // Clear any previously selected flights when switching types
    appState.selectedFlights = { outbound: null, inbound: null };
});

bookingForm.addEventListener('submit', (e) => {
    e.preventDefault();
    // Accept city names or IATA codes and normalize to IATA codes
    const from = normalizeAirport(qs('#fromInput').value);
    const to = normalizeAirport(qs('#toInput').value);
    const type = tripType.value; // 'round' | 'oneway'
    const depart = departDate.value;
    const ret = returnDate.value;
    const pax = parseInt(qs('#passengersInput').value, 10) || 1;

    const errors = validateCriteria({ from, to, type, depart, ret, pax });
    if (errors.length) { showModal(errors.join('\n')); return; }

    appState.criteria = { from, to, type, depart, ret, pax };
    // Reset selections for a fresh search so round-trip requires both picks
    appState.selectedFlights = { outbound: null, inbound: null };
    renderFlights();
    enableSteps(['flights']);
    show('flights');
});

function validateCriteria(c) {
    const errs = [];
    if (!AIRPORTS.includes(c.from)) errs.push('Unknown origin. Use codes like MNL, CEB, DVO.');
    if (!AIRPORTS.includes(c.to)) errs.push('Unknown destination.');
    if (c.from === c.to) errs.push('From and To cannot be the same.');
    if (!c.depart) errs.push('Depart date required.');
    if (c.type === 'round' && !c.ret) errs.push('Return date required for round trip.');
    if (c.ret && c.depart && c.ret < c.depart) errs.push('Return date must be after depart date.');
    if (c.pax < 1 || c.pax > 9) errs.push('Passengers must be between 1 and 9.');
    return errs;
}

function enableSteps(ids) {
    qsa('.step-btn').forEach(b => {
        if (ids.includes(b.dataset.target)) b.removeAttribute('disabled');
    });
}

// Flight search and rendering
function searchFlights(criteria) {
    const outbound = ensureSchedulesForDate(criteria.from, criteria.to, criteria.depart);
    const inbound = criteria.type === 'round' ? ensureSchedulesForDate(criteria.to, criteria.from, criteria.ret) : [];
    return { outbound, inbound };
}

function renderFlights() {
    const container = qs('#flightsContainer');
    container.innerHTML = '';
    const { outbound, inbound } = searchFlights(appState.criteria);
    const makeList = (list, direction) => {
        const title = document.createElement('h3');
        const dateLabel = direction === 'outbound' ? appState.criteria.depart : appState.criteria.ret;
        title.textContent = (direction === 'outbound' ? 'Departing' : 'Returning') + ` • ${dateLabel}`;
        container.appendChild(title);
        if (list.length === 0) {
            const none = document.createElement('div');
            none.className = 'card';
            none.textContent = 'No schedules found for selected date.';
            container.appendChild(none);
            return;
        }
        list.forEach(f => container.appendChild(renderFlightCard(f, direction)));
    };
    makeList(outbound, 'outbound');
    if (appState.criteria.type === 'round') makeList(inbound, 'inbound');
}

function renderFlightCard(flight, direction) {
    const wrap = document.createElement('div');
    wrap.className = 'flight';
    wrap.dataset.id = String(flight.id);
    wrap.innerHTML = `
        <div>
            <div><strong>${flight.from} → ${flight.to}</strong> • ${flight.date}</div>
            <div class="meta">
  ${flight.departTime} - ${flight.arriveTime} • ${flight.hours}h • 
  <span class="flight-no">${flight.flightNo}</span> • Terminal ${flight.terminal} • 
  Seats <strong class="seats">${flight.seats}</strong>
  </div>
            <div class="meta">Fare: <span class="badge">${flight.fareType || 'Promo Fare'}</span> ₱${flight.price.promo.toLocaleString()} &nbsp;|&nbsp; Regular ₱${flight.price.regular.toLocaleString()}</div>
        </div>
        <div class="fare">
            <div class="price">₱${flight.price.promo.toLocaleString()}</div>
            <button class="primary select-btn" aria-label="Select ${flight.from} to ${flight.to} ${flight.departTime}">Select</button>
        </div>`;
    wrap.querySelector('.select-btn').addEventListener('click', () => {
        appState.selectedFlights[direction] = flight;
        // Visually mark selected in this list
        containerHighlightSelection(direction, flight.id);
        // If one-way, only outbound is needed. If round, require both.
        const needInbound = appState.criteria.type === 'round';
        const ready = appState.selectedFlights.outbound && (!needInbound || appState.selectedFlights.inbound);
        if (ready) {
            buildPassengerForm();
            enableSteps(['passengers']);
            show('passengers');
        } else {
            showModal('Select your ' + (direction === 'outbound' ? 'return' : 'departing') + ' flight.','info');
        }
    });
    return wrap;
}

function containerHighlightSelection(direction, id) {
    const lists = qsa('#flightsContainer .flight');
    lists.forEach(card => card.classList.remove('selected'));
    // The last added cards correspond to current render; simple highlight by id match
    const match = qsa('#flightsContainer .flight').find(el => el.dataset && el.dataset.id === String(id));
    if (match) match.classList.add('selected');
}

// Passenger form
function buildPassengerForm() {
    const form = qs('#passengerForm');
    form.innerHTML = '';
    appState.passengers = [];
    const count = appState.criteria.pax;
    for (let i = 0; i < count; i++) {
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
            <h3>Passenger ${i + 1}</h3>
            <div class="grid">
                <label>First Name<input required name="firstName${i}"></label>
                <label>Last Name<input required name="lastName${i}"></label>
                <label>Birthdate<input required type="date" name="birth${i}"></label>
                <label>Email<input required type="email" name="email${i}"></label>
            </div>`;
        form.appendChild(card);
    }
}

qs('#backToHome').addEventListener('click', () => show('home'));
qs('#backToFlights').addEventListener('click', () => show('flights'));

qs('#toSummary').addEventListener('click', () => {
    const form = qs('#passengerForm');
    const inputs = Array.from(form.querySelectorAll('input'));
    for (const input of inputs) {
        if (!input.checkValidity() || !input.value.trim()) {
            input.reportValidity();
            showModal('Please complete all passenger fields before continuing.','error');
            return;
        }
    }
    const pax = [];
    const count = appState.criteria.pax;
    for (let i = 0; i < count; i++) {
        pax.push({
            firstName: form.querySelector(`[name="firstName${i}"]`).value.trim(),
            lastName: form.querySelector(`[name="lastName${i}"]`).value.trim(),
            birth: form.querySelector(`[name="birth${i}"]`).value,
            email: form.querySelector(`[name="email${i}"]`).value.trim()
        });
    }
    appState.passengers = pax;
    renderSummary();
    enableSteps(['summary']);
    show('summary');
});

function renderSummary() {
    const wrap = qs('#summaryContent');
    const { outbound, inbound } = appState.selectedFlights;
    const paxCount = appState.passengers.length;
    const priceOutbound = outbound.price.promo * paxCount;
    const priceInbound = inbound ? inbound.price.promo * paxCount : 0;
    const total = priceOutbound + priceInbound;
    const flightBlock = (f, title) => `
        <div class="card">
            <h3>${title}</h3>
            <div>${f.from} → ${f.to} • ${f.date} • ${f.departTime}-${f.arriveTime} • ${f.flightNo} • T${f.terminal}</div>
            <div class="meta">Promo Fare x${paxCount}: ₱${(f.price.promo * paxCount).toLocaleString()}</div>
        </div>`;
    wrap.innerHTML = `
        ${flightBlock(outbound, 'Departing')}
        ${inbound ? flightBlock(inbound, 'Returning') : ''}
        <div class="card">
            <h3>Passengers (${paxCount})</h3>
            <ol>${appState.passengers.map(p => `<li>${p.lastName}, ${p.firstName} • ${p.email}</li>`).join('')}</ol>
            <div class="price">Total: ₱${total.toLocaleString()}</div>
        </div>`;
}

qs('#backToPassengers').addEventListener('click', () => show('passengers'));

qs('#bookNow').addEventListener('click', () => {
    showModal('Success! Your booking is confirmed. A confirmation email will be sent.','success', () => { location.reload(); });
});

// Step navigation (read-only)
qsa('.step-btn').forEach(btn => btn.addEventListener('click', () => {
    if (btn.disabled) return;
    show(btn.dataset.target);
}));

// Topbar quick nav
qs('#navHome')?.addEventListener('click', () => show('home'));
qs('#navFlights')?.addEventListener('click', () => {
    if (!appState.criteria) { showModal('Fill booking details first','info'); return; }
    renderFlights();
    enableSteps(['flights']);
    show('flights');
});
qs('#navBook')?.addEventListener('click', () => {
    bookingForm.classList.remove('hidden');
    show('home');
});


