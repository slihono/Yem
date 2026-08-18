import express from "express";
import bodyParser from "body-parser";
// import fetch from "node-fetch";
import { performance } from 'perf_hooks';

const app = express();
app.use(bodyParser.json());

const OLLAMA_URL = "http://localhost:11434/api/chat";

function chooseModel(prompt, mode, quick = false) {
    if (mode && mode !== "auto") return mode;

    if (quick) {
        return "llama3.1:8b";
    }

    const p = prompt.toLowerCase();

    if (p.includes("explain") || p.includes("analyze") || p.includes("analyse") || p.includes("why") || p.includes("reason") || p.includes("reasoning"))
        return "deepseek-r1:7b";

    if (p.includes("summarize") || p.includes("summarise") || p.includes("structure") || p.includes("plan") || p.includes("organize") || p.includes("organise"))
        return "qwen2.5:3b";

    if (p.includes("story") || p.includes("imagine") || p.includes("creative"))
        return "llama3.2:3b";

    if (p.includes("math") || p.includes("calcul") || p.includes("équation"))
        return "mistral:7b";

    if (p.includes("image") || p.includes("dessine") || p.includes("dessin") || p.includes("génère"))
        return "flux";

    return "deepseek-r1:7b";
}

// Requête standard (non-streamée)
app.post("/yem/chat", async (req, res) => {
    const { prompt, mode } = req.body;
    const model = chooseModel(prompt, mode);
    const systemMsg = "You are Yem, a helpful assistant. Answer concisely (1-3 sentences) and include a very short reasoning summary if relevant. Avoid unnecessary verbosity.";

    try {
        const response = await fetch(OLLAMA_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model,
                messages: [{ role: "system", content: systemMsg }, { role: "user", content: prompt }],
                stream: false,
            }),
        });

        const data = await response.json();

        if (model === "flux") {
            return res.json({ model, image: data.image || null });
        }

        res.json({ model, reply: data.message?.content || "" });
    } catch (err) {
        res.status(500).json({ error: String(err) });
    }
});

// Requête de Streaming corrigée
app.post("/yem/stream", async (req, res) => {
    const { prompt, mode, quick } = req.body;
    const model = chooseModel(prompt, mode, quick);
    const systemMsg = "You are Yem, a helpful assistant. Answer concisely (short answer then a 1-2 line reasoning summary). Prioritize clarity and useful steps.";

    try {
        // Si c'est le modèle d'image, on ne peut pas le streamer sous forme de texte
        if (model === "flux") {
            const response = await fetch(OLLAMA_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model,
                    messages: [{ role: "system", content: systemMsg }, { role: "user", content: prompt }],
                    stream: false,
                }),
            });
            const data = await response.json();
            return res.json({ model, image: data.image || null });
        }

        const response = await fetch(OLLAMA_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model,
                messages: [{ role: "system", content: systemMsg }, { role: "user", content: prompt }],
                stream: true,
            }),
        });

        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop(); // Conserve la ligne incomplète potentielle

            for (const line of lines) {
                if (line.trim()) {
                    try {
                        const parsed = JSON.parse(line);
                        if (parsed.message?.content) {
                            // On n'envoie que le texte au client
                            res.write(parsed.message.content);
                        }
                    } catch (e) {
                        // Ligne JSON incomplète ignorée temporairement
                    }
                }
            }
        }
        res.end();
    } catch (err) {
        console.error('Streaming error:', err);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Streaming failed' });
        }
    }
});

// Route Débat (Issue de ton fichier debate.js)
app.post("/yem/debate", async (req, res) => {
    const { prompt } = req.body;

    const ask = async (model, content) => {
        const response = await fetch(OLLAMA_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model,
                messages: [{ role: "user", content }],
                stream: false,
            }),
        });
        const data = await response.json();
        return data.message?.content || "";
    };

    try {
        const deepseek = await ask("deepseek-r1:14b", prompt);
        const qwen = await ask("qwen2.5:14b-instruct", `Critique cette réponse : ${deepseek}`);
        const llama = await ask("llama3.1:8b", `Propose une alternative créative à : ${deepseek}`);
        const mistral = await ask("mistral:7b", `Calcule cette équation : ${deepseek}`);
        const final = await ask("deepseek-r1:14b",
            `Synthétise ces trois réponses :
            - Analyse : ${deepseek}
            - Structure : ${qwen}
            - Creative : ${llama}
            - Math : ${mistral}
            Donne une réponse finale claire et concise.`);

        res.json({ deepseek, qwen, llama, mistral, final });
    } catch (err) {
        res.status(500).json({ error: String(err) });
    }
});

// Mesure de performances
app.post('/yem/measure', async (req, res) => {
    const { prompt, mode, quick } = req.body;
    const t0 = performance.now();
    const model = chooseModel(prompt, mode, quick);
    const t1 = performance.now();
    const systemMsg = "You are Yem, a helpful assistant. Answer concisely (short answer then a 1-2 line reasoning summary). Prioritize clarity and useful steps.";

    try {
        const reqStart = performance.now();
        const response = await fetch(OLLAMA_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model,
                messages: [{ role: "system", content: systemMsg }, { role: "user", content: prompt }],
                stream: false,
            }),
        });
        const reqEnd = performance.now();
        const data = await response.json();
        const tEnd = performance.now();

        const timings = {
            chooseMs: Math.round(t1 - t0),
            requestMs: Math.round(reqEnd - reqStart),
            totalMs: Math.round(tEnd - t0)
        };

        res.json({ model, reply: data.message?.content || '', timings });
    } catch (err) {
        res.status(500).json({ error: String(err) });
    }
});

app.listen(5001, () => {
    console.log("Yem router running on http://localhost:5001");
});