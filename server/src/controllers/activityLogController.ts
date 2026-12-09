import { Response } from 'express';
import ActivityLog, { EntityType } from '../models/ActivityLog';
import { AuthRequest } from '../middlewares/auth';
import { getTenantUserIds } from '../utils/tenant';

export const getCrmActivityLogs = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { entityType, action } = req.query;
        const parseNonNegativeInteger = (value: unknown, fallback: number): number => {
            if (typeof value !== 'string' || !/^\d+$/.test(value)) return fallback;
            const parsed = Number(value);
            return Number.isSafeInteger(parsed) ? parsed : fallback;
        };
        const limit = Math.min(Math.max(parseNonNegativeInteger(req.query.limit, 20), 1), 100);
        const offset = parseNonNegativeInteger(req.query.offset, 0);
        const tenantUserIds = await getTenantUserIds(req.user);

        const filter: any = {};
        const supportedEntityTypes = [EntityType.DATABASE, EntityType.LEAD, EntityType.PARTNER];
        filter.entityType = { $in: supportedEntityTypes };
        filter.user = { $in: tenantUserIds };

        if (typeof entityType === 'string' && supportedEntityTypes.includes(entityType as EntityType)) {
            filter.entityType = entityType;
        }
        if (typeof action === 'string' && action.trim()) {
            const escapedAction = action.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.action = { $regex: escapedAction, $options: 'i' };
        }

        const total = await ActivityLog.countDocuments(filter);

        const logs = await ActivityLog.find(filter)
            .populate('user', 'name email avatar')
            .sort({ createdAt: -1, _id: -1 })
            .skip(offset)
            .limit(limit);

        res.json({ success: true, logs, total });
    } catch (error: any) {
        res.status(500).json({ success: false, message: error.message });
    }
};
