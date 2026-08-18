import express from "express";
import bodyParser from "body-parser";
import { performance } from "perf_hooks";

const app = express();

app.use(bodyParser.json());

const OLLAMA_URL = "http://localhost:11434/api/chat";

/*
========================================================
MODEL ROUTER
========================================================
*/

function chooseModel(prompt = "", mode = "auto", quick = false) {
    if (mode && mode !== "auto") {
        return mode;
    }

    // Mode rapide
    if (quick) {
        return "llama3.2:3b";
    }

    const p = prompt.toLowerCase();

    // Raisonnement / analyse
    if (
        p.includes("explain") ||
        p.includes("expliquer") ||
        p.includes("analyze") ||
        p.includes("analyse") ||
        p.includes("why") ||
        p.includes("pourquoi") ||
        p.includes("reason") ||
        p.includes("reasoning")
    ) {
        return "deepseek-r1:7b";
    }

    // Structure / résumé / plan
    if (
        p.includes("summarize") ||
        p.includes("summarise") ||
        p.includes("résume") ||
        p.includes("resume") ||
        p.includes("structure") ||
        p.includes("plan") ||
        p.includes("organize") ||
        p.includes("organise")
    ) {
        return "qwen2.5:3b";
    }

    // Créativité
    if (
        p.includes("story") ||
        p.includes("histoire") ||
        p.includes("imagine") ||
        p.includes("creative") ||
        p.includes("créatif")
    ) {
        return "llama3.2:3b";
    }

    // Mathématiques
    if (
        p.includes("math") ||
        p.includes("maths") ||
        p.includes("calcul") ||
        p.includes("calculate") ||
        p.includes("équation") ||
        p.includes("equation")
    ) {
        return "mistral:7b";
    }

    // Par défaut
    return "deepseek-r1:7b";
}


/*
========================================================
SYSTEM PROMPTS
========================================================
*/

const CHAT_SYSTEM_MESSAGE =
    "You are Yem, a helpful AI assistant. " +
    "Answer clearly and concisely. " +
    "Prioritize useful information and practical steps.";

const STREAM_SYSTEM_MESSAGE =
    "You are Yem, a helpful AI assistant. " +
    "Answer clearly and concisely. " +
    "Prioritize clarity, accuracy and useful steps.";


/*
========================================================
OLLAMA HELPER
========================================================
*/

async function askOllama(model, messages, stream = false) {
    const response = await fetch(OLLAMA_URL, {
        method: "POST",

        headers: {
            "Content-Type": "application/json"
        },

        body: JSON.stringify({
            model,
            messages,
            stream
        })
    });

    if (!response.ok) {
        const errorText = await response.text();

        throw new Error(
            `Ollama returned ${response.status}: ${errorText}`
        );
    }

    return response;
}


/*
========================================================
HEALTH CHECK
========================================================
*/

app.get("/yem/status", async (req, res) => {
    try {
        const response = await fetch(
            "http://localhost:11434/api/tags"
        );

        if (!response.ok) {
            return res.status(500).json({
                status: "error",
                ollama: false
            });
        }

        const data = await response.json();

        res.json({
            status: "online",
            ollama: true,
            models: data.models || []
        });

    } catch (error) {
        res.status(500).json({
            status: "error",
            ollama: false,
            error: String(error)
        });
    }
});


/*
========================================================
STANDARD CHAT
POST /yem/chat
========================================================
*/

app.post("/yem/chat", async (req, res) => {
    const {
        prompt,
        mode = "auto",
        quick = false
    } = req.body;

    if (!prompt) {
        return res.status(400).json({
            error: "Prompt is required"
        });
    }

    const model = chooseModel(
        prompt,
        mode,
        quick
    );

    try {
        const response = await askOllama(
            model,

            [
                {
                    role: "system",
                    content: CHAT_SYSTEM_MESSAGE
                },

                {
                    role: "user",
                    content: prompt
                }
            ],

            false
        );

        const data = await response.json();

        res.json({
            model,
            reply: data.message?.content || ""
        });

    } catch (error) {
        console.error(
            "Chat error:",
            error
        );

        res.status(500).json({
            error: String(error)
        });
    }
});


/*
========================================================
STREAMING CHAT
POST /yem/stream
========================================================
*/

