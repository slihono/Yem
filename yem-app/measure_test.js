import fetch from 'node-fetch';

(async function () {
    try {
        const res = await fetch('http://localhost:4000/yem/measure', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: 'Explain recursion in simple terms.', mode: 'auto', quick: false })
        });
        const data = await res.json();
        console.log(JSON.stringify(data, null, 2));
    } catch (e) {
        console.error('Request failed', e);
    }
})();
