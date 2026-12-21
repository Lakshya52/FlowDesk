/**
 * Thin Ollama client shared by the RAG pipeline and the workspace agent.
 * Everything (chat + embeddings) stays on the local Ollama service — no cloud
 * API key is required. See AI_AGENT_SETUP.md for installation instructions.
 */

export const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
export const CHAT_MODEL = process.env.AI_OLLAMA_MODEL || 'qwen2.5:0.5b';
export const EMBED_MODEL = process.env.AI_OLLAMA_EMBED_MODEL || 'nomic-embed-text';
// nomic-embed-text emits 768 dimensions. Override if a different model is used
// so the Atlas vector index can be created with matching dimensions.
export const EMBED_DIMENSIONS = Number(process.env.AI_EMBED_DIMENSIONS || 768);
const DEFAULT_TIMEOUT_MS = 200_000;
const EMBED_BATCH_SIZE = 16;

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

const withTimeout = async (url: string, init: RequestInit, timeoutMs: number): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...init, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
};

export const isOllamaAvailable = async (): Promise<boolean> => {
    try {
        const response = await withTimeout(`${OLLAMA_URL}/api/tags`, {}, 3_000);
        return response.ok;
    } catch {
        return false;
    }
};

export const installedModels = async (): Promise<string[]> => {
    try {
        const response = await withTimeout(`${OLLAMA_URL}/api/tags`, {}, 3_000);
        if (!response.ok) return [];
        const data = (await response.json()) as { models?: { name: string }[] };
        return (data.models || []).map((model) => model.name);
    } catch {
        return [];
    }
};

export const requiredModelsInstalled = async (): Promise<boolean> => {
    const models = await installedModels();
    const normalize = (name: string) => {
        const [model, tag = 'latest'] = name.trim().split(':');
        return `${model}:${tag}`;
    };
    const installed = (name: string) => models.some((entry) => normalize(entry) === normalize(name));
    return installed(CHAT_MODEL) && installed(EMBED_MODEL);
};

export const pullModels = async (): Promise<string[]> => {
    for (const model of [CHAT_MODEL, EMBED_MODEL]) {
        const response = await withTimeout(
            `${OLLAMA_URL}/api/pull`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: model, stream: false }),
            },
            600_000,
        );
        if (!response.ok) throw new Error(`Ollama returned ${response.status} while downloading ${model}`);
        await response.arrayBuffer();
    }
    return [CHAT_MODEL, EMBED_MODEL];
};

/** Call the local chat model. Set jsonMode to request a strict JSON response. */
export const chat = async (
    system: string,
    messages: ChatTurn[],
    options: { jsonMode?: boolean; temperature?: number; numPredict?: number; timeoutMs?: number } = {},
): Promise<string> => {
    const response = await withTimeout(
        `${OLLAMA_URL}/api/chat`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: CHAT_MODEL,
                stream: false,
                ...(options.jsonMode ? { format: 'json' } : {}),
                options: {
                    temperature: options.temperature ?? 0.1,
                    num_predict: options.numPredict ?? 400,
                },
                messages: [{ role: 'system', content: system }, ...messages],
            }),
        },
        options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );

    if (!response.ok) throw new Error(`Ollama chat returned ${response.status}`);
    const data = (await response.json()) as { message?: { content?: string } };
    return data.message?.content || '';
};

/** Embed one or more texts with the local embedding model (batched). */
export const embed = async (inputs: string[]): Promise<number[][]> => {
    const clean = inputs.map((t) => (t || '').trim()).filter(Boolean);
    if (clean.length === 0) return [];
    const results: number[][] = [];
    for (let i = 0; i < clean.length; i += EMBED_BATCH_SIZE) {
        const batch = clean.slice(i, i + EMBED_BATCH_SIZE);
        const response = await withTimeout(
            `${OLLAMA_URL}/api/embed`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: EMBED_MODEL, input: batch }),
            },
            DEFAULT_TIMEOUT_MS,
        );
        if (!response.ok) {
            const body = await response.text().catch(() => '');
            throw new Error(`Ollama embeddings returned ${response.status}${body ? `: ${body.slice(0, 300)}` : ''}`);
        }
        const data = (await response.json()) as { embeddings?: number[][] };
        if (!Array.isArray(data.embeddings) || data.embeddings.length !== batch.length) {
            throw new Error('Ollama returned an invalid embedding response');
        }
        results.push(...data.embeddings);
    }
    return results;
};

/** Single-query embedding helper matching the reference project's getEmbeddings(). */
export const getEmbeddings = async (query: string): Promise<number[]> => {
    const [embedding] = await embed([query]);
    return embedding || [];
};

/** Cosine similarity used by the local fallback when Atlas $vectorSearch is unavailable. */
export const cosineSimilarity = (left: number[], right: number[]): number => {
    if (left.length !== right.length || left.length === 0) return 0;
    let dot = 0;
    let leftMagnitude = 0;
    let rightMagnitude = 0;
    for (let i = 0; i < left.length; i++) {
        dot += left[i] * right[i];
        leftMagnitude += left[i] * left[i];
        rightMagnitude += right[i] * right[i];
    }
    if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
    return dot / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
};