app.post("/yem/stream", async (req, res) => {
    const {
        prompt,
        mode = "auto",
        quick = false
    } = req.body;

    if (!prompt) {
        return res.status(400).json({
            error: "Prompt is required"
        });
    }

    const model = chooseModel(
        prompt,
        mode,
        quick
    );

    console.log(
        `[STREAM] Model: ${model}`
    );

    try {

        const response = await askOllama(
            model,

            [
                {
                    role: "system",
                    content: STREAM_SYSTEM_MESSAGE
                },

                {
                    role: "user",
                    content: prompt
                }
            ],

            true
        );

        /*
        ------------------------------------------------
        RESPONSE HEADERS
        ------------------------------------------------
        */

        res.status(200);

        res.setHeader(
            "Content-Type",
            "text/plain; charset=utf-8"
        );

        res.setHeader(
            "Cache-Control",
            "no-cache, no-transform"
        );

        res.setHeader(
            "Connection",
            "keep-alive"
        );

        /*
        flushHeaders permet d'envoyer immédiatement
        les headers au client.
        */

        if (typeof res.flushHeaders === "function") {
            res.flushHeaders();
        }


        /*
        ------------------------------------------------
        READ OLLAMA STREAM
        ------------------------------------------------
        */

        const reader =
            response.body.getReader();

        const decoder =
            new TextDecoder();

        let buffer = "";

        while (true) {

            const {
                done,
                value
            } = await reader.read();

            if (done) {
                break;
            }

            /*
            Ajouter le nouveau chunk
            */

            buffer += decoder.decode(
                value,
                {
                    stream: true
                }
            );

            /*
            Ollama envoie un JSON par ligne.
            */

            const lines =
                buffer.split("\n");

            /*
            Le dernier élément peut être
            incomplet : on le conserve.
            */

            buffer =
                lines.pop() || "";


            /*
            Traiter chaque JSON complet
            */

            for (const line of lines) {

                const trimmed =
                    line.trim();

                if (!trimmed) {
                    continue;
                }

                try {

                    const parsed =
                        JSON.parse(trimmed);

                    const content =
                        parsed?.message?.content;

                    if (content) {

                        /*
                        Envoyer immédiatement
                        le texte au frontend.
                        */

                        res.write(content);
                    }

                } catch (error) {

                    console.error(
                        "[STREAM] Invalid JSON:",
                        trimmed
                    );
                }
            }
        }


        /*
        ------------------------------------------------
        PROCESS FINAL BUFFER
        ------------------------------------------------
        */

        const finalLine =
            buffer.trim();

        if (finalLine) {

            try {

                const parsed =
                    JSON.parse(finalLine);

                const content =
                    parsed?.message?.content;

                if (content) {
                    res.write(content);
                }

            } catch (error) {

                console.error(
                    "[STREAM] Invalid final JSON:",
                    finalLine
                );
            }
        }


        /*
        ------------------------------------------------
        END STREAM
        ------------------------------------------------
        */

        res.end();

        console.log(
            `[STREAM] Finished: ${model}`
        );

    } catch (error) {

        console.error(
            "[STREAM] Error:",
            error
        );

        if (!res.headersSent) {

            res.status(500).json({
                error: String(error)
            });

        } else {

            res.end();
        }
    }
});


/*
========================================================
AI DEBATE
POST /yem/debate
========================================================

ATTENTION:
Les modèles 14B utilisés ici ne sont PAS installés
actuellement sur ton PC.

Cette route est donc conservée mais adaptée aux
modèles que tu possèdes actuellement.
========================================================
*/

app.post("/yem/debate", async (req, res) => {

    const {
        prompt
    } = req.body;

    if (!prompt) {
        return res.status(400).json({
            error: "Prompt is required"
        });
    }


    const ask = async (
        model,
        content
    ) => {

        const response =
            await askOllama(
                model,

                [
                    {
                        role: "user",
                        content
                    }
                ],

                false
            );

        const data =
            await response.json();

        return (
            data.message?.content ||
            ""
        );
    };


    try {

        /*
        Analyse
        */

        const deepseek =
            await ask(
                "deepseek-r1:7b",
                prompt
            );


        /*
        Structure / critique
        */

        const qwen =
            await ask(
                "qwen2.5:3b",

                `Critique et structure cette réponse :

${deepseek}`
            );


        /*
        Créativité
        */

        const llama =
            await ask(
                "llama3.2:3b",

                `Propose une alternative créative à cette réponse :

${deepseek}`
            );


        /*
        Mathématiques
        */

        const mistral =
            await ask(
                "mistral:7b",

                `Vérifie les éventuels calculs ou raisonnements mathématiques dans cette réponse :

${deepseek}`
            );


        /*
        Synthèse finale
        */

        const final =
            await ask(
                "deepseek-r1:7b",

                `Synthétise les analyses suivantes en une réponse finale claire.

Analyse :
${deepseek}

Structure :
${qwen}

Alternative créative :
${llama}

Vérification mathématique :
${mistral}

Donne uniquement la réponse finale.`
            );


        res.json({
            deepseek,
            qwen,
            llama,
            mistral,
            final
        });

    } catch (error) {

        console.error(
            "[DEBATE] Error:",
            error
        );

        res.status(500).json({
            error: String(error)
        });
    }
});


/*
========================================================
PERFORMANCE MEASUREMENT
POST /yem/measure
========================================================
*/

app.post(
    "/yem/measure",
    async (req, res) => {

        const {
            prompt,
            mode = "auto",
            quick = false
        } = req.body;

        if (!prompt) {
            return res.status(400).json({
                error: "Prompt is required"
            });
        }


        const t0 =
            performance.now();


        const model =
            chooseModel(
                prompt,
                mode,
                quick
            );


        const t1 =
            performance.now();


        try {

            const reqStart =
                performance.now();


            const response =
                await askOllama(
                    model,

                    [
                        {
                            role: "system",
                            content:
                                STREAM_SYSTEM_MESSAGE
                        },

                        {
                            role: "user",
                            content: prompt
                        }
                    ],

                    false
                );


            const reqEnd =
                performance.now();


            const data =
                await response.json();


            const tEnd =
                performance.now();


            const timings = {

                chooseMs:
                    Math.round(
                        t1 - t0
                    ),

                requestMs:
                    Math.round(
                        reqEnd - reqStart
                    ),

                totalMs:
                    Math.round(
                        tEnd - t0
                    )
            };


            res.json({

                model,

                reply:
                    data.message?.content ||
                    "",

                timings
            });


        } catch (error) {

            console.error(
                "[MEASURE] Error:",
                error
            );

            res.status(500).json({
                error: String(error)
            });
        }
    }
);


/*
========================================================
SERVER
========================================================
*/

app.listen(
    5001,
    () => {

        console.log(
            "======================================"
        );

        console.log(
            "        YEM AI BACKEND"
        );

        console.log(
            "======================================"
        );

        console.log(
            "Server: http://localhost:5001"
        );

        console.log(
            "Ollama: http://localhost:11434"
        );

        console.log(
            "Status: http://localhost:5001/yem/status"
        );

        console.log(
            "======================================"
        );
    }
);