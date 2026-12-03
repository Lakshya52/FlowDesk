import { Router, Response } from 'express';
import { AuthRequest, authenticate } from '../middlewares/auth';
import { getTenantId } from '../utils/tenant';
import { answerQuestion } from '../services/ai/agent';
import {
    CHAT_MODEL,
    EMBED_MODEL,
    isOllamaAvailable,
    pullModels,
    requiredModelsInstalled,
} from '../services/ai/ollama';
import { vectorStatus } from '../services/ai/vectorStore';

/**
 * /api/ai — the only AI route now.
 * Status/model setup plus the stateless reference-style RAG /ask endpoint.
 * All conversational actions live in /api/ai/agent instead.
 */
const router = Router();
router.use(authenticate);

/** GET /api/ai/status — Ollama availability, installed models, vector index stats. */
router.get('/status', async (_req: AuthRequest, res: Response): Promise<void> => {
    try {
        const [available, modelsInstalled, store] = await Promise.all([
            isOllamaAvailable(),
            requiredModelsInstalled(),
            vectorStatus(getTenantId(_req.user!)),
        ]);
        res.json({
            available,
            modelInstalled: modelsInstalled,
            modelsInstalled,
            model: CHAT_MODEL,
            embeddingModel: EMBED_MODEL,
            embeddingModelInstalled: modelsInstalled,
            vector: store,
        });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
});

/** POST /api/ai/pull — download the configured chat and embedding models. */
router.post('/pull', async (_req: AuthRequest, res: Response): Promise<void> => {
    try {
        _req.setTimeout(600_000);
        res.setTimeout(600_000);
        const models = await pullModels();
        res.json({ message: `Models ${models.join(' and ')} are ready.`, model: CHAT_MODEL, embeddingModel: EMBED_MODEL });
    } catch (error: any) {
        res.status(503).json({
            message: 'Could not download the models. Is Ollama running?',
            detail: error?.message || 'Unknown error',
        });
    }
});

/** POST /api/ai/ask — stateless RAG: { query } -> { answer, sources, provider }. */
router.post('/ask', async (req: AuthRequest, res: Response): Promise<void> => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
        res.status(400).json({ error: 'Query is required' });
        return;
    }
    try {
        const { answer, sources, provider } = await answerQuestion(query, req.user!);
        res.json({ answer, sources, provider });
    } catch (error: any) {
        console.error('RAG /ask error:', error);
        res.status(500).json({ error: error?.message || 'Unknown error' });
    }
});

export default router;
