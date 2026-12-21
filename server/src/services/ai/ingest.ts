/**
 * Indexing pipeline: workspace records + uploaded documents -> embeddings ->
 * MongoDB Atlas Vector Search (ai_vector_documents collection).
 */
import crypto from 'crypto';
import Assignment from '../../models/Assignment';
import Board from '../../models/Board';
import Task from '../../models/Task';
import Lead from '../../models/Lead';
import Company from '../../models/Company';
import Partner from '../../models/Partner';
import Database from '../../models/Database';
import FieldVisit from '../../models/FieldVisit';
import Contact from '../../models/Contact';
import CaseFile from '../../models/CaseFile';
import LoanProduct from '../../models/LoanProduct';
import DocStatus from '../../models/DocStatus';
import Attachment from '../../models/Attachment';
import Team from '../../models/Team';
import AiVectorDocument from '../../models/AiVectorDocument';
import { getTenantId, getTenantUserIds } from '../../utils/tenant';
import { downloadToBuffer } from '../../utils/gridfs';
import { embed } from './ollama';
import { replaceDocument, deleteDocument, VectorInput, VectorSource, listSources } from './vectorStore';

const CHUNK_SIZE = 900;
const CHUNK_OVERLAP = 120;
const MAX_TEXT_LENGTH = 20_000;

/** Content hash so reindex can skip unchanged records. */
const hashText = (text: string): string => crypto.createHash('sha1').update(text).digest('hex');

/** Split text into overlapping chunks, preferring paragraph/sentence boundaries. */
export const chunkText = (text: string, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] => {
    const normalized = text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
    if (!normalized) return [];
    if (normalized.length <= size) return [normalized];

    const chunks: string[] = [];
    let cursor = 0;
    while (cursor < normalized.length) {
        let end = Math.min(cursor + size, normalized.length);
        if (end < normalized.length) {
            const slice = normalized.slice(cursor, end);
            const paragraph = slice.lastIndexOf('\n\n');
            const sentence = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('\n'));
            const boundary = paragraph > size / 2 ? paragraph : sentence > size / 2 ? sentence : -1;
            if (boundary > 0) end = cursor + boundary + 1;
        }
        const chunk = normalized.slice(cursor, end).trim();
        if (chunk) chunks.push(chunk);
        if (end >= normalized.length) break;
        cursor = Math.max(cursor + 1, end - overlap);
    }
    return chunks;
};

const label = (key: string, value: unknown): string =>
    value === undefined || value === null || value === '' ? '' : `${key}: ${value}`;

