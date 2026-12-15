const axios = require('axios');

// Configuration via environment variables
const TARGET = 'https://fluffy-clubs-thank.loca.lt/api/client/reservations';
const CONCURRENCY = 10
const TOTAL = 5
const AUTH_HEADER = 'Bearer eyJhbGciOiJSUzI1NiIsImtpZCI6ImM5YTBjMWRlYWEyN2JjNjMyNTUzYmM4MWEyMmQ4NzY1MWM3MTMyY2IiLCJ0eXAiOiJKV1QifQ.eyJpc3MiOiJodHRwczovL3NlY3VyZXRva2VuLmdvb2dsZS5jb20vZ2FyYWdlLTM2YTU4IiwiYXVkIjoiZ2FyYWdlLTM2YTU4IiwiYXV0aF90aW1lIjoxNzc5NDcyMjE4LCJ1c2VyX2lkIjoiZWtFMEs4c3ZxclhwdEZoQ3lmU29aY2lnN2tvMiIsInN1YiI6ImVrRTBLOHN2cXJYcHRGaEN5ZlNvWmNpZzdrbzIiLCJpYXQiOjE3Nzk0NzIyMTgsImV4cCI6MTc3OTQ3NTgxOCwiZW1haWwiOiJhYmR1bGxhaGlzbWFlbDA3OEBnbWFpbC5jb20iLCJlbWFpbF92ZXJpZmllZCI6ZmFsc2UsImZpcmViYXNlIjp7ImlkZW50aXRpZXMiOnsiZW1haWwiOlsiYWJkdWxsYWhpc21hZWwwNzhAZ21haWwuY29tIl19LCJzaWduX2luX3Byb3ZpZGVyIjoicGFzc3dvcmQifX0.PxmTljcnbCA0RgAIra4-Gm-Y8_RzmNqvblTZsABXS_e4JXfg4RbeypiWUa4DBT66pCrk83fc9vWdqZyemYuxvSlU-hsvg54okC8F7cJnrSYhOdVLVGnqWK8DfZ2CaJUIlWRnoRBs_jfjzWc8L-Self7EEyErGwoUx5iTP51RLiq0uqw7RIX45S8U3Q4cBWwSGoVTatE7EERYG8f4Sa8ODbPre1ynnvMw3VeanuwEMMZPXfjcS6W9urQMLMC78wcyiRSras8ZayzIOdDipxtT2gGuF5SsY1CcI8D84t4PeuxyhJkjrypkKrc0zDYW5uHwX-94nqvxE6EwxYKf3RnBFA' // e.g. 'Bearer <token>'
const MAX_RESERVATION_HOURS = 4;
const RUN_MODE = 'stress'

function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function makePayload(caseType, overrides = {}) {
    const plates = ['A B C 115', 'X Y Z 999', 'T E S 011', 'C A R 007', 'U S R 123'];
    const plateNumber = (overrides.plateNumber) || (plates[randomInt(0, plates.length - 1)] + '-' + randomInt(1, 9999));

    const now = new Date();
    const startOffsetMinutes = caseType === 'immediate' ? 0 : (overrides.startOffsetMinutes ?? randomInt(5, 60));
    const durationMinutes = overrides.durationMinutes ?? randomInt(30, Math.max(30, MAX_RESERVATION_HOURS * 60));

    const start = new Date(now.getTime() + startOffsetMinutes * 60000);
    const end = new Date(start.getTime() + durationMinutes * 60000);

    const paymentTypeDecision = overrides.paymentTypeDecision || (Math.random() < 0.1 ? 'CARD' : 'CASH');

    const payload = {
        plateNumber,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        paymentTypeDecision,
        isImmediate: caseType === 'immediate'
    };

    return { ...payload, ...overrides.extra };
}

async function sendRequest(payload) {
    const headers = { 'Content-Type': 'application/json' };
    if (AUTH_HEADER) headers['Authorization'] = AUTH_HEADER;

    const started = Date.now();
    try {
        const res = await axios.post(TARGET, payload, { headers, timeout: 20000 });
        return { status: res.status, time: Date.now() - started, body: res.data };
    } catch (err) {
        const time = Date.now() - started;
        if (err.response) {
            return { status: err.response.status, time, body: err.response.data };
        }
        return { status: 'ERR', time, error: err.message };
    }
}

async function runStress() {
    console.log(`Target: ${TARGET}`);
    console.log(`Mode: stress | Concurrency: ${CONCURRENCY} | Total: ${TOTAL}`);

    let sent = 0;
    const results = [];

    async function worker() {
        while (true) {
            const idx = ++sent;
            if (idx > TOTAL) break;
            const caseType = Math.random() < 0.3 ? 'immediate' : 'future';
            const payload = makePayload(caseType);
            const r = await sendRequest(payload);
            results.push(r);
            if (idx % 50 === 0) console.log(`Progress: ${idx}/${TOTAL}`);
        }
    }

    const workers = [];
    for (let i = 0; i < CONCURRENCY; i++) workers.push(worker());
    await Promise.all(workers);

    summarize(results);
}

async function runCases() {
    console.log(`Target: ${TARGET}`);
    console.log('Mode: cases | Running predefined test cases');

    const cases = [];

    // 1. Missing fields
    cases.push({ name: 'missing_fields', payload: { plateNumber: 'MISSING' } });

    // 2. Invalid time range (start >= end)
    const now = new Date();
    cases.push({ name: 'invalid_time_range', payload: { plateNumber: 'INV1', startTime: now.toISOString(), endTime: new Date(now.getTime() - 60000).toISOString(), paymentTypeDecision: 'CASH', isImmediate: false } });

    // 3. Immediate valid
    cases.push({ name: 'immediate_valid', payload: makePayload('immediate') });

    // 4. Future valid
    cases.push({ name: 'future_valid', payload: makePayload('future') });

    // 5. Double booking attempt (same user multiple requests)
    const doublePlate = 'DOUBLE-TEST-1';
    cases.push({ name: 'double_1', payload: makePayload('future', { extra: null, plateNumber: doublePlate }) });
    cases.push({ name: 'double_2', payload: makePayload('future', { extra: null, plateNumber: doublePlate }) });

    // 6. Payment CARD path (may fail if Stripe not configured)
    cases.push({ name: 'card_path', payload: makePayload('future', { paymentTypeDecision: 'CARD' }) });

    const results = [];
    for (const c of cases) {
        console.log(`Running case: ${c.name}`);
        const r = await sendRequest(c.payload);
        console.log(`-> status: ${r.status} | time: ${r.time}ms`);
        results.push({ case: c.name, result: r });
    }

    summarize(results.map(r => r.result));
}

function summarize(results) {
    const counts = results.reduce((acc, r) => {
        const key = r.status;
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    }, {});

    const times = results.map(r => r.time).filter(t => typeof t === 'number');
    const avg = times.reduce((s, v) => s + v, 0) / (times.length || 1);
    console.log('\n=== Summary ===');
    console.log('Total requests:', results.length);
    console.log('Status counts:', counts);
    console.log(`Latency ms avg: ${avg.toFixed(1)} | min: ${Math.min(...times)} | max: ${Math.max(...times)}`);
    const errors = results.filter(r => r.status !== 200 && r.status !== 201);
    if (errors.length) {
        console.log('Sample errors (up to 5):', errors.slice(0, 5));
    }
}

async function main() {
    if (RUN_MODE === 'cases') await runCases();
    else await runStress();
}

main().catch(e => {
    console.error('Runner error:', e);
    process.exit(1);
});
