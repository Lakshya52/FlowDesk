import { Response } from 'express';
import Board from '../models/Board';
import Task from '../models/Task';
import User from '../models/User';
import { AuthRequest } from '../middlewares/auth';
import { syncEntityDelete, syncEntityIndex } from '../services/ai/ingest';
import { getTenantUserIds, getTenantId } from '../utils/tenant';
import { createNotification } from '../services/notificationService';
import { NotificationType } from '../models/Notification';
import { emitBoardCreated, emitBoardUpdated, emitBoardDeleted, emitTaskUpdated } from '../services/taskSocketService';

const generateKey = (label: string): string => {
    return label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
};

const DEFAULT_COLUMNS = [
    { key: 'todo', label: 'To Do', color: '#94a3b8', order: 0 },
    { key: 'in_progress', label: 'In Progress', color: '#3b82f6', order: 1 },
    { key: 'review', label: 'Review', color: '#f59e0b', order: 2 },
    { key: 'completed', label: 'Completed', color: '#22c55e', order: 3 },
];

const checkBoardAccess = (board: any, req: AuthRequest): boolean => {
  const userId = req.user!._id.toString();
  if (req.user!.role === 'admin') return true;
  if (board.createdBy?.toString() === userId) return true;
  if (board.members?.some((m: any) => m.toString() === userId)) return true;
  return false;
};

const isBoardCompleted = (board: any): boolean => board?.status === 'completed';

const canManageBoard = (board: any, req: AuthRequest): boolean => {
  const userId = req.user!._id.toString();
  return req.user!.role === 'admin' || board.createdBy?.toString() === userId;
};

// Strict tenant isolation: boards never span tenants. A board's tenant is its
// creator's tenant, and every membership mutation must keep it that way.
const getBoardTenantId = async (board: any): Promise<string | null> => {
  const creatorId = board.createdBy?._id || board.createdBy;
  if (!creatorId) return null;
  const creator = await User.findById(creatorId).select('tenantId');
  return creator?.tenantId?.toString() || null;
};

// The target user must exist and live in the given tenant. Fail closed.
const checkJoinTenant = async (tenantId: string | null, userId: any): Promise<string | null> => {
  if (!tenantId) return 'Board tenant could not be determined';
  let member: any = null;
  try {
    member = await User.findById(userId).select('_id tenantId');
  } catch {
    return 'User not found';
  }
  if (!member) return 'User not found';
  if (member.tenantId?.toString() !== tenantId) {
    return 'Boards are strictly tenant-isolated: users can only join boards in their own tenant';
  }
  return null;
};

// Rejects any cross-tenant access to a board, including cross-tenant admins
// acting by id. Responds 404 (not 403) so foreign board ids are
// indistinguishable from non-existent ones. Returns true when blocked.
const blockCrossTenant = async (board: any, req: AuthRequest, res: Response): Promise<boolean> => {
  let myTenant: string | null = null;
  try {
    myTenant = getTenantId(req.user!);
  } catch {
    myTenant = null;
  }
  const boardTenant = await getBoardTenantId(board);
  if (!boardTenant || !myTenant || boardTenant !== myTenant) {
    res.status(404).json({ message: 'Board not found' });
    return true;
  }
  return false;
};

// Rejects any mutation on a completed board. Returns true when blocked
// (response already sent) so handlers can `if (blockIfCompleted(...)) return;`.
const blockIfCompleted = (board: any, res: Response): boolean => {
  if (isBoardCompleted(board)) {
    res.status(403).json({ message: 'This board is completed and read-only. Reopen it to make changes.' });
    return true;
  }
  return false;
};

