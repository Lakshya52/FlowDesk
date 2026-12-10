import React, { useEffect, useState, useRef } from "react";
import { useNavigate , useLocation  } from "react-router-dom";
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from "../lib/api";
import Modal from "../components/common/Modal";
import { Plus, Building2, Building, Users, FolderKanban, ChevronRight, ChevronDown, ChevronLeft, ChevronsLeft, ChevronsRight, Edit2, Trash2, X, Phone, Mail, Globe, Upload, Download, FileSpreadsheet, FileText, Search, ArrowLeft } from "lucide-react";

interface Company {
    _id: string;
    name: string;
    parentCompanyId?: string | null;
    industry?: string;
    description?: string;
    website?: string;
    phone?: string;
    phoneCountryCode?: string;
    address?: { street?: string; city?: string; state?: string; country?: string; postalCode?: string };
    status: "active" | "inactive";
    contacts?: Contact[];
    childCompanies?: Company[];
    children?: Company[];
    email?: string;
}

interface CompanyTreeRow {
    company: Company;
    level: number;
    hasChildren: boolean;
}

interface CompanyNodeProps {
    node: Company;
    level: number;
    hasChildren: boolean;
    isExpanded: boolean;
    onSelect: (company: Company) => void;
    onEdit: (company: Company) => void;
    onDelete: (id: string) => void;
    selectedId?: string;
    selectedCompanyIds: Set<string>;
    toggleSelection: (id: string) => void;
    toggleExpand: (id: string) => void;
    isSelectDataMode: boolean;
}

interface Contact {
    _id: string;
    companyId: string;
    name: string;
    email?: string;
    phone?: string;
    phoneCountryCode?: string;
    position?: string;
    department?: string;
    isPrimary: boolean;
    notes?: string;
}

