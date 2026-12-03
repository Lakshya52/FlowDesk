import mongoose from 'mongoose';
import path from 'path';
import { Readable } from 'stream';

/**
 * Uploads a file buffer to MongoDB GridFS.
 * Returns the generated filename for storage reference.
 */
export async function uploadToGridFS(
    fileBuffer: Buffer,
    originalName: string,
    mimetype: string
): Promise<{ filename: string }> {
    if (!mongoose.connection.db) {
        throw new Error('Database connection not established');
    }

    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
        bucketName: 'uploads',
    });

    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const filename = `${uniqueSuffix}${path.extname(originalName)}`;

    return new Promise((resolve, reject) => {
        const uploadStream = bucket.openUploadStream(filename, {
            contentType: mimetype,
        });

        const readableStream = new Readable();
        readableStream.push(fileBuffer);
        readableStream.push(null);

        readableStream
            .pipe(uploadStream)
            .on('finish', () => {
                resolve({ filename });
            })
            .on('error', (err) => {
                reject(err);
            });
    });
}

/** Reads a GridFS file into memory (used by the AI document indexer). */
export async function downloadToBuffer(filename: string): Promise<Buffer> {
    if (!mongoose.connection.db) {
        throw new Error('Database connection not established');
    }
    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
        bucketName: 'uploads',
    });
    const files = await bucket.find({ filename }).toArray();
    if (!files.length) throw new Error('File not found in storage.');
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        bucket
            .openDownloadStream(files[0]._id)
            .on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
            .on('error', reject)
            .on('end', () => resolve(Buffer.concat(chunks)));
    });
}

/**
 * Deletes a file from GridFS by its filename.
 */
export async function deleteFromGridFS(filename: string): Promise<void> {
    if (!mongoose.connection.db) return;

    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
        bucketName: 'uploads',
    });

    const files = await bucket.find({ filename }).toArray();
    if (files && files.length > 0) {
        await bucket.delete(files[0]._id);
    }
}
