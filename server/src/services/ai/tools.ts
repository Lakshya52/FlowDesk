/**
 * Agent tool registry. Every mutation exposed to the AI is defined here with
 * explicit fields, role checks, tenant-scoped execution, and an activity log.
 * The routes only call `run` after the user approves a preview.
 */
import mongoose from 'mongoose';
import User from '../../models/User';
import Assignment from '../../models/Assignment';
import Board from '../../models/Board';
import Task from '../../models/Task';
import Lead from '../../models/Lead';
import Company from '../../models/Company';
import Partner from '../../models/Partner';
import Database from '../../models/Database';
import FieldVisit from '../../models/FieldVisit';
import Team from '../../models/Team';
import Tenant from '../../models/Tenant';
import ActivityLog, { EntityType } from '../../models/ActivityLog';
import { getTenantId, getTenantUserIds } from '../../utils/tenant';
// Loaded lazily inside the task tool: taskController -> notificationService ->
// index.ts is circular, and importing it eagerly breaks standalone modules.
import { VectorSource } from './vectorStore';

export type FieldType = 'text' | 'textarea' | 'date' | 'time' | 'select' | 'boolean';
export type FieldSpec = {
    key: string;
    label: string;
    type: FieldType;
    required?: boolean;
    options?: string[];
    default?: string;
    placeholder?: string;
};
export type AgentFields = Record<string, string | boolean>;
export type ToolExecution = {
    message: string;
    recordId?: string;
    title?: string;
    source?: VectorSource;
    refId?: string;
    indexText?: string;
};
export type AgentTool = {
    id: string;
    entity: string;
    verb: 'create' | 'update' | 'delete';
    label: string;
    roles: string[];
    fields: FieldSpec[];
    identifyLabel?: string;
    run: (fields: AgentFields, user: any) => Promise<ToolExecution>;
};

const WRITE_ROLES = ['admin', 'manager', 'member'];
const ADMIN_ROLES = ['admin', 'manager'];

const text = (key: string, label: string, required = false, placeholder?: string, defaultValue?: string): FieldSpec =>
    ({ key, label, type: 'text', required, placeholder, ...(defaultValue ? { default: defaultValue } : {}) });
const area = (key: string, label: string, required = false): FieldSpec =>
    ({ key, label, type: 'textarea', required });
const select = (key: string, label: string, options: string[], required = false, defaultValue?: string): FieldSpec =>
    ({ key, label, type: 'select', options, required, default: defaultValue });
const date = (key: string, label: string, required = false): FieldSpec =>
    ({ key, label, type: 'date', required });
const time = (key: string, label: string, required = false): FieldSpec =>
    ({ key, label, type: 'time', required });
