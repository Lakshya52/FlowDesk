import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Plus, X, Users, Target, Calendar, Loader2, Trash2, Pencil, Phone, Building, Search, Upload, Download, AlertCircle, CheckCircle, ChevronRight, Layers } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import { apiUrl, mediaUrl } from '../../lib/urls';
import Modal from '../common/Modal';
import { useAuthStore } from '../../store/authStore';
import { useCrmSocket } from '../../hooks/useCrmSocket';
import toast from 'react-hot-toast';

interface Database {
    _id: string;
    avatar?: string;
    name: string;
    purpose: string;
    description?: string;
    people: { _id: string; name: string; email: string; avatar?: string }[];
    createdBy: { _id: string; name: string; email: string; avatar?: string };
    createdAt: string;
    leadCount?: number;
}

interface TeamUser {
    _id: string;
    name: string;
    email: string;
    avatar?: string;
    role?: string;
}

interface Lead {
    _id: string;
    name: string;
    phone?: string;
    companyName?: string;
    priority: string;
    status: string;
    designation?: string;
    email?: string;
    city?: string;
    state?: string;
}

const AVATAR_COLORS = ['#8b5cf6', '#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6'];

const STATUS_BADGE: Record<string, string> = {
    new: "todo",
    attempted: "warning",
    connected: "in_progress",
    interested: "in_progress",
    callback_scheduled: "in_progress",
    meeting_scheduled: "in_progress",
    not_interested: "not_started",
    not_reachable: "not_started",
    do_not_call: "not_started",
    closed_won: "done",
    closed_lost: "not_started",
};

const PRIORITY_COLORS: Record<string, string> = {
    "very high": "var(--color-danger)",
    high: "var(--color-warning)",
    medium: "var(--color-primary)",
    low: "var(--color-text-tertiary)",
};

