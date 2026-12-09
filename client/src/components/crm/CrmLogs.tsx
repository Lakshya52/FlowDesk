import { useEffect, useState } from 'react';
import {
    ScrollText, Search, Filter, Loader2, Clock, Target, PhoneCall, Handshake,
    RefreshCw, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, ExternalLink,
} from 'lucide-react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import Avatar from '../common/Avatar';
import api from '../../lib/api';
import { useCrmSocket } from '../../hooks/useCrmSocket';

const PAGE_SIZE = 20;

interface ActivityLog {
    _id: string;
    action: string;
    user: { _id: string; name: string; email: string; avatar?: string };
    entityType: 'database' | 'lead' | 'partner';
    entityId: string;
    metadata?: Record<string, unknown>;
    createdAt: string;
}

const ENTITY_ICONS: Record<string, React.ReactNode> = {
    database: <Target size={14} />,
    lead: <PhoneCall size={14} />,
    partner: <Handshake size={14} />,
};

const ENTITY_COLORS: Record<string, { border: string; bg: string; text: string }> = {
    database: { border: 'var(--color-primary)', bg: 'var(--color-primary-light)', text: 'var(--color-primary)' },
    lead: { border: '#22c55e', bg: '#dcfce7', text: '#16a34a' },
    partner: { border: 'var(--color-warning)', bg: 'var(--color-warning-light)', text: 'var(--color-warning)' },
};

const entityColors = (t: string) => ENTITY_COLORS[t] || ENTITY_COLORS.lead;

const entityLabel = (entityType: ActivityLog['entityType']) =>
    entityType === 'database' ? 'database' : entityType;