const target = (label: string): FieldSpec => ({
    key: 'target', label: `Which ${label}? (name or id)`, type: 'text', required: true,
});

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toDate = (value: unknown): Date | undefined => {
    const raw = asText(value);
    if (!raw || /^(none|no due date|skip)$/i.test(raw)) return undefined;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const recordTitle = (record: any): string =>
    asText(record?.title) || asText(record?.name) || asText(record?.companyName) ||
    asText(record?.personName) || asText(record?.personName) || asText(record?.clientName) || 'Untitled';

/** Find a record by id or (case-insensitive) name, within a tenant scope query. */
const findTarget = async (model: any, scope: any, name: string): Promise<any | null> => {
    const value = asText(name);
    if (!value) return null;
    if (mongoose.isValidObjectId(value)) {
        const byId = await model.findOne({ _id: value, ...scope }).lean();
        if (byId) return byId;
    }
    const candidates = await model.find(scope).limit(400).lean();
    const fields = ['title', 'name', 'companyName', 'personName', 'clientName'];
    const exact = candidates.find((candidate: any) =>
        fields.some((field) => asText(candidate[field]).toLocaleLowerCase() === value.toLocaleLowerCase()),
    );
    if (exact) return exact;
    const pattern = new RegExp(escapeRegex(value), 'i');
    return candidates.find((candidate: any) =>
        fields.some((field) => asText(candidate[field]) && pattern.test(asText(candidate[field]))),
    ) || null;
};

const logActivity = async (
    user: any,
    entityType: EntityType,
    entityId: mongoose.Types.ObjectId | string,
    action: string,
    metadata: Record<string, unknown> = {},
): Promise<void> => {
    try {
        await ActivityLog.create({
            action,
            user: user._id,
            entityType,
            entityId: new mongoose.Types.ObjectId(entityId.toString()),
            metadata,
        });
    } catch {
        // Audit logging must never block an approved agent action.
    }
};

const resolveAssignee = async (value: string, user: any): Promise<mongoose.Types.ObjectId | null> => {
    const name = asText(value);
    if (!name) return null;
    if (/^(me|myself|i|my account)$/i.test(name)) return user._id;
    const person = await User.findOne({
        tenantId: getTenantId(user),
        isActive: true,
        ...(mongoose.isValidObjectId(name)
            ? { _id: new mongoose.Types.ObjectId(name) }
            : { $or: [
                { name: new RegExp(escapeRegex(name), 'i') },
                { email: new RegExp(escapeRegex(name), 'i') },
            ] }),
    }).select('_id');
    return person ? (person as any)._id : null;
};

const slugify = (value: string) => value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'company';

const projectScope = async (user: any) => {
    const tenantUsers = await getTenantUserIds(user);
    return user.role === 'admin'
        ? { createdBy: { $in: tenantUsers } }
        : { $or: [{ createdBy: user._id }, { team: user._id }, { createdBy: { $in: tenantUsers } }] };
};
const boardScope = async (user: any) => {
    const tenantUsers = await getTenantUserIds(user);
    return user.role === 'admin'
        ? { createdBy: { $in: tenantUsers } }
        : { $or: [{ createdBy: user._id }, { members: user._id }] };
};
const taskScope = async (user: any) => {
    const tenantUsers = await getTenantUserIds(user);
    return user.role === 'admin'
        ? { $or: [{ createdBy: { $in: tenantUsers } }, { assignedTo: { $in: tenantUsers } }] }
        : { $or: [{ createdBy: user._id }, { assignedTo: user._id }] };
};
const tenantScope = (user: any) => ({ tenantId: getTenantId(user) });

const tools: AgentTool[] = [];

/* ---------------------------------- Tasks --------------------------------- */
tools.push({
    id: 'create_task', entity: 'task', verb: 'create', label: 'Create a task', roles: WRITE_ROLES,
    fields: [
        text('title', 'Task title', true),
        area('description', 'Description'),
        text('assignee', 'Assignee (name or "me")', false, undefined, 'me'),
        date('dueDate', 'Due date'),
        select('priority', 'Priority', ['low', 'medium', 'high', 'urgent'], false, 'medium'),
        text('board', 'Sprint board (a project or board is required)'),
        text('project', 'Project (a project or board is required)'),
    ],
    run: async (fields, user) => {
        const title = asText(fields.title);
        if (!title) throw new Error('A task title is required.');
        const requestedAssignee = asText(fields.assignee) || 'me';
        const canAssignOthers = ['admin', 'manager'].includes(user.role);
        if (!canAssignOthers && !/^(me|myself|i|my account)$/i.test(requestedAssignee)) {
            throw new Error('Members can only assign tasks to themselves.');
        }
        const assignee = await resolveAssignee(requestedAssignee, user);
        if (!assignee) throw new Error(`I could not find an active workspace member named “${requestedAssignee}”.`);
        const boardName = asText(fields.board);
        const projectName = asText(fields.project);
        if (Boolean(boardName) === Boolean(projectName)) {
            throw new Error('A task must belong to a project or a sprint board. Tell me which one to use.');
        }
        const priority = asText(fields.priority) || 'medium';
        if (!['low', 'medium', 'high', 'urgent'].includes(priority)) {
            throw new Error('Choose a valid task priority: low, medium, high, or urgent.');
        }
        const dueDate = toDate(fields.dueDate);
        if (asText(fields.dueDate) && !dueDate && !/^(none|no due date|skip)$/i.test(asText(fields.dueDate))) {
            throw new Error('Enter a valid due date or say “no due date”.');
        }
        const board = boardName ? await findTarget(Board, await boardScope(user), boardName) : null;
        const project = projectName ? await findTarget(Assignment, await projectScope(user), projectName) : null;
        if (boardName && !board) throw new Error(`I could not find the sprint board “${boardName}” in your workspace.`);
        if (projectName && !project) throw new Error(`I could not find the project “${projectName}” in your workspace.`);
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { createTaskForUser } = require('../../controllers/taskController') as typeof import('../../controllers/taskController');
        const created = await createTaskForUser({
            title,
            description: asText(fields.description) || title,
            assignedTo: assignee,
            createdBy: user._id,
            status: 'todo',
            priority,
            ...(board ? { board: board._id } : {}),
            ...(project ? { assignment: project._id } : {}),
            ...(dueDate ? { dueDate } : {}),
        }, user);
        await logActivity(user, EntityType.TASK, (created as any)._id, 'Task created by AI agent', { title });
        return {
            message: `Task “${title}” created.`,
            recordId: (created as any)._id.toString(),
            title,
            source: 'task',
            refId: (created as any)._id.toString(),
            indexText: [
                `Task: ${title}`,
                asText(fields.description),
                `Priority: ${priority}`,
                dueDate ? `Due date: ${dueDate.toISOString().slice(0, 10)}` : '',
                project ? `Project: ${recordTitle(project)}` : '',
                board ? `Sprint board: ${recordTitle(board)}` : '',
            ].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'update_task', entity: 'task', verb: 'update', label: 'Update a task', roles: WRITE_ROLES,
    fields: [
        target('task'),
        select('status', 'Status', ['todo', 'in_progress', 'review', 'completed']),
        select('priority', 'Priority', ['low', 'medium', 'high', 'urgent']),
        date('dueDate', 'Due date'),
        area('description', 'Description'),
        text('assignee', 'Assignee (name or "me")'),
    ],
    run: async (fields, user) => {
        const task = await findTarget(Task, await taskScope(user), asText(fields.target));
        if (!task) throw new Error('I could not find that task in your workspace.');
        const update: Record<string, unknown> = {};
        if (asText(fields.status)) update.status = asText(fields.status);
        if (asText(fields.priority)) update.priority = asText(fields.priority);
        if (toDate(fields.dueDate)) update.dueDate = toDate(fields.dueDate);
        if (asText(fields.description)) update.description = asText(fields.description);
        if (asText(fields.assignee)) update.assignedTo = await resolveAssignee(asText(fields.assignee), user) || task.assignedTo;
        if (Object.keys(update).length === 0) throw new Error('Tell me what to change (status, priority, due date, description, or assignee).');
        await Task.updateOne({ _id: task._id }, { $set: update });
        await logActivity(user, EntityType.TASK, task._id, 'Task updated by AI agent', update);
        const updated = await Task.findById(task._id).lean();
        const newTitle = recordTitle(updated);
        return {
            message: `Updated task “${newTitle}”.`,
            recordId: task._id.toString(), title: newTitle, source: 'task', refId: task._id.toString(),
            indexText: [`Task: ${newTitle}`, asText(updated?.description), `Status: ${asText(updated?.status)}`, `Priority: ${asText(updated?.priority)}`].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'delete_task', entity: 'task', verb: 'delete', label: 'Delete a task', roles: ADMIN_ROLES,
    fields: [target('task')],
    run: async (fields, user) => {
        const task = await findTarget(Task, await taskScope(user), asText(fields.target));
        if (!task) throw new Error('I could not find that task in your workspace.');
        await Task.deleteOne({ _id: task._id });
        await logActivity(user, EntityType.TASK, task._id, 'Task deleted by AI agent', { title: recordTitle(task) });
        return { message: `Deleted task “${recordTitle(task)}”.`, source: 'task', refId: task._id.toString(), recordId: task._id.toString() };
    },
});

/* --------------------------------- Projects -------------------------------- */
tools.push({
    id: 'create_project', entity: 'project', verb: 'create', label: 'Create a project', roles: WRITE_ROLES,
    fields: [
        text('title', 'Project title', true),
        text('clientName', 'Client name', false, 'Internal', 'Internal'),
        area('description', 'Description'),
        select('priority', 'Priority', ['low', 'medium', 'high', 'urgent'], false, 'medium'),
    ],
    run: async (fields, user) => {
        const title = asText(fields.title);
        const project = await Assignment.create({
            title,
            clientName: asText(fields.clientName) || 'Internal',
            description: asText(fields.description),
            priority: asText(fields.priority) || 'medium',
            status: 'not_started',
            startDate: new Date(),
            createdBy: user._id,
            team: [user._id],
        });
        await logActivity(user, EntityType.ASSIGNMENT, project._id, 'Project created by AI agent', { title });
        return {
            message: `Project “${title}” created.`,
            recordId: project._id.toString(), title, source: 'project', refId: project._id.toString(),
            indexText: [`Project: ${title}`, `Client: ${project.clientName}`, asText(fields.description)].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'update_project', entity: 'project', verb: 'update', label: 'Update a project', roles: WRITE_ROLES,
    fields: [
        target('project'),
        select('status', 'Status', ['not_started', 'in_progress', 'completed', 'delayed']),
        select('priority', 'Priority', ['low', 'medium', 'high', 'urgent']),
        date('dueDate', 'Due date'),
        area('description', 'Description'),
    ],
    run: async (fields, user) => {
        const project = await findTarget(Assignment, await projectScope(user), asText(fields.target));
        if (!project) throw new Error('I could not find that project in your workspace.');
        const update: Record<string, unknown> = {};
        if (asText(fields.status)) update.status = asText(fields.status);
        if (asText(fields.priority)) update.priority = asText(fields.priority);
        if (toDate(fields.dueDate)) update.dueDate = toDate(fields.dueDate);
        if (asText(fields.description)) update.description = asText(fields.description);
        if (Object.keys(update).length === 0) throw new Error('Tell me what to change (status, priority, due date, or description).');
        await Assignment.updateOne({ _id: project._id }, { $set: update });
        await logActivity(user, EntityType.ASSIGNMENT, project._id, 'Project updated by AI agent', update);
        return {
            message: `Updated project “${recordTitle(project)}”.`,
            recordId: project._id.toString(), title: recordTitle(project), source: 'project', refId: project._id.toString(),
            indexText: [`Project: ${recordTitle(project)}`, ...Object.values(update).map(String)].join('\n'),
        };
    },
});
tools.push({
    id: 'delete_project', entity: 'project', verb: 'delete', label: 'Delete a project', roles: ADMIN_ROLES,
    fields: [target('project')],
    run: async (fields, user) => {
        const project = await findTarget(Assignment, await projectScope(user), asText(fields.target));
        if (!project) throw new Error('I could not find that project in your workspace.');
        await Assignment.deleteOne({ _id: project._id });
        await logActivity(user, EntityType.ASSIGNMENT, project._id, 'Project deleted by AI agent', { title: recordTitle(project) });
        return { message: `Deleted project “${recordTitle(project)}”.`, source: 'project', refId: project._id.toString() };
    },
});

/* ---------------------------------- Boards --------------------------------- */
tools.push({
    id: 'create_board', entity: 'board', verb: 'create', label: 'Create a sprint board', roles: WRITE_ROLES,
    fields: [text('title', 'Board title', true), area('description', 'Description')],
    run: async (fields, user) => {
        const title = asText(fields.title);
        const board = await Board.create({
            title,
            description: asText(fields.description),
            color: '#3b82f6',
            createdBy: user._id,
            members: [user._id],
            status: 'active',
            columns: [
                { key: 'todo', label: 'To Do', color: '#94a3b8', order: 0 },
                { key: 'in_progress', label: 'In Progress', color: '#3b82f6', order: 1 },
                { key: 'review', label: 'Review', color: '#f59e0b', order: 2 },
                { key: 'completed', label: 'Completed', color: '#22c55e', order: 3 },
            ],
        });
        return {
            message: `Sprint board “${title}” created.`,
            recordId: board._id.toString(), title, source: 'board', refId: board._id.toString(),
            indexText: [`Sprint board: ${title}`, asText(fields.description)].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'update_board', entity: 'board', verb: 'update', label: 'Update a sprint board', roles: WRITE_ROLES,
    fields: [target('sprint board'), select('status', 'Status', ['active', 'completed']), area('description', 'Description')],
    run: async (fields, user) => {
        const board = await findTarget(Board, await boardScope(user), asText(fields.target));
        if (!board) throw new Error('I could not find that sprint board in your workspace.');
        const update: Record<string, unknown> = {};
        if (asText(fields.status)) update.status = asText(fields.status);
        if (asText(fields.description)) update.description = asText(fields.description);
        if (Object.keys(update).length === 0) throw new Error('Tell me what to change (status or description).');
        await Board.updateOne({ _id: board._id }, { $set: update });
        return {
            message: `Updated sprint board “${recordTitle(board)}”.`,
            recordId: board._id.toString(), title: recordTitle(board), source: 'board', refId: board._id.toString(),
            indexText: [`Sprint board: ${recordTitle(board)}`, ...Object.values(update).map(String)].join('\n'),
        };
    },
});
tools.push({
    id: 'delete_board', entity: 'board', verb: 'delete', label: 'Delete a sprint board', roles: ADMIN_ROLES,
    fields: [target('sprint board')],
    run: async (fields, user) => {
        const board = await findTarget(Board, await boardScope(user), asText(fields.target));
        if (!board) throw new Error('I could not find that sprint board in your workspace.');
        await Board.deleteOne({ _id: board._id });
        return { message: `Deleted sprint board “${recordTitle(board)}”.`, source: 'board', refId: board._id.toString() };
    },
});

/* ---------------------------------- Leads ---------------------------------- */
const LEAD_STATUSES = ['new', 'attempted', 'connected', 'interested', 'callback_scheduled', 'meeting_scheduled', 'not_interested', 'not_reachable', 'do_not_call', 'closed_won', 'closed_lost'];
tools.push({
    id: 'create_lead', entity: 'lead', verb: 'create', label: 'Create a CRM lead', roles: WRITE_ROLES,
    fields: [
        text('name', 'Lead name', true),
        text('companyName', 'Company'),
        text('phone', 'Phone'),
        text('email', 'Email'),
        text('partner', 'Channel partner (optional)'),
        text('database', 'CRM database (optional)'),
        select('priority', 'Priority', ['very high', 'high', 'medium', 'low'], false, 'medium'),
        select('status', 'Status', LEAD_STATUSES, false, 'new'),
    ],
    run: async (fields, user) => {
        const name = asText(fields.name);
        const databaseName = asText(fields.database);
        const partnerName = asText(fields.partner);
        const database = databaseName
            ? await findTarget(Database, tenantScope(user), databaseName)
            : null;
        const partner = partnerName
            ? await findTarget(Partner, tenantScope(user), partnerName)
            : null;
        if (partnerName && !partner) throw new Error(`I could not find the channel partner “${partnerName}” in your workspace.`);
        const lead = await Lead.create({
            tenantId: getTenantId(user),
            name,
            companyName: asText(fields.companyName),
            phone: asText(fields.phone),
            email: asText(fields.email),
            source: partner ? `Channel partner: ${recordTitle(partner)}` : 'AI agent',
            ...(partner ? { sourceType: 'partner', partnerId: partner._id } : {}),
            priority: asText(fields.priority) || 'medium',
            status: asText(fields.status) || 'new',
            ...(database ? { databaseId: database._id } : {}),
        });
        await logActivity(user, EntityType.LEAD, lead._id, 'Lead created by AI agent', { name });
        return {
            message: `Lead “${name}” created.`,
            recordId: lead._id.toString(), title: name, source: 'lead', refId: lead._id.toString(),
        indexText: [`Lead: ${name}`, `Company: ${asText(fields.companyName)}`, `Phone: ${asText(fields.phone)}`, partner ? `Channel partner: ${recordTitle(partner)}` : '', `Status: ${lead.status}`].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'update_lead', entity: 'lead', verb: 'update', label: 'Update a CRM lead', roles: WRITE_ROLES,
    fields: [
        target('lead'),
        select('status', 'Status', LEAD_STATUSES),
        select('priority', 'Priority', ['very high', 'high', 'medium', 'low']),
        date('nextFollowupAt', 'Next follow-up date'),
        area('note', 'Note (added to the lead timeline)'),
    ],
    run: async (fields, user) => {
        const lead = await findTarget(Lead, tenantScope(user), asText(fields.target));
        if (!lead) throw new Error('I could not find that lead in your workspace.');
        const update: Record<string, unknown> = {};
        if (asText(fields.status)) update.status = asText(fields.status);
        if (asText(fields.priority)) update.priority = asText(fields.priority);
        if (toDate(fields.nextFollowupAt)) update.nextFollowupAt = toDate(fields.nextFollowupAt);
        if (asText(fields.note)) {
            update.$push = { notes: { text: asText(fields.note), createdBy: user._id } };
        }
        const { $push, ...set } = update;
        await Lead.updateOne({ _id: lead._id }, { ...(Object.keys(set).length ? { $set: set } : {}), ...($push ? { $push } : {}) });
        await logActivity(user, EntityType.LEAD, lead._id, 'Lead updated by AI agent', set);
        const refreshed = await Lead.findById(lead._id).lean();
        return {
            message: `Updated lead “${recordTitle(lead)}”.`,
            recordId: lead._id.toString(), title: recordTitle(lead), source: 'lead', refId: lead._id.toString(),
            indexText: [`Lead: ${recordTitle(lead)}`, `Status: ${asText(refreshed?.status)}`, `Priority: ${asText(refreshed?.priority)}`, asText(fields.note)].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'delete_lead', entity: 'lead', verb: 'delete', label: 'Delete a CRM lead', roles: ['admin'],
    fields: [target('lead')],
    run: async (fields, user) => {
        const lead = await findTarget(Lead, tenantScope(user), asText(fields.target));
        if (!lead) throw new Error('I could not find that lead in your workspace.');
        await Lead.deleteOne({ _id: lead._id });
        await logActivity(user, EntityType.LEAD, lead._id, 'Lead deleted by AI agent', { name: recordTitle(lead) });
        return { message: `Deleted lead “${recordTitle(lead)}”.`, source: 'lead', refId: lead._id.toString() };
    },
});

/* --------------------------------- Companies ------------------------------- */
tools.push({
    id: 'create_company', entity: 'company', verb: 'create', label: 'Create a company', roles: WRITE_ROLES,
    fields: [
        text('name', 'Company name', true),
        text('industry', 'Industry'),
        text('website', 'Website'),
        text('email', 'Email'),
        text('phone', 'Phone'),
        area('description', 'Description'),
    ],
    run: async (fields, user) => {
        const name = asText(fields.name);
        const baseSlug = slugify(name);
        let slug = baseSlug;
        let suffix = 2;
        while (await Company.exists({ tenantId: getTenantId(user), slug })) slug = `${baseSlug}-${suffix++}`;
        const company = await Company.create({
            name,
            slug,
            tenantId: getTenantId(user),
            industry: asText(fields.industry),
            website: asText(fields.website),
            email: asText(fields.email),
            phone: asText(fields.phone),
            description: asText(fields.description),
            ownerId: user._id,
            status: 'active',
        });
        await logActivity(user, EntityType.COMPANY, company._id, 'Company created by AI agent', { name });
        return {
            message: `Company “${name}” created.`,
            recordId: company._id.toString(), title: name, source: 'company', refId: company._id.toString(),
            indexText: [`Company: ${name}`, `Industry: ${asText(fields.industry)}`, asText(fields.description)].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'update_company', entity: 'company', verb: 'update', label: 'Update a company', roles: WRITE_ROLES,
    fields: [target('company'), select('status', 'Status', ['active', 'inactive']), text('industry', 'Industry'), text('website', 'Website'), text('email', 'Email'), text('phone', 'Phone'), area('description', 'Description')],
    run: async (fields, user) => {
        const company = await findTarget(Company, tenantScope(user), asText(fields.target));
        if (!company) throw new Error('I could not find that company in your workspace.');
        const update: Record<string, unknown> = {};
        ['status', 'industry', 'website', 'email', 'phone', 'description'].forEach((key) => {
            if (asText(fields[key])) update[key] = asText(fields[key]);
        });
        if (Object.keys(update).length === 0) throw new Error('Tell me what to change (status, industry, website, email, phone, or description).');
        await Company.updateOne({ _id: company._id }, { $set: update });
        await logActivity(user, EntityType.COMPANY, company._id, 'Company updated by AI agent', update);
        return {
            message: `Updated company “${recordTitle(company)}”.`,
            recordId: company._id.toString(), title: recordTitle(company), source: 'company', refId: company._id.toString(),
            indexText: [`Company: ${recordTitle(company)}`, ...Object.values(update).map(String)].join('\n'),
        };
    },
});
tools.push({
    id: 'delete_company', entity: 'company', verb: 'delete', label: 'Delete a company', roles: ADMIN_ROLES,
    fields: [target('company')],
    run: async (fields, user) => {
        const company = await findTarget(Company, tenantScope(user), asText(fields.target));
        if (!company) throw new Error('I could not find that company in your workspace.');
        await Company.deleteOne({ _id: company._id });
        await logActivity(user, EntityType.COMPANY, company._id, 'Company deleted by AI agent', { name: recordTitle(company) });
        return { message: `Deleted company “${recordTitle(company)}”.`, source: 'company', refId: company._id.toString() };
    },
});

/* --------------------------------- Partners -------------------------------- */
tools.push({
    id: 'create_partner', entity: 'partner', verb: 'create', label: 'Create a channel partner', roles: WRITE_ROLES,
    fields: [
        text('personName', 'Contact person', true),
        text('companyName', 'Company name'),
        text('phone', 'Phone'),
        text('email', 'Email'),
        select('partnerType', 'Partner type', ['company', 'individual'], false, 'company'),
        area('description', 'Description'),
    ],
    run: async (fields, user) => {
        const personName = asText(fields.personName);
        const partner = await Partner.create({
            tenantId: getTenantId(user),
            createdBy: user._id,
            personName,
            companyName: asText(fields.companyName),
            phone: asText(fields.phone),
            email: asText(fields.email),
            partnerType: asText(fields.partnerType) || 'company',
            description: asText(fields.description),
        });
        await logActivity(user, EntityType.PARTNER, partner._id, 'Partner created by AI agent', { personName });
        const title = partner.companyName || personName;
        return {
            message: `Partner “${title}” created.`,
            recordId: partner._id.toString(), title, source: 'partner', refId: partner._id.toString(),
            indexText: [`Partner: ${title}`, `Contact: ${personName}`, asText(fields.description)].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'update_partner', entity: 'partner', verb: 'update', label: 'Update a channel partner', roles: WRITE_ROLES,
    fields: [target('partner'), text('phone', 'Phone'), text('email', 'Email'), text('purpose', 'Purpose'), area('description', 'Description')],
    run: async (fields, user) => {
        const partner = await findTarget(Partner, tenantScope(user), asText(fields.target));
        if (!partner) throw new Error('I could not find that partner in your workspace.');
        const update: Record<string, unknown> = {};
        ['phone', 'email', 'purpose', 'description'].forEach((key) => {
            if (asText(fields[key])) update[key] = asText(fields[key]);
        });
        if (Object.keys(update).length === 0) throw new Error('Tell me what to change (phone, email, purpose, or description).');
        await Partner.updateOne({ _id: partner._id }, { $set: update });
        await logActivity(user, EntityType.PARTNER, partner._id, 'Partner updated by AI agent', update);
        return {
            message: `Updated partner “${recordTitle(partner)}”.`,
            recordId: partner._id.toString(), title: recordTitle(partner), source: 'partner', refId: partner._id.toString(),
            indexText: [`Partner: ${recordTitle(partner)}`, ...Object.values(update).map(String)].join('\n'),
        };
    },
});
tools.push({
    id: 'delete_partner', entity: 'partner', verb: 'delete', label: 'Delete a channel partner', roles: ADMIN_ROLES,
    fields: [target('partner')],
    run: async (fields, user) => {
        const partner = await findTarget(Partner, tenantScope(user), asText(fields.target));
        if (!partner) throw new Error('I could not find that partner in your workspace.');
        await Partner.deleteOne({ _id: partner._id });
        await logActivity(user, EntityType.PARTNER, partner._id, 'Partner deleted by AI agent', {});
        return { message: `Deleted partner “${recordTitle(partner)}”.`, source: 'partner', refId: partner._id.toString() };
    },
});

/* --------------------------------- Databases ------------------------------- */
tools.push({
    id: 'create_database', entity: 'database', verb: 'create', label: 'Create a CRM database', roles: WRITE_ROLES,
    fields: [text('name', 'Database name', true), text('purpose', 'Purpose', true), area('description', 'Description')],
    run: async (fields, user) => {
        const name = asText(fields.name);
        const database = await Database.create({
            tenantId: getTenantId(user),
            createdBy: user._id,
            name,
            purpose: asText(fields.purpose),
            description: asText(fields.description),
        });
        await logActivity(user, EntityType.DATABASE, database._id, 'Database created by AI agent', { name });
        return {
            message: `CRM database “${name}” created.`,
            recordId: database._id.toString(), title: name, source: 'note', refId: `database:${database._id}`,
            indexText: [`CRM database: ${name}`, `Purpose: ${asText(fields.purpose)}`, asText(fields.description)].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'update_database', entity: 'database', verb: 'update', label: 'Update a CRM database', roles: WRITE_ROLES,
    fields: [target('CRM database'), text('purpose', 'Purpose'), area('description', 'Description')],
    run: async (fields, user) => {
        const database = await findTarget(Database, tenantScope(user), asText(fields.target));
        if (!database) throw new Error('I could not find that CRM database in your workspace.');
        const update: Record<string, unknown> = {};
        if (asText(fields.purpose)) update.purpose = asText(fields.purpose);
        if (asText(fields.description)) update.description = asText(fields.description);
        if (Object.keys(update).length === 0) throw new Error('Tell me what to change (purpose or description).');
        await Database.updateOne({ _id: database._id }, { $set: update });
        await logActivity(user, EntityType.DATABASE, database._id, 'Database updated by AI agent', update);
        return {
            message: `Updated CRM database “${recordTitle(database)}”.`,
            recordId: database._id.toString(), title: recordTitle(database), source: 'note', refId: `database:${database._id}`,
            indexText: [`CRM database: ${recordTitle(database)}`, ...Object.values(update).map(String)].join('\n'),
        };
    },
});
tools.push({
    id: 'delete_database', entity: 'database', verb: 'delete', label: 'Delete a CRM database', roles: ADMIN_ROLES,
    fields: [target('CRM database')],
    run: async (fields, user) => {
        const database = await findTarget(Database, tenantScope(user), asText(fields.target));
        if (!database) throw new Error('I could not find that CRM database in your workspace.');
        await Database.deleteOne({ _id: database._id });
        await logActivity(user, EntityType.DATABASE, database._id, 'Database deleted by AI agent', {});
        return { message: `Deleted CRM database “${recordTitle(database)}”.`, source: 'note', refId: `database:${database._id}` };
    },
});

/* ------------------------------- Field visits ------------------------------ */
tools.push({
    id: 'create_field_visit', entity: 'field_visit', verb: 'create', label: 'Schedule a field visit', roles: WRITE_ROLES,
    fields: [
        text('partner', 'Channel partner'),
        text('lead', 'Lead / person'),
        date('fieldVisitDate', 'Visit date', true),
        time('fieldVisitTime', 'Visit time (HH:MM)', true),
        select('fieldVisitOutcome', 'Outcome', ['completed', 'no_contact', 'met_other']),
        area('fieldVisitNotes', 'Meeting notes'),
    ],
    run: async (fields, user) => {
        const tenantId = getTenantId(user);
        const partnerName = asText(fields.partner);
        const leadName = asText(fields.lead);
        if (Boolean(partnerName) === Boolean(leadName)) throw new Error('Choose exactly one field visit target: a channel partner or a lead/person.');
        const partner = partnerName ? await findTarget(Partner, tenantScope(user), partnerName) : null;
        const lead = leadName ? await findTarget(Lead, tenantScope(user), leadName) : null;
        if (partnerName && !partner) throw new Error('I could not find that channel partner in your workspace.');
        if (leadName && !lead) throw new Error('I could not find that lead/person in your workspace.');
        const visitDate = toDate(fields.fieldVisitDate);
        const time = asText(fields.fieldVisitTime);
        if (!visitDate) throw new Error('Choose a valid visit date.');
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Visit time must be HH:MM (24-hour).');
        const tenant = await Tenant.findById(tenantId).select('settings');
        const clientName = lead ? recordTitle(lead) : partner!.companyName || partner!.name || partner!.personName;
        const visit = await FieldVisit.create({
            tenantId,
            employeeId: user._id,
            clientId: lead ? lead._id : partner!._id,
            clientType: lead ? 'lead' : 'partner',
            clientName,
            scheduledDate: visitDate,
            scheduledTime: time,
            status: 'scheduled',
            outcome: asText(fields.fieldVisitOutcome) || undefined,
            meetingNotes: asText(fields.fieldVisitNotes) || undefined,
            remarks: asText(fields.fieldVisitNotes) || undefined,
            geoFenceRadius: tenant?.settings?.geoFenceRadius ?? 100,
        });
        return {
            message: `Field visit for “${clientName}” scheduled.`,
            recordId: visit._id.toString(), title: clientName, source: 'field_visit', refId: visit._id.toString(),
            indexText: [`Field visit: ${clientName}`, `Date: ${visitDate.toISOString().slice(0, 10)} at ${time}`, asText(fields.fieldVisitNotes)].filter(Boolean).join('\n'),
        };
    },
});
tools.push({
    id: 'update_field_visit', entity: 'field_visit', verb: 'update', label: 'Update a field visit', roles: WRITE_ROLES,
    fields: [target('field visit'), select('fieldVisitOutcome', 'Outcome', ['completed', 'no_contact', 'met_other', 'rescheduled']), area('fieldVisitNotes', 'Meeting notes')],
    run: async (fields, user) => {
        const visit = await findTarget(FieldVisit, tenantScope(user), asText(fields.target));
        if (!visit) throw new Error('I could not find that field visit in your workspace.');
        const update: Record<string, unknown> = {};
        if (asText(fields.fieldVisitOutcome)) update.outcome = asText(fields.fieldVisitOutcome);
        if (asText(fields.fieldVisitNotes)) {
            update.meetingNotes = asText(fields.fieldVisitNotes);
            update.remarks = asText(fields.fieldVisitNotes);
        }
        if (Object.keys(update).length === 0) throw new Error('Tell me what to change (outcome or meeting notes).');
        await FieldVisit.updateOne({ _id: visit._id }, { $set: update });
        return {
            message: `Updated field visit for “${recordTitle(visit)}”.`,
            recordId: visit._id.toString(), title: recordTitle(visit),
        };
    },
});

/* ---------------------------------- Teams ---------------------------------- */
tools.push({
    id: 'create_team', entity: 'team', verb: 'create', label: 'Create a team', roles: ADMIN_ROLES,
    fields: [text('title', 'Team name', true), area('description', 'Description')],
    run: async (fields, user) => {
        const title = asText(fields.title);
        const team = await Team.create({
            name: title,
            description: asText(fields.description),
            createdBy: user._id,
            members: [user._id],
            tenantId: getTenantId(user),
        });
        await logActivity(user, EntityType.TEAM, team._id, 'Team created by AI agent', { name: title });
        return { message: `Team “${title}” created.`, recordId: team._id.toString(), title };
    },
});

export const AGENT_TOOLS: AgentTool[] = tools;
export const findTool = (id: string): AgentTool | undefined => tools.find((tool) => tool.id === id);
export const toolSummary = (): { id: string; entity: string; verb: string; label: string }[] =>
    tools.map(({ id, entity, verb, label }) => ({ id, entity, verb, label }));

export const canUseTool = (tool: AgentTool, user: any): boolean =>
    Boolean(user?.role && tool.roles.includes(user.role));
