/**
 * MongoDB Atlas Vector Search store (with a local cosine fallback).
 *
 * Production: create a vector index named AI_VECTOR_INDEX on the
 * `ai_vector_documents.embedding` field with cosine similarity and
 * AI_EMBED_DIMENSIONS dimensions (768 for nomic-embed-text), plus filter fields
 * for tenantId and source. The setup script
 * scripts/create-vector-index.cjs can create it through the Atlas Admin API.
 *
 * Development: a plain local MongoDB does not support $vectorSearch. When the
 * aggregation is rejected we fall back to scoring the stored embeddings in
 * Node, so the RAG feature still works on a developer machine.
 */
import mongoose from 'mongoose';
import AiVectorDocument from '../../models/AiVectorDocument';
import { getCollection } from './db';
import { cosineSimilarity, EMBED_DIMENSIONS } from './ollama';

export const VECTOR_INDEX = process.env.AI_VECTOR_INDEX || 'flowdesk_vector_index';
export const VECTOR_COLLECTION = 'ai_vector_documents';
const VECTOR_FALLBACK_LIMIT = 1_000;

export type VectorSource =
    | 'task' | 'project' | 'board'
    | 'lead' | 'company' | 'contact' | 'partner' | 'database'
    | 'field_visit' | 'case_file' | 'loan_product' | 'team'
    | 'file' | 'note';

export type VectorInput = {
    tenantId: string;
    source: VectorSource;
    refId: string;
    title: string;
    text: string;
    metadata?: Record<string, unknown>;
    chunkIndex?: number;
    embedding: number[];
};

export type ScoredDocument = {
    title: string;
    text: string;
    source: string;
    refId: string;
    metadata: Record<string, unknown>;
    score: number;
};

type RawVectorDocument = {
    title?: string;
    text?: string;
    source?: string;
    refId?: string;
    metadata?: Record<string, unknown>;
    embedding?: number[];
    score?: number;
};

let atlasAvailable: boolean | null = null;

const isAtlasError = (error: unknown): boolean => {
    const message = String((error as { message?: string })?.message || error).toLowerCase();
    return (
        message.includes('$vectorsearch') ||
        message.includes('vector search') ||
        message.includes('vectorSearchIndex') ||
        message.includes('no such index') ||
        message.includes('index not found') ||
        message.includes('unrecognized pipeline stage')
    );
};

/** Replace every chunk for one record (keeps re-indexing idempotent). */
export const replaceDocument = async (
    tenantId: string,
    source: VectorSource,
    refId: string,
    documents: VectorInput[],
): Promise<void> => {
    await AiVectorDocument.deleteMany({ tenantId, source, refId });
    if (documents.length === 0) return;
    await AiVectorDocument.insertMany(
        documents.map((document) => ({
            tenantId,
            source,
            refId,
            chunkIndex: document.chunkIndex ?? 0,
            title: document.title,
            text: document.text,
            metadata: document.metadata || {},
            embedding: document.embedding,
        })),
    );
};

/** Upsert many chunks in one bulk operation. */
export const upsertMany = async (documents: VectorInput[]): Promise<void> => {
    if (documents.length === 0) return;
    await AiVectorDocument.bulkWrite(
        documents.map((document) => ({
            updateOne: {
                filter: {
                    tenantId: document.tenantId,
                    source: document.source,
                    refId: document.refId,
                    chunkIndex: document.chunkIndex ?? 0,
                },
                update: {
                    $set: {
                        title: document.title,
                        text: document.text,
                        metadata: document.metadata || {},
                        embedding: document.embedding,
                    },
                },
                upsert: true,
            },
        })),
    );
};

export const deleteDocument = async (
    tenantId: string,
    source: VectorSource,
    refId: string,
): Promise<number> => {
    const result = await AiVectorDocument.deleteMany({ tenantId, source, refId });
    return result.deletedCount || 0;
};

export const deleteTenant = async (tenantId: string): Promise<number> => {
    const result = await AiVectorDocument.deleteMany({ tenantId });
    return result.deletedCount || 0;
};

/**
 * The two-stage retrieval pipeline from the reference project:
 * $vectorSearch (queryVector / path / numCandidates / limit / index) followed
 * by $project with the vectorSearchScore. FlowDesk adds an optional tenant
 * filter so one Atlas index can safely serve every workspace.
 */
export const buildAggregationPipeline = (
    queryEmbedding: number[],
    options: { tenantId?: string; source?: VectorSource; limit?: number; numCandidates?: number; index?: string } = {},
): mongoose.mongo.Document[] => {
    const limit = options.limit ?? 3;
    const filter: Record<string, unknown> = {};
    if (options.tenantId) filter.tenantId = { $eq: options.tenantId };
    if (options.source) filter.source = { $eq: options.source };
    return [
        {
            $vectorSearch: {
                queryVector: queryEmbedding,
                path: 'embedding',
                numCandidates: options.numCandidates ?? Math.max(limit * 10, 20),
                limit,
                index: options.index ?? VECTOR_INDEX,
                ...(Object.keys(filter).length ? { filter } : {}),
            },
        },
        {
            $project: {
                title: 1,
                text: 1,
                source: 1,
                refId: 1,
                metadata: 1,
                score: { $meta: 'vectorSearchScore' },
            },
        },
    ];
};

