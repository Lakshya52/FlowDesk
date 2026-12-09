import React, { useState, useEffect } from "react";
import axios from "axios";
import api from "../lib/api";
import {
    Mail,
    Building2,
    Search,
    X,
    CheckCircle2,
    AlertCircle,
    Users,
    UserRound,
    ChevronDown,
    ChevronRight,
    Send,
} from "lucide-react";

import { useQuery } from '@tanstack/react-query';

interface Company {
    _id: string;
    name: string;
    email?: string;
    industry?: string;
    status: string;
    parentCompanyId?: string | null;
    children?: Company[];
    contacts?: Contact[];
}

interface Contact {
    _id: string;
    name: string;
    email?: string;
    position?: string;
    department?: string;
}

interface Recipient {
    key: string;
    type: "company" | "contact";
    id: string;
    companyId: string;
    companyName: string;
    name: string;
    email: string;
    detail: string;
}

const BulkEmailPage: React.FC = () => {
    const { data: companiesData, isLoading: loading } = useQuery({
        queryKey: ['companies'],
        queryFn: async () => {
            const { data } = await api.get("/companies");
            return data.companies || [];
        },
        staleTime: Infinity,
    });

    const companies = React.useMemo(() => {
        const allCompanies: Company[] = [];
        const flatten = (list: Company[]) => {
            list.forEach(c => {
                allCompanies.push(c);
                if (c.children && c.children.length > 0) {
                    flatten(c.children);
                }
            });
        };
        flatten(companiesData || []);
        return allCompanies;
    }, [companiesData]);
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [subject, setSubject] = useState("");
    const [message, setMessage] = useState("");
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
    const [collapsedCompanyIds, setCollapsedCompanyIds] = useState<Set<string>>(new Set());

    const allRecipients = React.useMemo(() => companies.flatMap((company) => [
        ...(company.email?.trim()
            ? [{
                key: `company:${company._id}`,
                type: "company" as const,
                id: company._id,
                companyId: company._id,
                companyName: company.name,
                name: `${company.name} (company email)`,
                email: company.email.trim(),
                detail: "Company email",
            }]
            : []),
        ...(company.contacts || []).map((contact) => ({
            key: `contact:${contact._id}`,
            type: "contact" as const,
            id: contact._id,
            companyId: company._id,
            companyName: company.name,
            name: contact.name,
            email: contact.email?.trim() || "",
            detail: [contact.position, contact.department].filter(Boolean).join(" · ") || "Contact",
        })),
    ]), [companies]);

    const searchTerm = searchQuery.trim().toLowerCase();
    const filteredCompanies = companies.filter((company) =>
        !searchTerm ||
        [company.name, company.email, company.industry].some(
            (value) => typeof value === "string" && value.toLowerCase().includes(searchTerm),
        ) ||
        (company.contacts || []).some((contact) =>
            [contact.name, contact.email, contact.position, contact.department].some(
                (value) => typeof value === "string" && value.toLowerCase().includes(searchTerm),
            ),
        ),
    );

    const recipientsByCompany = React.useMemo(() => {
        const grouped = new Map<string, Recipient[]>();
        allRecipients.forEach((recipient) => {
            const list = grouped.get(recipient.companyId) || [];
            list.push(recipient);
            grouped.set(recipient.companyId, list);
        });
        return grouped;
    }, [allRecipients]);
    const visibleRecipients = filteredCompanies.flatMap(
        (company) => recipientsByCompany.get(company._id) || [],
    ).filter((recipient) => !!recipient.email);
    const selectedRecipientEntries = allRecipients.filter(
        (recipient) => !!recipient.email && selectedIds.has(recipient.key),
    );
    const selectedRecipients = Array.from(
        new Map(selectedRecipientEntries.map((recipient) => [recipient.email.toLowerCase(), recipient])).values(),
    );
    const selectedCount = selectedRecipients.length;
    const recipientCount = new Set(allRecipients.filter((recipient) => recipient.email).map((recipient) => recipient.email.toLowerCase())).size;
    const visibleRecipientKeys = new Set(visibleRecipients.map((recipient) => recipient.key));

    const toggleSelect = (id: string) => {
        const newSelected = new Set(selectedIds);
        if (newSelected.has(id)) {
            newSelected.delete(id);
        } else {
            newSelected.add(id);
        }
        setSelectedIds(newSelected);
    };

    const toggleSelectCompany = (companyId: string) => {
        const recipients = (recipientsByCompany.get(companyId) || []).filter((recipient) => !!recipient.email);
        const allSelected = recipients.length > 0 && recipients.every((recipient) => selectedIds.has(recipient.key));
        setSelectedIds((previous) => {
            const next = new Set(previous);
            recipients.forEach((recipient) => {
                if (allSelected) next.delete(recipient.key);
                else next.add(recipient.key);
            });
            return next;
        });
    };

    const toggleSelectAll = () => {
        const allVisibleSelected = visibleRecipients.length > 0 &&
            visibleRecipients.every((recipient) => selectedIds.has(recipient.key));
        setSelectedIds((previous) => {
            const next = new Set(previous);
            visibleRecipientKeys.forEach((key) => {
                if (allVisibleSelected) next.delete(key);
                else next.add(key);
            });
            return next;
        });
    };

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault();
        if (selectedRecipients.length === 0) return;

        setSending(true);
        setResult(null);
        try {
            const { data } = await api.post("/companies/bulk-email", {
                recipients: selectedRecipients.map(({ type, id, companyId }) => ({ type, id, companyId })),
                subject,
                message
            });
            setResult({ success: true, message: data.message });
            setSelectedIds(new Set());
            setSubject("");
            setMessage("");
        } catch (error: unknown) {
            const responseMessage = axios.isAxiosError<{ message?: string }>(error)
                ? error.response?.data?.message
                : undefined;
            setResult({
                success: false,
                message: responseMessage || "Failed to send emails. Please check your email settings."
            });
        } finally {
            setSending(false);
        }
    };

    const [isMobile, setIsMobile] = useState(window.innerWidth < 1024);

    useEffect(() => {
        const handleResize = () => {
            setIsMobile(window.innerWidth < 1024);
        };
        window.addEventListener("resize", handleResize);
        return () => window.removeEventListener("resize", handleResize);
    }, []);

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 1440, margin: "0 auto", minHeight: "100%" }}>
            <header style={{ display: "flex", justifyContent: "space-between", alignItems: isMobile ? "flex-start" : "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                    <p style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--color-primary)", marginBottom: 5 }}>
                        CRM · Outreach
                    </p>
                    <h1 style={{ fontSize: isMobile ? "1.35rem" : "1.65rem", fontWeight: 750, letterSpacing: "-0.03em", marginBottom: 4 }}>
                        Bulk email messaging
                    </h1>
                    <p style={{ color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
                        Select company addresses and individual contact emails, then compose one message.
                    </p>
                </div>
                <div className="card" style={{ padding: "9px 14px", display: "flex", alignItems: "center", gap: 9, background: "var(--color-primary-light)", borderColor: "transparent" }}>
                    <Users size={18} color="var(--color-primary)" />
                    <span style={{ fontWeight: 700, color: "var(--color-primary)" }}>{selectedCount} selected</span>
                </div>
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="card" style={{ display: "flex", alignItems: "center", gap: 11, padding: "13px 15px" }}>
                    <Building2 size={19} style={{ color: "var(--color-primary)" }} />
                    <div>
                        <div style={{ fontWeight: 700, color: "var(--color-text)" }}>{loading ? "—" : companies.length}</div>
                        <div style={{ fontSize: "0.74rem", color: "var(--color-text-secondary)" }}>Companies</div>
                    </div>
                </div>
                <div className="card" style={{ display: "flex", alignItems: "center", gap: 11, padding: "13px 15px" }}>
                    <Mail size={19} style={{ color: "var(--color-primary)" }} />
                    <div>
                        <div style={{ fontWeight: 700, color: "var(--color-text)" }}>{loading ? "—" : recipientCount}</div>
                        <div style={{ fontSize: "0.74rem", color: "var(--color-text-secondary)" }}>Reachable email addresses</div>
                    </div>
                </div>
            </div>

            {result && (
                <div role="status" style={{
                    padding: 14,
                    borderRadius: 10,
                    background: result.success ? "#dcfce7" : "#fee2e2",
                    color: result.success ? "#166534" : "#991b1b",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    border: `1px solid ${result.success ? "#bbf7d0" : "#fecaca"}`,
                }}>
                    {result.success ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
                    <span style={{ flex: 1, fontSize: "0.88rem" }}>{result.message}</span>
                    <button type="button" aria-label="Dismiss message" onClick={() => setResult(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "inherit" }}>
                        <X size={16} />
                    </button>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:min-h-0 lg:h-[calc(100dvh-310px)]">
                <section className="card" aria-label="Choose email recipients" style={{
                    display: "flex",
                    flexDirection: "column",
                    padding: 0,
                    overflow: "hidden",
                    minHeight: isMobile ? 440 : 0,
                    height: isMobile ? "65vh" : "100%",
                }}>
                    <div style={{ padding: 16, borderBottom: "1px solid var(--color-border)", flexShrink: 0 }}>
                        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
                            <div>
                                <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>Recipients</h2>
                                <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: 3 }}>
                                    Company emails and each contact are listed separately.
                                </p>
                            </div>
                            <span className="badge" style={{ whiteSpace: "nowrap" }}>{selectedCount} selected</span>
                        </div>
                        <div style={{ position: "relative" }}>
                            <Search size={16} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--color-text-tertiary)", pointerEvents: "none" }} />
                            <input
                                aria-label="Search companies and contacts"
                                className="input w-full"
                                placeholder="Search company, contact, or email"
                                value={searchQuery}
                                onChange={(event) => setSearchQuery(event.target.value)}
                                style={{ paddingLeft: 38 }}
                            />
                        </div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 12 }}>
                            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                                {filteredCompanies.length} companies · {visibleRecipients.length} email addresses
                            </span>
                            <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={toggleSelectAll}
                                disabled={visibleRecipients.length === 0}
                                style={{ color: "var(--color-primary)", fontWeight: 600, whiteSpace: "nowrap" }}
                            >
                                {visibleRecipients.length > 0 && visibleRecipients.every((recipient) => selectedIds.has(recipient.key))
                                    ? "Deselect visible"
                                    : "Select all visible"}
                            </button>
                        </div>
                    </div>

                    <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 10 }}>
                        {loading ? (
                            <div className="flex flex-col items-center justify-center gap-3" style={{ padding: 40, color: "var(--color-text-secondary)" }}>
                                <span className="border-t border-(--primary) h-5 w-5 rounded-full animate-spin" />
                                Loading companies and contacts…
                            </div>
                        ) : filteredCompanies.length === 0 ? (
                            <div style={{ textAlign: "center", padding: 40, color: "var(--color-text-secondary)" }}>
                                <Search size={30} style={{ margin: "0 auto 10px", opacity: 0.4 }} />
                                <p style={{ fontWeight: 600, color: "var(--color-text)" }}>No matching companies or contacts</p>
                                <p style={{ fontSize: "0.78rem", marginTop: 4 }}>Try a different name or email address.</p>
                            </div>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                                {filteredCompanies.map((company) => {
                                    const groupRecipients = recipientsByCompany.get(company._id) || [];
                                    const selectable = groupRecipients.filter((recipient) => !!recipient.email);
                                    const selectedInGroup = selectable.filter((recipient) => selectedIds.has(recipient.key)).length;
                                    const groupSelected = selectable.length > 0 && selectedInGroup === selectable.length;
                                    const isCollapsed = collapsedCompanyIds.has(company._id);
                                    const totalContacts = company.contacts?.length || 0;
                                    const contactsWithEmail = groupRecipients.filter((recipient) => recipient.type === "contact" && recipient.email).length;

                                    return (
                                        <div key={company._id} className="card" style={{ padding: 0, overflow: "hidden", borderRadius: 10 }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 12px", background: "var(--color-surface-hover)" }}>
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Select all ${selectable.length} email addresses for ${company.name}`}
                                                    checked={groupSelected}
                                                    ref={(element) => {
                                                        if (element) element.indeterminate = selectedInGroup > 0 && !groupSelected;
                                                    }}
                                                    disabled={selectable.length === 0}
                                                    onChange={() => toggleSelectCompany(company._id)}
                                                />
                                                <div style={{ minWidth: 0, flex: 1 }}>
                                                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                                        <Building2 size={15} style={{ color: "var(--color-primary)", flexShrink: 0 }} />
                                                        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "0.84rem", fontWeight: 700, color: "var(--color-text)" }}>
                                                            {company.name}
                                                        </span>
                                                    </div>
                                                    <div style={{ marginLeft: 22, marginTop: 2, fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                                                        {totalContacts} contact{totalContacts === 1 ? "" : "s"} · {contactsWithEmail} with email
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-xs"
                                                    aria-label={`${isCollapsed ? "Show" : "Hide"} recipients for ${company.name}`}
                                                    aria-expanded={!isCollapsed}
                                                    onClick={() => setCollapsedCompanyIds((previous) => {
                                                        const next = new Set(previous);
                                                        if (next.has(company._id)) next.delete(company._id);
                                                        else next.add(company._id);
                                                        return next;
                                                    })}
                                                    style={{ width: 30, height: 30, padding: 0, flexShrink: 0 }}
                                                >
                                                    {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                                                </button>
                                            </div>

                                            {!isCollapsed && (
                                                <div style={{ display: "flex", flexDirection: "column", padding: "5px 8px 8px" }}>
                                                    {groupRecipients.length === 0 ? (
                                                        <p style={{ padding: "12px 10px", fontSize: "0.78rem", color: "var(--color-text-tertiary)" }}>
                                                            No company email or contacts are available.
                                                        </p>
                                                    ) : groupRecipients.map((recipient) => {
                                                        const hasEmail = !!recipient.email;
                                                        const isSelected = selectedIds.has(recipient.key);
                                                        return (
                                                            <label
                                                                key={recipient.key}
                                                                style={{
                                                                    display: "flex",
                                                                    alignItems: "flex-start",
                                                                    gap: 10,
                                                                    padding: "9px 8px",
                                                                    borderRadius: 8,
                                                                    cursor: hasEmail ? "pointer" : "default",
                                                                    background: isSelected ? "var(--color-primary-light)" : "transparent",
                                                                    opacity: hasEmail ? 1 : 0.65,
                                                                }}
                                                            >
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isSelected}
                                                                    disabled={!hasEmail}
                                                                    onChange={() => toggleSelect(recipient.key)}
                                                                    style={{ marginTop: 3, flexShrink: 0 }}
                                                                />
                                                                <span style={{ width: 27, height: 27, display: "grid", placeItems: "center", borderRadius: 8, background: "var(--color-surface-hover)", color: "var(--color-text-secondary)", flexShrink: 0 }}>
                                                                    {recipient.type === "company" ? <Building2 size={14} /> : <UserRound size={14} />}
                                                                </span>
                                                                <span style={{ minWidth: 0, flex: 1 }}>
                                                                    <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "0.78rem", fontWeight: 600, color: "var(--color-text)" }}>
                                                                        {recipient.type === "company" ? "Company email" : recipient.name}
                                                                    </span>
                                                                    <span style={{ display: "block", overflowWrap: "anywhere", fontSize: "0.72rem", color: hasEmail ? "var(--color-text-secondary)" : "var(--color-warning)", marginTop: 2 }}>
                                                                        {recipient.email || "No email address"}
                                                                        {recipient.type === "contact" && recipient.detail !== "Contact" && ` · ${recipient.detail}`}
                                                                    </span>
                                                                </span>
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </section>

                <section className="card" aria-label="Compose bulk email" style={{
                    padding: isMobile ? 16 : 22,
                    display: "flex",
                    flexDirection: "column",
                    minHeight: isMobile ? 500 : 0,
                    height: isMobile ? "auto" : "100%",
                }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
                        <span style={{ width: 38, height: 38, display: "grid", placeItems: "center", borderRadius: 11, background: "var(--color-primary-light)", color: "var(--color-primary)" }}>
                            <Mail size={19} />
                        </span>
                        <div>
                            <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>Compose message</h2>
                            <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: 2 }}>
                                {selectedCount ? `${selectedCount} unique email address${selectedCount === 1 ? "" : "es"} selected` : "Choose recipients to get started"}
                            </p>
                        </div>
                    </div>

                    <form onSubmit={handleSend} style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1, minHeight: 0 }}>
                        <div>
                            <label htmlFor="bulk-email-subject" style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: 7, display: "block", color: "var(--color-text)" }}>Subject</label>
                            <input
                                id="bulk-email-subject"
                                className="input"
                                placeholder="e.g. Important update for our clients"
                                required
                                value={subject}
                                onChange={(event) => setSubject(event.target.value)}
                            />
                        </div>

                        <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 180 }}>
                            <label htmlFor="bulk-email-message" style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: 7, display: "block", color: "var(--color-text)" }}>Message</label>
                            <textarea
                                id="bulk-email-message"
                                className="input"
                                placeholder={"Hello,\n\nWrite your message here…"}
                                required
                                style={{ flex: 1, resize: "vertical", padding: 14, lineHeight: 1.6, minHeight: 180 }}
                                value={message}
                                onChange={(event) => setMessage(event.target.value)}
                            />
                        </div>

                        <div style={{ display: "flex", alignItems: "flex-start", gap: 9, background: "var(--color-surface-hover)", padding: 12, borderRadius: 9, fontSize: "0.76rem", lineHeight: 1.5, color: "var(--color-text-secondary)" }}>
                            <Users size={15} style={{ marginTop: 1, flexShrink: 0, color: "var(--color-primary)" }} />
                            <span><strong style={{ color: "var(--color-text)" }}>Recipient privacy:</strong> recipients are blind-copied and will not see one another’s email addresses.</span>
                        </div>

                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={sending || selectedCount === 0}
                            style={{ minHeight: 46, fontSize: "0.9rem", flexShrink: 0 }}
                        >
                            <Send size={16} />
                            {sending ? "Sending…" : `Send to ${selectedCount} recipient${selectedCount === 1 ? "" : "s"}`}
                        </button>
                    </form>
                </section>
            </div>
        </div>
    );
};

export default BulkEmailPage;