export const createBoard = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { title, description, color, members } = req.body;
        if (!title?.trim()) {
            res.status(400).json({ message: 'Title is required' });
            return;
        }

        // Only the creator joins directly. Everyone else picked at creation
        // time goes through the normal invitation flow: pending invitation +
        // notification, becoming a member only after accepting.
        const creatorId = req.user!._id.toString();
        const invitedIds = [...new Set(
            (Array.isArray(members) ? members : []).map((m: string) => m?.toString()),
        )].filter((id) => id && id !== creatorId);

        // Membership never crosses tenants — and every id must be a real user.
        const creatorTenant = getTenantId(req.user!);
        for (const id of invitedIds) {
            const err = await checkJoinTenant(creatorTenant, id);
            if (err) {
                res.status(400).json({ message: err });
                return;
            }
        }

        const board = await Board.create({
            title: title.trim(),
            description: description || '',
            color: color || '#3b82f6',
            createdBy: req.user!._id,
            members: [creatorId],
            invitations: invitedIds.map((userId) => ({
                user: userId,
                invitedBy: req.user!._id,
                status: 'pending',
                invitedAt: new Date(),
            })),
            columns: DEFAULT_COLUMNS,
        });

        for (const invitedUserId of invitedIds) {
            try {
                await createNotification({
                    user: invitedUserId,
                    type: NotificationType.BOARD_INVITED,
                    title: 'Board Invitation',
                    message: `${req.user!.name} invited you to the board "${board.title}"`,
                    link: '/boards',
                });
            } catch {}
        }

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar');

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardCreated(tenantId, populated);
            syncEntityIndex(tenantId, 'board', board._id.toString());
        } catch {}

        res.status(201).json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const getBoards = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = req.user!._id.toString();

        let filter: any;
        if (req.user!.role === 'admin') {
            const tenantUserIds = await getTenantUserIds(req.user);
            filter = {
                $or: [
                    { createdBy: { $in: tenantUserIds } },
                    { members: { $in: tenantUserIds } },
                ],
            };
        } else {
            filter = {
                $or: [
                    { createdBy: userId },
                    { members: userId },
                ],
            };
        }

        const boards = await Board.find(filter)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar')
            .populate('completedBy', 'name email avatar')
            .sort({ updatedAt: -1 });

        res.json({ boards });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const getPendingRequests = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = req.user!._id.toString();
        const boards = await Board.find({
            'requests.user': userId,
            'requests.status': 'pending',
        })
            .populate('createdBy', 'name email avatar')
            .populate('requests.user', 'name email avatar')
            .populate('members', 'name email avatar');

        res.json({ boards });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const getBoard = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar')
            .populate('completedBy', 'name email avatar')
            .populate('requests.user', 'name email avatar')
            .populate('invitations.user', 'name email avatar')
            .populate('invitations.invitedBy', 'name email avatar');

        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (req.user!.role !== 'admin') {
            const userId = req.user!._id.toString();
            const isCreator = board.createdBy._id.toString() === userId;
            const isMember = board.members.some((m: any) => m._id.toString() === userId);
            if (!isCreator && !isMember) {
                res.status(403).json({ message: 'Access denied' });
                return;
            }
        }

        syncEntityIndex(getTenantId(req.user!), 'board', (board as any)?._id?.toString?.() || String(req.params.id));
        res.json({ board });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const updateBoard = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (blockIfCompleted(board, res)) return;

        if (req.user!.role !== 'admin' && board.createdBy.toString() !== req.user!._id.toString()) {
            res.status(403).json({ message: 'Only the board creator can update it' });
            return;
        }

        const { title, description, color } = req.body;
        if (title !== undefined) board.title = title.trim();
        if (description !== undefined) board.description = description;
        if (color !== undefined) board.color = color;

        await board.save();

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar');

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardUpdated(tenantId, populated);
        } catch {}

        syncEntityIndex(getTenantId(req.user!), 'board', (populated as any)?._id?.toString?.() || (board as any)?._id?.toString?.());
        res.json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const deleteBoard = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (blockIfCompleted(board, res)) return;

        if (req.user!.role !== 'admin' && board.createdBy.toString() !== req.user!._id.toString()) {
            res.status(403).json({ message: 'Only the board creator can delete it' });
            return;
        }

        await Task.updateMany({ board: board._id }, { $unset: { board: '' } });
        await board.deleteOne();

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardDeleted(tenantId, board._id.toString());
            syncEntityDelete(tenantId, 'board', board._id.toString());
        } catch {}

        res.json({ message: 'Board deleted successfully' });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const updateColumns = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        const userId = req.user!._id.toString();
        if (req.user!.role !== 'admin' && board.createdBy.toString() !== userId && !board.members.some((m: any) => m.toString() === userId)) {
            res.status(403).json({ message: 'Access denied' });
            return;
        }

        if (blockIfCompleted(board, res)) return;

        const { columns } = req.body;
        if (!Array.isArray(columns)) {
            res.status(400).json({ message: 'Columns must be an array' });
            return;
        }

        board.columns = columns.map((col: any, idx: number) => ({
            key: col.key || generateKey(col.label || `column-${idx}`),
            label: col.label || `Column ${idx + 1}`,
            color: col.color || '#94a3b8',
            order: col.order ?? idx,
        }));

        await board.save();

        syncEntityIndex(getTenantId(req.user!), 'board', (board as any)?._id?.toString?.() || String(req.params.id));
        res.json({ board });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const addColumn = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (!checkBoardAccess(board, req)) {
            res.status(403).json({ message: 'Access denied' });
            return;
        }

        if (blockIfCompleted(board, res)) return;

        const { label, color } = req.body;
        if (!label?.trim()) {
            res.status(400).json({ message: 'Column label is required' });
            return;
        }

        let key = generateKey(label);
        const existingKeys = board.columns.map(c => c.key);
        let counter = 1;
        while (existingKeys.includes(key)) {
            key = `${generateKey(label)}_${counter}`;
            counter++;
        }

        const maxOrder = board.columns.reduce((max, c) => Math.max(max, c.order), -1);

        board.columns.push({
            key,
            label: label.trim(),
            color: color || '#94a3b8',
            order: maxOrder + 1,
        });

        await board.save();

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardUpdated(tenantId, board);
        } catch {}

        syncEntityIndex(getTenantId(req.user!), 'board', (board as any)?._id?.toString?.() || String(req.params.id));
        res.json({ board });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const renameColumn = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (!checkBoardAccess(board, req)) {
            res.status(403).json({ message: 'Access denied' });
            return;
        }

        if (blockIfCompleted(board, res)) return;

        const { key: oldKey } = req.params;
        const { label } = req.body;
        if (!label?.trim()) {
            res.status(400).json({ message: 'Label is required' });
            return;
        }

        const column = board.columns.find(c => c.key === oldKey);
        if (!column) {
            res.status(404).json({ message: 'Column not found' });
            return;
        }

        const newKey = generateKey(label);
        if (newKey !== oldKey && board.columns.some(c => c.key === newKey)) {
            res.status(400).json({ message: 'A column with this name already exists' });
            return;
        }

        const oldKeyForTasks = column.key;
        column.label = label.trim();
        column.key = newKey;

        await board.save();

        if (newKey !== oldKeyForTasks) {
            await Task.updateMany(
                { board: board._id, status: oldKeyForTasks },
                { $set: { status: newKey } }
            );
        }

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardUpdated(tenantId, board);
            if (newKey !== oldKeyForTasks) {
                emitTaskUpdated(tenantId, { boardId: board._id, oldStatus: oldKeyForTasks, newStatus: newKey });
            }
        } catch {}

        syncEntityIndex(getTenantId(req.user!), 'board', (board as any)?._id?.toString?.() || String(req.params.id));
        res.json({ board });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const deleteColumn = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (!checkBoardAccess(board, req)) {
            res.status(403).json({ message: 'Access denied' });
            return;
        }

        if (blockIfCompleted(board, res)) return;

        const { key } = req.params;
        const columnIndex = board.columns.findIndex(c => c.key === key);
        if (columnIndex === -1) {
            res.status(404).json({ message: 'Column not found' });
            return;
        }

        if (board.columns.length <= 1) {
            res.status(400).json({ message: 'Cannot delete the last column' });
            return;
        }

        const taskCount = await Task.countDocuments({ board: board._id, status: key });
        if (taskCount > 0) {
            res.status(400).json({ message: `Cannot delete: ${taskCount} task(s) are still in this column. Move them first.` });
            return;
        }

        board.columns.splice(columnIndex, 1);
        board.columns.forEach((col, idx) => { col.order = idx; });

        await board.save();

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardUpdated(tenantId, board);
        } catch {}

        syncEntityIndex(getTenantId(req.user!), 'board', (board as any)?._id?.toString?.() || String(req.params.id));
        res.json({ board });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const reorderColumns = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (!checkBoardAccess(board, req)) {
            res.status(403).json({ message: 'Access denied' });
            return;
        }

        if (blockIfCompleted(board, res)) return;

        const { columnKeys } = req.body;
        if (!Array.isArray(columnKeys)) {
            res.status(400).json({ message: 'columnKeys must be an array' });
            return;
        }

        const reordered = columnKeys
            .map((key: string, idx: number) => {
                const col = board.columns.find(c => c.key === key);
                if (!col) return null;
                return { key: col.key, label: col.label, color: col.color, order: idx };
            })
            .filter(Boolean);

        board.columns = reordered as any;
        await board.save();

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardUpdated(tenantId, board);
        } catch {}

        syncEntityIndex(getTenantId(req.user!), 'board', (board as any)?._id?.toString?.() || String(req.params.id));
        res.json({ board });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const requestToJoin = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        const userId = req.user!._id.toString();

        if (blockIfCompleted(board, res)) return;

        if (board.members.some((m: any) => m.toString() === req.user!._id.toString())) {
            res.status(400).json({ message: 'You are already a member' });
            return;
        }

        const existingRequest = board.requests.find(
            (r: any) => r.user.toString() === userId && r.status === 'pending'
        );
        if (existingRequest) {
            res.status(400).json({ message: 'Request already pending' });
            return;
        }

        board.requests.push({
            user: req.user!._id,
            status: 'pending',
            requestedAt: new Date(),
        } as any);

        await board.save();

        res.json({ message: 'Request sent' });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const handleRequest = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (board.createdBy.toString() !== req.user!._id.toString() && req.user!.role !== 'admin') {
            res.status(403).json({ message: 'Only the board creator can manage requests' });
            return;
        }

        if (blockIfCompleted(board, res)) return;

        const { requestId } = req.params;
        const { action } = req.body;

        if (!['accepted', 'rejected'].includes(action)) {
            res.status(400).json({ message: 'Action must be "accepted" or "rejected"' });
            return;
        }

        const request = (board.requests as any).id(requestId);
        if (!request) {
            res.status(404).json({ message: 'Request not found' });
            return;
        }

        request.status = action;

        if (action === 'accepted') {
            const requestUserId = request.user.toString();
            const reqTenantErr = await checkJoinTenant(await getBoardTenantId(board), request.user);
            if (reqTenantErr) {
                res.status(400).json({ message: reqTenantErr });
                return;
            }
            if (!board.members.includes(request.user)) {
                board.members.push(request.user);
            }
        }

        await board.save();

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar')
            .populate('requests.user', 'name email avatar');

        syncEntityIndex(getTenantId(req.user!), 'board', (populated as any)?._id?.toString?.() || (board as any)?._id?.toString?.());
        res.json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const removeMember = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (blockIfCompleted(board, res)) return;

        const { memberId } = req.params;
        const userId = req.user!._id.toString();

        if (req.user!.role !== 'admin' && board.createdBy.toString() !== userId) {
            res.status(403).json({ message: 'Only the board creator can remove members' });
            return;
        }

        if (memberId === board.createdBy.toString()) {
            res.status(400).json({ message: 'Cannot remove the board creator' });
            return;
        }

        board.members = board.members.filter((m: any) => m.toString() !== memberId);
        await board.save();

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar');

        syncEntityIndex(getTenantId(req.user!), 'board', (populated as any)?._id?.toString?.() || (board as any)?._id?.toString?.());
        res.json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const addMember = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        const userId = req.user!._id.toString();
        if (req.user!.role !== 'admin' && board.createdBy.toString() !== userId) {
            res.status(403).json({ message: 'Only the board creator can add members' });
            return;
        }

        if (blockIfCompleted(board, res)) return;

        const { userId: memberUserId } = req.body;
        if (!memberUserId) {
            res.status(400).json({ message: 'userId is required' });
            return;
        }

        const addTenantErr = await checkJoinTenant(await getBoardTenantId(board), memberUserId);
        if (addTenantErr) {
            res.status(400).json({ message: addTenantErr });
            return;
        }

        if (board.members.includes(memberUserId)) {
            res.status(400).json({ message: 'User is already a member' });
            return;
        }

        board.members.push(memberUserId);
        await board.save();

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar');

        syncEntityIndex(getTenantId(req.user!), 'board', (populated as any)?._id?.toString?.() || (board as any)?._id?.toString?.());
        res.json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const inviteToBoard = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        const userId = req.user!._id.toString();
        if (req.user!.role !== 'admin' && board.createdBy.toString() !== userId) {
            res.status(403).json({ message: 'Only the board creator can invite members' });
            return;
        }

        if (blockIfCompleted(board, res)) return;

        const { userId: invitedUserId } = req.body;
        if (!invitedUserId) {
            res.status(400).json({ message: 'userId is required' });
            return;
        }

        const inviteTenantErr = await checkJoinTenant(await getBoardTenantId(board), invitedUserId);
        if (inviteTenantErr) {
            res.status(400).json({ message: inviteTenantErr });
            return;
        }

        if (board.members.includes(invitedUserId)) {
            res.status(400).json({ message: 'User is already a member' });
            return;
        }

        const existingInvitation = (board.invitations as any).find(
            (inv: any) => inv.user.toString() === invitedUserId && inv.status === 'pending'
        );
        if (existingInvitation) {
            res.status(400).json({ message: 'Invitation already pending' });
            return;
        }

        board.invitations.push({
            user: invitedUserId,
            invitedBy: req.user!._id,
            status: 'pending',
            invitedAt: new Date(),
        } as any);

        await board.save();

        await createNotification({
            user: invitedUserId,
            type: NotificationType.BOARD_INVITED,
            title: 'Board Invitation',
            message: `${req.user!.name} invited you to the board "${board.title}"`,
            link: '/boards',
        });

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar')
            .populate('invitations.user', 'name email avatar')
            .populate('invitations.invitedBy', 'name email avatar');

        syncEntityIndex(getTenantId(req.user!), 'board', (populated as any)?._id?.toString?.() || (board as any)?._id?.toString?.());
        res.json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const handleInvitation = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (blockIfCompleted(board, res)) return;

        const { invitationId } = req.params;
        const { action } = req.body;

        if (!['accepted', 'declined'].includes(action)) {
            res.status(400).json({ message: 'Action must be "accepted" or "declined"' });
            return;
        }

        const invitation = (board.invitations as any).id(invitationId);
        if (!invitation) {
            res.status(404).json({ message: 'Invitation not found' });
            return;
        }

        const userId = req.user!._id.toString();
        if (invitation.user.toString() !== userId) {
            res.status(403).json({ message: 'You can only respond to your own invitations' });
            return;
        }

        if (invitation.status !== 'pending') {
            res.status(400).json({ message: 'Invitation already responded to' });
            return;
        }

        invitation.status = action;

        if (action === 'accepted') {
            const invitedUserId = invitation.user.toString();
            const invTenantErr = await checkJoinTenant(await getBoardTenantId(board), invitation.user);
            if (invTenantErr) {
                res.status(400).json({ message: invTenantErr });
                return;
            }
            if (!board.members.some((m: any) => m.toString() === invitedUserId)) {
                board.members.push(invitation.user);
            }
        }

        await board.save();

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar')
            .populate('invitations.user', 'name email avatar')
            .populate('invitations.invitedBy', 'name email avatar');

        syncEntityIndex(getTenantId(req.user!), 'board', (populated as any)?._id?.toString?.() || (board as any)?._id?.toString?.());
        res.json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const removeInvitation = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (blockIfCompleted(board, res)) return;

        if (!canManageBoard(board, req)) {
            res.status(403).json({ message: 'Only board creators/admins can remove invitations' });
            return;
        }

        const { invitationId } = req.params;
        const invitation = (board.invitations as any).id(invitationId);
        if (!invitation) {
            res.status(404).json({ message: 'Invitation not found' });
            return;
        }

        if (invitation.status !== 'pending') {
            res.status(400).json({ message: 'Only pending invitations can be removed' });
            return;
        }

        (board.invitations as any).pull({ _id: invitationId });
        await board.save();

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar')
            .populate('invitations.user', 'name email avatar')
            .populate('invitations.invitedBy', 'name email avatar');

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardUpdated(tenantId, populated);
        } catch {}

        res.json({ board: populated, message: 'Invitation removed' });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const completeBoard = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (!canManageBoard(board, req)) {
            res.status(403).json({ message: 'Only the board creator can complete it' });
            return;
        }

        if (isBoardCompleted(board)) {
            res.status(400).json({ message: 'Board is already completed' });
            return;
        }

        board.status = 'completed';
        board.completedAt = new Date();
        board.completedBy = req.user!._id as any;
        await board.save();

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar')
            .populate('completedBy', 'name email avatar');

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardUpdated(tenantId, populated);
        } catch {}

        syncEntityIndex(getTenantId(req.user!), 'board', (populated as any)?._id?.toString?.() || (board as any)?._id?.toString?.());
        res.json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const reopenBoard = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const board = await Board.findById(req.params.id);
        if (!board) {
            res.status(404).json({ message: 'Board not found' });
            return;
        }
        if (await blockCrossTenant(board, req, res)) return;

        if (!canManageBoard(board, req)) {
            res.status(403).json({ message: 'Only the board creator can reopen it' });
            return;
        }

        if (!isBoardCompleted(board)) {
            res.status(400).json({ message: 'Board is not completed' });
            return;
        }

        board.status = 'active';
        board.completedAt = undefined;
        board.completedBy = undefined;
        await board.save();

        const populated = await Board.findById(board._id)
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar');

        try {
            const tenantId = getTenantId(req.user!);
            emitBoardUpdated(tenantId, populated);
        } catch {}

        syncEntityIndex(getTenantId(req.user!), 'board', (populated as any)?._id?.toString?.() || (board as any)?._id?.toString?.());
        res.json({ board: populated });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const getPendingInvitations = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = req.user!._id.toString();
        const boards = await Board.find({
            'invitations.user': userId,
            'invitations.status': 'pending',
        })
            .populate('createdBy', 'name email avatar')
            .populate('members', 'name email avatar')
            .populate('invitations.user', 'name email avatar')
            .populate('invitations.invitedBy', 'name email avatar');

        res.json({ boards });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};