const ClientsPage: React.FC = () => {
    const location = useLocation();
    const queryClient = useQueryClient();

    const { data: companiesData, isLoading: loading } = useQuery({
        queryKey: ['companies'],
        queryFn: async () => {
            const { data } = await api.get("/companies");
            return data.companies || [];
        },
        staleTime: Infinity,
    });

    const companies = React.useMemo(() => {
        const flatList: Company[] = [];
        const flatten = (list: any[]) => {
            list.forEach(item => {
                const { children, ...rest } = item;
                flatList.push(rest);
                if (children) flatten(children);
            });
        };
        flatten(companiesData || []);
        return flatList;
    }, [companiesData]);
    const [selected, setSelected] = useState<Company | null>(null);
    const [showCreate, setShowCreate] = useState(false);
    const [showContactForm, setShowContactForm] = useState(false);
    const [editingContact, setEditingContact] = useState<Contact | null>(null);
    const [expandedCompanies, setExpandedCompanies] = useState<Set<string>>(new Set());
    const [activeTab, setActiveTab] = useState<"details" | "contacts" | "projects">("details");
    const [showImport, setShowImport] = useState(false);
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState<any>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const detailsRef = useRef<HTMLDivElement>(null);

    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [isMobileViewport, setIsMobileViewport] = useState(
        () => typeof window !== "undefined" && window.innerWidth < 1024,
    );

    const [companyAssignments, setCompanyAssignments] = useState<any[]>([]);
    const [loadingAssignments, setLoadingAssignments] = useState(false);
    const [editingCompany, setEditingCompany] = useState<Company | null>(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedCompanyIds, setSelectedCompanyIds] = useState<Set<string>>(new Set());
    const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);

    // Safety: close export dropdown on Escape or route change
    React.useEffect(() => {
        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === "Escape") setIsExportDropdownOpen(false);
        };
        window.addEventListener("keydown", handleEscape);
        return () => {
            window.removeEventListener("keydown", handleEscape);
            setIsExportDropdownOpen(false);
        };
    }, [location.pathname]);
    const [isSelectDataMode, setIsSelectDataMode] = useState(false);

    useEffect(() => {
        const mediaQuery = window.matchMedia("(max-width: 1023px)");
        const updateViewport = () => setIsMobileViewport(mediaQuery.matches);
        updateViewport();
        mediaQuery.addEventListener("change", updateViewport);
        return () => mediaQuery.removeEventListener("change", updateViewport);
    }, []);

    // for debugging
    // console.log(selected);

    const [companyForm, setCompanyForm] = useState({
        name: "",
        companyType: "parent" as "parent" | "child",
        parentCompanyId: "",
        industry: "",
        description: "",
        website: "",
        email: "",
        phone: "",
        phoneCountryCode: "+91",
        address: { street: "", city: "", state: "", country: "India", postalCode: "" },
    });

    const [contactForm, setContactForm] = useState({
        name: "",
        email: "",
        phone: "",
        phoneCountryCode: "+91",
        position: "",
        department: "",
        isPrimary: false,
        notes: "",
    });

    useEffect(() => {
        let isMounted = true;
        if (selected?._id) {
            const fetchDetails = async () => {
                try {
                    const { data } = await api.get(`/companies/${selected._id}`);
                    if (isMounted) {
                        setSelected(data.company);
                    }
                } catch (e) {
                    console.error(e);
                }
            };
            fetchDetails();
        }
        return () => {
            isMounted = false;
        };
    }, [selected?._id]);

    useEffect(() => {
        if (selected?._id && window.innerWidth < 1024) {
            // Smooth scroll to the details container on mobile/tablet viewports where layout is stacked
            detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [selected?._id]);

    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, pageSize]);

    const fetchCompanyDetails = async (companyId: string) => {
        try {
            const { data } = await api.get(`/companies/${companyId}`);
            setSelected(data.company);


        } catch (e) {
            console.error(e);
        }
    };



    useEffect(() => {
        let isMounted = true;
        if (selected?._id && activeTab === 'projects') {
            const fetchAssignments = async () => {
                setLoadingAssignments(true);
                try {
                    const { data } = await api.get('/assignments', { params: { companyId: selected._id } });
                    if (isMounted) {
                        setCompanyAssignments(data.assignments || []);
                    }
                } catch (e) {
                    console.error(e);
                } finally {
                    if (isMounted) {
                        setLoadingAssignments(false);
                    }
                }
            };
            fetchAssignments();
        }
        return () => {
            isMounted = false;
        };
    }, [selected?._id, activeTab]);

    const handleCreateCompany = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            if (editingCompany) {
                await api.put(`/companies/${editingCompany._id}`, companyForm);
            } else {
                await api.post("/companies", companyForm);
            }
            setShowCreate(false);
            setEditingCompany(null);
            resetCompanyForm();
            queryClient.invalidateQueries({ queryKey: ['companies'] });
        } catch (e: any) {
            alert(e.response?.data?.message || "Failed");
        }
    };

    const handleEditCompany = (company: Company) => {
        setEditingCompany(company);
        setCompanyForm({
            name: company.name,
            companyType: company.parentCompanyId ? "child" : "parent",
            parentCompanyId: company.parentCompanyId || "",
            industry: company.industry || "",
            description: company.description || "",
            website: company.website || "",
            email: company.email || "",
            phone: company.phone || "",
            phoneCountryCode: (company as any).phoneCountryCode || "+91",
            address: {
                street: company.address?.street || "",
                city: company.address?.city || "",
                state: company.address?.state || "",
                country: company.address?.country || "India",
                postalCode: company.address?.postalCode || "",
            }
        });
        setShowCreate(true);
    };

    const handleDeleteCompany = async (id: string) => {
        if (!confirm("Are you sure you want to delete this company? This will also delete all associated contacts and children companies.")) return;
        try {
            await api.delete(`/companies/${id}`);
            if (selected?._id === id) setSelected(null);
            queryClient.invalidateQueries({ queryKey: ['companies'] });
        } catch (e: any) {
            alert(e.response?.data?.message || "Delete failed");
        }
    };

    const resetCompanyForm = () => {
        setCompanyForm({
            name: "",
            companyType: "parent",
            parentCompanyId: "",
            industry: "",
            description: "",
            website: "",
            email: "",
            phone: "",
            phoneCountryCode: "+91",
            address: { street: "", city: "", state: "", country: "India", postalCode: "" }
        });
        setEditingCompany(null);
    };

    const toggleExpand = (companyId: string) => {
        const newExpanded = new Set(expandedCompanies);
        if (newExpanded.has(companyId)) {
            newExpanded.delete(companyId);
        } else {
            newExpanded.add(companyId);
        }
        setExpandedCompanies(newExpanded);
    };

    const filteredTree = React.useMemo(() => {
        const buildTreeLocal = (parentId: string | null = null): Company[] => {
            return companies
                .filter((c) => (c.parentCompanyId || null) === parentId)
                .map((c) => ({ ...c, children: buildTreeLocal(c._id) }));
        };
        const rootCompanies = buildTreeLocal();
        if (!searchQuery) return rootCompanies;

        const normalizedSearch = searchQuery.trim().toLowerCase();
        if (!normalizedSearch) return rootCompanies;
        const matchCompany = (c: Company): boolean =>
            [c.name, c.industry, c.email, c.phone, c.address?.city, c.address?.country]
                .some((value) => typeof value === "string" && value.toLowerCase().includes(normalizedSearch)) ||
            !!c.children?.some(matchCompany);

        const filterCompany = (c: Company): Company => {
            return {
                ...c,
                children: c.children?.map(filterCompany).filter((child) => matchCompany(child) || c.name.toLowerCase().includes(normalizedSearch))
            };
        };

        return rootCompanies.map(filterCompany).filter((c) => matchCompany(c) || !!c.children?.length);
    }, [companies, searchQuery]);

    const visibleCompanyRows = React.useMemo(() => {
        const rows: CompanyTreeRow[] = [];
        const addVisible = (items: Company[], level: number) => {
            items.forEach((company) => {
                const children = company.children || [];
                rows.push({ company, level, hasChildren: children.length > 0 });
                if (children.length > 0 && (searchQuery.trim() || expandedCompanies.has(company._id))) {
                    addVisible(children, level + 1);
                }
            });
        };
        addVisible(filteredTree, 0);
        return rows;
    }, [filteredTree, expandedCompanies, searchQuery]);

    const totalPages = Math.ceil(visibleCompanyRows.length / pageSize);
    const displayPage = Math.min(currentPage, totalPages || 1);
    const paginatedTree = React.useMemo(() => {
        const activePage = Math.min(currentPage, totalPages || 1);
        return visibleCompanyRows.slice((activePage - 1) * pageSize, activePage * pageSize);
    }, [visibleCompanyRows, currentPage, totalPages, pageSize]);

    const parentCompanyCount = companies.filter((company) => !company.parentCompanyId).length;
    const contactCount = companies.reduce((count, company) => count + (company.contacts?.length || 0), 0);

    useEffect(() => {
        if (currentPage > Math.max(totalPages, 1)) {
            setCurrentPage(Math.max(totalPages, 1));
        }
    }, [currentPage, totalPages]);

    // const tree = buildTree();

    // const handleAddContact = () => {
    //     setEditingContact(null);
    //     setContactForm({
    //         name: "",
    //         email: "",
    //         phone: "",
    //         position: "",
    //         department: "",
    //         isPrimary: false,
    //         notes: ""
    //     });
    //     setShowContactForm(true);
    // };

    // const handleEditContact = (contact: Contact) => {
    //     setEditingContact(contact);
    //     setContactForm({
    //         name: contact.name,
    //         email: contact.email || "",
    //         phone: contact.phone || "",
    //         position: contact.position || "",
    //         department: contact.department || "",
    //         isPrimary: contact.isPrimary,
    //         notes: contact.notes || ""
    //     });
    //     setShowContactForm(true);
    // };

    const handleSaveContact = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selected) return;

        try {
            if (editingContact) {
                await api.put(`/companies/${selected._id}/contacts/${editingContact._id}`, contactForm);
            } else {
                await api.post(`/companies/${selected._id}/contacts`, contactForm);
            }
            setShowContactForm(false);
            fetchCompanyDetails(selected._id);
        } catch (e: any) {
            alert(e.response?.data?.message || "Failed");
        }
    };


    const handleDeleteContact = async (contactId: string) => {
        if (!selected || !confirm("Delete this contact?")) return;

        try {
            await api.delete(`/companies/${selected._id}/contacts/${contactId}`);
            fetchCompanyDetails(selected._id);
        } catch (e: any) {
            alert(e.response?.data?.message || "Failed");
        }
    };

    // const handleExportExcel = async () => {
    //     try {
    //         const response = await api.get('/companies/export/excel', { responseType: 'blob' });
    //         const url = window.URL.createObjectURL(new Blob([response.data]));
    //         const link = document.createElement('a');
    //         link.href = url;
    //         link.setAttribute('download', `companies_export_${new Date().toISOString().split('T')[0]}.xlsx`);
    //         document.body.appendChild(link);
    //         link.click();
    //         link.remove();
    //     } catch (e: any) {
    //         alert(e.response?.data?.message || "Export failed");
    //     }
    // };

    const handleExportExcel = async () => {
        try {
            const idsParam = selectedCompanyIds.size > 0 ? `?ids=${Array.from(selectedCompanyIds).join(',')}` : '';
            const response = await api.get(`/companies/export/excel${idsParam}`, { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `clients_export_${new Date().toISOString().split('T')[0]}.xlsx`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            setIsExportDropdownOpen(false);
        } catch (e: any) {
            alert(e.response?.data?.message || "Export failed");
        }
    };

    const handleExportPDF = async () => {
        try {
            const idsParam = selectedCompanyIds.size > 0 ? `?ids=${Array.from(selectedCompanyIds).join(',')}` : '';
            const response = await api.get(`/companies/export/pdf${idsParam}`, { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `clients_export_${new Date().toISOString().split('T')[0]}.pdf`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            setIsExportDropdownOpen(false);
        } catch (e: any) {
            alert(e.response?.data?.message || "Export failed");
        }
    };

    // const handleImportClick = () => {
    //     setShowImport(true);
    //     setImportResult(null);
    // };

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('file', file);

        setImporting(true);

        try {
            const { data } = await api.post('/companies/import', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            setImportResult(data.results);
            queryClient.invalidateQueries({ queryKey: ['companies'] });
        } catch (err: any) {
            alert(err.response?.data?.message || "Import failed");
        } finally {
            setImporting(false);
        }
    };

    const handleDownloadSample = async () => {
        try {
            const response = await api.get('/companies/import/sample', { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', 'company_import_sample.xlsx');
            document.body.appendChild(link);
            link.click();
            link.remove();
        } catch (e: any) {
            alert("Failed to download sample file");
        }
    };

    const toggleSelection = (id: string) => {
        setSelectedCompanyIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const selectAll = () => {
        if (selectedCompanyIds.size === companies.length) {
            setSelectedCompanyIds(new Set());
        } else {
            setSelectedCompanyIds(new Set(companies.map(c => c._id)));
        }
    };

    const exportToCSV = () => {
        const targetCompanies = selectedCompanyIds.size > 0
            ? companies.filter(c => selectedCompanyIds.has(c._id))
            : companies;

        if (targetCompanies.length === 0) {
            alert("No data to export");
            return;
        }

        const headers = [
            "Company Name", "Industry", "Website", "Company Email", "Company Phone", "Status",
            "Contact Name", "Contact Email", "Contact Phone", "Position", "Department", "Is Primary?"
        ];

        const rows: any[] = [];

        targetCompanies.forEach(c => {
            // Find contacts for this company from the 'companies' flat list if they exist
            // (The flat list might have contacts if they were populated by the server)
            const contacts = c.contacts || [];

            if (contacts.length > 0) {
                contacts.forEach((contact: any) => {
                    rows.push([
                        `"${c.name}"`,
                        `"${c.industry || ""}"`,
                        `"${c.website || ""}"`,
                        `"${c.email || ""}"`,
                        `"${(c.phoneCountryCode || "") + (c.phone ? " " + c.phone : "")}"`,
                        `"${c.status}"`,
                        `"${contact.name}"`,
                        `"${contact.email || ""}"`,
                        `"${(contact.phoneCountryCode || "") + (contact.phone ? " " + contact.phone : "")}"`,
                        `"${contact.position || ""}"`,
                        `"${contact.department || ""}"`,
                        `"${contact.isPrimary ? "Yes" : "No"}"`
                    ]);
                });
            } else {
                rows.push([
                    `"${c.name}"`,
                    `"${c.industry || ""}"`,
                    `"${c.website || ""}"`,
                    `"${c.email || ""}"`,
                    `"${(c.phoneCountryCode || "") + (c.phone ? " " + c.phone : "")}"`,
                    `"${c.status}"`,
                    `""`, `""`, `""`, `""`, `""`, `""`
                ]);
            }
        });

        const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `clients_export_${new Date().toISOString().split('T')[0]}.csv`);
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const navigate = useNavigate();

    return (
        <div style={{ display: "flex", flexDirection: "column", minHeight: "100%", gap: 18, maxWidth: 1440, margin: '0 auto' }}>
            {/* Header section with actions */}
            <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
                <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--color-primary)", marginBottom: 6 }}>
                        CRM · Directory
                    </p>
                    <h1 style={{ fontSize: "1.75rem", fontWeight: 750, letterSpacing: "-0.03em", color: "var(--color-text)", lineHeight: 1.2 }}>Companies & Clients</h1>
                    <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", marginTop: 6, maxWidth: 560, lineHeight: 1.5 }}>A clear view of your organizations, contacts, subsidiaries, and active projects.</p>
                </div>
                <div className="flex flex-wrap gap-2.5 items-center md:justify-end">
                    <button className="btn btn-secondary btn-sm" onClick={() => setShowImport(true)} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <Download size={16} />Import
                    </button>

                    <div style={{ position: 'relative' }}>
                        <div style={{ display: "flex", gap: 10 }}>
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => setIsExportDropdownOpen(!isExportDropdownOpen)}
                                style={{ display: "flex", alignItems: "center", gap: 6 }}
                            >
                                <Upload size={16} />
                                {isSelectDataMode ? `Export Selected (${selectedCompanyIds.size})` : 'Export'}
                            </button>

                            {isSelectDataMode && (
                                <button
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                        setIsSelectDataMode(false);
                                        setSelectedCompanyIds(new Set());
                                    }}
                                    style={{ color: 'var(--color-error)' }}
                                    title="Cancel Selection"
                                >
                                    <X size={16} /> Cancel
                                </button>
                            )}
                        </div>

                        {isExportDropdownOpen && (
                            <>
                                <div
                                    style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40 }}
                                    onClick={() => setIsExportDropdownOpen(false)}
                                />
                                <div className="card shadow-xl" style={{
                                    position: 'absolute', top: '100%', right: 0, zIndex: 50,
                                    marginTop: 8, width: 220, padding: 8,
                                    background: 'var(--color-surface)', border: '1px solid var(--color-border)'
                                }}>
                                    {isSelectDataMode ? (
                                        <>
                                            <div style={{ padding: '8px 12px', fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-tertiary)', textTransform: 'uppercase' }}>
                                                Choose Format ({selectedCompanyIds.size} Selected)
                                            </div>
                                            <button
                                                className="btn btn-ghost btn-sm w-full"
                                                style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px' }}
                                                onClick={() => { exportToCSV(); setIsExportDropdownOpen(false); setIsSelectDataMode(false); setSelectedCompanyIds(new Set()); }}
                                            >
                                                <FileSpreadsheet size={16} style={{ marginRight: 10 }} /> Export to CSV
                                            </button>
                                            <button
                                                className="btn btn-ghost btn-sm w-full"
                                                style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px' }}
                                                onClick={() => { handleExportExcel(); setIsSelectDataMode(false); setSelectedCompanyIds(new Set()); }}
                                            >
                                                <FileSpreadsheet size={16} style={{ marginRight: 10 }} /> Export to Excel
                                            </button>
                                            <button
                                                className="btn btn-ghost btn-sm w-full"
                                                style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px' }}
                                                onClick={() => { handleExportPDF(); setIsSelectDataMode(false); setSelectedCompanyIds(new Set()); }}
                                            >
                                                <FileText size={16} style={{ marginRight: 10 }} /> Export to PDF
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            <div style={{ padding: '8px 12px', fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-tertiary)', textTransform: 'uppercase' }}>
                                                Export Options
                                            </div>
                                            <button
                                                className="btn btn-ghost btn-sm w-full"
                                                style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px' }}
                                                onClick={() => { setIsSelectDataMode(true); setIsExportDropdownOpen(false); setSelectedCompanyIds(new Set()); }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <div style={{ width: 14, height: 14, border: '1px solid currentColor', borderRadius: 3, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><span style={{ fontSize: 10 }}>✓</span></div> Select Data
                                                </div>
                                            </button>
                                            <div style={{ borderTop: '1px solid var(--color-border)', margin: '4px 0' }} />
                                            <div style={{ padding: '8px 12px', fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-tertiary)', textTransform: 'uppercase' }}>
                                                Export All Formats
                                            </div>
                                            <button
                                                className="btn btn-ghost btn-sm w-full"
                                                style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px' }}
                                                onClick={() => { setIsSelectDataMode(false); setSelectedCompanyIds(new Set()); exportToCSV(); setIsExportDropdownOpen(false); }}
                                            >
                                                <FileSpreadsheet size={16} style={{ marginRight: 10 }} /> Export to CSV
                                            </button>
                                            <button
                                                className="btn btn-ghost btn-sm w-full"
                                                style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px' }}
                                                onClick={() => { setIsSelectDataMode(false); setSelectedCompanyIds(new Set()); handleExportExcel(); }}
                                            >
                                                <FileSpreadsheet size={16} style={{ marginRight: 10 }} /> Export to Excel (.xlsx)
                                            </button>
                                            <button
                                                className="btn btn-ghost btn-sm w-full"
                                                style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '10px 12px' }}
                                                onClick={() => { setIsSelectDataMode(false); setSelectedCompanyIds(new Set()); handleExportPDF(); }}
                                            >
                                                <FileText size={16} style={{ marginRight: 10 }} /> Export to PDF (.pdf)
                                            </button>
                                        </>
                                    )}
                                </div>
                            </>
                        )}
                    </div>

                    <button className="btn btn-primary btn-sm" onClick={() => { setEditingCompany(null); resetCompanyForm(); setShowCreate(true); }} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Plus size={16} />Add Company
                    </button>
                </div>
            </div>

            {/* Compact summary strip */}
            <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
                    {[
                        { label: "Companies", value: companies.length, detail: `${parentCompanyCount} parent organizations`, icon: Building2 },
                        { label: "Contacts", value: contactCount, detail: "people across your directory", icon: Users },
                        { label: "Subsidiaries", value: companies.length - parentCompanyCount, detail: "nested organizations", icon: Building },
                    ].map(({ label, value, detail, icon: Icon }, statIndex) => (
                        <div key={label} style={{ padding: "14px 18px", borderLeft: statIndex ? "1px solid var(--color-border)" : "none", minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 7, color: "var(--color-text-tertiary)", fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" }}>
                                <Icon size={14} /> {label}
                            </div>
                            <div style={{ fontSize: "1.4rem", lineHeight: 1.2, fontWeight: 750, letterSpacing: "-0.02em", color: "var(--color-text)", marginTop: 7 }}>
                                {loading ? "—" : value}
                            </div>
                            <div style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{detail}</div>
                        </div>
                    ))}
                </div>
            </div>

            <div
                className="grid grid-cols-1 lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)] gap-4 lg:h-[calc(100dvh-290px)] lg:min-h-[560px]"
                style={isMobileViewport && !selected ? { height: "100dvh", minHeight: 420 } : undefined}
            >
                {/* Company directory */}
                <section
                    className={`card ${isMobileViewport && selected ? "hidden lg:flex" : "flex"}`}
                    aria-label="Company directory"
                    style={{ flexDirection: "column", minHeight: 0, overflow: "hidden" }}
                >
                    <div style={{ padding: 16, borderBottom: "1px solid var(--color-border)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
                            <div style={{ minWidth: 0 }}>
                                <h2 style={{ fontSize: "1rem", fontWeight: 700, letterSpacing: "-0.01em", color: "var(--color-text)" }}>Company directory</h2>
                                <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: 3 }}>
                                    Search and select a company to view its profile.
                                </p>
                            </div>
                            {isSelectDataMode && (
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-xs"
                                    onClick={selectAll}
                                    style={{ whiteSpace: "nowrap" }}
                                >
                                    {selectedCompanyIds.size === companies.length && companies.length > 0 ? "Clear selection" : "Select all"}
                                </button>
                            )}
                        </div>
                        <div style={{ position: "relative" }}>
                            <Search size={16} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--color-text-tertiary)", pointerEvents: "none" }} />
                            <input
                                aria-label="Search companies"
                                placeholder="Name, industry, email, phone, or location"
                                className="input w-full"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                style={{ paddingLeft: 38, paddingRight: searchQuery ? 66 : 12 }}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery("")}
                                    style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", border: 0, background: "transparent", color: "var(--color-primary)", fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 12 }}>
                            <span style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)" }}>
                                {searchQuery.trim() ? `${visibleCompanyRows.length} matching companies` : `${companies.length} companies`}
                            </span>
                            {isSelectDataMode && (
                                <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--color-primary)" }}>
                                    {selectedCompanyIds.size} selected
                                </span>
                            )}
                        </div>
                    </div>

                    <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 10 }}>
                        {loading ? (
                            <div className="flex flex-col items-center justify-center gap-3" style={{ padding: 40, color: "var(--color-text-secondary)" }}>
                                <span className="border-t border-(--primary) h-5 w-5 rounded-full animate-spin" />
                                Loading companies…
                            </div>
                        ) : visibleCompanyRows.length === 0 ? (
                            <div style={{ textAlign: "center", padding: "44px 20px", color: "var(--color-text-secondary)" }}>
                                <Building2 size={34} style={{ margin: "0 auto 12px", opacity: 0.45 }} />
                                <h3 style={{ fontWeight: 700, color: "var(--color-text)", marginBottom: 5 }}>
                                    {searchQuery.trim() ? "No companies match your search" : "Your directory is empty"}
                                </h3>
                                <p style={{ fontSize: "0.8rem", lineHeight: 1.5, marginBottom: searchQuery.trim() ? 0 : 14 }}>
                                    {searchQuery.trim() ? "Try another name, industry, email, phone, or location." : "Add a company to start organizing clients and contacts."}
                                </p>
                                {!searchQuery.trim() && (
                                    <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>
                                        <Plus size={15} /> Add your first company
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                {paginatedTree.map(({ company, level, hasChildren }) => (
                                    <CompanyNode
                                        key={company._id}
                                        node={company}
                                        level={level}
                                        hasChildren={hasChildren}
                                        isExpanded={searchQuery.trim().length > 0 || expandedCompanies.has(company._id)}
                                        onSelect={(company: Company) => {
                                            setSelected(company);
                                            setActiveTab("details");
                                        }}
                                        onEdit={handleEditCompany}
                                        onDelete={handleDeleteCompany}
                                        selectedId={selected?._id}
                                        selectedCompanyIds={selectedCompanyIds}
                                        toggleSelection={toggleSelection}
                                        toggleExpand={toggleExpand}
                                        isSelectDataMode={isSelectDataMode}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {!loading && visibleCompanyRows.length > 0 && (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "12px 14px", borderTop: "1px solid var(--color-border)" }}>
                            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                                Showing page <strong style={{ color: "var(--color-text)" }}>{displayPage}</strong> of {Math.max(totalPages, 1)}
                            </span>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <label htmlFor="companies-page-size" className="sr-only">Companies per page</label>
                                <select
                                    id="companies-page-size"
                                    className="select"
                                    aria-label="Companies per page"
                                    value={pageSize}
                                    onChange={(e) => setPageSize(Number(e.target.value))}
                                    style={{ width: 72, minHeight: 34, padding: "4px 8px", fontSize: "0.75rem" }}
                                >
                                    <option value={10}>10</option>
                                    <option value={20}>20</option>
                                    <option value={50}>50</option>
                                </select>
                                <button type="button" className="btn btn-secondary btn-xs" aria-label="First page" title="First page" disabled={displayPage <= 1} onClick={() => setCurrentPage(1)}>
                                    <ChevronsLeft size={15} />
                                </button>
                                <button type="button" className="btn btn-secondary btn-xs" aria-label="Previous page" title="Previous page" disabled={displayPage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}>
                                    <ChevronLeft size={15} />
                                </button>
                                <span style={{ minWidth: 52, textAlign: "center", fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                                    {displayPage} / {Math.max(totalPages, 1)}
                                </span>
                                <button type="button" className="btn btn-secondary btn-xs" aria-label="Next page" title="Next page" disabled={displayPage >= totalPages} onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}>
                                    <ChevronRight size={15} />
                                </button>
                                <button type="button" className="btn btn-secondary btn-xs" aria-label="Last page" title="Last page" disabled={displayPage >= totalPages} onClick={() => setCurrentPage(totalPages)}>
                                    <ChevronsRight size={15} />
                                </button>
                            </div>
                        </div>
                    )}
                </section>

                {/* Selected company profile */}
                <section
                    ref={detailsRef}
                    className={`card ${isMobileViewport && !selected ? "hidden lg:flex" : "flex"}`}
                    aria-label="Company profile"
                    style={{ flexDirection: "column", minWidth: 0, minHeight: 0, overflowY: "auto", padding: 0, position: "relative" }}
                >
                    {selected ? (
                        <>
                            {isMobileViewport && (
                                <div style={{ padding: "12px 16px 0" }}>
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        onClick={() => setSelected(null)}
                                        style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--color-text-secondary)" }}
                                    >
                                        <ArrowLeft size={16} /> Back to companies
                                    </button>
                                </div>
                            )}
                            <div style={{ padding: isMobileViewport ? 16 : 24 }}>
                                <CompanyDetailView
                                    company={selected}
                                    activeTab={activeTab}
                                    setActiveTab={setActiveTab}
                                    onAddContact={() => {
                                        setEditingContact(null);
                                        setContactForm({
                                            name: "",
                                            email: "",
                                            phone: "",
                                            phoneCountryCode: "+91",
                                            position: "",
                                            department: "",
                                            isPrimary: false,
                                            notes: ""
                                        });
                                        setShowContactForm(true);
                                    }}
                                    onEditContact={(contact: Contact) => {
                                        setEditingContact(contact);
                                        setContactForm({
                                            name: contact.name,
                                            email: contact.email || "",
                                            phone: contact.phone || "",
                                            phoneCountryCode: contact.phoneCountryCode || "+91",
                                            position: contact.position || "",
                                            department: contact.department || "",
                                            isPrimary: contact.isPrimary,
                                            notes: contact.notes || ""
                                        });
                                        setShowContactForm(true);
                                    }}
                                    onDeleteContact={handleDeleteContact}
                                    assignments={companyAssignments}
                                    loadingAssignments={loadingAssignments}
                                    onProjectClick={(pid: string) => navigate(`/assignments/${pid}`)}
                                />
                            </div>
                        </>
                    ) : (
                        <div style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 32 }}>
                            <div style={{ width: 72, height: 72, display: "grid", placeItems: "center", borderRadius: 22, background: "var(--color-primary-light)", color: "var(--color-primary)", marginBottom: 18 }}>
                                <Building2 size={32} />
                            </div>
                            <h3 style={{ fontWeight: 700, fontSize: "1.05rem", letterSpacing: "-0.01em", color: "var(--color-text)" }}>Choose a company</h3>
                            <p style={{ fontSize: "0.85rem", lineHeight: 1.6, color: "var(--color-text-secondary)", maxWidth: 340, marginTop: 8 }}>
                                Select an organization from the directory to review its details, contacts, address, and projects.
                            </p>
                            <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 18 }} onClick={() => { setEditingCompany(null); resetCompanyForm(); setShowCreate(true); }}>
                                <Plus size={15} /> Add Company
                            </button>
                        </div>
                    )}
                </section>
            </div>

            {showCreate && (
                <CreateCompanyModal
                    showCreate={showCreate}
                    setShowCreate={setShowCreate}
                    companies={companies}
                    companyForm={companyForm}
                    setCompanyForm={setCompanyForm}
                    handleCreate={handleCreateCompany}
                    resetForm={resetCompanyForm}
                    isEditing={!!editingCompany}
                />
            )}

            {showContactForm && selected && (
                <ContactModal
                    showContactForm={showContactForm}
                    setShowContactForm={setShowContactForm}
                    editingContact={editingContact}
                    contactForm={contactForm}
                    setContactForm={setContactForm}
                    handleSave={handleSaveContact}
                />
            )}

            {showImport && (
                <ImportModal
                    showImport={showImport}
                    setShowImport={setShowImport}
                    setImportResult={setImportResult}
                    importing={importing}
                    importResult={importResult}
                    fileInputRef={fileInputRef}
                    handleFileSelect={handleFileSelect}
                    handleDownloadSample={handleDownloadSample}
                />
            )}
        </div>
    );
};


export default ClientsPage;

const CompanyNode = ({ node, level, hasChildren, isExpanded, onSelect, onEdit, onDelete, selectedId, selectedCompanyIds, toggleSelection, toggleExpand, isSelectDataMode }: CompanyNodeProps) => {
    const isSelected = selectedId === node._id;
    const isChecked = selectedCompanyIds.has(node._id);
    const childCount = node.children?.length || 0;

    return (
        <div
            className={`company-node-row group ${isSelected ? "company-node-selected" : ""}`}
            style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 8px",
                paddingLeft: level * 16 + 8,
                borderRadius: 12,
                border: `1px solid ${isSelected ? "var(--color-primary)" : "transparent"}`,
                background: isSelected ? "var(--color-primary-light)" : "transparent",
                boxShadow: isSelected ? "inset 3px 0 0 var(--color-primary)" : "none",
                transition: "background 0.15s ease, border-color 0.15s ease",
            }}
        >
            {hasChildren ? (
                <button
                    type="button"
                    aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.name} subsidiaries`}
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(node._id)}
                    className="btn btn-ghost btn-xs"
                    style={{ width: 28, height: 28, padding: 0, flexShrink: 0, color: "var(--color-text-secondary)" }}
                >
                    {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
            ) : (
                <span style={{ width: 28, flexShrink: 0 }} />
            )}

            {isSelectDataMode && (
                <input
                    type="checkbox"
                    aria-label={`Select ${node.name}`}
                    checked={isChecked}
                    onChange={() => toggleSelection(node._id)}
                    style={{ margin: "0 3px", cursor: "pointer", flexShrink: 0 }}
                />
            )}

            <div
                role="button"
                tabIndex={0}
                aria-current={isSelected ? "true" : undefined}
                onClick={() => onSelect(node)}
                onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelect(node);
                    }
                }}
                className="flex min-w-0 flex-1 items-center gap-2 cursor-pointer"
            >
                <div style={{ width: 34, height: 34, display: "grid", placeItems: "center", borderRadius: 10, background: isSelected ? "var(--color-primary)" : "var(--color-surface-hover)", color: isSelected ? "white" : "var(--color-primary)", flexShrink: 0, fontSize: "0.85rem", fontWeight: 700 }}>
                    {(node.name || "?").trim().slice(0, 1).toUpperCase() || "?"}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "0.85rem", fontWeight: isSelected ? 700 : 600, color: "var(--color-text)" }}>
                            {node.name}
                        </span>
                        <span style={{ flexShrink: 0, fontSize: "0.58rem", color: node.parentCompanyId ? "var(--color-primary)" : "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: node.parentCompanyId ? "var(--color-primary-light)" : "var(--color-surface-hover)" }}>
                            {node.parentCompanyId ? "Subsidiary" : "Parent"}
                        </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3, minWidth: 0, fontSize: "0.7rem", color: "var(--color-text-tertiary)" }}>
                        {node.industry && <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{node.industry}</span>}
                        {hasChildren && <span style={{ flexShrink: 0 }}>{childCount} subsidiar{childCount === 1 ? "y" : "ies"}</span>}
                    </div>
                </div>
            </div>

            <div className="flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity">
                <button type="button" className="btn btn-secondary btn-xs" aria-label={`Edit ${node.name}`} title="Edit company" style={{ width: 28, height: 28, padding: 0 }} onClick={() => onEdit(node)}>
                    <Edit2 size={13} />
                </button>
                <button type="button" className="btn btn-secondary btn-xs" aria-label={`Delete ${node.name}`} title="Delete company" style={{ width: 28, height: 28, padding: 0, color: "var(--color-error)" }} onClick={() => onDelete(node._id)}>
                    <Trash2 size={13} />
                </button>
            </div>
        </div>
    );
};

const CompanyDetailView = ({ company, activeTab, setActiveTab, onAddContact, onEditContact, onDeleteContact, assignments, loadingAssignments, onProjectClick }: any) => (
    <div>
        <div style={{ marginBottom: 24, paddingBottom: 20, borderBottom: "1px solid var(--color-border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 14, minWidth: 0 }}>
                    <div style={{ width: 52, height: 52, display: "grid", placeItems: "center", borderRadius: 14, background: "var(--color-primary-light)", color: "var(--color-primary)", flexShrink: 0 }}>
                        <Building2 size={26} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                        <h2 style={{ fontSize: "1.45rem", fontWeight: 750, letterSpacing: "-0.02em", marginBottom: 4, color: "var(--color-text)", lineHeight: 1.2, overflowWrap: "anywhere" }}>
                            {company.name}
                        </h2>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            {company.industry && <span style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }}>{company.industry}</span>}
                            {company.parentCompanyId && <span style={{ fontSize: "0.58rem", color: "var(--color-primary)", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "var(--color-primary-light)" }}>Subsidiary</span>}
                        </div>
                    </div>
                </div>
                <span className="badge" style={{
                    background: company.status === "active" ? "#22c55e22" : "#ef444422",
                    color: company.status === "active" ? "#22c55e" : "#ef4444",
                    padding: "5px 12px",
                    borderRadius: 20,
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    textTransform: "capitalize",
                }}>
                    {company.status}
                </span>
            </div>

            {(company.website || company.email || company.phone) && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 22px", fontSize: "0.875rem", color: "var(--color-text-secondary)" }}>
                    {company.website && (
                        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                            <Globe size={15} style={{ color: "var(--color-primary)", flexShrink: 0 }} />
                            <a href={company.website} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {company.website.replace(/^https?:\/\//, "")}
                            </a>
                        </div>
                    )}
                    {company.email && (
                        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                            <Mail size={15} style={{ color: "var(--color-primary)", flexShrink: 0 }} />
                            <a href={`mailto:${company.email}`} style={{ color: "inherit" }}>{company.email}</a>
                        </div>
                    )}
                    {company.phone && (
                        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                            <Phone size={15} style={{ color: "var(--color-primary)", flexShrink: 0 }} />
                            {(company.phoneCountryCode || "") + " " + company.phone}
                        </div>
                    )}
                </div>
            )}
        </div>

        <div style={{ display: "flex", gap: 2, marginBottom: 24, borderBottom: "1px solid var(--color-border)", overflowX: "auto" }} role="tablist">
            {[
                { key: "details", label: "Info", icon: Building2, count: 0 },
                { key: "contacts", label: "Contacts", icon: Users, count: company.contacts?.length || 0 },
                { key: "projects", label: "Projects", icon: FolderKanban, count: 0 },
            ].map(({ key, label, icon: Icon, count }) => {
                const active = activeTab === key;
                return (
                    <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(key)}
                        style={{
                            display: "flex", alignItems: "center", gap: 7,
                            padding: "10px 14px", border: "none", background: "transparent",
                            borderBottom: `2px solid ${active ? "var(--color-primary)" : "transparent"}`,
                            color: active ? "var(--color-primary)" : "var(--color-text-secondary)",
                            fontSize: "0.85rem", fontWeight: active ? 650 : 500, cursor: "pointer",
                            marginBottom: -1, whiteSpace: "nowrap",
                        }}
                    >
                        <Icon size={15} />{label}
                        {count > 0 && (
                            <span style={{ background: active ? "var(--color-primary-light)" : "var(--color-surface-hover)", color: active ? "var(--color-primary)" : "var(--color-text-tertiary)", padding: "1px 8px", borderRadius: 10, fontSize: "0.72rem", fontWeight: 600 }}>
                                {count}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>

        {activeTab === "details" && (
            <div style={{ display: "grid", gap: 20 }}>
                <section>
                    <h4 style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-tertiary)", marginBottom: 8 }}>About</h4>
                    {company.description ? (
                        <p style={{ fontSize: "0.9rem", lineHeight: 1.65, color: "var(--color-text-secondary)", whiteSpace: "pre-wrap" }}>{company.description}</p>
                    ) : (
                        <p style={{ fontSize: "0.85rem", color: "var(--color-text-tertiary)", fontStyle: "italic" }}>No description added yet.</p>
                    )}
                </section>

                {company.address && (company.address.street || company.address.city || company.address.state || company.address.country || company.address.postalCode) && (
                    <section>
                        <h4 style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-tertiary)", marginBottom: 8 }}>Address</h4>
                        <p style={{ fontSize: "0.88rem", lineHeight: 1.55, color: "var(--color-text-secondary)" }}>
                            {[company.address.street, company.address.city, company.address.state, company.address.postalCode, company.address.country].filter(Boolean).join(", ")}
                        </p>
                    </section>
                )}
                {/* {company.childCompanies && company.childCompanies.length > 0 && (
                    <div style={{ marginBottom: 24 }}>
                        <h4 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                            <ChevronRight size={16} />Subsidiary Companies ({company.childCompanies.length})
                        </h4>
                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {company.childCompanies.map((child: Company, idx: number) => {
                                const isLast = idx === company.childCompanies.length - 1;
                                return (
                                    <div key={child._id} style={{ position: "relative", display: "flex", alignItems: "center" }}>
                                        {/* Vertical & Horizontal Branching Line 
                                        <div style={{
                                            position: "absolute",
                                            left: 0,
                                            top: 0,
                                            bottom: isLast ? "50%" : "-4px",
                                            borderLeft: "2px solid var(--color-border)",
                                            borderBottom: isLast ? "2px solid var(--color-border)" : "none",
                                            borderBottomLeftRadius: isLast ? "8px" : "0",
                                            width: isLast ? "20px" : "0"
                                        }} />
                                        {!isLast && (
                                            <div style={{
                                                position: "absolute",
                                                left: 0,
                                                top: "50%",
                                                width: "20px",
                                                borderTop: "2px solid var(--color-border)",
                                            }} />
                                        )}
                                        <div className="card" style={{ padding: "10px 14px", fontSize: "0.9rem", marginLeft: "24px", flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
                                            <Building2 size={16} style={{ marginRight: 6, opacity: 0.7 }} />
                                            <span style={{ flex: 1 }}>{child.name}</span>
                                            {child.industry && <span style={{ fontSize: "0.8rem", opacity: 0.6 }}>{child.industry}</span>}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )} */}
                <section>
                    <h4 style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-tertiary)", marginBottom: 8 }}>Organization</h4>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
                        <div className="card" style={{ padding: 14, minWidth: 0 }}>
                            <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--color-text-tertiary)" }}>Contacts</div>
                            <div style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--color-text)", marginTop: 4 }}>{company.contacts?.length || 0}</div>
                            <div style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)", marginTop: 2 }}>people listed</div>
                        </div>
                        <div className="card" style={{ padding: 14, minWidth: 0 }}>
                            <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--color-text-tertiary)" }}>Subsidiaries</div>
                            <div style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--color-text)", marginTop: 4 }}>{company.childCompanies?.length || 0}</div>
                            <div style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)", marginTop: 2 }}>nested organizations</div>
                        </div>
                        <div className="card" style={{ padding: 14, minWidth: 0 }}>
                            <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--color-text-tertiary)" }}>Primary contact</div>
                            <div style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--color-text)", marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{((company.contacts || []).find((c: Contact) => c.isPrimary) as Contact | undefined)?.name || "—"}</div>
                            <div style={{ fontSize: "0.72rem", color: "var(--color-text-tertiary)", marginTop: 2 }}>marked primary</div>
                        </div>
                    </div>
                </section>
            </div>
        )}

        {activeTab === "contacts" && (
            <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                    <h4 style={{ fontSize: "0.95rem", fontWeight: 700, letterSpacing: "-0.01em", color: "var(--color-text)" }}>Contact Persons</h4>
                    <button type="button" className="btn btn-primary btn-sm" onClick={onAddContact} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <Plus size={16} />Add Contact
                    </button>
                </div>

                {company.contacts && company.contacts.length > 0 ? (
                    <div style={{ display: "grid", gap: 10 }}>
                        {[...(company.contacts || [])].sort((a, b) => (a.isPrimary === b.isPrimary ? 0 : a.isPrimary ? -1 : 1)).map((contact: Contact) => (
                            <div key={contact._id} className="card" style={{
                                padding: 16,
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: 12,
                                borderLeft: contact.isPrimary ? "3px solid var(--color-primary)" : "3px solid transparent",
                            }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                                        <span style={{ fontWeight: 650, color: "var(--color-text)" }}>{contact.name}</span>
                                        {contact.isPrimary && (
                                            <span style={{ fontSize: "0.68rem", background: "var(--color-primary)", color: "white", padding: "2px 7px", borderRadius: 4, fontWeight: 600 }}>
                                                Primary
                                            </span>
                                        )}
                                    </div>
                                    <div style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)", display: "flex", flexWrap: "wrap", gap: 10 }}>
                                        {contact.position && <span>{contact.position}</span>}
                                        {contact.position && contact.department && <span style={{ color: "var(--color-text-tertiary)" }}>·</span>}
                                        {contact.department && <span>{contact.department}</span>}
                                    </div>
                                    <div style={{ fontSize: "0.83rem", color: "var(--color-text-secondary)", marginTop: 8, display: "flex", flexWrap: "wrap", gap: 14 }}>
                                        {contact.email && (
                                            <a href={`mailto:${contact.email}`} style={{ display: "flex", alignItems: "center", gap: 5, color: "inherit" }}>
                                                <Mail size={12} />{contact.email}
                                            </a>
                                        )}
                                        {contact.phone && (
                                            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                                                <Phone size={12} />{(contact.phoneCountryCode || "") + " " + contact.phone}
                                            </span>
                                        )}
                                    </div>
                                    {contact.notes && (
                                        <p style={{ fontSize: "0.8rem", color: "var(--color-text-tertiary)", marginTop: 8, lineHeight: 1.5 }}>
                                            {contact.notes}
                                        </p>
                                    )}
                                </div>
                                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                                    <button type="button" className="btn btn-secondary btn-xs" aria-label={`Edit ${contact.name}`} title="Edit contact" onClick={() => onEditContact(contact)} style={{ padding: "4px 8px" }}>
                                        <Edit2 size={12} />
                                    </button>
                                    <button type="button" className="btn btn-secondary btn-xs" aria-label={`Delete ${contact.name}`} title="Delete contact" onClick={() => onDeleteContact(contact._id)} style={{ padding: "4px 8px", color: "#ef4444" }}>
                                        <Trash2 size={12} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div style={{ textAlign: "center", padding: "40px 20px", border: "1px dashed var(--color-border)", borderRadius: 14 }}>
                        <Users size={42} style={{ margin: "0 auto 12px", opacity: 0.35 }} />
                        <h4 style={{ fontWeight: 700, color: "var(--color-text)", marginBottom: 4 }}>No contacts yet</h4>
                        <p style={{ fontSize: "0.82rem", color: "var(--color-text-secondary)", marginBottom: 14, maxWidth: 300, marginLeft: "auto", marginRight: "auto", lineHeight: 1.5 }}>
                            Add contacts to keep key people, roles, and reachability in one place.
                        </p>
                        <button type="button" className="btn btn-primary btn-sm" onClick={onAddContact}>
                            Add your first contact
                        </button>
                    </div>
                )}
            </div>
        )}


        {activeTab === "projects" && (
            <div>
                {loadingAssignments ? (
                    <div style={{ textAlign: 'center', padding: 40, color: "var(--color-text-secondary)" }}>Loading projects…</div>
                ) : assignments.length > 0 ? (
                    <div style={{ display: 'grid', gap: 12 }}>
                        {assignments.map((a: any) => (
                            <div
                                key={a._id}
                                className="card"
                                role="button"
                                tabIndex={0}
                                style={{ padding: '16px 20px', cursor: 'pointer' }}
                                onClick={() => onProjectClick(a._id)}
                                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onProjectClick(a._id); } }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                                            <span style={{ fontSize: '0.9375rem', fontWeight: 650, color: "var(--color-text)" }}>{a.title}</span>
                                            {a.isRecurring && <span className="badge" style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)', fontSize: '0.65rem', fontWeight: 600 }}>Recurring</span>}
                                            <span style={{
                                                fontSize: '0.62rem', padding: '2px 8px', borderRadius: 4, fontWeight: 700, textTransform: 'uppercase', letterSpacing: "0.03em",
                                                background: a.priority === 'urgent' ? '#fee2e2' : a.priority === 'high' ? '#fff7ed' : '#f0f9ff',
                                                color: a.priority === 'urgent' ? '#ef4444' : a.priority === 'high' ? '#f97316' : '#0ea5e9'
                                            }}>
                                                {a.priority}
                                            </span>
                                        </div>
                                        <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                                            {a.dueDate && new Date(a.dueDate).getFullYear() > 1970
                                                ? `Due ${new Date(a.dueDate).toLocaleDateString()}`
                                                : 'No due date'} · Status: <span style={{ textTransform: 'capitalize', color: "var(--color-text)" }}>{a.status.replace('_', ' ')}</span>
                                        </div>
                                    </div>
                                    <ChevronRight size={18} style={{ opacity: 0.35, flexShrink: 0 }} />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div style={{ textAlign: 'center', padding: '40px 20px', border: "1px dashed var(--color-border)", borderRadius: 14 }}>
                        <FolderKanban size={42} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
                        <h4 style={{ fontWeight: 700, color: "var(--color-text)", marginBottom: 4 }}>No projects yet</h4>
                        <p style={{ fontSize: "0.82rem", color: "var(--color-text-secondary)" }}>No projects found for this company.</p>
                    </div>
                )}
            </div>
        )}
    </div>
);

const CreateCompanyModal = ({
    setShowCreate, companies, companyForm, setCompanyForm, handleCreate, resetForm, isEditing }: any) => {

    // Filter to only show parent/root companies (those with no parentCompanyId)
    const parentCompanies = companies.filter((c: Company) => !c.parentCompanyId);

    const phoneRules: Record<string, { min: number; max: number }> = {
        "+91": { min: 10, max: 10 }, // India
        "+1": { min: 10, max: 10 },  // US
        "+44": { min: 10, max: 10 }, // UK
        "+61": { min: 9, max: 9 },   // Australia
        "+971": { min: 9, max: 9 },  // UAE
        "+65": { min: 8, max: 8 },   // Singapore
        "+33": { min: 9, max: 9 },   // France
        "+81": { min: 10, max: 10 }, // Japan
        "+49": { min: 10, max: 12 }, // Germany (variable)
    };

    const rule =
        phoneRules[companyForm.phoneCountryCode] || { min: 6, max: 15 };

    const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const digitsOnly = e.target.value
            .replace(/\D/g, "")
            .slice(0, rule.max);

        setCompanyForm({
            ...companyForm,
            phone: digitsOnly,
        });
    };

    const handleCompanyTypeChange = (type: "parent" | "child") => {
        setCompanyForm({
            ...companyForm,
            companyType: type,
            // Clear parentCompanyId when switching to parent type
            parentCompanyId: type === "parent" ? "" : companyForm.parentCompanyId,
        });
    };

    return (
        <Modal isOpen={true} onClose={() => { setShowCreate(false); resetForm(); }} zIndex={4950}>
            <div
                className="card animate-fade-in"
                style={{
                    padding: 0,
                    width: '100%',
                    maxWidth: "min(650px, calc(100vw - 32px))",
                    maxHeight: "90vh",
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    borderRadius: '16px',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
                }}
            >
                {/* Header */}
                <div style={{
                    padding: '20px 24px',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: 'var(--color-surface)'
                }}>
                    <div>
                        <h3 style={{ fontSize: "1.25rem", fontWeight: 700, letterSpacing: "-0.02em", color: 'var(--color-text)' }}>
                            {isEditing ? 'Edit Company' : 'Create New Company'}
                        </h3>
                        <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
                            {isEditing ? 'Update your company details' : 'Add a new company to your network'}
                        </p>
                    </div>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => { setShowCreate(false); resetForm(); }}
                        style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
                        aria-label="Close"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <form
                    onSubmit={handleCreate}
                    style={{
                        flex: 1,
                        overflowY: "auto",
                        padding: '24px',
                        display: "flex",
                        flexDirection: "column",
                        gap: '24px'
                    }}
                >
                    {/* Section: Company Type */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <label style={{ fontSize: "0.875rem", fontWeight: 600, color: 'var(--color-text)' }}>
                            Select Company Type
                        </label>
                        <div style={{ display: "grid", gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                            <button
                                type="button"
                                onClick={() => handleCompanyTypeChange("parent")}
                                style={{
                                    padding: "16px",
                                    borderRadius: '12px',
                                    border: companyForm.companyType === "parent"
                                        ? "2px solid var(--color-primary)"
                                        : "1px solid var(--color-border)",
                                    background: companyForm.companyType === "parent"
                                        ? "var(--color-primary-light)"
                                        : "var(--color-surface)",
                                    cursor: "pointer",
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    gap: "8px",
                                    transition: "all 0.2s ease",
                                    textAlign: 'center'
                                }}
                            >
                                <Building2 size={24} style={{ color: companyForm.companyType === "parent" ? "var(--color-primary)" : "var(--color-text-tertiary)" }} />
                                <div>
                                    <span style={{ fontSize: "0.9375rem", fontWeight: 600, display: 'block' }}>Parent Company</span>
                                    <span style={{ fontSize: "0.75rem", color: "var(--color-text-tertiary)" }}>Top-level organization</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleCompanyTypeChange("child")}
                                style={{
                                    padding: "16px",
                                    borderRadius: '12px',
                                    border: companyForm.companyType === "child"
                                        ? "2px solid var(--color-primary)"
                                        : "1px solid var(--color-border)",
                                    background: companyForm.companyType === "child"
                                        ? "var(--color-primary-light)"
                                        : "var(--color-surface)",
                                    cursor: "pointer",
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    gap: "8px",
                                    transition: "all 0.2s ease",
                                    textAlign: 'center'
                                }}
                            >
                                <Building size={24} style={{ color: companyForm.companyType === "child" ? "var(--color-primary)" : "var(--color-text-tertiary)" }} />
                                <div>
                                    <span style={{ fontSize: "0.9375rem", fontWeight: 600, display: 'block' }}>Child Company</span>
                                    <span style={{ fontSize: "0.75rem", color: "var(--color-text-tertiary)" }}>Subsidiary of another</span>
                                </div>
                            </button>
                        </div>
                    </div>

                    {/* Section: Basic Info */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ width: 4, height: 14, borderRadius: 2, background: 'var(--color-primary)' }}></span>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-primary)', letterSpacing: '0.05em' }}>General Information</span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
                            <div>
                                <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>Company Name *</label>
                                <input
                                    className="input"
                                    placeholder="Enter company name"
                                    required
                                    value={companyForm.name}
                                    onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                                />
                            </div>

                            {companyForm.companyType === "child" && (
                                <div className="animate-fade-in">
                                    <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>
                                        Select Parent Company *
                                    </label>
                                    <select
                                        className="select"
                                        value={companyForm.parentCompanyId}
                                        onChange={(e) => setCompanyForm({ ...companyForm, parentCompanyId: e.target.value })}
                                        required
                                    >
                                        <option value="">Choose a parent company</option>
                                        {parentCompanies.map((c: Company) => (
                                            <option key={c._id} value={c._id}>{c.name}</option>
                                        ))}
                                    </select>
                                    {parentCompanies.length === 0 && (
                                        <p style={{ fontSize: "0.75rem", color: "var(--color-danger)", marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                            <X size={12} /> No parent companies found.
                                        </p>
                                    )}
                                </div>
                            )}

                            <div>
                                <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>Industry</label>
                                <input
                                    className="input"
                                    placeholder="e.g., Technology, Healthcare"
                                    value={companyForm.industry}
                                    onChange={(e) => setCompanyForm({ ...companyForm, industry: e.target.value })}
                                />
                            </div>
                        </div>

                        <div>
                            <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>Description</label>
                            <textarea
                                className="input"
                                placeholder="Tell us about the company..."
                                value={companyForm.description}
                                onChange={(e) => setCompanyForm({ ...companyForm, description: e.target.value })}
                                style={{ minHeight: '80px', resize: 'vertical' }}
                            />
                        </div>
                    </div>

                    {/* Section: Contact Details */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ width: 4, height: 14, borderRadius: 2, background: 'var(--color-primary)' }}></span>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-primary)', letterSpacing: '0.05em' }}>Contact Details</span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                            <div>
                                <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>Company Email</label>
                                <div style={{ position: 'relative' }}>
                                    <Mail size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-tertiary)' }} />
                                    <input
                                        className="input"
                                        type="email"
                                        placeholder="email@example.com"
                                        value={companyForm.email}
                                        onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                                        style={{ paddingLeft: '40px' }}
                                    />
                                </div>
                            </div>

                            <div>
                                <label
                                    style={{
                                        fontSize: "0.8125rem",
                                        fontWeight: 500,
                                        marginBottom: "6px",
                                        display: "block",
                                        color: "var(--color-text-secondary)",
                                    }}
                                >
                                    Phone Number
                                </label>

                                <div style={{ display: "flex", gap: "8px" }}>
                                    <select
                                        className="select"
                                        value={companyForm.phoneCountryCode || "+91"}
                                        onChange={(e) =>
                                            setCompanyForm({
                                                ...companyForm,
                                                phoneCountryCode: e.target.value,
                                                phone: "", // reset phone when country changes
                                            })
                                        }
                                        style={{
                                            width: "100px",
                                            flexShrink: 0,
                                            paddingLeft: "8px",
                                            paddingRight: "24px",
                                        }}
                                    >
                                        <option value="+91">🇮🇳 +91</option>
                                        <option value="+1">🇺🇸 +1</option>
                                        <option value="+44">🇬🇧 +44</option>
                                        <option value="+61">🇦🇺 +61</option>
                                        <option value="+971">🇦🇪 +971</option>
                                        <option value="+65">🇸🇬 +65</option>
                                        <option value="+33">🇫🇷 +33</option>
                                        <option value="+81">🇯🇵 +81</option>
                                        <option value="+49">🇩🇪 +49</option>
                                    </select>

                                    <input
                                        className="input"
                                        placeholder="Phone"
                                        value={companyForm.phone || ""}
                                        maxLength={rule.max}
                                        onChange={handlePhoneChange}
                                        style={{ flex: 1 }}
                                    />
                                </div>

                                {/* Validation Message */}
                                {companyForm.phone && companyForm.phone.length < rule.max && (
                                    <p
                                        style={{
                                            fontSize: "0.75rem",
                                            color: "var(--color-danger)",
                                            marginTop: "4px",
                                        }}
                                    >
                                        {rule.max - companyForm.phone.length} digits remaining
                                    </p>
                                )}
                            </div>
                        </div>

                        <div>
                            <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>Website</label>
                            <div style={{ position: 'relative' }}>
                                <Globe size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-tertiary)' }} />
                                <input
                                    className="input"
                                    placeholder="https://www.example.com"
                                    value={companyForm.website}
                                    onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                                    style={{ paddingLeft: '40px' }}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Section: Address */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ width: 4, height: 14, borderRadius: 2, background: 'var(--color-primary)' }}></span>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-primary)', letterSpacing: '0.05em' }}>Address Info</span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
                            <div>
                                <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>Street Address</label>
                                <input
                                    className="input"
                                    placeholder="Street, Building, etc."
                                    value={companyForm.address.street}
                                    onChange={(e) => setCompanyForm({ ...companyForm, address: { ...companyForm.address, street: e.target.value } })}
                                />
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '16px' }}>
                                <div>
                                    <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>City</label>
                                    <input
                                        className="input"
                                        placeholder="City"
                                        value={companyForm.address.city}
                                        onChange={(e) => setCompanyForm({ ...companyForm, address: { ...companyForm.address, city: e.target.value } })}
                                    />
                                </div>
                                <div>
                                    <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>State / Province</label>
                                    <input
                                        className="input"
                                        placeholder="State"
                                        value={companyForm.address.state}
                                        onChange={(e) => setCompanyForm({ ...companyForm, address: { ...companyForm.address, state: e.target.value } })}
                                    />
                                </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '16px' }}>
                                <div>
                                    <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>Postal Code</label>
                                    <input
                                        className="input"
                                        placeholder="ZIP / Postal Code"
                                        value={companyForm.address.postalCode}
                                        onChange={(e) => setCompanyForm({ ...companyForm, address: { ...companyForm.address, postalCode: e.target.value } })}
                                    />
                                </div>
                                <div>
                                    <label style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: '6px', display: "block", color: 'var(--color-text-secondary)' }}>Country</label>
                                    <input
                                        className="input"
                                        placeholder="Country"
                                        value={companyForm.address.country}
                                        onChange={(e) => setCompanyForm({ ...companyForm, address: { ...companyForm.address, country: e.target.value } })}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </form>

                {/* Footer */}
                <div style={{
                    padding: '16px 24px',
                    borderTop: '1px solid var(--color-border)',
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: '12px',
                    background: 'var(--color-surface)'
                }}>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => { setShowCreate(false); resetForm(); }}
                        style={{ padding: '10px 20px' }}
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        className="btn btn-primary"
                        onClick={(e) => {
                            e.preventDefault();
                            handleCreate(e as any);
                        }}
                        style={{ padding: '10px 24px', boxShadow: '0 4px 6px -1px rgba(99, 102, 241, 0.4)' }}
                    >
                        {isEditing ? 'Update Company' : 'Create Company'}
                    </button>
                </div>
            </div>
        </Modal>
    );
};

const ContactModal = ({ 
    setShowContactForm, editingContact, contactForm, setContactForm, handleSave }: any) => (
    <Modal isOpen={true} onClose={() => setShowContactForm(false)} zIndex={4950}>
        <div className="card" style={{ padding: 24, width: 'min(560px, calc(100vw - 32px))', maxHeight: '90vh', overflowY: 'auto', borderRadius: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
                <div>
                    <h3 style={{ fontSize: "1.2rem", fontWeight: 700, letterSpacing: "-0.01em", color: "var(--color-text)" }}>{editingContact ? "Edit Contact" : "Add Contact"}</h3>
                    <p style={{ fontSize: "0.82rem", color: "var(--color-text-secondary)", marginTop: 4 }}>Contact person for this company.</p>
                </div>
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => setShowContactForm(false)} aria-label="Close">
                    <X size={16} />
                </button>
            </div>

            <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div>
                    <label style={{ fontSize: "0.85rem", fontWeight: 500, marginBottom: 4, display: "block" }}>Name *</label>
                    <input
                        className="input"
                        placeholder="Contact name"
                        required
                        value={contactForm.name}
                        onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div>
                        <label style={{ fontSize: "0.85rem", fontWeight: 500, marginBottom: 4, display: "block" }}>Email</label>
                        <input
                            className="input"
                            type="email"
                            placeholder="email@example.com"
                            value={contactForm.email}
                            onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                        />
                    </div>
                    <div>
                        <label style={{ fontSize: "0.85rem", fontWeight: 500, marginBottom: 4, display: "block" }}>Phone</label>
                        <div style={{ display: "flex", gap: "8px" }}>
                            <select
                                className="select"
                                value={contactForm.phoneCountryCode || "+91"}
                                onChange={(e) => setContactForm({ ...contactForm, phoneCountryCode: e.target.value })}
                                style={{ width: "80px", flexShrink: 0, padding: "4px 8px", fontSize: "0.85rem" }}
                            >
                                <option value="+91">+91</option>
                                <option value="+1">+1</option>
                                <option value="+44">+44</option>
                                <option value="+61">+61</option>
                                <option value="+971">+971</option>
                                <option value="+65">+65</option>
                                <option value="+33">+33</option>
                                <option value="+81">+81</option>
                                <option value="+49">+49</option>
                            </select>
                            <input
                                className="input"
                                placeholder="Phone number"
                                value={contactForm.phone}
                                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value.replace(/\D/g, "") })}
                                style={{ flex: 1 }}
                            />
                        </div>
                    </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div>
                        <label style={{ fontSize: "0.85rem", fontWeight: 500, marginBottom: 4, display: "block" }}>Position</label>
                        <input
                            className="input"
                            placeholder="e.g., Manager"
                            value={contactForm.position}
                            onChange={(e) => setContactForm({ ...contactForm, position: e.target.value })}
                        />
                    </div>
                    <div>
                        <label style={{ fontSize: "0.85rem", fontWeight: 500, marginBottom: 4, display: "block" }}>Department</label>
                        <input
                            className="input"
                            placeholder="e.g., Sales"
                            value={contactForm.department}
                            onChange={(e) => setContactForm({ ...contactForm, department: e.target.value })}
                        />
                    </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input
                        type="checkbox"
                        id="isPrimary"
                        checked={contactForm.isPrimary}
                        onChange={(e) => setContactForm({ ...contactForm, isPrimary: e.target.checked })}
                    />
                    <label htmlFor="isPrimary" style={{ fontSize: "0.9rem" }}>Primary Contact</label>
                </div>

                <div>
                    <label style={{ fontSize: "0.85rem", fontWeight: 500, marginBottom: 4, display: "block" }}>Notes</label>
                    <textarea
                        className="input"
                        placeholder="Additional notes"
                        rows={3}
                        value={contactForm.notes}
                        onChange={(e) => setContactForm({ ...contactForm, notes: e.target.value })}
                    />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                    <button type="button" className="btn btn-secondary" onClick={() => setShowContactForm(false)}>Cancel</button>
                    <button type="submit" className="btn btn-primary">{editingContact ? "Update" : "Add"} Contact</button>
                </div>
            </form>
        </div>
    </Modal>
);

const ImportModal = ({
    // showImport,
    setShowImport, setImportResult, importing, importResult, fileInputRef, handleFileSelect, handleDownloadSample }: any) => {
    const handleDropzoneClick = () => {
        fileInputRef.current?.click();
    };

    return (
        <Modal isOpen={true} onClose={() => { setShowImport(false); setImportResult(null); }} zIndex={4950}>
            <div className="card" style={{ padding: 24, width: 'min(560px, calc(100vw - 32px))', maxHeight: '90vh', overflowY: 'auto', borderRadius: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
                    <div>
                        <h3 style={{ fontSize: "1.2rem", fontWeight: 700, letterSpacing: "-0.01em", color: "var(--color-text)" }}>Import Companies</h3>
                        <p style={{ fontSize: "0.82rem", color: "var(--color-text-secondary)", marginTop: 4 }}>Bulk-add or update companies from an Excel file.</p>
                    </div>
                    <button type="button" className="btn btn-secondary btn-xs" onClick={() => { setShowImport(false); setImportResult(null); }} aria-label="Close">
                        <X size={16} />
                    </button>
                </div>

                {!importResult ? (
                    <>
                        <div
                            style={{ border: "1.5px dashed var(--color-border)", borderRadius: 14, padding: "32px 24px", textAlign: "center", marginBottom: 16, cursor: 'pointer', background: "var(--color-surface-hover)" }}
                            onClick={handleDropzoneClick}
                        >
                            <Upload size={44} style={{ margin: "0 auto 12px", color: "var(--color-primary)", opacity: 0.7 }} />
                            <p style={{ fontWeight: 600, marginBottom: 4, color: "var(--color-text)" }}>{importing ? 'Importing…' : 'Click to select an Excel file'}</p>
                            <p style={{ fontSize: "0.82rem", color: "var(--color-text-secondary)" }}>Supports .xlsx and .xls formats</p>
                            <button
                                type="button"
                                className="btn btn-link btn-xs"
                                style={{ marginTop: 12, color: 'var(--color-primary)', textDecoration: 'underline', fontWeight: 600 }}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleDownloadSample();
                                }}
                            >
                                <Download size={16} style={{ marginRight: 4 }} /> Download Sample Format
                            </button>
                        </div>

                        <input
                            type="file"
                            ref={fileInputRef}
                            onChange={handleFileSelect}
                            accept=".xlsx,.xls"
                            style={{ display: 'none' }}
                            disabled={importing}
                        />

                        <div style={{ background: "var(--color-surface-hover)", padding: 16, borderRadius: 8, marginBottom: 16 }}>
                            <h4 style={{ fontSize: "0.9rem", fontWeight: 600, marginBottom: 12 }}>Import Instructions:</h4>
                            <ul style={{ fontSize: "0.8rem", opacity: 0.8, paddingLeft: 18, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <li>The first row of your Excel file must be the <b>Header Row</b>.</li>
                                <li><b>Company Name</b> is the only mandatory field for creates.</li>
                                <li>If a company name exists, it will be <b>updated</b> with the new info.</li>
                                <li>"Is Primary" supports values like: <i>True, Yes, 1</i>.</li>
                            </ul>

                            <h4 style={{ fontSize: "0.85rem", fontWeight: 600, marginBottom: 8, color: 'var(--color-primary)' }}>Supported Column Headers:</h4>
                            <div style={{ fontSize: "0.75rem", opacity: 0.7, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 12px" }}>
                                <span>• Company Name *</span>
                                <span>• Parent Company</span>
                                <span>• Industry</span>
                                <span>• Description</span>
                                <span>• Website</span>
                                <span>• Company Email</span>
                                <span>• Company Phone</span>
                                <span>• Street / City / State</span>
                                <span>• Country / Postal Code</span>
                                <span>• Status (Active/Inactive)</span>
                                <span>• Contact Name</span>
                                <span>• Contact Email</span>
                                <span>• Contact Phone</span>
                                <span>• Position / Designation</span>
                                <span>• Department</span>
                                <span>• Is Primary (Yes/No)</span>
                                <span>• Notes</span>
                            </div>
                        </div>

                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                            <button type="button" className="btn btn-secondary" onClick={() => { setShowImport(false); setImportResult(null); }}>
                                Cancel
                            </button>
                        </div>
                    </>
                ) : (
                    <div>
                        <div style={{ marginBottom: 16 }}>
                            <div style={{ display: "flex", gap: 16, marginBottom: 12 }}>
                                <div style={{ flex: 1, padding: 12, background: "#22c55e22", borderRadius: 6, textAlign: "center" }}>
                                    <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#22c55e" }}>{importResult.created}</div>
                                    <div style={{ fontSize: "0.85rem", color: "#22c55e" }}>Created</div>
                                </div>
                                <div style={{ flex: 1, padding: 12, background: "#3b82f622", borderRadius: 6, textAlign: "center" }}>
                                    <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#3b82f6" }}>{importResult.updated}</div>
                                    <div style={{ fontSize: "0.85rem", color: "#3b82f6" }}>Updated</div>
                                </div>
                            </div>
                        </div>

                        {importResult.errors && importResult.errors.length > 0 && (
                            <div style={{ marginBottom: 16, maxHeight: 200, overflowY: "auto", background: "#ef444411", padding: 12, borderRadius: 6 }}>
                                <h4 style={{ fontSize: "0.9rem", fontWeight: 600, color: "#ef4444", marginBottom: 8 }}>Errors ({importResult.errors.length})</h4>
                                <ul style={{ fontSize: "0.8rem", margin: 0, paddingLeft: 16 }}>
                                    {importResult.errors.map((err: string, idx: number) => (
                                        <li key={idx} style={{ marginBottom: 4 }}>{err}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                            <button type="button" className="btn btn-secondary" onClick={() => { setShowImport(false); setImportResult(null); }}>
                                Close
                            </button>
                            <button type="button" className="btn btn-primary" onClick={() => { setShowImport(false); setImportResult(null); }}>
                                Import Another File
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
};