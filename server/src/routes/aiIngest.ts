import { Router, Response } from 'express';
import { AuthRequest, authenticate, authorize } from '../middlewares/auth';
import { uploadDoc } from '../middlewares/upload';
import Attachment from '../models/Attachment';
import { getTenantId } from '../utils/tenant';
import { uploadToGridFS } from '../utils/gridfs';
import { indexExistingAttachment, indexFile, indexedFiles, reindexWorkspace } from '../services/ai/ingest';
import { deleteDocument, vectorStatus, VectorSource } from '../services/ai/vectorStore';

const router = Router();
router.use(authenticate);

const VECTOR_SOURCES: VectorSource[] = ['task', 'project', 'board', 'lead', 'company', 'contact', 'partner', 'database', 'field_visit', 'case_file', 'loan_product', 'team', 'file', 'note'];

/** POST /api/ai/ingest/reindex - embed all accessible workspace records. */
router.post('/reindex', authorize('admin', 'manager'), async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const result = await reindexWorkspace(req.user!);
        res.json({
            message: `Checked ${result.records} latest records: ${result.added} added, ${result.updated} updated, ${result.removed} removed, ${result.unchanged} unchanged (${result.chunks} chunks embedded).`,
            ...result,
        });
    } catch (error: any) {
        console.error('[rag] reindex failed:', error?.message || error);
        res.status(503).json({ message: error.message || 'Could not build the vector index.' });
    }
});

/** POST /api/ai/ingest/document - upload, store, and index a document. */
router.post('/document', authorize('admin', 'manager'), uploadDoc.single('file'), async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        if (!req.file) {
            res.status(400).json({ message: 'Choose a document to upload.' });
            return;
        }
        const { filename } = await uploadToGridFS(req.file.buffer, req.file.originalname, req.file.mimetype);
        const attachment = await Attachment.create({
            fileName: filename,
            originalName: req.file.originalname,
            fileType: req.file.mimetype,
            fileSize: req.file.size,
            filePath: `/uploads/${filename}`,
            uploadedBy: req.user!._id,
            version: 1,
        });
        try {
            const result = await indexFile(
                req.user!,
                attachment._id.toString(),
                req.file.buffer,
                req.file.originalname,
                req.file.mimetype,
            );
            res.status(201).json({
                message: `"${req.file.originalname}" indexed (${result.chunks} chunks).`,
                attachmentId: attachment._id,
                ...result,
            });
        } catch (error: any) {
            // Keep the file available in Files even if text extraction fails.
            res.status(201).json({
                message: `File uploaded but not indexed: ${error.message}`,
                attachmentId: attachment._id,
                indexed: false,
            });
        }
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
});

/** POST /api/ai/ingest/document/:id - index an existing Files attachment. */
router.post('/document/:id', authorize('admin', 'manager'), async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const result = await indexExistingAttachment(req.user!, String(req.params.id));
        res.json({ message: `Indexed "${result.title}" (${result.chunks} chunks).`, ...result });
    } catch (error: any) {
        res.status(400).json({ message: error.message });
    }
});

/** GET /api/ai/ingest/documents - indexed file list + store stats. */
router.get('/documents', async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const tenantId = getTenantId(req.user!);
        const [files, status] = await Promise.all([indexedFiles(tenantId), vectorStatus(tenantId)]);
        res.json({ files, status });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
});

/** DELETE /api/ai/ingest/document/:source/:refId - remove indexed chunks. */
router.delete('/document/:source/:refId', authorize('admin', 'manager'), async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const source = req.params.source as VectorSource;
        if (!VECTOR_SOURCES.includes(source)) {
            res.status(400).json({ message: 'Invalid source.' });
            return;
        }
        const tenantId = getTenantId(req.user!);
        const removed = await deleteDocument(tenantId, source, String(req.params.refId));
        res.json({ message: `Removed ${removed} indexed chunks.`, removed });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
});

/** GET /api/ai/ingest/status - vector index health. */
router.get('/status', async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        res.json(await vectorStatus(getTenantId(req.user!)));
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
});

export default router;