/** Alias preserving the reference project's original function name. */
export const buildAggragationPipeline = buildAggregationPipeline;

const atlasSearch = async (
    queryEmbedding: number[],
    tenantId: string,
    limit: number,
    source?: VectorSource,
): Promise<RawVectorDocument[]> => {
    const collection = await getCollection(VECTOR_COLLECTION);
    const pipeline = buildAggregationPipeline(queryEmbedding, { tenantId, source, limit });
    return collection.aggregate(pipeline).toArray() as unknown as Promise<RawVectorDocument[]>;
};

const localSearch = async (
    queryEmbedding: number[],
    tenantId: string,
    limit: number,
    source?: VectorSource,
): Promise<RawVectorDocument[]> => {
    const filter: Record<string, unknown> = { tenantId };
    if (source) filter.source = source;
    const documents = await AiVectorDocument.find(filter)
        .select('title text source refId metadata embedding')
        .limit(VECTOR_FALLBACK_LIMIT)
        .lean();
    return documents
        .map((document: any) => ({
            title: document.title,
            text: document.text,
            source: document.source,
            refId: document.refId,
            metadata: document.metadata || {},
            score: cosineSimilarity(queryEmbedding, document.embedding || []),
        }))
        .sort((a, b) => (b.score || 0) - (a.score || 0))
        .slice(0, limit);
};

/** Retrieve the chunks most similar to a query embedding, scoped to a tenant. */
export const search = async (
    queryEmbedding: number[],
    tenantId: string,
    limit = 6,
    source?: VectorSource,
): Promise<{ documents: ScoredDocument[]; provider: 'atlas' | 'local' }> => {
    if (atlasAvailable !== false) {
        try {
            const results = await atlasSearch(queryEmbedding, tenantId, limit, source);
            atlasAvailable = true;
            return {
                documents: results.map((document) => ({
                    title: document.title || 'Untitled',
                    text: document.text || '',
                    source: document.source || 'note',
                    refId: document.refId || '',
                    metadata: document.metadata || {},
                    score: document.score ?? 0,
                })),
                provider: 'atlas',
            };
        } catch (error) {
            if (!isAtlasError(error)) throw error;
            atlasAvailable = false;
        }
    }

    const documents = await localSearch(queryEmbedding, tenantId, limit, source);
    return {
        documents: documents
            .filter((document) => (document.score || 0) > 0.12)
            .map((document) => ({
                ...document,
                title: document.title || 'Untitled',
                text: document.text || '',
                source: document.source || 'note',
                refId: document.refId || '',
                metadata: document.metadata || {},
                score: document.score || 0,
            })) as ScoredDocument[],
        provider: 'local',
    };
};

/** Distinct record ids for a source (chunks share one refId). */
export const distinctRefIds = async (
    tenantId: string,
    source?: VectorSource,
): Promise<string[]> => {
    const filter: Record<string, unknown> = { tenantId };
    if (source) filter.source = source;
    return AiVectorDocument.distinct('refId', filter);
};

/** One entry per record (not per chunk), for deterministic count/list answers. */
export const listRecords = async (
    tenantId: string,
    source: VectorSource,
    limit = 100,
): Promise<{ title: string; text: string; refId: string }[]> => {
    const docs = await AiVectorDocument.find({ tenantId, source })
        .select('title text refId')
        .sort({ updatedAt: -1 })
        .lean();
    const unique = new Map<string, { title: string; text: string; refId: string }>();
    for (const doc of docs as any[]) {
        if (!unique.has(doc.refId)) {
            unique.set(doc.refId, { title: doc.title || 'Untitled', text: doc.text || '', refId: doc.refId });
        }
    }
    return [...unique.values()].slice(0, limit);
};

export const vectorStatus = async (tenantId: string) => {
    const [count, sources] = await Promise.all([
        AiVectorDocument.countDocuments({ tenantId }),
        AiVectorDocument.aggregate([
            { $match: { tenantId } },
            { $group: { _id: '$source', count: { $sum: 1 } } },
        ]),
    ]);
    const bySource: Record<string, number> = {};
    sources.forEach((entry: { _id: string; count: number }) => {
        bySource[entry._id] = entry.count;
    });
    return {
        configuredIndex: VECTOR_INDEX,
        dimensions: EMBED_DIMENSIONS,
        provider: atlasAvailable === false ? 'local' : 'atlas',
        count,
        bySource,
    };
};

export const listSources = async (
    tenantId: string,
    source?: VectorSource,
): Promise<{ source: string; refId: string; title: string; chunks: number; updatedAt: Date }[]> => {
    const match: Record<string, unknown> = { tenantId };
    if (source) match.source = source;
    const rows = await AiVectorDocument.aggregate([
        { $match: match },
        {
            $group: {
                _id: { source: '$source', refId: '$refId' },
                title: { $first: '$title' },
                chunks: { $sum: 1 },
                updatedAt: { $max: '$updatedAt' },
            },
        },
        { $sort: { updatedAt: -1 } },
        { $limit: 200 },
    ]);
    return rows.map((row: any) => ({
        source: row._id.source,
        refId: row._id.refId,
        title: row.title,
        chunks: row.chunks,
        updatedAt: row.updatedAt,
    }));
};
