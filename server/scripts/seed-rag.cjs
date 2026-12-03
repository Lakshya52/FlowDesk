/**
 * Seed the FlowDesk vector collection from any JSON knowledge base.
 *
 * Same pipeline as the reference repo's seed.js:
 *   1. read a JSON array of records
 *   2. flatten each record into a labelled text chunk
 *   3. embed sequentially with the model used at query time
 *   4. insertMany in one bulk operation
 *
 * No dataset is hardcoded — pass your own FlowDesk knowledge file. Local
 * Ollama embeddings replace the reference project's OpenAI call, and a
 * tenantId is added so the shared Atlas index stays workspace-scoped.
 *
 * Usage (from server/, after `npm run build`):
 *   node scripts/seed-rag.cjs ./seed/flowdesk_knowledge.json --replace --tenant <tenantId>
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const mongoose = require('mongoose');

const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const EMBED_MODEL = process.env.AI_OLLAMA_EMBED_MODEL || 'nomic-embed-text';
const COLLECTION = process.env.AI_VECTOR_COLLECTION || 'ai_vector_documents';

const humanize = (key) => key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());

/** Convert any JSON record into readable, labelled text for embedding. */
function flattenRecord(record, prefix = '') {
    return Object.entries(record || {})
        .filter(([key]) => !key.startsWith('_') && key !== '__')
        .map(([key, value]) => {
            const label = `${prefix ? `${prefix} ` : ''}${humanize(key)}`;
            if (value === null || value === undefined || value === '') return '';
            if (Array.isArray(value)) {
                if (value.length === 0) return `${label}: none`;
                if (value.every((item) => typeof item !== 'object' || item === null)) {
                    return `${label}: ${value.join(', ')}`;
                }
                return value
                    .map((item, index) => `${label} ${index + 1}: ${flattenRecord(item).replace(/\n/g, '; ')}`)
                    .join('\n');
            }
            if (typeof value === 'object') return flattenRecord(value, label);
            return `${label}: ${value}.`;
        })
        .filter(Boolean)
        .join('\n');
}

async function getEmbeddings(query) {
    const response = await fetch(`${OLLAMA_URL}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: EMBED_MODEL, input: query }),
    });
    if (!response.ok) throw new Error(`Ollama embeddings returned ${response.status}`);
    const data = await response.json();
    const embedding = data.embeddings && data.embeddings[0];
    if (!embedding) throw new Error('Ollama returned an invalid embedding response');
    return embedding;
}

async function resolveTenant(args) {
    const index = args.indexOf('--tenant');
    if (index >= 0 && args[index + 1]) return args[index + 1];
    if (process.env.AI_SEED_TENANT) return process.env.AI_SEED_TENANT;
    const db = mongoose.connection.db;
    const tenant = db && await db.collection('tenants').findOne({});
    if (!tenant) throw new Error('No tenant found. Pass --tenant <tenantId> or seed a tenant first.');
    return tenant._id.toString();
}

const option = (args, name, fallback) => {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

async function main() {
    const args = process.argv.slice(2);
    const filePath = option(args, '--file', './seed/flowdesk_knowledge.json');
    const replace = args.includes('--replace');
    const titleField = option(args, '--title-field', 'title');
    const idField = option(args, '--id-field', 'id');
    const source = option(args, '--source', 'note');

    const records = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (!Array.isArray(records)) throw new Error('The knowledge file must contain a JSON array.');
    console.log(`📄 Loaded ${records.length} records from ${filePath}`);

    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000, family: 4 });
    const tenantId = await resolveTenant(args);
    const db = mongoose.connection.db;
    if (!db) throw new Error('Database connection not established');
    const collection = db.collection(COLLECTION);

    if (replace) {
        await collection.deleteMany({ tenantId, source, refId: { $regex: /^seed:/ } });
    }

    const documents = [];
    for (const record of records) {
        const text = flattenRecord(record).trim();
        if (!text) continue;
        const embedding = await getEmbeddings(text);
        const refId = `seed:${String(record[idField] || record._id || titleField)}`;
        documents.push({
            tenantId,
            source,
            refId,
            chunkIndex: 0,
            title: String(record[titleField] || refId),
            text,
            embedding,
            metadata: { seeded: true, ...record },
        });
        console.log(`✅ Generated embedding for ${documents[documents.length - 1].title}`);
    }

    if (documents.length > 0) {
        await collection.insertMany(documents);
        console.log(`🎯 Inserted ${documents.length} embeddings into ${COLLECTION}.`);
    }
}

main()
    .catch((error) => {
        console.error('❌ Error:', error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    });
