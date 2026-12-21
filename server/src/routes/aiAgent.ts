import { Router, Response } from 'express';
import { AuthRequest, authenticate } from '../middlewares/auth';
import { getTenantId } from '../utils/tenant';
import { planTurn, Proposal, AgentMatch } from '../services/ai/agent';
import { AGENT_TOOLS, canUseTool, findTool } from '../services/ai/tools';
import { deleteIndexedEntity, indexEntity } from '../services/ai/ingest';
import { vectorStatus, VectorSource } from '../services/ai/vectorStore';
import Lead from '../models/Lead';
import FieldVisit from '../models/FieldVisit';
import ActivityLog, { EntityType } from '../models/ActivityLog';
import Partner from '../models/Partner';
import Task from '../models/Task';
import Assignment from '../models/Assignment';
import Board from '../models/Board';

const router = Router();
router.use(authenticate);

const sourceToEntity = (source?: string): any => {
    const map: Record<string, string> = {
        task: 'task', project: 'project', board: 'board', lead: 'lead', company: 'company',
        contact: 'contact', partner: 'partner', database: 'database', field_visit: 'field_visit',
        case_file: 'case_file', loan_product: 'loan_product', team: 'team', note: 'note',
    };
    return source ? map[source] : undefined;
};

const indexResultRecord = async (tenantId: string, result: any): Promise<void> => {
    if (!result?.source || !result?.refId) return;
    // Database/doc-status notes use prefixed refIds in vectors but raw IDs in DB.
    if (result.source === 'note') {
        const ref = String(result.refId);
        if (ref.startsWith('database:')) await indexEntity(tenantId, 'database', ref.slice('database:'.length));
        else if (ref.startsWith('docstatus:')) await indexEntity(tenantId, 'doc_status', ref.slice('docstatus:'.length));
        return;
    }
    const entity = sourceToEntity(result.source);
    if (entity && entity !== 'note' && entity !== 'file') await indexEntity(tenantId, entity, String(result.refId));
};