const isoDate = (value: unknown): string => {
    if (!value) return '';
    const date = new Date(value as string);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const id = (value: unknown): string => (value ? value.toString() : '');

export const workspaceFilters = async (user: any) => {
    const tenantId = getTenantId(user);
    const tenantUsers = await getTenantUserIds(user);
    const userId = user._id.toString();
    const isAdmin = user.role === 'admin';
    const managedTeams = user.role === 'manager'
        ? await Team.find({ manager: user._id }).distinct('_id')
        : [];

    const tenantProjectFilter = { createdBy: { $in: tenantUsers } };
    const projectFilter: any = isAdmin
        ? tenantProjectFilter
        : {
            $and: [
                tenantProjectFilter,
                user.role === 'member'
                    ? { $or: [{ team: userId }, { createdBy: userId }] }
                    : { $or: [{ createdBy: userId }, { teams: { $in: managedTeams } }, { team: userId }] },
            ],
        };

    const boardFilter: any = isAdmin
        ? { createdBy: { $in: tenantUsers } }
        : { $or: [{ createdBy: userId }, { members: userId }] };

    const taskFilter: any = isAdmin
        ? { $or: [{ createdBy: { $in: tenantUsers } }, { assignedTo: { $in: tenantUsers } }] }
        : user.role === 'member'
            ? { $or: [{ createdBy: userId }, { assignedTo: userId }] }
            : {
                $or: [
                    { createdBy: userId },
                    { assignedTo: userId },
                    { createdBy: { $in: tenantUsers } },
                    { assignedTo: { $in: tenantUsers } },
                ],
            };

    return { tenantId, tenantUsers, userId, projectFilter, boardFilter, taskFilter };
};

export type WorkspaceListEntity =
    | 'project' | 'task' | 'board' | 'lead' | 'company' | 'partner'
    | 'database' | 'field_visit' | 'team' | 'contact' | 'case_file'
    | 'loan_product' | 'document_status' | 'file';

/** Read authoritative, role-scoped records for exact count/list questions. */
export const listWorkspaceRecords = async (
    user: any,
    entity: WorkspaceListEntity,
): Promise<{ title: string; refId: string }[]> => {
    const { tenantId, projectFilter, boardFilter, taskFilter } = await workspaceFilters(user);
    if (entity === 'file') {
        const files = await listSources(tenantId, 'file');
        return files.map(({ title, refId }) => ({ title, refId }));
    }

    const records: any[] = await (() => {
        switch (entity) {
            case 'project': return Assignment.find(projectFilter).select('_id title').lean();
            case 'task': return Task.find(taskFilter).select('_id title').lean();
            case 'board': return Board.find(boardFilter).select('_id title').lean();
            case 'lead': return Lead.find({ tenantId }).select('_id name').lean();
            case 'company': return Company.find({ tenantId }).select('_id name').lean();
            case 'partner': return Partner.find({ tenantId }).select('_id companyName personName name').lean();
            case 'database': return Database.find({ tenantId }).select('_id name').lean();
            case 'field_visit': return FieldVisit.find({ tenantId }).select('_id clientName').lean();
            case 'team': return Team.find({ tenantId }).select('_id name').lean();
            case 'contact': return Contact.find({ tenantId }).select('_id name').lean();
            case 'case_file': return CaseFile.find({ tenantId }).select('_id leadName companyName').lean();
            case 'loan_product': return LoanProduct.find({ tenantId }).select('_id name').lean();
            case 'document_status': return DocStatus.find({ tenantId }).select('_id name').lean();
        }
    })();

    const titleFor = (record: any): string => {
        switch (entity) {
            case 'lead': case 'contact': case 'team': case 'database':
            case 'company': case 'loan_product': case 'document_status':
                return record.name || 'Untitled';
            case 'partner': return record.companyName || record.personName || record.name || 'Untitled';
            case 'field_visit': return record.clientName || 'Field visit';
            case 'case_file': return record.leadName || record.companyName || 'Case file';
            default: return record.title || 'Untitled';
        }
    };
    return records.map((record) => ({ title: titleFor(record), refId: id(record._id) }));
};

/** Exact task counts grouped by the projects visible to the signed-in user. */
export const listProjectTaskCounts = async (
    user: any,
): Promise<{ title: string; refId: string; count: number }[]> => {
    const { projectFilter, taskFilter } = await workspaceFilters(user);
    const projects = await Assignment.find(projectFilter).select('_id title').lean() as any[];
    if (projects.length === 0) return [];
    // Use the same Mongoose visibility filter as task retrieval, then group in
    // application code. This keeps legacy task permission clauses and BSON
    // ObjectId casting consistent with the normal list path.
    const tasks = await Task.find(taskFilter).select('assignment').lean() as any[];
    const byProject = new Map<string, number>();
    for (const task of tasks) {
        if (!task.assignment) continue;
        const key = task.assignment.toString();
        byProject.set(key, (byProject.get(key) || 0) + 1);
    }
    return projects.map((project) => ({
        title: project.title,
        refId: id(project._id),
        count: byProject.get(project._id.toString()) || 0,
    }));
};

type Indexable = {
    source: VectorSource;
    refId: string;
    title: string;
    text: string;
    metadata: Record<string, unknown>;
};

const taskText = (task: any): Indexable => ({
    source: 'task',
    refId: id(task._id),
    title: task.title || 'Untitled task',
    text: [
        label('Task', task.title),
        label('Description', task.description),
        label('Status', task.status),
        label('Priority', task.priority),
        label('Assignee', task.assignedTo?.name),
        label('Due', isoDate(task.dueDate)),
        label('Project', task.assignment?.title),
        label('Sprint board', task.board?.title),
    ].filter(Boolean).join('\n'),
    metadata: { status: task.status, priority: task.priority },
});

const projectText = (project: any): Indexable => ({
    source: 'project',
    refId: id(project._id),
    title: project.title || 'Untitled project',
    text: [
        label('Project', project.title),
        label('Client', project.clientName),
        label('Description', project.description),
        label('Status', project.status),
        label('Priority', project.priority),
        label('Team', (project.team || []).map((member: any) => member?.name || '').filter(Boolean).join(', ')),
        label('Due', isoDate(project.dueDate)),
    ].filter(Boolean).join('\n'),
    metadata: { status: project.status, priority: project.priority },
});

const boardText = (board: any): Indexable => ({
    source: 'board',
    refId: id(board._id),
    title: board.title || 'Untitled board',
    text: [
        label('Sprint board', board.title),
        label('Description', board.description),
        label('Status', board.status),
        label('Columns', (board.columns || []).map((column: any) => column.label).join(', ')),
    ].filter(Boolean).join('\n'),
    metadata: { status: board.status },
});

const leadText = (lead: any): Indexable => ({
    source: 'lead', refId: id(lead._id), title: lead.name || 'Untitled lead',
    text: [
        label('Lead', lead.name), label('Designation', lead.designation), label('Company', lead.companyName),
        label('Email', lead.email), label('Phone', lead.phone), label('City', lead.city),
        label('Status', lead.status), label('Priority', lead.priority), label('Source', lead.source),
        label('Product', lead.product), label('Next follow-up', isoDate(lead.nextFollowupAt)),
        label('Notes', (lead.notes || []).map((note: any) => note.text).join('; ')),
    ].filter(Boolean).join('\n'),
    metadata: { status: lead.status },
});

const companyText = (company: any): Indexable => ({
    source: 'company', refId: id(company._id), title: company.name || 'Untitled company',
    text: [label('Company', company.name), label('Industry', company.industry), label('Description', company.description), label('Website', company.website), label('Email', company.email), label('Phone', company.phone), label('Status', company.status), label('City', company.address?.city)].filter(Boolean).join('\n'),
    metadata: { status: company.status },
});

const contactText = (contact: any): Indexable => ({
    source: 'contact', refId: id(contact._id), title: contact.name || 'Untitled contact',
    text: [label('Contact', contact.name), label('Company', contact.companyId?.name), label('Email', contact.email), label('Phone', contact.phone), label('Position', contact.position), label('Department', contact.department), label('Primary contact', contact.isPrimary ? 'yes' : 'no'), label('Notes', contact.notes)].filter(Boolean).join('\n'),
    metadata: {},
});

const partnerText = (partner: any): Indexable => ({
    source: 'partner', refId: id(partner._id), title: partner.companyName || partner.personName || partner.name || 'Partner',
    text: [label('Partner', partner.companyName || partner.name || partner.personName), label('Contact person', partner.personName), label('Type', partner.partnerType), label('Email', partner.email), label('Phone', partner.phone), label('Purpose', partner.purpose), label('Description', partner.description), label('Agreement signed', partner.agreementSigned ? 'yes' : 'no')].filter(Boolean).join('\n'),
    metadata: {},
});

const databaseText = (database: any): Indexable => ({
    source: 'note', refId: `database:${id(database._id)}`, title: database.name || 'Untitled database',
    text: [label('CRM database', database.name), label('Purpose', database.purpose), label('Description', database.description)].filter(Boolean).join('\n'),
    metadata: { entity: 'database' },
});

const fieldVisitText = (visit: any): Indexable => ({
    source: 'field_visit', refId: id(visit._id), title: visit.clientName || 'Field visit',
    text: [label('Field visit', visit.clientName || 'Visit'), label('Client type', visit.clientType), label('Scheduled', [isoDate(visit.scheduledDate), visit.scheduledTime].filter(Boolean).join(' ')), label('Status', visit.status), label('Outcome', visit.outcome), label('Meeting notes', visit.meetingNotes), label('Remarks', visit.remarks), label('Follow-up', isoDate(visit.followUpDate))].filter(Boolean).join('\n'),
    metadata: { status: visit.status },
});

const caseFileText = (caseFile: any): Indexable => ({
    source: 'case_file', refId: id(caseFile._id), title: caseFile.leadName || caseFile.companyName || 'Case file',
    text: [label('Case file', caseFile.leadName || caseFile.companyName || 'Case file'), label('Lead', caseFile.leadName), label('Company', caseFile.companyName), label('Phone', caseFile.phone), label('Status', caseFile.status), label('Amount', caseFile.amount ? `${caseFile.amount} ${caseFile.amountUnit || ''}`.trim() : ''), label('Clarifications', (caseFile.clarifications || []).map((note: any) => note.text).join('; '))].filter(Boolean).join('\n'),
    metadata: { status: caseFile.status },
});

const loanProductText = (product: any): Indexable => ({
    source: 'loan_product', refId: id(product._id), title: product.name || 'Loan product',
    text: [label('Loan product', product.name), label('Description', product.description), label('Active', product.isActive ? 'yes' : 'no'), label('Required documents', (product.docs || []).map((doc: any) => doc.name).join(', '))].filter(Boolean).join('\n'),
    metadata: {},
});

const docStatusText = (status: any): Indexable => ({
    source: 'note', refId: `docstatus:${id(status._id)}`, title: status.name || 'Document status',
    text: [label('Document status', status.name), label('Resolved', status.isResolved ? 'yes' : 'no'), label('Active', status.isActive ? 'yes' : 'no')].filter(Boolean).join('\n'),
    metadata: { entity: 'doc_status' },
});

const teamText = (team: any): Indexable => ({
    source: 'team', refId: id(team._id), title: team.name || 'Team',
    text: [label('Team', team.name), label('Description', team.description), label('Members', (team.members || []).length)].filter(Boolean).join('\n'),
    metadata: {},
});

/** Collect all records the signed-in user is allowed to see, as plain text. */
const collectWorkspace = async (user: any): Promise<Indexable[]> => {
    const { tenantId, projectFilter, boardFilter, taskFilter } = await workspaceFilters(user);
    const [projects, boards, tasks, leads, companies, contacts, partners, databases, fieldVisits, caseFiles, loanProducts, docStatuses, teams] = await Promise.all([
        Assignment.find(projectFilter).populate('team', 'name').sort({ updatedAt: -1 }).lean(),
        Board.find(boardFilter).sort({ updatedAt: -1 }).lean(),
        Task.find(taskFilter)
            .populate('assignment', 'title')
            .populate('board', 'title')
            .populate('assignedTo', 'name')
            .sort({ updatedAt: -1 })
            .lean(),
        Lead.find({ tenantId }).sort({ updatedAt: -1 }).lean(),
        Company.find({ tenantId }).sort({ updatedAt: -1 }).lean(),
        Contact.find({ tenantId }).populate('companyId', 'name').sort({ updatedAt: -1 }).lean(),
        Partner.find({ tenantId }).sort({ updatedAt: -1 }).lean(),
        Database.find({ tenantId }).sort({ updatedAt: -1 }).lean(),
        FieldVisit.find({ tenantId }).sort({ updatedAt: -1 }).lean(),
        CaseFile.find({ tenantId }).sort({ updatedAt: -1 }).lean(),
        LoanProduct.find({ tenantId }).sort({ updatedAt: -1 }).lean(),
        DocStatus.find({ tenantId }).sort({ order: 1 }).lean(),
        Team.find({ tenantId }).sort({ updatedAt: -1 }).lean(),
    ]);

    return [
        ...tasks.map(taskText),
        ...projects.map(projectText),
        ...boards.map(boardText),
        ...leads.map(leadText),
        ...companies.map(companyText),
        ...contacts.map(contactText),
        ...partners.map(partnerText),
        ...databases.map(databaseText),
        ...fieldVisits.map(fieldVisitText),
        ...caseFiles.map(caseFileText),
        ...loanProducts.map(loanProductText),
        ...docStatuses.map(docStatusText),
        ...teams.map(teamText),
    ];
};

const embedRows = async (rows: Indexable[], tenantId: string): Promise<VectorInput[]> => {
    const documents: VectorInput[] = [];
    for (const row of rows) {
        const chunks = chunkText(row.text);
        if (chunks.length === 0) continue;
        const vectors = await embed(chunks);
        chunks.forEach((text, index) => documents.push({
            tenantId,
            source: row.source,
            refId: row.refId,
            chunkIndex: index,
            title: row.title,
            text,
            metadata: { ...row.metadata, hash: hashText(text) },
            embedding: vectors[index],
        }));
    }
    return documents;
};

/**
 * Full sync of one tenant's index with the latest database state:
 * - new or changed records are embedded and replaced
 * - unchanged records keep their existing vectors (no wasted embedding)
 * - deleted records have their vectors removed
 * Uploaded files are left alone - they are managed separately.
 */
export const reindexWorkspace = async (user: any): Promise<{
    records: number;
    chunks: number;
    added: number;
    updated: number;
    removed: number;
    unchanged: number;
    sources: Record<string, number>;
}> => {
    const tenantId = getTenantId(user);
    const rows = await collectWorkspace(user);

    const desired = new Map<string, { source: VectorSource; refId: string; title: string; metadata: Record<string, unknown>; chunks: string[] }>();
    for (const row of rows) {
        const chunks = chunkText(row.text);
        if (chunks.length === 0) continue;
        desired.set(`${row.source}:${row.refId}`, {
            source: row.source,
            refId: row.refId,
            title: row.title,
            metadata: row.metadata,
            chunks,
        });
    }

    const existing = await AiVectorDocument.find({ tenantId, source: { $ne: 'file' } })
        .select('source refId chunkIndex title metadata')
        .lean() as any[];
    const existingByKey = new Map<string, any[]>();
    for (const document of existing) {
        const key = `${document.source}:${document.refId}`;
        if (!existingByKey.has(key)) existingByKey.set(key, []);
        existingByKey.get(key)!.push(document);
    }

    const roleScopedSources = new Set<VectorSource>(['project', 'task', 'board']);
    const toRemove = [...existingByKey.keys()].filter((key) => {
        if (desired.has(key)) return false;
        const source = existingByKey.get(key)?.[0]?.source as VectorSource | undefined;
        // A member's reindex only sees their own projects/tasks/boards. Do not
        // mistake records hidden by role permissions for deleted records.
        return user.role === 'admin' || !source || !roleScopedSources.has(source);
    });
    const toUpdate = [...desired.entries()].filter(([key, value]) => {
        const documents = existingByKey.get(key) || [];
        if (documents.length !== value.chunks.length) return true;
        return value.chunks.some((text, index) => {
            const document = documents.find((entry) => entry.chunkIndex === index);
            return !document
                || document.title !== value.title
                || document.metadata?.hash !== hashText(text);
        });
    });

    // Remove vectors for records that no longer exist in the database.
    for (const key of toRemove) {
        const separator = key.indexOf(':');
        await deleteDocument(tenantId, key.slice(0, separator) as VectorSource, key.slice(separator + 1));
    }

    // Embed only new/changed chunks in one batched call.
    const allChunks = toUpdate.flatMap(([, value]) => value.chunks);
    const vectors = await embed(allChunks);
    let cursor = 0;
    for (const [, value] of toUpdate) {
        const count = value.chunks.length;
        const chunkVectors = vectors.slice(cursor, cursor + count);
        cursor += count;
        await replaceDocument(tenantId, value.source, value.refId, value.chunks.map((text, index) => ({
            tenantId,
            source: value.source,
            refId: value.refId,
            chunkIndex: index,
            title: value.title,
            text,
            metadata: { ...value.metadata, hash: hashText(text) },
            embedding: chunkVectors[index],
        })));
    }

    const sources: Record<string, number> = {};
    rows.forEach((row) => { sources[row.source] = (sources[row.source] || 0) + 1; });
    return {
        records: rows.length,
        chunks: allChunks.length,
        added: toUpdate.filter(([key]) => !existingByKey.has(key)).length,
        updated: toUpdate.filter(([key]) => existingByKey.has(key)).length,
        removed: toRemove.length,
        unchanged: desired.size - toUpdate.length,
        sources,
    };
};

/** Index one record after it is created/updated by the agent. */
export const indexRecord = async (
    tenantId: string,
    source: VectorSource,
    refId: string,
    title: string,
    text: string,
    metadata: Record<string, unknown> = {},
): Promise<void> => {
    const chunks = chunkText(text);
    if (chunks.length === 0) return;
    const vectors = await embed(chunks);
    await replaceDocument(
        tenantId,
        source,
        refId,
        chunks.map((chunk, index) => ({
            tenantId,
            source,
            refId,
            chunkIndex: index,
            title,
            text: chunk,
            metadata: { ...metadata, hash: hashText(chunk) },
            embedding: vectors[index],
        })),
    );
};

type IndexEntity = 'task' | 'project' | 'board' | 'lead' | 'company' | 'contact' | 'partner' | 'database' | 'field_visit' | 'case_file' | 'loan_product' | 'doc_status' | 'team';

const loadIndexable = async (entity: IndexEntity, refId: string, tenantId: string): Promise<Indexable | null> => {
    switch (entity) {
        case 'task': {
            const task = await Task.findById(refId).populate('assignment', 'title').populate('board', 'title').populate('assignedTo', 'name').lean();
            return task ? taskText(task) : null;
        }
        case 'project': {
            const project = await Assignment.findById(refId).populate('team', 'name').lean();
            return project ? projectText(project) : null;
        }
        case 'board': {
            const board = await Board.findById(refId).lean();
            return board ? boardText(board) : null;
        }
        case 'lead': {
            const lead = await Lead.findOne({ _id: refId, tenantId }).lean();
            return lead ? leadText(lead) : null;
        }
        case 'company': {
            const company = await Company.findOne({ _id: refId, tenantId }).lean();
            return company ? companyText(company) : null;
        }
        case 'contact': {
            const contact = await Contact.findOne({ _id: refId, tenantId }).populate('companyId', 'name').lean();
            return contact ? contactText(contact) : null;
        }
        case 'partner': {
            const partner = await Partner.findOne({ _id: refId, tenantId }).lean();
            return partner ? partnerText(partner) : null;
        }
        case 'database': {
            const database = await Database.findOne({ _id: refId, tenantId }).lean();
            return database ? databaseText(database) : null;
        }
        case 'field_visit': {
            const visit = await FieldVisit.findOne({ _id: refId, tenantId }).lean();
            return visit ? fieldVisitText(visit) : null;
        }
        case 'case_file': {
            const caseFile = await CaseFile.findOne({ _id: refId, tenantId }).lean();
            return caseFile ? caseFileText(caseFile) : null;
        }
        case 'loan_product': {
            const product = await LoanProduct.findOne({ _id: refId, tenantId }).lean();
            return product ? loanProductText(product) : null;
        }
        case 'doc_status': {
            const status = await DocStatus.findOne({ _id: refId, tenantId }).lean();
            return status ? docStatusText(status) : null;
        }
        case 'team': {
            const team = await Team.findOne({ _id: refId, tenantId }).lean();
            return team ? teamText(team) : null;
        }
    }
};

/** Load the full record and index its canonical text. Safe to call after CRUD. */
export const indexEntity = async (tenantId: string, entity: IndexEntity, refId: string): Promise<void> => {
    const row = await loadIndexable(entity, refId, tenantId);
    if (!row) {
        await deleteDocument(tenantId, rowSource(entity), rowRefId(entity, refId));
        return;
    }
    await indexRecord(tenantId, row.source, row.refId, row.title, row.text, row.metadata);
};

const rowSource = (entity: IndexEntity): VectorSource => {
    if (entity === 'database' || entity === 'doc_status') return 'note';
    return entity;
};
const rowRefId = (entity: IndexEntity, refId: string): string => {
    if (entity === 'database') return `database:${refId}`;
    if (entity === 'doc_status') return `docstatus:${refId}`;
    return refId;
};

/** Remove a record's vectors. For project/board deletes, also refresh affected task vectors. */
export const deleteIndexedEntity = async (tenantId: string, entity: IndexEntity, refId: string): Promise<void> => {
    await deleteDocument(tenantId, rowSource(entity), rowRefId(entity, refId));
    if (entity === 'project' || entity === 'board') {
        const filter = entity === 'project' ? { assignment: refId } : { board: refId };
        const tasks = await Task.find(filter).select('_id').lean();
        await Promise.all(tasks.map((task: any) => indexEntity(tenantId, 'task', task._id.toString()).catch(() => undefined)));
    }
};

/** Fire-and-forget indexing with logging (for normal CRUD paths). */
export const syncEntityIndex = (tenantId: string | undefined, entity: IndexEntity, refId: string): void => {
    if (!tenantId || !refId) return;
    void indexEntity(tenantId, entity, refId).catch((error) => {
        console.error(`[rag] Failed to index ${entity}:${refId}`, error?.message || error);
    });
};

export const syncEntityDelete = (tenantId: string | undefined, entity: IndexEntity, refId: string): void => {
    if (!tenantId || !refId) return;
    void deleteIndexedEntity(tenantId, entity, refId).catch((error) => {
        console.error(`[rag] Failed to delete index for ${entity}:${refId}`, error?.message || error);
    });
};

/** Extract readable text from an uploaded document buffer. */
export const extractFileText = async (buffer: Buffer, originalName: string, mimetype: string): Promise<string> => {
    const extension = originalName.toLowerCase().split('.').pop() || '';
    const textExtensions = ['txt', 'md', 'markdown', 'csv', 'json', 'xml', 'log', 'js', 'ts', 'tsx', 'jsx', 'py', 'html', 'htm'];
    if (mimetype.startsWith('text/') || textExtensions.includes(extension)) {
        return buffer.toString('utf8').slice(0, MAX_TEXT_LENGTH);
    }
    if (extension === 'pdf' || mimetype === 'application/pdf') {
        try {
            // pdf-parse v2 exposes a PDFParse class; v1 exported a function.
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const pdfModule = require('pdf-parse');
            if (typeof pdfModule === 'function') {
                const result = await (pdfModule as (input: Buffer) => Promise<{ text: string }>)(buffer);
                return (result.text || '').slice(0, MAX_TEXT_LENGTH);
            }
            const parser = new pdfModule.PDFParse({ data: buffer });
            const result = await parser.getText();
            if (typeof parser.destroy === 'function') await parser.destroy();
            return (result.text || '').slice(0, MAX_TEXT_LENGTH);
        } catch (error: any) {
            throw new Error(`Could not extract text from the PDF: ${error?.message || 'unknown error'}`);
        }
    }
    if (extension === 'docx') {
        try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const mammoth = require('mammoth') as { extractRawText: (input: { buffer: Buffer }) => Promise<{ value: string }> };
            const result = await mammoth.extractRawText({ buffer });
            return (result.value || '').slice(0, MAX_TEXT_LENGTH);
        } catch {
            throw new Error('DOCX text extraction needs the mammoth package. Install it with: npm install mammoth');
        }
    }
    if (['xlsx', 'xls'].includes(extension)) {
        // xlsx is already a project dependency.
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const XLSX = require('xlsx') as {
            read: (input: Buffer, options: { type: string }) => { SheetNames: string[]; Sheets: Record<string, unknown> };
            sheet_to_csv: (sheet: unknown) => string;
        };
        const workbook = XLSX.read(buffer, { type: 'buffer' });
        return workbook.SheetNames
            .map((name) => `Sheet: ${name}\n${XLSX.sheet_to_csv(workbook.Sheets[name])}`)
            .join('\n\n')
            .slice(0, MAX_TEXT_LENGTH);
    }
    throw new Error(`Cannot extract text from .${extension || 'unknown'} files. Upload a PDF, DOCX, Excel, or plain-text file.`);
};