const getActionSummary = (log: ActivityLog) => {
    const name = typeof log.metadata?.name === 'string' ? log.metadata.name.trim() : '';
    const subject = name
        ? `${entityLabel(log.entityType)} “${name}”`
        : `this ${entityLabel(log.entityType)}`;
    const entityTitle = entityLabel(log.entityType);
    const action = log.action;

    if (action === `${entityTitle.charAt(0).toUpperCase()}${entityTitle.slice(1)} created`) {
        return { verb: 'created', subject };
    }
    if (action === `${entityTitle.charAt(0).toUpperCase()}${entityTitle.slice(1)} updated`) {
        return { verb: 'updated', subject };
    }
    if (action === `${entityTitle.charAt(0).toUpperCase()}${entityTitle.slice(1)} deleted`) {
        return { verb: 'deleted', subject };
    }
    if (action.startsWith('Lead status changed:')) {
        return { verb: 'changed the status of', subject };
    }
    if (action === 'Note added to lead') return { verb: 'added a note to', subject };
    if (action === 'Note edited on lead') return { verb: 'edited a note on', subject };
    if (action === 'Note deleted from lead') return { verb: 'deleted a note from', subject };
    if (action.startsWith('Meeting scheduled')) return { verb: 'scheduled a meeting for', subject };
    if (action === 'Follow-up scheduled') return { verb: 'scheduled a follow-up for', subject };
    if (/^Call #\d+ recorded/.test(action)) return { verb: 'logged a call for', subject };
    if (action.startsWith('Meeting ')) return { verb: 'updated a meeting for', subject };

    const importMatch = action.match(/^(\d+) (leads|partners) (?:added|imported via Excel)$/);
    if (importMatch) {
        return { verb: `imported ${importMatch[1]} ${importMatch[2]}`, subject: '' };
    }

    return { verb: action, subject: name ? `${entityTitle} “${name}”` : '' };
};

const getVisibleDetails = (log: ActivityLog) => {
    const metadata = log.metadata;
    if (!metadata) return [];

    const details: { label: string; value: string }[] = [];
    if (typeof metadata.oldStatus === 'string' && typeof metadata.newStatus === 'string') {
        details.push({
            label: 'Status',
            value: `${metadata.oldStatus.replace(/_/g, ' ')} → ${metadata.newStatus.replace(/_/g, ' ')}`,
        });
    }
    if (Array.isArray(metadata.fields)) {
        const fields = metadata.fields.filter((field): field is string => typeof field === 'string');
        if (fields.length) details.push({ label: 'Changed', value: fields.join(', ') });
    }
    if (typeof metadata.notePreview === 'string') {
        details.push({ label: 'Note', value: `“${metadata.notePreview}”` });
    }
    if (typeof metadata.callCount === 'number') {
        details.push({ label: 'Call', value: `#${metadata.callCount} recorded` });
    }
    if (typeof metadata.count === 'number') {
        details.push({
            label: 'Imported',
            value: `${metadata.count} ${log.entityType === 'partner' ? 'partners' : 'leads'}`,
        });
    }
    if (typeof metadata.errors === 'number' && metadata.errors > 0) {
        details.push({ label: 'Import errors', value: String(metadata.errors) });
    }
    if (typeof metadata.deletedLeads === 'number' && metadata.deletedLeads > 0) {
        details.push({ label: 'Leads deleted with database', value: String(metadata.deletedLeads) });
    }
    if (typeof metadata.keptLeads === 'number' && metadata.keptLeads > 0) {
        details.push({ label: 'Leads kept', value: String(metadata.keptLeads) });
    }
    if (typeof metadata.scheduledAt === 'string') {
        const scheduledAt = new Date(metadata.scheduledAt);
        if (!Number.isNaN(scheduledAt.getTime())) {
            details.push({
                label: 'Scheduled',
                value: scheduledAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
            });
        }
    }
    if (typeof metadata.meetingMode === 'string' && metadata.meetingMode) {
        details.push({ label: 'Meeting mode', value: metadata.meetingMode });
    }
    return details;
};

const recordPath = (log: ActivityLog): string => {
    if (log.metadata?.count === 0) {
        return log.entityType === 'lead'
            ? '/crm/dial'
            : log.entityType === 'partner'
                ? '/crm/partners'
                : '/crm/databases';
    }
    const id = encodeURIComponent(log.entityId);
    if (log.entityType === 'lead') return `/crm/dial?leadId=${id}`;
    if (log.entityType === 'partner') return `/crm/partners?partnerId=${id}`;
    return `/crm/databases?databaseId=${id}`;
};

const formatDateShort = (d?: string) => {
    if (!d) return '';
    const date = new Date(d);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / 3600000);
    if (hours < 1) return 'Just now';
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const CrmLogs = () => {
    useCrmSocket();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const [filterEntity, setFilterEntity] = useState('');
    const [searchAction, setSearchAction] = useState('');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [manualRefreshing, setManualRefreshing] = useState(false);
    const [page, setPage] = useState(1);

    const { data, isLoading, isFetching } = useQuery({
        queryKey: ["activity-logs", filterEntity, searchAction, page],
        queryFn: async () => {
            const params: Record<string, string | number> = {
                limit: PAGE_SIZE,
                offset: (page - 1) * PAGE_SIZE,
            };
            if (filterEntity) params.entityType = filterEntity;
            if (searchAction) params.action = searchAction;
            const { data } = await api.get('/activity-logs', { params });
            return { logs: (data.success ? data.logs || [] : []) as ActivityLog[], total: data.total || 0 };
        },
        placeholderData: keepPreviousData,
    });

    const logs = data?.logs || [];
    const total = data?.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const firstItem = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
    const lastItem = Math.min(page * PAGE_SIZE, total);
    const refreshing = (isFetching && !isLoading) || manualRefreshing;

    useEffect(() => {
        if (page > totalPages) setPage(totalPages);
    }, [page, totalPages]);

    const handleRefresh = async () => {
        if (manualRefreshing) return;
        setManualRefreshing(true);
        try {
            // refetchQueries doesn't throw on query errors, so inspect the
            // cache state afterwards for a reliable toast.
            await queryClient.refetchQueries({ queryKey: ["activity-logs"] });
            const failed = queryClient.getQueryCache().findAll({
                predicate: (q) => q.queryKey[0] === "activity-logs" && q.state.status === "error",
            }).length > 0;
            if (failed) toast.error('Refresh failed — showing cached logs');
            else toast.success('Activity logs refreshed');
        } catch {
            toast.error('Failed to refresh activity logs');
        } finally {
            setManualRefreshing(false);
        }
    };

    const renderMetadataDetails = (log: ActivityLog) => {
        const m = log.metadata;
        if (!m) return null;
        const rows: { label: string; value: string }[] = [];

        if (typeof m.name === 'string') rows.push({ label: 'Name', value: m.name });
        if (typeof m.phone === 'string') rows.push({ label: 'Phone', value: m.phone });
        if (typeof m.company === 'string') rows.push({ label: 'Company', value: m.company });
        if (typeof m.oldStatus === 'string' && typeof m.newStatus === 'string') {
            rows.push({ label: 'Status Change', value: `${m.oldStatus.replace(/_/g, ' ')} → ${m.newStatus.replace(/_/g, ' ')}` });
        }
        if (typeof m.notePreview === 'string') rows.push({ label: 'Note Preview', value: m.notePreview });
        if (m.callCount) rows.push({ label: 'Call Count', value: String(m.callCount) });
        if (m.fields) rows.push({ label: 'Changed Fields', value: Array.isArray(m.fields) ? m.fields.map(String).join(', ') : String(m.fields) });
        if (m.count) rows.push({ label: log.action.includes('partners imported') ? 'Partners Imported' : 'Leads Imported', value: String(m.count) });
        if (m.errors !== undefined) rows.push({ label: 'Errors', value: String(m.errors) });

        if (rows.length === 0) return null;

        return (
            <div style={{ marginTop: 10, padding: '12px 14px', background: 'var(--color-surface)', borderRadius: 10, fontSize: '0.75rem', border: '1px solid var(--color-border)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px' }}>
                    {rows.map((r, i) => (
                        <div key={i} style={{ display: 'contents' }}>
                            <span style={{ color: 'var(--color-text-tertiary)', fontWeight: 500, whiteSpace: 'nowrap' }}>{r.label}</span>
                            <span style={{ color: 'var(--color-text)', wordBreak: 'break-word' }}>{r.value}</span>
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div style={{ maxWidth: 1100, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--color-primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ScrollText size={20} style={{ color: 'var(--color-primary)' }} />
                </div>
                <div style={{ flex: 1 }}>
                    <h1 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>CRM Activity Logs</h1>
                    <p style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', margin: '2px 0 0' }}>
                        See who changed what across leads, partners, and databases.
                    </p>
                </div>
                <button
                    onClick={handleRefresh}
                    disabled={refreshing}
                    className="h-9 rounded-xl border border-(--color-border) cursor-pointer flex gap-2 items-center justify-center text-(--color-text-secondary) px-3 text-sm"
                    title="Refresh"
                >
                    <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} /> Refresh
                </button>
            </div>

            <div style={{ display: 'flex', gap: 10, marginBottom: 20, alignItems: 'stretch' }}>
                <div style={{ flex: 1, display: 'flex', borderRadius: 10, border: '1px solid var(--color-border)', overflow: 'hidden',  }}>
                    <div style={{ padding: '0 12px', display: 'flex', alignItems: 'center', color: 'var(--color-text-tertiary)', background: 'var(--color-surface)', borderRight: '1px solid var(--color-border)' }}>
                        <Search size={15} />
                    </div>
                    <input
                        type="text"
                        placeholder="Search actions..."
                        style={{ flex: 1, border: 'none', outline: 'none', padding: '12px', fontSize: '0.82rem', color: 'var(--color-text)', background: 'transparent', minWidth: 0 }}
                        value={searchAction}
                        onChange={e => { setSearchAction(e.target.value); setPage(1); }}
                        onKeyDown={e => { if (e.key === 'Enter') queryClient.invalidateQueries({ queryKey: ["activity-logs"] }); }}
                    />
                    {searchAction && (
                        <button
                            onClick={() => { setSearchAction(''); setPage(1); }}
                            style={{ border: 'none', background: 'none', padding: '10px', cursor: 'pointer', color: 'var(--color-text-tertiary)', fontSize: '0.8rem' }}
                        >
                            Clear
                        </button>
                    )}
                </div>
                <div style={{ display: 'flex', borderRadius: 10, border: '1px solid var(--color-border)', overflow: 'hidden', }}>
                    <div style={{ padding: '0 10px', display: 'flex', alignItems: 'center', color: 'var(--color-text-tertiary)', background: 'var(--color-surface)', borderRight: '1px solid var(--color-border)' }}>
                        <Filter size={14} />
                    </div>
                    <select
                        style={{ border: 'none', outline: 'none', padding: '0 10px', fontSize: '0.8rem', color: 'var(--color-text)', background: 'transparent', cursor: 'pointer', minWidth: 120 }}
                        value={filterEntity}
                        onChange={e => { setFilterEntity(e.target.value); setPage(1); }}
                    >
                        <option value="">All Types</option>
                        <option value="database">Databases</option>
                        <option value="lead">Leads</option>
                        <option value="partner">Partners</option>
                    </select>
                </div>
            </div>

            {isLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
                    <Loader2 size={32} className="animate-spin" style={{ color: 'var(--color-text-tertiary)' }} />
                </div>
            ) : logs.length === 0 ? (
                <div className="card" style={{ padding: 60, textAlign: 'center' }}>
                    <ScrollText size={48} style={{ color: 'var(--color-text-tertiary)', margin: '0 auto 16px', opacity: 0.3 }} />
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--color-text)', marginBottom: 8 }}>No Activity Logs</h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
                        Database, lead and partner activity will appear here as actions are performed.
                    </p>
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {logs.map((log) => {
                        const isExpanded = expandedId === log._id;
                        const hasMeta = log.metadata && Object.keys(log.metadata).length > 0;
                        const summary = getActionSummary(log);
                        const visibleDetails = getVisibleDetails(log);
                        const actorName = log.user?.name || 'Unknown user';
                        const exactTime = log.createdAt
                            ? new Date(log.createdAt).toLocaleString()
                            : undefined;
                        return (
                            <div
                                key={log._id}
                                className="card"
                                style={{
                                    padding: '16px 18px',
                                    borderLeft: `3px solid ${entityColors(log.entityType).border}`,
                                    borderRadius: 12,
                                    transition: 'box-shadow 0.15s, border-color 0.15s',
                                }}>
                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                                    <button
                                        type="button"
                                        onClick={() => navigate(recordPath(log))}
                                        aria-label={`Open ${log.entityType} record: ${typeof log.metadata?.name === 'string' ? log.metadata.name : 'record'}`}
                                        className="flex min-w-0 flex-1 items-start gap-3.5 border-0 bg-transparent p-0 text-left cursor-pointer"
                                        style={{ color: 'inherit' }}
                                    >
                                        <div style={{ marginTop: 2, flexShrink: 0 }}>
                                            <Avatar src={log.user?.avatar} name={actorName} size={40} />
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--color-text)' }}>
                                                    {actorName}
                                                </span>
                                                <time
                                                    dateTime={log.createdAt}
                                                    title={exactTime}
                                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: 'var(--color-text-tertiary)' }}
                                                >
                                                    <Clock size={12} /> {formatDateShort(log.createdAt)}
                                                </time>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', color: 'var(--color-text)' }}>
                                                <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                                                    {summary.verb}
                                                </span>
                                                {summary.subject && (
                                                    <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--color-text-secondary)' }}>
                                                        {summary.subject}
                                                    </span>
                                                )}
                                                <span style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: 5,
                                                    fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: 999,
                                                    background: entityColors(log.entityType).bg,
                                                    color: entityColors(log.entityType).text,
                                                    textTransform: 'capitalize',
                                                }}>
                                                    {ENTITY_ICONS[log.entityType]}
                                                    {log.entityType}
                                                </span>
                                            </div>
                                            {typeof log.metadata?.company === 'string' && (
                                                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-tertiary)' }}>
                                                    Company: {log.metadata.company}
                                                    {typeof log.metadata.phone === 'string' ? ` · ${log.metadata.phone}` : ''}
                                                </span>
                                            )}
                                            {visibleDetails.length > 0 && (
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                                                    {visibleDetails.map((detail) => (
                                                        <span
                                                            key={detail.label}
                                                            style={{
                                                                display: 'inline-flex',
                                                                alignItems: 'baseline',
                                                                gap: 5,
                                                                maxWidth: '100%',
                                                                padding: '5px 8px',
                                                                borderRadius: 7,
                                                                background: 'var(--color-surface-hover)',
                                                                color: 'var(--color-text-secondary)',
                                                                fontSize: '0.75rem',
                                                                lineHeight: 1.45,
                                                                wordBreak: 'break-word',
                                                            }}
                                                        >
                                                            <strong style={{ color: 'var(--color-text)', flexShrink: 0 }}>
                                                                {detail.label}:
                                                            </strong>
                                                            {detail.value}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--color-text-tertiary)', fontSize: '0.75rem', flexShrink: 0, marginTop: 2 }}>
                                            Open <ExternalLink size={13} />
                                        </span>
                                    </button>
                                    {hasMeta && (
                                        <button
                                            type="button"
                                            aria-label={isExpanded ? "Hide additional details" : "Show additional details"}
                                            aria-expanded={isExpanded}
                                            onClick={() => setExpandedId(isExpanded ? null : log._id)}
                                            className="mt-1 border-0 bg-transparent px-2 py-1 text-(--color-text-tertiary) cursor-pointer flex items-center gap-1 text-xs"
                                        >
                                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                            <span>{isExpanded ? 'Less' : 'Details'}</span>
                                        </button>
                                    )}
                                </div>
                                {isExpanded && renderMetadataDetails(log)}
                            </div>
                        );
                    })}
                </div>
            )}

            {!isLoading && total > 0 && (
                <div className="mt-4 flex items-center justify-between gap-3 text-sm text-(--color-text-secondary)">
                    <span>
                        Showing {firstItem}–{lastItem} of {total}
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setPage(current => Math.max(1, current - 1))}
                            disabled={page <= 1 || isFetching}
                            aria-label="Previous page"
                            className="h-9 rounded-lg border border-(--color-border) bg-(--color-surface) px-3 flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <ChevronLeft size={16} /> Previous
                        </button>
                        <span className="min-w-20 text-center">Page {page} of {totalPages}</span>
                        <button
                            type="button"
                            onClick={() => setPage(current => Math.min(totalPages, current + 1))}
                            disabled={page >= totalPages || isFetching}
                            aria-label="Next page"
                            className="h-9 rounded-lg border border-(--color-border) bg-(--color-surface) px-3 flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Next <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CrmLogs;
