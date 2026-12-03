/**
 * MongoDB connection helpers, mirroring backend/db.js from the reference RAG
 * project. FlowDesk uses Mongoose's already-established connection instead of
 * opening a second MongoClient, and closeConn() correctly closes the client
 * (the reference implementation used the deprecated db.close()).
 */
import mongoose from 'mongoose';

export const connectToMongo = async (): Promise<mongoose.mongo.Db> => {
    if (mongoose.connection.readyState !== 1) {
        throw new Error('Database connection is not established. Start the FlowDesk server first.');
    }
    const database = mongoose.connection.db;
    if (!database) throw new Error('Could not access the MongoDB database');
    return database;
};

export const getDB = async (): Promise<mongoose.mongo.Db> => connectToMongo();

export const getCollection = async (
    collectionName: string,
): Promise<mongoose.mongo.Collection<mongoose.mongo.Document>> => {
    const database = await getDB();
    return database.collection(collectionName);
};

export const closeConn = async (): Promise<void> => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
};
