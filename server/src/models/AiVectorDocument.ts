import mongoose, { Document, Schema } from 'mongoose';

/** A single embedded chunk stored for MongoDB Atlas Vector Search. */
export interface IAiVectorDocument extends Document {
    tenantId: string;
    source: string;
    refId: string;
    chunkIndex: number;
    title: string;
    text: string;
    metadata: Record<string, unknown>;
    embedding: number[];
    createdAt: Date;
    updatedAt: Date;
}

const aiVectorDocumentSchema = new Schema<IAiVectorDocument>(
    {
        tenantId: { type: String, required: true, index: true },
        source: { type: String, required: true },
        refId: { type: String, required: true },
        chunkIndex: { type: Number, required: true, default: 0 },
        title: { type: String, required: true },
        text: { type: String, required: true },
        metadata: { type: Schema.Types.Mixed, default: {} },
        embedding: { type: [Number], required: true },
    },
    { timestamps: true, collection: 'ai_vector_documents' },
);

aiVectorDocumentSchema.index(
    { tenantId: 1, source: 1, refId: 1, chunkIndex: 1 },
    { unique: true },
);

export default mongoose.models.AiVectorDocument ||
    mongoose.model<IAiVectorDocument>('AiVectorDocument', aiVectorDocumentSchema);