/** Index an uploaded document. Uses its Attachment id as the stable reference. */
export const indexFile = async (
    user: any,
    attachmentId: string,
    buffer: Buffer,
    originalName: string,
    mimetype: string,
): Promise<{ chunks: number; refId: string; title: string }> => {
    const tenantId = getTenantId(user);
    const rawText = await extractFileText(buffer, originalName, mimetype);
    const text = `Document: ${originalName}\n${rawText}`;
    const chunks = chunkText(text);
    if (chunks.length === 0) throw new Error('The uploaded document has no readable text.');
    const vectors = await embed(chunks);
    await replaceDocument(
        tenantId,
        'file',
        attachmentId,
        chunks.map((chunk, index) => ({
            tenantId,
            source: 'file' as VectorSource,
            refId: attachmentId,
            chunkIndex: index,
            title: originalName,
            text: chunk,
            metadata: { originalName, mimetype, attachmentId, hash: hashText(chunk) },
            embedding: vectors[index],
        })),
    );
    return { chunks: chunks.length, refId: attachmentId, title: originalName };
};

/** Index an already-uploaded GridFS attachment by id. */
export const indexExistingAttachment = async (user: any, attachmentId: string): Promise<{ chunks: number; title: string }> => {
    const tenantId = getTenantId(user);
    const tenantUsers = await getTenantUserIds(user);
    const attachment = await Attachment.findOne({
        _id: attachmentId,
        uploadedBy: { $in: tenantUsers },
    }).lean();
    if (!attachment) throw new Error('File not found in your workspace.');
    const fileName = (attachment as any).filePath?.replace(/^\/uploads\//, '') || (attachment as any).fileName;
    const buffer = await downloadToBuffer(fileName);
    return indexFile(user, attachmentId, buffer, (attachment as any).originalName || fileName, (attachment as any).fileType || 'application/octet-stream');
};

export const indexedFiles = (tenantId: string) => listSources(tenantId, 'file');
