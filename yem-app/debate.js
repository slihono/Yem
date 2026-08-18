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

    const deepseek = await ask("deepseek-r1:14b", prompt);
    const qwen = await ask("qwen2.5:14b-instruct", `Critique cette réponse : ${deepseek}`);
    const llama = await ask("llama3.1:8b", `Propose une alternative créative à : ${deepseek}`);
    const mistral = await ask("mistral:7b", `Calcule cette équation : ${deepseek}`);
    const final = await ask("deepseek-r1:14b",
        `Synthétise ces trois réponses :
        - Analyse : ${deepseek}
        - Structure : ${qwen}
        - Créativité : ${llama}
        - Math : ${mistral}
        Donne une réponse finale claire et concise.`);

    res.json({ deepseek, qwen, llama, mistral, final });
});
