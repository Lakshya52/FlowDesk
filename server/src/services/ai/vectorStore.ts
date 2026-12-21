/**
 * MongoDB Atlas Vector Search store (with a local cosine fallback).
 *
 * Production: create a vector index named AI_VECTOR_INDEX on the
 * `ai_vector_documents.embedding` field with cosine similarity and
 * AI_EMBED_DIMENSIONS dimensions (768 for nomic-embed-text), plus filter fields
 * for tenantId and source.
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
export const MIN_RAG_SCORE = 0.6;
const ROLE_SCOPED_SOURCES = new Set(['project', 'task', 'board']);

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
        message.includes('vectorsearchindex') ||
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
    let raw: RawVectorDocument[] = [];
    let provider: 'atlas' | 'local' = 'local';
    if (atlasAvailable !== false) {
        try {
            raw = await atlasSearch(queryEmbedding, tenantId, limit, source);
            atlasAvailable = true;
            provider = 'atlas';
        } catch (error) {
            if (!isAtlasError(error)) throw error;
            atlasAvailable = false;
            raw = await localSearch(queryEmbedding, tenantId, limit, source);
            provider = 'local';
        }
    } else {
        raw = await localSearch(queryEmbedding, tenantId, limit, source);
    }

    return {
        documents: raw
            .filter((document) => (document.score || 0) >= (provider === 'atlas' ? MIN_RAG_SCORE : 0.12))
            .map((document) => ({
                title: document.title || 'Untitled',
                text: document.text || '',
                source: document.source || 'note',
                refId: document.refId || '',
                metadata: document.metadata || {},
                score: document.score || 0,
            })),
        provider,
    };
};

const normalizeIds = (values: any[]): Set<string> => new Set(values.map((value) => value?.toString()).filter(Boolean));

/** Role-safe search: filters project/task/board results by actual record visibility. */
export const searchForUser = async (
    queryEmbedding: number[],
    user: any,
    limit = 6,
    source?: VectorSource,
): Promise<{ documents: ScoredDocument[]; provider: 'atlas' | 'local' }> => {
    const { getTenantId, getTenantUserIds } = await import('../../utils/tenant');
    const tenantId = getTenantId(user);
    // Over-fetch so role filtering can still return enough results.
    const rawLimit = source && ROLE_SCOPED_SOURCES.has(source) ? Math.max(limit * 5, 20) : Math.max(limit * 2, 12);
    const base = await search(queryEmbedding, tenantId, rawLimit, source);
    const candidates = base.documents;
    const scoped = candidates.filter((doc) => ROLE_SCOPED_SOURCES.has(doc.source));
    if (scoped.length === 0) {
        return { documents: candidates.filter((doc) => doc.score >= MIN_RAG_SCORE).slice(0, limit), provider: base.provider };
    }

    const { default: Assignment } = await import('../../models/Assignment');
    const { default: Board } = await import('../../models/Board');
    const { default: Task } = await import('../../models/Task');
    const { default: Team } = await import('../../models/Team');

    const tenantUsers = await getTenantUserIds(user);
    const userId = user._id.toString();
    const isAdmin = user.role === 'admin';
    const managedTeams = user.role === 'manager' ? await Team.find({ manager: user._id }).distinct('_id') : [];

    const projectIds = scoped.filter((d) => d.source === 'project').map((d) => d.refId);
    const boardIds = scoped.filter((d) => d.source === 'board').map((d) => d.refId);
    const taskIds = scoped.filter((d) => d.source === 'task').map((d) => d.refId);

    const tenantProjectFilter = { createdBy: { $in: tenantUsers } };
    const projectFilter: any = isAdmin
        ? { _id: { $in: projectIds }, ...tenantProjectFilter }
        : {
            _id: { $in: projectIds },
            $and: [
                tenantProjectFilter,
                user.role === 'member'
                    ? { $or: [{ team: userId }, { createdBy: userId }] }
                    : { $or: [{ createdBy: userId }, { teams: { $in: managedTeams } }, { team: userId }] },
            ],
        };
    const boardFilter: any = isAdmin
        ? { _id: { $in: boardIds }, createdBy: { $in: tenantUsers } }
        : { _id: { $in: boardIds }, $or: [{ createdBy: userId }, { members: userId }] };
    const taskFilter: any = isAdmin
        ? { _id: { $in: taskIds }, $or: [{ createdBy: { $in: tenantUsers } }, { assignedTo: { $in: tenantUsers } }] }
        : user.role === 'member'
            ? { _id: { $in: taskIds }, $or: [{ createdBy: userId }, { assignedTo: userId }] }
            : { _id: { $in: taskIds }, $or: [{ createdBy: userId }, { assignedTo: userId }, { createdBy: { $in: tenantUsers } }, { assignedTo: { $in: tenantUsers } }] };

    const [allowedProjects, allowedBoards, allowedTasks] = await Promise.all([
        projectIds.length ? Assignment.find(projectFilter).select('_id').lean() : [],
        boardIds.length ? Board.find(boardFilter).select('_id').lean() : [],
        taskIds.length ? Task.find(taskFilter).select('_id').lean() : [],
    ]);
    const allowed = {
        project: normalizeIds(allowedProjects.map((r: any) => r._id)),
        board: normalizeIds(allowedBoards.map((r: any) => r._id)),
        task: normalizeIds(allowedTasks.map((r: any) => r._id)),
    } as Record<string, Set<string>>;

    const filtered = candidates.filter((doc) => {
        if (doc.score < MIN_RAG_SCORE) return false;
        if (!ROLE_SCOPED_SOURCES.has(doc.source)) return true;
        return allowed[doc.source]?.has(doc.refId) || false;
    });
    return { documents: filtered.slice(0, limit), provider: base.provider };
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