/** POST /api/ai/agent/chat - one conversational turn (RAG answer or proposal). */
router.post('/chat', async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
        const messages = incoming
            .filter((message: any) => message && typeof message.content === 'string')
            .slice(-12)
            .map((message: any) => ({
                role: message.role === 'user' ? 'user' as const : 'assistant' as const,
                content: message.content as string,
            }));
        if (messages.length === 0) {
            res.status(400).json({ message: 'messages are required' });
            return;
        }
        const rawSelection = req.body?.selection;
        const selection: AgentMatch | undefined = rawSelection && typeof rawSelection.id === 'string' && typeof rawSelection.title === 'string'
            ? {
                id: rawSelection.id,
                title: rawSelection.title,
                subtitle: typeof rawSelection.subtitle === 'string' ? rawSelection.subtitle : undefined,
                status: typeof rawSelection.status === 'string' ? rawSelection.status : undefined,
                updatedAt: typeof rawSelection.updatedAt === 'string' ? rawSelection.updatedAt : undefined,
                kind: ['project', 'board', 'user'].includes(rawSelection.kind) ? rawSelection.kind : undefined,
            }
            : undefined;
        const readMatch = (raw: any): AgentMatch | undefined => raw && typeof raw.id === 'string' && typeof raw.title === 'string'
            ? { id: raw.id, title: raw.title, subtitle: raw.subtitle, status: raw.status, updatedAt: raw.updatedAt, kind: raw.kind }
            : undefined;
        const rawProposal = req.body?.context?.proposal || req.body?.proposal;
        const proposal: Proposal | undefined = rawProposal?.toolId && Array.isArray(rawProposal?.fields)
            ? undefined
            : rawProposal?.toolId
                ? {
                    toolId: String(rawProposal.toolId),
                    status: rawProposal.status === 'preview' ? 'preview' : rawProposal.status === 'cancelled' ? 'cancelled' : 'collecting',
                    fields: rawProposal.fields && typeof rawProposal.fields === 'object' ? rawProposal.fields : {},
                    missing: Array.isArray(rawProposal.missing) ? rawProposal.missing : [],
                    ...(Array.isArray(rawProposal.actions) ? { actions: rawProposal.actions.filter((action: any) => action && typeof action.toolId === 'string' && action.fields && typeof action.fields === 'object').map((action: any) => ({ toolId: action.toolId, fields: action.fields })) } : {}),
                    ...(['read', 'create', 'update', 'delete'].includes(rawProposal.intent) ? { intent: rawProposal.intent } : {}),
                    ...(typeof rawProposal.entity === 'string' ? { entity: rawProposal.entity } : {}),
                    ...(['match', 'fields', 'read', 'confirm', 'parent_match', 'project_title', 'project_details', 'project_dates', 'project_people', 'project_review', 'task_mode', 'task_board_pick', 'task_project_pick', 'task_new_board_name', 'task_new_board_confirm', 'task_new_project_title', 'task_new_project_confirm', 'task_title', 'task_details', 'task_assignee'].includes(rawProposal.stage) ? { stage: rawProposal.stage } : {}),
                    ...(['existing_board', 'existing_project', 'new_board', 'new_project'].includes(rawProposal.mode) ? { mode: rawProposal.mode } : {}),
                    ...(rawProposal.nextTask === true ? { nextTask: true } : {}),
                    ...(['board', 'project'].includes(rawProposal.parentKind) ? { parentKind: rawProposal.parentKind } : {}),
                    ...(Array.isArray(rawProposal.matches) ? { matches: rawProposal.matches.map(readMatch).filter(Boolean) as AgentMatch[] } : {}),
                    ...(readMatch(rawProposal.selected) ? { selected: readMatch(rawProposal.selected) } : {}),
                    ...(Array.isArray(rawProposal.summary) ? { summary: rawProposal.summary.filter((line: any) => typeof line === 'string') } : {}),
                }
                : undefined;
        const requestedTimeZone = typeof req.body?.timeZone === 'string' ? req.body.timeZone : 'UTC';
        let timeZone = 'UTC';
        try {
            new Intl.DateTimeFormat('en-US', { timeZone: requestedTimeZone });
            timeZone = requestedTimeZone;
        } catch { /* Ignore invalid browser timezone values. */ }
        const result = await planTurn(messages, proposal, req.user!, timeZone, selection);
        // `answer` mirrors the reference project's response key; `reply` is
        // kept for the existing FlowDesk AI page.
        res.json({ ...result, answer: result.reply });
    } catch (error: any) {
        const detail = String(error?.message || '');
        const timedOut = /abort|timeout|timed out/i.test(detail);
        const ollama = /ollama|ECONNREFUSED|fetch failed|embedding/i.test(detail);
        console.error('[ai/chat] error:', detail);
        res.status(503).json({
            message: timedOut
                ? 'The AI took too long to respond. Please try again.'
                : ollama
                    ? 'AI is unavailable. Make sure Ollama is running and both models are installed.'
                    : 'The AI request could not be completed. Please try again.',
            detail,
        });
    }
});

