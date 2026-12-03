/**
 * Create the MongoDB Atlas Vector Search index used by the FlowDesk RAG agent.
 *
 * Usage (from server/):
 *   node scripts/create-vector-index.cjs
 *
 * Requires an Atlas cluster in MONGODB_URI. A local mongod does not support
 * $vectorSearch; the server automatically falls back to in-process cosine
 * similarity during development.
 *
 * Alternatively create the index in the Atlas UI with this definition:
 * {
 *   "fields": [
 *     { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
 *     { "type": "filter", "path": "tenantId" },
 *     { "type": "filter", "path": "source" }
 *   ]
 * }
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');

const COLLECTION = 'ai_vector_documents';
const INDEX = process.env.AI_VECTOR_INDEX || 'flowdesk_vector_index';
const DIMENSIONS = Number(process.env.AI_EMBED_DIMENSIONS || 768);

async function main() {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is not set in server/.env');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000, family: 4 });
    const db = mongoose.connection.db;
    if (!db) throw new Error('Could not access the database');

    const existing = await db.command({ listSearchIndexes: COLLECTION });
    const found = (existing.indexes || []).some((index) => index.name === INDEX);
    const definition = {
        fields: [
            {
                type: 'vector',
                path: 'embedding',
                numDimensions: DIMENSIONS,
                similarity: 'cosine',
            },
            { type: 'filter', path: 'tenantId' },
            { type: 'filter', path: 'source' },
        ],
    };
    if (found) {
        await db.command({ updateSearchIndex: COLLECTION, name: INDEX, definition });
        console.log(`Updated vector index "${INDEX}" (${DIMENSIONS} dimensions, tenant/source filters).`);
    } else {
        await db.command({
            createSearchIndexes: COLLECTION,
            indexes: [{ name: INDEX, type: 'vectorSearch', definition }],
        });
        console.log(`Created vector index "${INDEX}" (${DIMENSIONS} dimensions, tenant/source filters).`);
    }
    await mongoose.disconnect();
}

main().catch((error) => {
    console.error('Failed to create the vector index:', error.message);
    console.error('Create it manually in Atlas using the JSON definition at the top of this file.');
    process.exit(1);
});
