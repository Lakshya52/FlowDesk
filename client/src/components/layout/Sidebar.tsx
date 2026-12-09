"use client";
import React, { useState, useRef, useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import packageJson from "../../../package.json";
import { useChatStore } from "../../store/chatStore";
import { useAuthStore } from "../../store/authStore";
import { useIconsAnimationStore } from "../../store/iconsAnimationStore";

import {
	LayoutDashboardIcon,
	HeadphonesIcon,
	FolderClosedIcon,
	UsersRoundIcon,
	BlocksIcon ,// canvas
	CalendarDaysIcon ,
	ContactRoundIcon, 
	MessageSquareIcon, 
	MailsIcon,
	ChartColumnIncreasingIcon,
	ServerIcon,
	CpuIcon,
} from "@animateicons/react/lucide";
import { Settings01Icon } from "@animateicons/react/huge";

import {
	// LayoutDashboard,
	// FolderKanban,
	// CheckSquare,
	// CalendarDays,
	// BarChart3,
	// FileText,
	// Settings,
	// Zap,
	// Users,
	// Menu,
	// ChevronLeft,
	ChevronDown,
	// ChevronRight
	// Building2,
	// Shapes,
	// Mail,
	// MessageSquare,
	PanelRightClose,
	PanelLeftClose,
	X,
	// Headset,
	PanelLeftOpen,
	// HardDrive,
	// ScrollText,
} from "lucide-react";

interface SidebarProps {
	isOpen: boolean;
	toggleSidebar: () => void;
	width?: number;
}

interface IconAnimationHandle {
	startAnimation: () => void;
	stopAnimation: () => void;
}

// Wraps an @animateicons animated icon so the hover animation is triggered by
// the parent nav row (not by hovering the icon itself).
function SidebarIcon({
	Icon,
	size,
	animate,
}: {
	Icon: React.ComponentType<any>;
	size: number;
	animate: boolean;
}) {
	const ref = useRef<IconAnimationHandle>(null);
	const enabled = useIconsAnimationStore((s) => s.enabled);
	useEffect(() => {
		const handle = ref.current;
		if (!handle) return;
		if (enabled && animate) handle.startAnimation();
		else handle.stopAnimation();
	}, [animate, enabled]);
	return (
		<Icon
			ref={ref}
			size={size}
			style={{ flexShrink: 0 }}
			isAnimated={false}
		/>
	);
}

export interface NavLinkItem {
	break?: false;
	to: string;
	icon: React.ComponentType<{
		size?: number;
		className?: string;
		style?: React.CSSProperties;
		isAnimated?: boolean;
	}>;
	label: string;
	subItems?: SubNavItem[];
	new?: boolean;
}

export interface SubNavItem {
	to: string;
	label: string;
	subItems?: SubNavItem[];
	adminOnly?: boolean;
}

interface NavBreakItem {
	break: true;
}

type NavItem = NavLinkItem | NavBreakItem;

const canShowAdminOnlyItem = (item: SubNavItem, role?: string): boolean =>
	!item.adminOnly || role === "admin" || role === "manager";

const isBranchPath = (path: string, to: string): boolean =>
	path === to || path.startsWith(to + "/");

const hasPathPermission = (path: string, allowedTabs: string[]): boolean =>
	allowedTabs.some((allowedPath) => isBranchPath(path, allowedPath));

const filterSubNavigationByPermission = (
	items: SubNavItem[],
	allowedTabs: string[],
	role?: string,
	inheritedPermission = false,
): SubNavItem[] => items.flatMap((item) => {
	if (!canShowAdminOnlyItem(item, role)) return [];
	const hasPermission = inheritedPermission || hasPathPermission(item.to, allowedTabs);
	const subItems = item.subItems
		? filterSubNavigationByPermission(item.subItems, allowedTabs, role, hasPermission)
		: undefined;
	return hasPermission || Boolean(subItems?.length)
		? [{ ...item, ...(item.subItems ? { subItems } : {}) }]
		: [];
});

const filterNavigationByPermission = (
	items: NavItem[],
	allowedTabs: string[],
	role?: string,
): NavItem[] => items.flatMap<NavItem>((item): NavItem[] => {
	if (item.break) return [item];
	const hasPermission = hasPathPermission(item.to, allowedTabs);
	const subItems = item.subItems
		? filterSubNavigationByPermission(item.subItems, allowedTabs, role, hasPermission)
		: undefined;
	if (!hasPermission && !subItems?.length) return [];
	return [{ ...item, ...(item.subItems ? { subItems } : {}) }];
});

// Stored permissions may still hold pre-rename tab paths — map them onto the
// new routes so existing non-admin users keep access to renamed sections.
const LEGACY_TAB_ALIASES: Record<string, string> = {
	"/crm/conversions": "/crm/files",
	"/crm/conversions/docs-structure": "/crm/files/docs-structure",
};

export const normalizeTab = (tab: string): string =>
	LEGACY_TAB_ALIASES[tab] || tab;

export const navItems: NavItem[] = [
	{ to: "/dashboard", icon: LayoutDashboardIcon, label: "Dashboard" },
	{ to: "/ai", icon: CpuIcon, label: "AI Assistant", new: true },
	{
		to: "/crm",
		icon: HeadphonesIcon,
		label: "CRM",
		subItems: [
			{ to: "/crm/dashboard", label: "Overview" },
			{ to: "/crm/databases", label: "Databases"},
			{ to: "/crm/partners", label: "Channel Partners" },
			{
				to: "/crm/dial",
				label: "Leads",
				subItems: [
					{ to: "/crm/dial/leads-overview", label: "Leads Overview" },
					{ to: "/crm/dial", label: "Dial Queue" },
				],
			},
			// { to: "/crm/schedule", label: "Work Schedule" }, // removed as of now dated 19-10-2026 
			{ to: "/crm/field-visits", label: "Field Visits" }, // removed as of now dated 19-10-2026 
			// { to: "/crm/plan", label: "Plan" }, // removed was very early stage and not used by anyone dated
			{
				to: "/crm/files",
				label: "Conversions",
				subItems: [
					{
						to: "/crm/files/overview",
						label: "Conversion Overview",
					},
					{ to: "/crm/files", label: "Files" },
					{
						to: "/crm/files/docs-structure",
						label: "Docs Structure",
					},
				],
			},
			/* will show to admins */ // { to: "/crm/summary", label: "Summary" },
			/* will show to admins */ // { to: "/crm/logs", label: "Logs" },
		],
	},
	{ break: true },
	{
		to: "/assignments",
		icon: FolderClosedIcon,
		label: "Productivity",
		subItems: [
			{ to: "/assignments", label: "Projects" },
			{ to: "/tasks", label: "Kanban View" },
			{ to: "/boards", label: "Sprint Boards" },
		],
	},
	{ to: "/teams", icon: UsersRoundIcon, label: "Our Teams" },
	{ to: "/canvas", icon: BlocksIcon, label: "Canvas", new: false },
	{ to: "/calendar", icon: CalendarDaysIcon, label: "Calendar", new: false },
	{ break: true },
	{
		to: "/clients",
		icon: ContactRoundIcon,
		label: "Companies & Clients",
		new: false,
	},
	{ to: "/bulk-email", icon: MailsIcon, label: "Bulk Messaging", new: false },
	{ to: "/chat", icon: MessageSquareIcon, label: "Direct Chat" },
	{
		to: "/reports",
		icon: ChartColumnIncreasingIcon,
		label: "Reports",
		subItems: [
			{ to: "/reports/employee", label: "Tracking" },
			{ to: "/reports/workload", label: "Workload" },
			{ to: "/reports/activity", label: "User Activity" },
			{ to: "/reports/project-health", label: "Project Health" },

			{ to: "/crm/summary", label: "CRM Summary" },
			{ to: "/crm/logs", label: "CRM Logs" },
		],
	},
	{ break: true },
	{ to: "/backup", icon: ServerIcon, label: "Backup" },
	{ to: "/settings", icon: Settings01Icon, label: "Settings" },
	// { to: "/settings", icon: Settings, label: "Settings" },
];

export const getFirstAllowedRoute = (user: any): string => {
	if (!user) return "/dashboard";
	if (user.role === "admin") return "/dashboard";

	const allowed = (
		user.permissions?.allowedTabs ??
		navItems.filter((n): n is NavLinkItem => !n.break).map((n) => n.to)
	).map(normalizeTab);

	// Check parent items first
	const firstParentMatch = navItems.find(
		(item): item is NavLinkItem => !item.break && allowed.includes(item.to),
	);
	if (firstParentMatch) return firstParentMatch.to;

	// If no parent matches, check subItems (e.g. /tasks)
	for (const item of navItems) {
		if (!item.break && item.subItems) {
			const firstSubMatch = item.subItems.find((sub) =>
				allowed.includes(sub.to),
			);
			if (firstSubMatch) return firstSubMatch.to;
		}
	}

	return "/dashboard";
};

const Sidebar: React.FC<SidebarProps> = ({
	isOpen,
	toggleSidebar,
	width = 260,
}) => {
	const { totalUnreadCount } = useChatStore();
	const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>(
		{},
	);
	const { user } = useAuthStore();
	const location = useLocation();

	const allowedTabs = (
		user?.permissions?.allowedTabs ??
		navItems.filter((n): n is NavLinkItem => !n.break).map((n) => n.to)
	).map(normalizeTab);
	const visibleNavItems = user?.role === "admin"
		? navItems
		: filterNavigationByPermission(navItems, allowedTabs, user?.role);

	const toggleExpand = (to: string) => {
		setExpandedItems((prev) => {
			const next = { ...prev, [to]: !prev[to] };
			// Collapsing a top-level section also resets its nested branches,
			// so reopening it shows every level expanded again.
			if (!next[to]) {
				const parent = visibleNavItems.find(
					(n): n is NavLinkItem => !n.break && n.to === to,
				);
				parent?.subItems?.forEach((sub) => {
					if (sub.subItems?.length) delete next[sub.to];
				});
			}
			return next;
		});
	};
	const [hoveredItem, setHoveredItem] = useState<NavLinkItem | null>(null);
	const [popupTop, setPopupTop] = useState(0);
	const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	// Tracks which nav row is hovered so the icon animation follows the row.
	const [hoveredNav, setHoveredNav] = useState<Record<string, boolean>>({});

	const setRowHover = (key: string, hovered: boolean) => {
		setHoveredNav((prev) => ({ ...prev, [key]: hovered }));
	};

	const handleHoverStart = (item: NavLinkItem, top: number) => {
		if (hoverTimeoutRef.current) {
			clearTimeout(hoverTimeoutRef.current);
			hoverTimeoutRef.current = null;
		}
		setPopupTop(top);
		setHoveredItem(item);
	};

	const handleHoverEnd = () => {
		if (hoverTimeoutRef.current) {
			clearTimeout(hoverTimeoutRef.current);
		}
		hoverTimeoutRef.current = setTimeout(() => {
			setHoveredItem(null);
		}, 200);
	};

	useEffect(() => {
		return () => {
			if (hoverTimeoutRef.current) {
				clearTimeout(hoverTimeoutRef.current);
			}
		};
	}, []);

	return (
		<aside
			style={{
				width: isOpen ? `${width}px` : "80px",
				transition: "width 0s linear", // Remove transition for smooth dragging
				background: "var(--color-surface)",
				borderRight: "1px solid var(--color-border)",
				display: "flex",
				flexDirection: "column",
				height: "100vh",
				flexShrink: 0,
				position: "relative",
			}}
		>
			{/* Logo */}
			<div
				style={{
					padding: isOpen ? "20px 24px" : "20px 0",
					display: "flex",
					alignItems: "center",
					justifyContent: isOpen ? "flex-start" : "center",
					gap: "10px",
					borderBottom: "1px solid var(--color-border)",
				}}
			>
				<div
					className={`${isOpen ? " w-full" : ""} flex item-center justify-between `}
				>
					<div
						className={`${isOpen ? "" : ""} flex items-center justify-center gap-2`}
					>
						<div
							style={{
								width: 32,
								height: 32,
								borderRadius: 8,
								// background: 'linear-gradient(135deg, var(--color-primary), #a78bfa)',
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								flexShrink: 0,
							}}
						>
							<div className="group flex items-cente justify-center">
								<img
									onClick={toggleSidebar}
									src="/logo.png"
									alt="FlowDesk logo"
									width={32}
									height={32}
									style={{ display: 'block' }}
									className={` ${isOpen ? "" : "group-hover:hidden"}`}
								/>
								{/* the icon of opening */}
								<PanelLeftOpen
									onClick={toggleSidebar}
									size={20}
									style={{
										background:
											"var(--color-surface-hover)",
										display: "flex",
										alignItems: "center",
										justifyContent: "center",
										cursor: "pointer",
										color: "var(--color-text-secondary)",
									}}
								/>
							</div>

							{/* <Zap size={18} color="white" /> */}
						</div>
						{isOpen && (
							<span
								style={{
									fontSize: "1.125rem",
									fontWeight: 700,
									letterSpacing: "-0.02em",
									color: "var(--color-text)",
									whiteSpace: "nowrap",
								}}
							>
								FlowDesk
							</span>
						)}
						{/* {!isOpen && (
							<span
								style={{
									fontSize: "1.125rem",
									fontWeight: 700,
									letterSpacing: "-0.02em",
									color: "var(--color-text)",
									whiteSpace: "nowrap",
								}}
							>
								Flow
							</span>
						)} */}
					</div>
					{isOpen && (
						<button
							onClick={toggleSidebar}
							className={`${isOpen ? "" : "hidden"}`}
							style={{
								background: "var(--color-surface-hover)",
								border: "none",
								borderRadius: "8px",
								width: 32,
								height: 32,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								cursor: "pointer",
								color: "var(--color-text-secondary)",
							}}
						>
							{window.innerWidth < 768 ? (
								<X size={16} />
							) : isOpen ? (
								<PanelLeftClose size={16} />
							) : (
								<PanelRightClose size={16} />
							)}
						</button>
					)}
				</div>
			</div>

			{/* Toggle/Close Button */}
			{!isOpen && (
				<div
					style={{
						display: "flex",
						justifyContent: isOpen ? "flex-end" : "center",
						padding: isOpen ? "12px 16px 0" : "12px 0 0",
					}}
				>
					{/* <button
						onClick={toggleSidebar}
						style={{
							background: "var(--color-surface-hover)",
							border: "none",
							borderRadius: "8px",
							width: 32,
							height: 32,
							display: "flex",
							alignItems: "center",
							justifyContent: "center",
							cursor: "pointer",
							color: "var(--color-text-secondary)",
						}}
					>
						{window.innerWidth < 768 ? (
							<X size={16} />
						) : isOpen ? (
							<PanelLeftClose size={16} />
						) : (
							<PanelRightClose size={16} />
						)}
					</button> */}
				</div>
			)}

			{/* Navigation */}
			<nav
				style={{
					flex: 1,
					padding: isOpen ? "12px" : "12px 8px",
					overflowY: "auto",
				}}
			>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						gap: "8px",
					}}
				>
					{visibleNavItems.map((item, idx) => {
						if (item.break) {
							return (
								<div
									key={`break-${idx}`}
									style={{
										height: "1px",
										background: "var(--color-border)",
										margin: isOpen ? "8px 0" : "8px 4px",
									}}
								/>
							);
						}

						const hasSubItems =
							!!item.subItems && item.subItems.length > 0;
						const isActiveParent =
							hasSubItems &&
							item.subItems!.some(
								(sub) =>
									location.pathname === sub.to ||
									location.pathname.startsWith(sub.to + "/"),
							);
						const isExpanded =
							expandedItems[item.to] ?? isActiveParent;

						return (
							<div
								key={item.to}
								style={{
									display: "flex",
									flexDirection: "column",
								}}
							>
								{hasSubItems ? (
									// Parent with subItems - clickable to toggle
									<div
										onClick={() => toggleExpand(item.to)}
										style={{
											display: "flex",
											alignItems: "center",
											justifyContent: isOpen
												? "flex-start"
												: "center",
											position: "relative",
											gap: "12px",
											padding: isOpen
												? "10px 12px"
												: "12px",
											borderRadius: "8px",
											fontSize: "0.875rem",
											fontWeight: isActiveParent
												? 600
												: 400,
											color: isActiveParent
												? "var(--color-primary)"
												: "var(--color-text-secondary)",
											background: isActiveParent
												? "var(--color-primary-light)"
												: "transparent",
											cursor: "pointer",
											transition: "all 0.15s ease",
											textDecoration: "none",
										}}
									onMouseEnter={(e) => {
										setRowHover(item.to, true);
										if (!isActiveParent) {
											e.currentTarget.style.background =
												"var(--color-surface-hover)";
										}
										if (!isOpen && hasSubItems) {
											const rect =
												e.currentTarget.getBoundingClientRect();
											const asideRect = (
												e.currentTarget.closest(
													"aside",
												) as HTMLElement
											)?.getBoundingClientRect();
											if (asideRect) {
												handleHoverStart(
													item,
													rect.top -
														asideRect.top,
												);
											}
										}
									}}
									onMouseLeave={(e) => {
										setRowHover(item.to, false);
										if (!isActiveParent) {
											e.currentTarget.style.background =
												"transparent";
										}
										if (!isOpen && hasSubItems) {
											handleHoverEnd();
										}
									}}
								>
									{!isOpen && hasSubItems && (
										<span
											style={{
												position: "absolute",
												top: "6px",
												right: "6px",
												width: 5,
												height: 5,
												borderRadius: "50%",
												background:
													"var(--color-primary)",
												pointerEvents: "none",
											}}
										/>
									)}
									<SidebarIcon
										Icon={item.icon}
										size={20}
										animate={!!hoveredNav[item.to]}
									/>
									{isOpen && (
											<>
												<span
													style={{
														whiteSpace: "nowrap",
														flex: 1,
													}}
												>
													{item.label}
												</span>
												<ChevronDown
													size={16}
													style={{
														transform: isExpanded
															? "rotate(0deg)"
															: "rotate(-90deg)",
														transition:
															"transform 0.2s ease",
														flexShrink: 0,
													}}
												/>
											</>
										)}
									</div>
								) : (
									<NavLink
										to={item.to}
										end={item.to === "/dashboard"}
										style={({ isActive }) => ({
											display: "flex",
											alignItems: "center",
											justifyContent: isOpen
												? "flex-start"
												: "center",
											gap: "12px",
											padding: isOpen
												? "10px 12px"
												: "12px",
											borderRadius: "8px",
											fontSize: "0.875rem",
											fontWeight: isActive ? 600 : 400,
											color: isActive
												? "var(--color-primary)"
												: "var(--color-text-secondary)",
											background: isActive
												? "var(--color-primary-light)"
												: "transparent",
											textDecoration: "none",
											transition: "all 0.15s ease",
										})}
										onMouseEnter={(e) => {
											setRowHover(item.to, true);
											const el = e.currentTarget;
											if (
												!el.classList.contains("active")
											) {
												el.style.background =
													"var(--color-surface-hover)";
											}
										}}
										onMouseLeave={(e) => {
											setRowHover(item.to, false);
											const el = e.currentTarget;
											if (
												!el.classList.contains("active")
											) {
												el.style.background =
													"transparent";
											}
										}}
									>
										<div
											style={{
												position: "relative",
												display: "flex",
												alignItems: "center",
											}}
										>
											<SidebarIcon
												Icon={item.icon}
												size={20}
												animate={
													!!hoveredNav[item.to]
												}
											/>
											{item.to === "/chat" &&
												totalUnreadCount > 0 &&
												!isOpen && (
													<span
														style={{
															position:
																"absolute",
															top: "-4px",
															right: "-4px",
															width: "8px",
															height: "8px",
															borderRadius: "50%",
															background:
																"var(--color-danger)",
															boxShadow:
																"0 0 0 2px var(--color-surface)",
														}}
													/>
												)}
										</div>
										{isOpen && (
											<span
												style={{ whiteSpace: "nowrap" }}
											>
												{item.label}
											</span>
										)}
										{item.to === "/chat" &&
											totalUnreadCount > 0 &&
											isOpen && (
												<span
													style={{
														marginLeft: "auto",
														background:
															"var(--color-danger)",
														color: "white",
														fontSize: "0.7rem",
														fontWeight: 700,
														minWidth: "18px",
														height: "18px",
														borderRadius: "9px",
														display: "flex",
														alignItems: "center",
														justifyContent:
															"center",
														padding: "0 5px",
														lineHeight: 1,
													}}
												>
													{totalUnreadCount}
												</span>
											)}
										{item.new && isOpen && (
											<span
												style={{
													fontSize: "0.6rem",
													background: "#22c55e",
													color: "white",
													padding: "2px 6px",
													borderRadius: 10,
													fontWeight: 700,
													textTransform: "uppercase",
													lineHeight: 1,
												}}
											>
												New
											</span>
										)}
									</NavLink>
								)}

								{item.subItems && isOpen && isExpanded && (
									<div
										style={{
											display: "flex",
											flexDirection: "column",
											marginLeft: "21px",
											marginTop: "4px",
											marginBottom: "4px",
										}}
									>
										{item.subItems
											.filter(
												(sub) =>
													!sub.adminOnly ||
													user?.role === "admin" ||
													user?.role === "manager",
											)
											.map((sub, idx, arr) => {
												const isLast =
													idx === arr.length - 1;
												const hasNested =
													!!sub.subItems &&
													sub.subItems.length > 0;
												const isNestedExpanded =
													expandedItems[sub.to] ??
													true;
												const isBranchActive =
													isBranchPath(
														location.pathname,
														sub.to,
													);
												return (
													<div
														key={sub.to}
														style={{
															display: "flex",
															flexDirection:
																"column",
														}}
													>
														<div
															style={{
																position:
																	"relative",
																display: "flex",
																alignItems:
																	"center",
															}}
														>
															{/* subitems starts here */}
															<div
																style={{
																	position:
																		"absolute",
																	left: 0,
																	top: 0,
																	bottom:
																		isLast
																			? "50%"
																			: "-4px",
																	borderLeft:
																		"2px solid var(--color-border)",
																	borderBottom:
																		isLast
																			? "2px solid var(--color-border)"
																			: "none",
																	borderBottomLeftRadius:
																		isLast
																			? "8px"
																			: "0",
																	width:
																		isLast
																			? "20px"
																			: "0",
																}}
															/>
															{!isLast && (
																<div
																	style={{
																		position:
																			"absolute",
																		left: 0,
																		top: "50%",
																		width: "20px",
																		borderTop:
																			"2px solid var(--color-border)",
																	}}
																/>
															)}

															{hasNested ? (
																<div
																	onClick={() =>
																		toggleExpand(
																			sub.to,
																		)
																	}
																	style={{
																		marginLeft:
																			"24px",
																		padding:
																			"8px 12px",
																		borderRadius:
																			"6px",
																		fontSize:
																			"0.8125rem",
																		fontWeight: 500,
																		color: "var(--color-text-secondary)",
																		cursor: "pointer",
																		width: "100%",
																		display:
																			"flex",
																		alignItems:
																			"center",
																		gap: "6px",
																	}}
																>
																	<span
																		style={{
																			flex: 1,
																			fontWeight:
																				isBranchActive
																					? 600
																					: 500,
																			color: isBranchActive
																				? "var(--color-primary)"
																				: "inherit",
																		}}
																	>
																		{
																			sub.label
																		}
																	</span>
																	<ChevronDown
																		size={
																			12
																		}
																		style={{
																			transform:
																				isNestedExpanded
																					? "rotate(0deg)"
																					: "rotate(-90deg)",
																			transition:
																				"transform 0.2s ease",
																		}}
																	/>
																</div>
															) : (
																<NavLink
																	to={sub.to}
																	style={({
																		isActive,
																	}) => ({
																		marginLeft:
																			"24px",
																		padding:
																			"8px 12px",
																		borderRadius:
																			"6px",
																		fontSize:
																			"0.8125rem",
																		fontWeight:
																			isActive
																				? 600
																				: 400,
																		color: isActive
																			? "var(--color-primary)"
																			: "var(--color-text-secondary)",
																		textDecoration:
																			"none",
																		width: "100%",
																		transition:
																			"all 0.15s ease",
																	})}
																	onMouseEnter={(
																		e,
																	) => {
																		if (
																			!e.currentTarget.classList.contains(
																				"active",
																			)
																		)
																			e.currentTarget.style.color =
																				"var(--color-text)";
																	}}
																	onMouseLeave={(
																		e,
																	) => {
																		if (
																			!e.currentTarget.classList.contains(
																				"active",
																			)
																		)
																			e.currentTarget.style.color =
																				"var(--color-text-secondary)";
																	}}
																>
																	{sub.label}
																</NavLink>
															)}
														</div>
														{hasNested &&
															isNestedExpanded && (
																<div
																	style={{
																		marginLeft:
																			"0px",
																		display:
																			"flex",
																		flexDirection:
																			"column",
																	}}
																>
																	{sub
																		.subItems!.filter(
																			(
																				n,
																			) =>
																				!n.adminOnly ||
																				user?.role ===
																					"admin" ||
																				user?.role ===
																					"manager",
																		)
																		.map(
																			(
																				nested,
																				nidx,
																				narr,
																			) => {
																				const isNestedLast =
																					nidx ===
																					narr.length -
																						1;
																				return (
																					<div
																						key={
																							nested.to
																						}
																						style={{
																							position:
																								"relative",
																							display:
																								"flex",
																							alignItems:
																								"center",
																						}}
																					>
																																												{/* Main chain stem (x = 0): keeps the section's vertical line
																						    unbroken while more items follow below. When this branch is
																						    the last thing in the section, the chain already closed with
																						    the elbow on the parent's own row, so no stem is drawn here. */}
																						{!isLast && (
																							<div
																								style={{
																									position: "absolute",
																									left: 0,
																									top: 0,
																									bottom: "-4px",
																									borderLeft: "2px solid var(--color-border)",
																								}}
																							/>
																						)}
																																												{/* Branch from the parent item: drops from under the parent's
																						    label (x = 36) - not from the stem - exactly like the main
																						    chain hangs from its top-level item (e.g. CRM). The last
																						    item of the branch always curves into its label with the
																						    closing elbow. */}
																						{isNestedLast ? (
																							<div
																								style={{
																									position: "absolute",
																									left: "36px",
																									top: 0,
																									bottom: "50%",
																									borderLeft: "2px solid var(--color-border)",
																									borderBottom: "2px solid var(--color-border)",
																									borderBottomLeftRadius: "8px",
																									width: "8px",
																								}}
																							/>
																						) : (
																							<>
																								<div
																									style={{
																										position: "absolute",
																										left: "36px",
																										top: 0,
																										bottom: "-4px",
																										borderLeft: "2px solid var(--color-border)",
																									}}
																								/>
																								<div
																									style={{
																										position: "absolute",
																										left: "36px",
																										top: "50%",
																										width: "8px",
																										borderTop: "2px solid var(--color-border)",
																									}}
																								/>
																							</>
																						)}
																						<NavLink
																							end
																							to={
																								nested.to
																							}
																							style={({
																								isActive,
																							}) => ({
																								marginLeft:
																									"44px",
																								padding:
																									"7px 10px",
																								borderRadius:
																									"6px",
																								fontSize:
																									"0.8125rem",
																								fontWeight:
																									isActive
																										? 600
																										: 400,
																								color: isActive
																									? "var(--color-primary)"
																									: "var(--color-text-tertiary)",
																								textDecoration:
																									"none",
																								width: "100%",
																							})}
																						>
																							{
																								nested.label
																							}
																						</NavLink>
																					</div>
																				);
																			},
																		)}
																</div>
															)}
													</div>
												);
											})}
									</div>
								)}
							</div>
						);
					})}
				</div>
			</nav>

			{/* Footer */}
			{isOpen && (
				<div
					style={{
						padding: "16px",
						borderTop: "1px solid var(--color-border)",
						fontSize: "0.75rem",
						color: "var(--color-text-tertiary)",
						textAlign: "center",
						whiteSpace: "nowrap",
					}}
				>
					FlowDesk v{packageJson.version}
				</div>
			)}

			{/* Popup for sub-items when sidebar is closed */}
			{!isOpen &&
				hoveredItem &&
				hoveredItem.subItems &&
				hoveredItem.subItems.length > 0 && (
					<div
						onMouseEnter={() =>
							handleHoverStart(hoveredItem, popupTop)
						}
						onMouseLeave={handleHoverEnd}
						style={{
							position: "absolute",
							left: "100%",
							top: popupTop,
							marginLeft: "8px",
							background: "var(--color-surface)",
							border: "1px solid var(--color-border)",
							borderRadius: "8px",
							padding: "8px",
							boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
							zIndex: 60,
							minWidth: "180px",
						}}
					>
						{hoveredItem.subItems
							.filter(
								(sub) =>
									!sub.adminOnly ||
									user?.role === "admin" ||
									user?.role === "manager",
							)
							.map((sub) => (
								<React.Fragment key={sub.to}>
									{sub.subItems?.length ? (
										<div
											style={{
												display: "block",
												padding: "8px 12px",
												borderRadius: "6px",
												fontSize: "0.875rem",
												fontWeight:
													isBranchPath(
														location.pathname,
														sub.to,
													)
														? 600
														: 400,
												color: isBranchPath(
													location.pathname,
													sub.to,
												)
													? "var(--color-primary)"
													: "var(--color-text-secondary)",
												whiteSpace: "nowrap",
												cursor: "default",
											}}
										>
											{sub.label}
										</div>
									) : (
									<NavLink
										to={sub.to}
										onClick={() =>
											setHoveredItem(null)
										}
									style={({ isActive }) => ({
										display: "block",
										padding: "8px 12px",
										borderRadius: "6px",
										fontSize: "0.875rem",
										fontWeight: isActive ? 600 : 400,
										color: isActive
											? "var(--color-primary)"
											: "var(--color-text-secondary)",
										textDecoration: "none",
										whiteSpace: "nowrap",
										transition: "all 0.15s ease",
									})}
									onMouseEnter={(e) => {
										if (
											!e.currentTarget.classList.contains(
												"active",
											)
										) {
											e.currentTarget.style.background =
												"var(--color-surface-hover)";
										}
									}}
									onMouseLeave={(e) => {
										if (
											!e.currentTarget.classList.contains(
												"active",
											)
										) {
											e.currentTarget.style.background =
												"transparent";
										}
									}}
								>
									{sub.label}
								</NavLink>
									)}
								{sub.subItems
									?.filter(
										(n) =>
											!n.adminOnly ||
											user?.role === "admin" ||
											user?.role === "manager",
									)
									.map((nested) => (
										<NavLink
											key={nested.to}
											end
											to={nested.to}
											onClick={() =>
												setHoveredItem(null)
											}
											style={({
												isActive,
											}) => ({
												display: "block",
												padding:
													"7px 12px 7px 26px",
												borderRadius: "6px",
												fontSize: "0.875rem",
												fontWeight: isActive
													? 600
													: 400,
												color: isActive
													? "var(--color-primary)"
													: "var(--color-text-tertiary)",
												textDecoration: "none",
												whiteSpace: "nowrap",
												transition:
													"all 0.15s ease",
											})}
										>
											{nested.label}
										</NavLink>
									))}
								</React.Fragment>
							))}
					</div>
				)}
		</aside>
	);
};

export default Sidebar;