/** POST /api/ai/agent/execute - run an approved proposal against the SaaS. */
router.post('/execute', async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const toolId = String(req.body?.toolId || '');
        const fields = req.body?.fields && typeof req.body.fields === 'object' ? req.body.fields : {};
        const tenantId = getTenantId(req.user!);

        if (toolId === 'create_leads_and_schedule_visit') {
            const actions = req.body?.actions;
            if (req.body?.status !== 'preview' || !Array.isArray(actions) || actions.length < 3 || actions.length > 21) {
                res.status(400).json({ message: 'The combined plan is incomplete or was not approved.' });
                return;
            }
            const leads = actions.filter((action: any) => action?.toolId === 'create_lead');
            const visits = actions.filter((action: any) => action?.toolId === 'create_field_visit');
            const partners = actions.filter((action: any) => action?.toolId === 'create_partner');
            if (leads.length < 2 || visits.length !== 1 || partners.length > 1 || actions.length !== leads.length + visits.length + partners.length) {
                res.status(400).json({ message: 'The combined CRM plan contains unsupported actions.' });
                return;
            }
            if (partners.length && actions[0]?.toolId !== 'create_partner') {
                res.status(400).json({ message: 'Create the channel partner before associating the leads.' });
                return;
            }
            for (const action of actions) {
                const actionTool = findTool(action.toolId);
                if (!actionTool || !canUseTool(actionTool, req.user!)) {
                    res.status(403).json({ message: 'Your role cannot perform every action in this plan.' });
                    return;
                }
                if (!action.fields || typeof action.fields !== 'object' || Object.values(action.fields).some((value) => typeof value !== 'string' && typeof value !== 'boolean')) {
                    res.status(400).json({ message: 'The combined CRM plan has invalid fields.' });
                    return;
                }
            }
            const leadNames = leads.map((action: any) => String(action.fields.name || '').trim());
            const keys = leadNames.map((name: string) => name.toLowerCase().replace(/\s+/g, ' '));
            if (keys.some((name: string) => !name) || new Set(keys).size !== keys.length) {
                res.status(400).json({ message: 'Each lead needs a unique name.' });
                return;
            }
            const visitLeadName = String(visits[0].fields.lead || '').trim();
            if (!keys.includes(visitLeadName.toLowerCase().replace(/\s+/g, ' ')) || !visits[0].fields.fieldVisitDate || !visits[0].fields.fieldVisitTime) {
                res.status(400).json({ message: 'Choose a lead from this batch and provide the field visit date and time.' });
                return;
            }
            if (partners.length && (!String(partners[0].fields.personName || '').trim() || !String(partners[0].fields.companyName || '').trim())) {
                res.status(400).json({ message: 'The new channel partner needs a contact person and company name.' });
                return;
            }
            if (partners.length) {
                const partnerNames = [partners[0].fields.companyName, partners[0].fields.personName].map((value: unknown) => String(value || '').trim().toLowerCase());
                if (leads.some((action: any) => !partnerNames.includes(String(action.fields.partner || '').trim().toLowerCase()))) {
                    res.status(400).json({ message: 'Associate every lead with the channel partner in this plan.' });
                    return;
                }
            }
            const existing = await Lead.find({ tenantId, name: { $in: leadNames.map((name: string) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) } }).select('name').lean();
            if (existing.length) {
                res.status(409).json({ message: `Lead "${(existing[0] as any).name}" already exists. Nothing was created.` });
                return;
            }
            const created: { model: any; id: string; entityType?: EntityType }[] = [];
            const results: any[] = [];
            try {
                for (const action of actions) {
                    const actionTool = findTool(action.toolId)!;
                    const result = await actionTool.run(action.fields, req.user!);
                    results.push(result);
                    if (result.recordId) created.push({
                        model: action.toolId === 'create_lead' ? Lead : action.toolId === 'create_partner' ? Partner : FieldVisit,
                        id: result.recordId,
                        ...(action.toolId === 'create_lead' ? { entityType: EntityType.LEAD } : action.toolId === 'create_partner' ? { entityType: EntityType.PARTNER } : {}),
                    });
                }
            } catch (error) {
                await Promise.all(created.map(async (record) => {
                    await record.model.deleteOne({ _id: record.id, tenantId });
                    if (record.entityType) await ActivityLog.deleteMany({ entityType: record.entityType, entityId: record.id });
                }));
                throw error;
            }
            for (const result of results) {
                try { await indexResultRecord(tenantId, result); } catch (err: any) { console.error('[rag] index failed after batch action:', err?.message || err); }
            }
            const visitName = String(visits[0].fields.lead);
            res.json({ message: `Created ${leads.length} leads and scheduled a field visit for "${visitName}".`, results });
            return;
        }

        if (toolId === 'create_workspace_batch') {
            const actions = req.body?.actions;
            if (req.body?.status !== 'preview' || !Array.isArray(actions) || actions.length < 2 || actions.length > 50) {
                res.status(400).json({ message: 'The combined plan is incomplete or was not approved.' });
                return;
            }
            const supported = new Set(['create_task', 'create_project', 'create_board']);
            if (actions.some((action: any) => !supported.has(action?.toolId))) {
                res.status(400).json({ message: 'Only task, project, and sprint-board creation can be combined.' });
                return;
            }
            const tasks = actions.filter((action: any) => action.toolId === 'create_task');
            const projects = actions.filter((action: any) => action.toolId === 'create_project');
            const boards = actions.filter((action: any) => action.toolId === 'create_board');
            if (!tasks.length && !projects.length && !boards.length) {
                res.status(400).json({ message: 'The combined plan has no actions.' });
                return;
            }
            for (const action of actions) {
                const actionTool = findTool(action.toolId);
                if (!actionTool || !canUseTool(actionTool, req.user!)) {
                    res.status(403).json({ message: 'Your role cannot perform every action in this plan.' });
                    return;
                }
                if (!action.fields || typeof action.fields !== 'object' || Object.values(action.fields).some((value) => typeof value !== 'string' && typeof value !== 'boolean')) {
                    res.status(400).json({ message: 'The combined plan has invalid fields.' });
                    return;
                }
                if (action.toolId === 'create_task' && (!String(action.fields.title || '').trim() || (!String(action.fields.board || '').trim() && !String(action.fields.project || '').trim()))) {
                    res.status(400).json({ message: 'Every task needs a title and a project or sprint board.' });
                    return;
                }
                if (action.toolId !== 'create_task' && !String(action.fields.title || '').trim()) {
                    res.status(400).json({ message: 'Every project and sprint board needs a title.' });
                    return;
                }
            }
            const created: { model: any; id: string; entityType?: EntityType }[] = [];
            const results: any[] = [];
            try {
                for (const action of actions) {
                    const result = await findTool(action.toolId)!.run(action.fields, req.user!);
                    results.push(result);
                    if (result.recordId) {
                        const model = action.toolId === 'create_task' ? Task : action.toolId === 'create_project' ? Assignment : Board;
                        const entityType = action.toolId === 'create_task' ? EntityType.TASK : action.toolId === 'create_project' ? EntityType.ASSIGNMENT : undefined;
                        created.push({ model, id: result.recordId, ...(entityType ? { entityType } : {}) });
                    }
                }
            } catch (error) {
                await Promise.all(created.map(async (record) => {
                    await record.model.deleteOne({ _id: record.id });
                    if (record.entityType) await ActivityLog.deleteMany({ entityType: record.entityType, entityId: record.id });
                }));
                throw error;
            }
            for (const result of results) {
                try { await indexResultRecord(tenantId, result); } catch (err: any) { console.error('[rag] index failed after batch action:', err?.message || err); }
            }
            const summary = [
                tasks.length ? `${tasks.length} task${tasks.length === 1 ? '' : 's'}` : '',
                projects.length ? `${projects.length} project${projects.length === 1 ? '' : 's'}` : '',
                boards.length ? `${boards.length} sprint board${boards.length === 1 ? '' : 's'}` : '',
            ].filter(Boolean).join(', ');
            res.json({ message: `Created ${summary}.`, results });
            return;
        }

        const tool = findTool(toolId);
        if (!tool) {
            res.status(400).json({ message: 'Unknown agent action.' });
            return;
        }
        if (!canUseTool(tool, req.user!)) {
            res.status(403).json({ message: 'Your role cannot perform this action.' });
            return;
        }
        if (toolId === 'create_task' && req.body?.status !== 'preview') {
            res.status(400).json({ message: 'Review and approve the task preview before creating it.' });
            return;
        }
        const result = await tool.run(fields, req.user!);
        if (tool.verb === 'delete' && result.source && result.refId) {
            // Deleting the DB record must also remove its chunks from the index.
            const entity = sourceToEntity(result.source);
            if (entity === 'project' || entity === 'board' || entity === 'task' || entity === 'lead' || entity === 'company' || entity === 'contact' || entity === 'partner' || entity === 'database' || entity === 'field_visit' || entity === 'case_file' || entity === 'loan_product' || entity === 'team') {
                await deleteIndexedEntity(tenantId, entity, String(result.refId));
            } else if (result.source === 'note') {
                const ref = String(result.refId);
                if (ref.startsWith('database:')) await deleteIndexedEntity(tenantId, 'database', ref.slice('database:'.length));
                else if (ref.startsWith('docstatus:')) await deleteIndexedEntity(tenantId, 'doc_status', ref.slice('docstatus:'.length));
            }
        } else if (result.source && result.refId) {
            try {
                await indexResultRecord(tenantId, result);
            } catch (err: any) {
                console.error('[rag] index failed after action:', err?.message || err);
            }
        }
        res.json(result);
    } catch (error: any) {
        res.status(error.statusCode || 400).json({ message: error.message || 'The action could not be completed.' });
    }
});

/** GET /api/ai/agent/tools - capabilities available to the signed-in role. */
router.get('/tools', (req: AuthRequest, res: Response): void => {
    res.json(AGENT_TOOLS
        .filter((tool) => canUseTool(tool, req.user!))
        .map(({ id, entity, verb, label, fields }) => ({ id, entity, verb, label, fields })));
});

/** GET /api/ai/agent/status - vector store health and indexed document count. */
router.get('/status', async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        res.json(await vectorStatus(getTenantId(req.user!)));
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
});

export default router;