const Databases = () => {
    const { user: currentUser } = useAuthStore();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const location = useLocation();
    useCrmSocket();

    const [showCreateModal, setShowCreateModal] = useState(false);
    const [form, setForm] = useState({ name: '', purpose: '', description: '' });
    const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
    const [editingDatabase, setEditingDatabase] = useState<Database | null>(null);
    const [selectedDatabaseId, setSelectedDatabaseId] = useState<string | null>(null);
    const [leadSearch, setLeadSearch] = useState('');
    const [databaseSearch, setDatabaseSearch] = useState('');
    const [sortBy, setSortBy] = useState<'recent' | 'leads' | 'name'>('recent');
    const [showImportModal, setShowImportModal] = useState(false);
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState<{ imported: number; errors: any[] } | null>(null);
    const [deletingDatabase, setDeletingDatabase] = useState<Database | null>(null);
    const [deleteLeads, setDeleteLeads] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const databaseId = new URLSearchParams(location.search).get('databaseId');
        if (!databaseId) return;
        setSelectedDatabaseId(databaseId);
        navigate('/crm/databases', { replace: true });
    }, [location.search, navigate]);

    useLayoutEffect(() => {
        if (selectedDatabaseId) {
            document.documentElement.scrollTop = 0;
            document.body.scrollTop = 0;
        }
    }, [selectedDatabaseId]);

    const { data: databases = [], isLoading } = useQuery({
        queryKey: ["databases"],
        queryFn: async () => {
            const res = await api.get('/databases');
            return (res.data.success ? res.data.databases : []) as Database[];
        },
    });

    const { data: users = [] } = useQuery({
        queryKey: ["users"],
        queryFn: async () => {
            const res = await api.get('/users');
            return (res.data.success ? res.data.users : []) as TeamUser[];
        },
    });

    const selectedDatabase = databases.find(c => c._id === selectedDatabaseId) || null;

    useEffect(() => {
        if (selectedDatabaseId && !isLoading && !selectedDatabase) {
            setSelectedDatabaseId(null);
        }
    }, [databases, isLoading, selectedDatabase, selectedDatabaseId]);

    const totalLeadsInDatabases = databases.reduce(
        (sum, database) => sum + (database.leadCount ?? 0),
        0,
    );

    const uniqueMemberCount = new Set(
        databases.flatMap(database =>
            (database.people || []).map(person => person._id),
        ),
    ).size;

    const filteredDatabases = useMemo(() => {
        const query = databaseSearch.trim().toLowerCase();
        const searchable = databases.filter(database => {
            if (!query) return true;
            return [
                database.name,
                database.purpose,
                database.description,
                database.createdBy?.name,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(query);
        });

        return [...searchable].sort((a, b) => {
            if (sortBy === 'leads') {
                return (b.leadCount ?? 0) - (a.leadCount ?? 0);
            }
            if (sortBy === 'name') {
                return a.name.localeCompare(b.name);
            }
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
    }, [databases, databaseSearch, sortBy]);

    const { data: leads = [], isLoading: leadsLoading } = useQuery({
        queryKey: ["database-leads", selectedDatabaseId, leadSearch],
        queryFn: async () => {
            if (!selectedDatabaseId) return [];
            const params: any = { databaseId: selectedDatabaseId, };
            if (leadSearch) params.search = leadSearch;
            const { data } = await api.get("/leads", { params });
            return (data.success ? data.leads : []) as Lead[];
        },
        enabled: !!selectedDatabaseId,
    });

    const createMutation = useMutation({
        mutationFn: (data: { name: string; purpose: string; description: string; people: string[] }) =>
            api.post('/databases', data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["databases"] });
        },
    });

    const deleteMutation = useMutation({
        mutationFn: ({ id, withLeads }: { id: string; withLeads: boolean }) =>
            api.delete(`/databases/${id}`, { params: { deleteLeads: withLeads } }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["databases"] });
            queryClient.invalidateQueries({ queryKey: ["database-leads"] });
        },
    });

    const updateMutation = useMutation({
        mutationFn: ({ id, data }: { id: string; data: { name: string; purpose: string; description: string; people: string[] } }) =>
            api.put(`/databases/${id}`, data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["databases"] });
        },
    });

    const resetForm = () => {
        setForm({ name: '', purpose: '', description: '' });
        setSelectedMembers([]);
        setEditingDatabase(null);
    };

    const handleCreate = async () => {
        if (!form.name.trim() || !form.purpose.trim()) return;

        const membersWithCreator = currentUser?._id
            ? [...new Set([currentUser._id, ...selectedMembers])]
            : selectedMembers;

        if (editingDatabase) {
            updateMutation.mutate(
                { id: editingDatabase._id, data: { name: form.name.trim(), purpose: form.purpose.trim(), description: form.description.trim(), people: membersWithCreator } },
                {
                    onSuccess: () => {
                        resetForm();
                        setShowCreateModal(false);
                    },
                    onError: (err: any) => {
                        toast.error(err.response?.data?.message || 'Failed to update database');
                    },
                }
            );
        } else {
            createMutation.mutate(
                { name: form.name.trim(), purpose: form.purpose.trim(), description: form.description.trim(), people: selectedMembers },
                {
                    onSuccess: () => {
                        resetForm();
                        setShowCreateModal(false);
                    },
                    onError: (err: any) => {
                        toast.error(err.response?.data?.message || 'Failed to create database');
                    },
                }
            );
        }
    };

    const toggleMember = (userId: string) => {
        setSelectedMembers(prev =>
            prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
        );
    };

    const handleDelete = (database: Database) => {
        setDeletingDatabase(database);
        setDeleteLeads(false);
    };

    const confirmDelete = () => {
        if (!deletingDatabase) return;
        const id = deletingDatabase._id;
        if (selectedDatabaseId === id) setSelectedDatabaseId(null);
        deleteMutation.mutate(
            { id, withLeads: deleteLeads },
            {
                onSuccess: (res: any) => {
                    setDeletingDatabase(null);
                    toast.success(res?.data?.message || 'Database deleted successfully');
                },
                onError: (err: any) => {
                    toast.error(err.response?.data?.message || 'Failed to delete database');
                },
            }
        );
    };

    const handleDatabaseEdit = (database: Database) => {
        setForm({ name: database.name, purpose: database.purpose, description: database.description || '' });
        setSelectedMembers(database.people.map(p => p._id));
        setEditingDatabase(database);
        setShowCreateModal(true);
    };

    const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !selectedDatabaseId) return;
        setImporting(true);
        setImportResult(null);
        try {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("databaseId", selectedDatabaseId);
            const { data } = await api.post("/leads/import/excel", formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });
            setImportResult({
                imported: data.imported,
                errors: data.errors || [],
            });
            if (data.success) {
                queryClient.invalidateQueries({ queryKey: ["database-leads", selectedDatabaseId] });
                queryClient.invalidateQueries({ queryKey: ["databases"] });
            }
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Import failed");
        } finally {
            setImporting(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const getInitials = (name: string) =>
        name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);

    const formatDate = (dateStr: string) => {
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    };

    const leadsPanel = selectedDatabase && (
        <div className={`flex flex-col overflow-hidden  border-l border-r border-b border-(--color-border) rounded-xl
            ${selectedDatabaseId ? 'w-full lg:w-100 lg:min-w-100' : 'w-0 lg:w-0'}`}
            style={{ transition: 'width 0.2s, min-width 0.2s' }}>
            <div className="px-[16px_20px] py-4  border-b border-t border-(--color-border) flex items-center justify-between rounded-xl bg-(--color-surface) shrink-0">
                <div>
                    <h3 className="text-base font-bold m-0">
                        {selectedDatabase.name}
                    </h3>
                    <p className="text-[0.75rem] text-(--color-text-secondary) mt-0.5 m-0">
                        {leads.length} lead{leads.length !== 1 ? 's' : ''}
                    </p>
                </div>
                <div className="flex items-center gap-1.5">
                    {(currentUser?.role === 'admin' || currentUser?.role === 'manager') && (
                        <button
                            onClick={() => setShowImportModal(true)}
                            title="Import leads"
                            className="bg-(--color-primary-light) border-none cursor-pointer text-(--color-primary) w-8 h-8 rounded-lg flex items-center justify-center shrink-0 hover:opacity-80"
                        >
                            <Download size={16} />
                        </button>
                    )}
                    <button
                        onClick={() => { setSelectedDatabaseId(null); setLeadSearch(''); }}
                        className="bg-(--color-surface-hover) border-none cursor-pointer text-(--color-text-tertiary) w-8 h-8 rounded-lg flex items-center justify-center shrink-0 hover:opacity-80"
                    >
                        <X size={16} />
                    </button>
                </div>
            </div>

            <div className="px-4 py-3 border-b border-(--color-border) shrink-0">
                <div className="flex items-center gap-1.5 border border-(--color-border) rounded-lg px-2.5">
                    <Search size={14} className="text-(--color-text-tertiary) shrink-0" />
                    <input
                        placeholder="Search leads..."
                        className="flex-1 border-none py-1.75 text-[0.8rem] outline-none shadow-none bg-transparent"
                        value={leadSearch}
                        onChange={e => setLeadSearch(e.target.value)}
                    />
                    {leadSearch && (
                        <button
                            onClick={() => setLeadSearch('')}
                            className="bg-transparent border-none cursor-pointer text-(--color-text-tertiary) p-0.5 leading-none"
                        >
                            <X size={12} />
                        </button>
                    )}
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                {leadsLoading ? (
                    <div className="flex justify-center p-10">
                        <Loader2 size={24} className="animate-spin text-(--color-primary)" />
                    </div>
                ) : leads.length === 0 ? (
                    <div className="p-10 text-center">
                        <Phone size={32} className="text-(--color-text-tertiary) opacity-30 mx-auto mb-3 block" />
                        <p className="text-[0.85rem] text-(--color-text-secondary)">
                            {leadSearch ? 'No leads match your search' : 'No leads in this database'}
                        </p>
                    </div>
                ) : (
                    <div className="flex flex-col gap-1.5">
                        {leads.map((lead) => (
                            <div
                                key={lead._id}
                                className="card p-[10px_14px] cursor-pointer border border-(--color-border) hover:shadow-sm"
                                onClick={() => navigate(`/crm/dial?leadId=${lead._id}`)}
                            >
                                <div className="flex items-start justify-between mb-1">
                                    <span className="text-[0.85rem] font-semibold text-(--color-text)">
                                        {lead.name}
                                    </span>
                                    <span className={` text-[0.6rem] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ml-2 ${lead.priority === 'very high' ? 'bg-(--color-danger-light) text-(--color-danger)' : lead.priority === 'high' ? 'bg-(--color-warning-light) text-(--color-warning)' : lead.priority === 'medium' ? 'bg-(--color-primary-light) text-(--color-primary)' : 'bg-(--color-text-tertiary-light) text-(--color-text-tertiary)'}`}
                                        style={{
                                            // background: PRIORITY_COLORS[lead.priority] + '20',
                                            color: PRIORITY_COLORS[lead.priority],
                                        }}>
                                        {lead.priority}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2.5 text-[0.72rem] text-(--color-text-secondary) flex-wrap">
                                    {lead.phone && (
                                        <span className="flex items-center gap-1">
                                            <Phone size={11} /> {lead.phone}
                                        </span>
                                    )}
                                    {lead.companyName && (
                                        <span className="flex items-center gap-1">
                                            <Building size={11} /> {lead.companyName}
                                        </span>
                                    )}
                                </div>
                                <div className="mt-1">
                                    <span className={`badge badge-${STATUS_BADGE[lead.status] || "todo"} text-[0.6rem]`}>
                                        {lead.status.replace(/_/g, ' ')}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );

    const databasesContent = (
        <>
            <div className="shrink-0 pt-4 sm:pt-6">
                <div className="flex flex-col sm:flex-row items-start sm:items-end sm:justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight">
                            Databases
                        </h1>
                        <p className="text-[0.85rem] text-(--color-text-secondary) mt-1">
                            Lead lists grouped by purpose and team access
                        </p>
                    </div>

                    {(currentUser?.role === 'admin' || currentUser?.role === 'manager') && (
                        <button className="btn btn-primary" onClick={() => {
                            setShowCreateModal(true);
                            if (!editingDatabase && currentUser?._id) {
                                setSelectedMembers(prev => prev.includes(currentUser._id) ? prev : [...prev, currentUser._id]);
                            }
                        }}>
                            <Plus size={16} /> New Database
                        </button>
                    )}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-3 border-y border-(--color-border) py-3">
                    <div className="flex items-baseline gap-2">
                        <span className="text-xl font-bold text-(--color-text)">{databases.length}</span>
                        <span className="text-[0.68rem] font-semibold uppercase tracking-wider text-(--color-text-tertiary)">
                            Databases
                        </span>
                    </div>
                    <div className="hidden sm:block h-6 w-px bg-(--color-border)" />
                    <div className="flex items-baseline gap-2">
                        <span className="text-xl font-bold text-(--color-text)">{totalLeadsInDatabases.toLocaleString()}</span>
                        <span className="text-[0.68rem] font-semibold uppercase tracking-wider text-(--color-text-tertiary)">
                            Leads stored
                        </span>
                    </div>
                    <div className="hidden sm:block h-6 w-px bg-(--color-border)" />
                    <div className="flex items-baseline gap-2">
                        <span className="text-xl font-bold text-(--color-text)">{uniqueMemberCount}</span>
                        <span className="text-[0.68rem] font-semibold uppercase tracking-wider text-(--color-text-tertiary)">
                            Team members
                        </span>
                    </div>
                </div>
            </div>

            <div className="shrink-0 flex flex-col sm:flex-row sm:items-center gap-2 py-3">
                <div className="flex items-center gap-1.5 border border-(--color-border) rounded-lg px-2.5 flex-1 sm:max-w-sm bg-(--color-surface)">
                    <Search size={14} className="text-(--color-text-tertiary) shrink-0" />
                    <input
                        placeholder="Search databases by name, purpose, owner..."
                        className="flex-1 border-none py-1.75 text-[0.8rem] outline-none shadow-none bg-transparent"
                        value={databaseSearch}
                        onChange={e => setDatabaseSearch(e.target.value)}
                    />
                    {databaseSearch && (
                        <button
                            onClick={() => setDatabaseSearch('')}
                            className="bg-transparent border-none cursor-pointer text-(--color-text-tertiary) p-0.5 leading-none"
                        >
                            <X size={12} />
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-2 sm:ml-auto">
                    <span className="text-[0.72rem] text-(--color-text-tertiary)">
                        {filteredDatabases.length} shown
                    </span>
                    <select
                        className="input py-1.5! text-[0.75rem]! w-auto!"
                        value={sortBy}
                        onChange={e => setSortBy(e.target.value as 'recent' | 'leads' | 'name')}
                    >
                        <option value="recent">Newest first</option>
                        <option value="leads">Most leads</option>
                        <option value="name">Name A–Z</option>
                    </select>
                </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pb-4 sm:pb-6">
            {databases.length === 0 ? (
                <div className="card p-12 text-center">
                    <div className="mb-4 opacity-30">
                        <Target size={48} className="text-(--color-text-tertiary) mx-auto" />
                    </div>
                    <h3 className="text-[1.1rem] font-semibold text-(--color-text) mb-2">
                        No Databases Yet
                    </h3>
                    <p className="text-[0.85rem] text-(--color-text-secondary) max-w-90 mx-auto">
                        Create your first database to start managing outreach, tracking leads, and organising your CRM efforts.
                    </p>
                </div>
            ) : filteredDatabases.length === 0 ? (
                <div className="card p-12 text-center">
                    <div className="mb-4 opacity-30">
                        <Search size={44} className="text-(--color-text-tertiary) mx-auto" />
                    </div>
                    <h3 className="text-[1.05rem] font-semibold text-(--color-text) mb-2">
                        No matching databases
                    </h3>
                    <p className="text-[0.85rem] text-(--color-text-secondary) max-w-90 mx-auto">
                        Try a different name, purpose, or owner.
                    </p>
                    <button
                        className="btn btn-secondary mt-4"
                        onClick={() => setDatabaseSearch('')}
                    >
                        Clear search
                    </button>
                </div>
            ) : (
                <div className="rounded-xl border border-(--color-border) bg-(--color-surface) overflow-hidden">
                    <div className="hidden lg:grid grid-cols-[minmax(0,2.4fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)_92px] items-center gap-4 px-4 py-2.5 border-b border-(--color-border) bg-(--color-surface-hover)">
                        <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-(--color-text-tertiary)">
                            Database
                        </span>
                        <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-(--color-text-tertiary)">
                            Leads
                        </span>
                        <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-(--color-text-tertiary)">
                            Team access
                        </span>
                        <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-(--color-text-tertiary)">
                            Created
                        </span>
                        <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-(--color-text-tertiary) text-right">
                            Actions
                        </span>
                    </div>

                    <div>
                        {filteredDatabases.map((database, index) => {
                            const memberCount = database.people?.length || 0;
                            const leadCount = database.leadCount ?? 0;
                            const leadShare = totalLeadsInDatabases > 0
                                ? (leadCount / totalLeadsInDatabases) * 100
                                : 0;
                            const accent = AVATAR_COLORS[index % AVATAR_COLORS.length];
                            const canManage = currentUser?.role === 'admin'
                                || currentUser?.role === 'manager'
                                || currentUser?._id === database.createdBy?._id;

                            return (
                                <div
                                    key={database._id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setSelectedDatabaseId(database._id)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            setSelectedDatabaseId(database._id);
                                        }
                                    }}
                                    className={`group grid grid-cols-1 lg:grid-cols-[minmax(0,2.4fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)_92px] items-center gap-3 lg:gap-4 px-4 py-3.5 border-b border-(--color-border) last:border-b-0 cursor-pointer outline-none transition-colors ${
                                        selectedDatabaseId === database._id
                                            ? 'bg-(--color-primary-light)'
                                            : 'hover:bg-(--color-surface-hover)'
                                    }`}
                                >
                                    <div className="flex items-start gap-3 min-w-0">
                                        <div
                                            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                                            style={{ background: `${accent}18`, color: accent }}
                                        >
                                            <Layers size={18} />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h4 className="text-[0.92rem] font-bold text-(--color-text) m-0 truncate">
                                                    {database.name}
                                                </h4>
                                                <span className="text-[0.62rem] font-semibold px-2 py-0.5 rounded-full bg-(--color-primary-light) text-(--color-primary) whitespace-nowrap">
                                                    {database.purpose}
                                                </span>
                                            </div>
                                            {database.description ? (
                                                <p className="text-[0.72rem] text-(--color-text-secondary) mt-1 mb-0 line-clamp-1">
                                                    {database.description}
                                                </p>
                                            ) : (
                                                <p className="text-[0.72rem] text-(--color-text-tertiary) mt-1 mb-0 italic">
                                                    No description
                                                </p>
                                            )}
                                            <div className="flex lg:hidden items-center gap-3 mt-1.5 text-[0.68rem] text-(--color-text-tertiary) flex-wrap">
                                                <span className="font-semibold text-(--color-primary)">
                                                    {leadCount} lead{leadCount !== 1 ? 's' : ''}
                                                </span>
                                                <span className="flex items-center gap-1">
                                                    <Users size={11} /> {memberCount}
                                                </span>
                                                <span>{formatDate(database.createdAt)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="hidden lg:block min-w-0">
                                        <div className="flex items-baseline gap-2">
                                            <span className="text-[0.9rem] font-bold text-(--color-text)">
                                                {leadCount.toLocaleString()}
                                            </span>
                                            <span className="text-[0.65rem] text-(--color-text-tertiary)">
                                                leads
                                            </span>
                                        </div>
                                        <div className="mt-1.5 h-1.5 w-24 rounded-full bg-(--color-surface-hover) overflow-hidden">
                                            <div
                                                className="h-full rounded-full"
                                                style={{
                                                    width: `${Math.max(leadShare, leadCount > 0 ? 4 : 0)}%`,
                                                    background: accent,
                                                }}
                                            />
                                        </div>
                                        <span className="block mt-1 text-[0.62rem] text-(--color-text-tertiary)">
                                            {leadShare.toFixed(0)}% of all leads
                                        </span>
                                    </div>

                                    <div className="hidden lg:flex items-center min-w-0">
                                        {memberCount === 0 ? (
                                            <span className="text-[0.72rem] text-(--color-text-tertiary)">
                                                No members
                                            </span>
                                        ) : (
                                            <div className="flex items-center">
                                                {database.people.slice(0, 4).map((person, personIndex) => (
                                                    <div
                                                        key={person._id}
                                                        title={person.name}
                                                        className="w-7 h-7 rounded-full border-2 border-(--color-surface) -ml-1 first:ml-0 flex items-center justify-center text-[0.55rem] font-semibold text-white shrink-0"
                                                        style={{ background: AVATAR_COLORS[personIndex % AVATAR_COLORS.length] }}
                                                    >
                                                        {person.avatar ? (
                                                            <img src={mediaUrl(`${person.avatar}/resize?w=40&q=60`, 'https://flowdesk-api.raksco.in')} alt={person.name} width={28} height={28} loading="lazy" decoding="async" className="w-full h-full rounded-full object-cover" />
                                                        ) : getInitials(person.name)}
                                                    </div>
                                                ))}
                                                {memberCount > 4 && (
                                                    <div className="w-7 h-7 rounded-full border-2 border-(--color-surface) -ml-1 flex items-center justify-center text-[0.55rem] font-semibold text-(--color-text-secondary) bg-(--color-surface-hover) shrink-0">
                                                        +{memberCount - 4}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="hidden lg:block text-[0.72rem] text-(--color-text-secondary) min-w-0">
                                        <div className="flex items-center gap-1">
                                            <Calendar size={11} className="text-(--color-text-tertiary) shrink-0" />
                                            {formatDate(database.createdAt)}
                                        </div>
                                        <div className="text-[0.66rem] text-(--color-text-tertiary) truncate mt-0.5">
                                            by {database.createdBy?.name || 'Unknown'}
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between lg:justify-end gap-1">
                                        <div className="lg:hidden text-[0.68rem] text-(--color-text-tertiary)">
                                            by {database.createdBy?.name || 'Unknown'}
                                        </div>
                                        <div className="flex items-center gap-1">
                                            {canManage && (
                                                <>
                                                    <button
                                                        onClick={e => { e.stopPropagation(); handleDatabaseEdit(database); }}
                                                        title="Edit database"
                                                        className="bg-transparent border-none cursor-pointer text-(--color-text-tertiary) p-1.5 rounded-md leading-none hover:bg-[#C7FFD1] hover:text-[#00961C]!"
                                                    >
                                                        <Pencil size={14} />
                                                    </button>
                                                    <button
                                                        onClick={e => { e.stopPropagation(); handleDelete(database); }}
                                                        title="Delete database"
                                                        className="bg-transparent border-none cursor-pointer text-(--color-text-tertiary) p-1.5 rounded-md leading-none hover:bg-[#fef2f2] hover:text-[#ef4444]!"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </>
                                            )}
                                            <ChevronRight
                                                size={16}
                                                className="text-(--color-text-tertiary) group-hover:text-(--color-primary) transition-colors"
                                            />
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
            </div>
        </>
    );

    

    if (isLoading) {
        return (
            <div className="flex justify-center p-15">
                <Loader2 size={32} className="animate-spin text-(--color-primary)" />
            </div>
        );
    }

    return (
        <>
        <div className="max-w-350 mx-auto h-[80dvh] flex flex-col lg:flex-row gap-0 overflow-hidden">
            <div className={`flex flex-col min-h-0 h-full flex-1 min-w-0 ${selectedDatabaseId ? 'hidden lg:flex lg:pr-6' : 'flex'}`}>
                {databasesContent}
            </div>
            {leadsPanel}

            {/* Create Database Modal */}
            <Modal isOpen={showCreateModal} onClose={() => { setShowCreateModal(false); resetForm(); }}>
                <div className="card animate-fade-in max-w-125 w-full p-0 overflow-hidden rounded-2xl" style={{padding:0}}>
                        <div className="px-6 py-5 border-b border-(--color-border) flex items-center justify-between bg-(--color-surface)">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-(--color-primary-light) flex items-center justify-center">
                                    <Plus size={18} className="text-(--color-primary)" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold m-0">{editingDatabase ? 'Edit Database' : 'New Database'}</h3>
                                    <p className="text-[0.72rem] text-(--color-text-tertiary) mt-0.5 m-0">
                                        {editingDatabase ? 'Update database details' : 'Create a new outreach database'}
                                    </p>
                                </div>
                            </div>
                            <button
                                className="bg-(--color-surface-hover) border-none cursor-pointer text-(--color-text-tertiary) w-8 h-8 rounded-lg flex items-center justify-center hover:opacity-80"
                                onClick={() => { setShowCreateModal(false); resetForm(); }}
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-6 flex flex-col gap-4.5">
                            <div>
                                <label className="block text-[0.75rem] text-(--color-text-secondary) mb-1.5">
                                    Database Name <span className="text-(--color-danger)">*</span>
                                </label>
                                <input
                                    type="text"
                                    className="input"
                                    placeholder="e.g. Q3 Outreach"
                                    value={form.name}
                                    onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))}
                                />
                            </div>

                            <div>
                                <label className="block text-[0.75rem] text-(--color-text-secondary) mb-1.5">
                                    Purpose / Goal <span className="text-(--color-danger)">*</span>
                                </label>
                                <input
                                    type="text"
                                    className="input"
                                    placeholder="e.g. Generate leads for funding"
                                    value={form.purpose}
                                    onChange={e => setForm(prev => ({ ...prev, purpose: e.target.value }))}
                                />
                            </div>

                            <div>
                                <label className="block text-[0.75rem] text-(--color-text-secondary) mb-1.5">
                                    Description (optional)
                                </label>
                                <textarea
                                    className="input min-h-17.5 resize-y"
                                    placeholder="Database details..."
                                    value={form.description}
                                    onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
                                />
                            </div>

                            <div>
                                <label className="block text-[0.75rem] text-(--color-text-secondary) mb-2.5">
                                    Give Access To <span className="text-[0.7rem] text-(--color-text-tertiary)">({selectedMembers.length} selected)</span>
                                </label>
                                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                                    {users.length === 0 ? (
                                        <p className="text-[0.8rem] text-(--color-text-tertiary) py-1">No team members found</p>
                                    ) : (
                                        users.map(user => {
                                            const isSelected = selectedMembers.includes(user._id);
                                            const isCreator = editingDatabase
                                                ? editingDatabase.createdBy?._id === user._id
                                                : currentUser?._id === user._id;
                                            return (
                                                <button
                                                    key={user._id}
                                                    onClick={() => {
                                                        if (isCreator) return;
                                                        toggleMember(user._id);
                                                    }}
                                                    style={{border:"1px solid #e2e8f0", outline: 0}}
                                                    className={`btn btn-sm rounded-full flex items-center gap-1.5 shrink-0 ${isSelected ? 'btn-primary border border-transparent' : 'btn-secondary'} ${isCreator ? 'opacity-70 cursor-not-allowed' : ''}`}
                                                    disabled={isCreator}
                                                >
                                                    {isCreator ? <Users size={12} /> : isSelected ? <X size={12} /> : <Users size={12} />}
                                                    {user.name}{isCreator ? ' (You)' : ''}
                                                </button>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            <button
                                className="btn btn-primary w-full mt-1 py-2.5"
                                disabled={!form.name.trim() || !form.purpose.trim() || createMutation.isPending || updateMutation.isPending}
                                onClick={handleCreate}
                            >
                                {(createMutation.isPending || updateMutation.isPending) ? <Loader2 size={16} className="animate-spin" /> : null}
                                {(createMutation.isPending || updateMutation.isPending)
                                    ? (editingDatabase ? 'Updating...' : 'Creating...')
                                    : (editingDatabase ? 'Update Database' : 'Create Database')}
                            </button>
                        </div>
                    </div>
                </Modal>

            {/* Delete Database Modal */}
            <Modal isOpen={!!deletingDatabase} onClose={() => { if (!deleteMutation.isPending) setDeletingDatabase(null); }}>
                <div className="card animate-fade-in max-w-105 w-full p-0 overflow-hidden rounded-2xl" style={{padding:0}}>
                    <div className="px-6 py-5 border-b border-(--color-border) flex items-center justify-between bg-(--color-surface)">
                        <div className="flex items-center gap-2.5">
                            {/* <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'var(--color-error-light, rgba(239,68,68,0.12))' }}>
                                <Trash2 size={18} style={{ color: 'var(--color-error)' }} />
                            </div> */}
                            <div>
                                <h3 className="text-base font-bold m-0">Delete database?</h3>
                                <p className="text-[0.72rem] text-(--color-text-tertiary) mt-0.5 m-0">
                                    This cannot be undone.
                                </p>
                            </div>
                        </div>
                        <button
                            className="bg-(--color-surface-hover) border-none cursor-pointer text-(--color-text-tertiary) w-8 h-8 rounded-lg flex items-center justify-center hover:opacity-80"
                            onClick={() => { if (!deleteMutation.isPending) setDeletingDatabase(null); }}
                        >
                            <X size={16} />
                        </button>
                    </div>

                    <div className="p-6 flex flex-col gap-4">
                        <p className="text-[0.875rem] text-(--color-text) m-0 leading-relaxed">
                            Delete <strong>{deletingDatabase?.name}</strong>
                            {(deletingDatabase?.leadCount ?? 0) > 0 && (
                                <> which has <strong>{deletingDatabase?.leadCount} lead{(deletingDatabase?.leadCount ?? 0) !== 1 ? 's' : ''}</strong></>
                            )}
                            ?
                        </p>

                        {(deletingDatabase?.leadCount ?? 0) > 0 && (
                            <div className="rounded-xl p-3.5 flex flex-col gap-1.5" style={{ background: 'var(--color-surface-hover)', border: '1px solid var(--color-border)' }}>
                                <label className="flex items-center gap-2.5 cursor-pointer m-0">
                                    <input
                                        type="checkbox"
                                        checked={deleteLeads}
                                        onChange={e => setDeleteLeads(e.target.checked)}
                                    />
                                    <span className="text-[0.8125rem] font-semibold text-(--color-text)">
                                        Also delete all {deletingDatabase?.leadCount} lead{(deletingDatabase?.leadCount ?? 0) !== 1 ? 's' : ''} in this database
                                    </span>
                                </label>
                                <p className="text-[0.72rem] text-(--color-text-tertiary) m-0 pl-6 leading-relaxed">
                                    If unchecked, the leads are kept and unassigned from this database.
                                </p>
                            </div>
                        )}

                        <div className="flex justify-end gap-2">
                            <button
                                className="btn btn-secondary"
                                disabled={deleteMutation.isPending}
                                onClick={() => setDeletingDatabase(null)}
                            >
                                Cancel
                            </button>
                            <button
                                className="btn btn-danger"
                                disabled={deleteMutation.isPending}
                                onClick={confirmDelete}
                            >
                                {deleteMutation.isPending ? <Loader2 size={16} className="animate-spin" /> : null}
                                {deleteMutation.isPending ? 'Deleting...' : 'Delete database'}
                            </button>
                        </div>
                    </div>
                </div>
            </Modal>

            {/* Import Leads Modal */}
            <Modal isOpen={showImportModal} onClose={() => { setShowImportModal(false); setImportResult(null); }}>
                <div className="card animate-fade-in max-w-120 w-full p-0 overflow-hidden rounded-2xl">
                        <div className="px-6 py-5 border-b border-(--color-border) flex items-center justify-between bg-(--color-surface)">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-(--color-primary-light) flex items-center justify-center">
                                    <Upload size={18} className="text-(--color-primary)" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold m-0">Import Leads</h3>
                                    <p className="text-[0.72rem] text-(--color-text-tertiary) mt-0.5 m-0">
                                        to {selectedDatabase?.name || 'database'}
                                    </p>
                                </div>
                            </div>
                            <button
                                className="bg-(--color-surface-hover) border-none cursor-pointer text-(--color-text-tertiary) w-8 h-8 rounded-lg flex items-center justify-center hover:opacity-80"
                                onClick={() => { setShowImportModal(false); setImportResult(null); }}
                            >
                                <X size={16} />
                            </button>
                        </div>

                        {importResult ? (
                            <div className="p-6">
                                <div className="text-center mb-5">
                                    <div className={`w-12 h-12 rounded-full mx-auto mb-3 flex items-center justify-center ${
                                        importResult.imported > 0 ? 'bg-green-100' : 'bg-red-100'
                                    }`}>
                                        {importResult.imported > 0
                                            ? <CheckCircle size={24} className="text-green-600" />
                                            : <AlertCircle size={24} className="text-red-500" />
                                        }
                                    </div>
                                    <h3 className="text-[1.05rem] font-bold text-(--color-text) m-0 mb-1">
                                        {importResult.imported} lead{importResult.imported !== 1 ? 's' : ''} imported
                                    </h3>
                                    <p className="text-[0.8rem] text-(--color-text-secondary) m-0">
                                        {importResult.errors.length > 0
                                            ? `${importResult.errors.length} error${importResult.errors.length !== 1 ? 's' : ''} encountered`
                                            : 'All leads imported successfully'}
                                    </p>
                                </div>
                                {importResult.errors.length > 0 && (
                                    <div className="mb-4 p-3 bg-red-50 rounded-lg text-[0.78rem] max-h-37.5 overflow-y-auto border border-red-200">
                                        <div className="font-semibold text-red-600 mb-2 flex items-center gap-1.5">
                                            <AlertCircle size={14} /> {importResult.errors.length} error{importResult.errors.length !== 1 ? 's' : ''}
                                        </div>
                                        {importResult.errors.map((e: any, i: number) => (
                                            <div key={i} className="text-red-600 p-1 bg-white rounded mb-1 text-[0.75rem]">
                                                <strong>Row {e.row}:</strong> {e.message}
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <button
                                    className="btn btn-primary w-full py-2.5 rounded-lg font-semibold"
                                    onClick={() => { setShowImportModal(false); setImportResult(null); }}
                                >
                                    Done
                                </button>
                            </div>
                        ) : (
                            <div className="p-6">
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".xlsx,.xls"
                                    className="hidden"
                                    onChange={handleFileImport}
                                />
                                <div
                                    onClick={() => fileInputRef.current?.click()}
                                    className="border-2 border-dashed border-(--color-border) rounded-xl p-[32px_24px] text-center cursor-pointer bg-(--color-surface) mb-4 hover:border-(--color-primary) transition-colors"
                                >
                                    <Upload size={32} className="text-(--color-text-tertiary) mx-auto mb-3 opacity-40" />
                                    <p className="text-[0.85rem] font-semibold text-(--color-text) m-0 mb-1">
                                        {importing ? 'Importing...' : 'Click to upload Excel file'}
                                    </p>
                                    <p className="text-[0.72rem] text-(--color-text-tertiary) m-0">
                                        .xlsx or .xls format
                                    </p>
                                </div>

                                <a
                                    href={apiUrl('/leads/import/sample')}
                                    className="flex items-center justify-center gap-1.5 text-[0.8rem] font-medium text-(--color-primary) no-underline"
                                >
                                    <Download size={14} /> Download sample format
                                </a>
                            </div>
                        )}
                    </div>
                </Modal>
        </div>
        </>
    );
};

export default Databases;
