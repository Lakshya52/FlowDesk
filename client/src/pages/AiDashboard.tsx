import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  // ArrowUpRight,
  Check,
  Clock3,
  Command,
  FileText,
  // FolderPlus,
  // ListTodo,
  Mic,
  // MapPin,
  Plus,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Search,
  // Settings2,
  Trash2,
  X,
} from "lucide-react";
import api from "../lib/api";
import { useAuthStore } from "../store/authStore";

type Message = {
  id?: string;
  role: "user" | "assistant";
  content: string;
  at: number;
  agentProposal?: AgentProposal;
  sources?: AgentSource[];
};

type Chat = {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
};

// Minimal typings for the Web Speech API (not in lib.dom.d.ts yet).
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechRecognitionEvent = {
  resultIndex: number;
  results: { length: number; [index: number]: SpeechResult };
};
type SpeechRecognitionErrorEvent = { error: string };
type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

const getSpeechRecognition = (): SpeechRecognitionConstructor | null => {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const chatsKey = (userId: string) => `flowdesk-ai-chats:${userId}`;
const activeKey = (userId: string) => `flowdesk-ai-active-chat:${userId}`;

// const suggestions = [
//   {
//     icon: ListTodo,
//     title: "Create Tasks",
//     description: "Create, update or manage tasks",
//     prompt: "Help me create tasks in my workspace.",
//     tone: "bg-primary-light text-primary",
//     keyword: /task|to-?do|reminder/i,
//   },
//   {
//     icon: FolderPlus,
//     title: "Add a project",
//     description: "Set up and organize a new project",
//     prompt: "Help me add a new project in my workspace.",
//     tone: "bg-info-light text-info",
//     keyword: /project|board|sprint/i,
//   },
//   {
//     icon: FileText,
//     title: "Generate reports",
//     description: "Create reports and summaries",
//     prompt: "Generate a monthly business report.",
//     tone: "bg-success-light text-success",
//     keyword: /report|summari|analytic/i,
//   },
//   {
//     icon: MapPin,
//     title: "Log field visits",
//     description: "Create a partner visit and record its outcome",
//     prompt: "Help me create a field visit for a channel partner.",
//     tone: "bg-info-light text-info",
//     keyword: /field visit|meeting|partner/i,
//   },
//   {
//     icon: Settings2,
//     title: "Manage settings",
//     description: "Configure your workspace",
//     prompt: "Help me manage my workspace settings.",
//     tone: "bg-warning-light text-warning",
//     keyword: /setting|config|preference/i,
//   },
// ];

const formatTime = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const makeId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const titleFromMessage = (text: string) => {
  const firstLine = text.trim().split("\n")[0] || "New chat";
  return firstLine.length > 42 ? `${firstLine.slice(0, 42).trimEnd()}...` : firstLine;
};

const loadChats = (userId: string): Chat[] => {
  try {
    const raw = localStorage.getItem(chatsKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c) => c && typeof c.id === "string" && Array.isArray(c.messages))
      .map((c) => ({
        id: c.id,
        title: typeof c.title === "string" ? c.title : "New chat",
        messages: c.messages,
        createdAt: typeof c.createdAt === "number" ? c.createdAt : Date.now(),
        updatedAt: typeof c.updatedAt === "number" ? c.updatedAt : Date.now(),
      }));
  } catch {
    return [];
  }
};

const relativeTime = (at: number) => {
  const diff = Date.now() - at;
  if (diff < 60_000) return "now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  if (diff < 172_800_000) return "yesterday";
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

/* --------------------------- Generic agent tools UI -------------------------- */

type AgentFieldSpec = {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
  default?: string;
};

type AgentToolMeta = {
  id: string;
  entity: string;
  verb: string;
  label: string;
  fields: AgentFieldSpec[];
};

type AgentMatch = {
  id: string;
  title: string;
  subtitle?: string;
  status?: string;
  updatedAt?: string;
  kind?: "project" | "board" | "user";
};

type AgentProposal = {
  toolId: string;
  status: "collecting" | "preview" | "confirmed" | "cancelled" | "failed";
  fields: Record<string, string | boolean>;
  missing?: string[];
  question?: string;
  actions?: { toolId: string; fields: Record<string, string | boolean> }[];
  intent?: "read" | "create" | "update" | "delete";
  entity?: string;
  stage?: "match" | "detail" | "fields" | "read" | "confirm" | "collecting" | "parent_match"
    | "project_title" | "project_details" | "project_dates" | "project_people" | "project_review"
    | "task_mode" | "task_board_pick" | "task_project_pick" | "task_new_board_name"
    | "task_new_board_confirm" | "task_new_project_title" | "task_new_project_confirm"
    | "task_title" | "task_details" | "task_assignee";
  mode?: "existing_board" | "existing_project" | "new_board" | "new_project";
  nextTask?: boolean;
  parentKind?: "board" | "project";
  matches?: AgentMatch[];
  selected?: AgentMatch;
  summary?: string[];
};

type AgentSource = { source: string; title: string; refId: string; score: number };

type KnowledgeStatus = {
  configuredIndex: string;
  dimensions: number;
  provider: "atlas" | "local";
  count: number;
  bySource: Record<string, number>;
};

type KnowledgeFile = {
  source: string;
  refId: string;
  title: string;
  chunks: number;
  updatedAt: string;
};


const AiDashboard = () => {
  const userId = useAuthStore((state) => state.user?._id || "anonymous");
  return <AiDashboardForUser key={userId} userId={userId} />;
};

const AiDashboardForUser = ({ userId }: { userId: string }) => {
  const [message, setMessage] = useState("");
  const [chats, setChats] = useState<Chat[]>(() => loadChats(userId));
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(activeKey(userId)) || null;
    } catch {
      return null;
    }
  });
  const [query, setQuery] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 1024);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const spokenBaseRef = useRef("");
  const finalTranscriptRef = useRef("");

  const [isThinking, setIsThinking] = useState(false);
  const [isReplyPending, setIsReplyPending] = useState(false);
  const isReplyPendingRef = useRef(false);
  const [, setIsCreating] = useState(false);
  const [aiStatus, setAiStatus] = useState<{
    available: boolean;
    modelInstalled: boolean;
    model: string;
  } | null>(null);
  const [isPulling, setIsPulling] = useState(false);
  const [aiError, setAiError] = useState("");
  const [agentTools, setAgentTools] = useState<AgentToolMeta[]>([]);
  const [knowledge, setKnowledge] = useState<{
    files: KnowledgeFile[];
    status: KnowledgeStatus | null;
  }>({ files: [], status: null });
  const [isReindexing, setIsReindexing] = useState(false);
  const [, setIsUploadingDoc] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;
  const messages = activeChat?.messages ?? [];

  // Keep chats and the active selection across reloads.
  useEffect(() => {
    try {
      localStorage.setItem(chatsKey(userId), JSON.stringify(chats));
    } catch {
      /* storage full or unavailable — history stays in memory for this session */
    }
  }, [chats]);

  useEffect(() => {
    try {
      if (activeChatId) localStorage.setItem(activeKey(userId), activeChatId);
      else localStorage.removeItem(activeKey(userId));
    } catch {
      /* ignore */
    }
  }, [activeChatId]);

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 1024;
      setIsMobile(mobile);
      if (mobile) setIsSidebarOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Keep the newest message in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Grow the composer with the text, up to its max height.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [message]);

  // Stop listening if the page is left while the mic is on.
  useEffect(
    () => () => {
      recognitionRef.current?.stop();
      Object.values(typingTimers.current).forEach((timer) => clearInterval(timer));
      typingTimers.current = {};
    },
    []
  );

  const checkAiStatus = useCallback(
    () =>
      api
        .get("/ai/status")
        .then(({ data }) => setAiStatus(data))
        .catch(() =>
          setAiStatus({ available: false, modelInstalled: false, model: "unknown" })
        ),
    []
  );

  useEffect(() => {
    checkAiStatus();
  }, [checkAiStatus]);

  const loadKnowledge = useCallback(
    () =>
      api
        .get("/ai/ingest/documents")
        .then(({ data }) =>
          setKnowledge({
            files: Array.isArray(data.files) ? data.files : [],
            status: data.status || null,
          })
        )
        .catch(() => undefined),
    []
  );

  useEffect(() => {
    api
      .get("/ai/agent/tools")
      .then(({ data }) => setAgentTools(Array.isArray(data) ? data : []))
      .catch(() => undefined);
    loadKnowledge();
  }, [loadKnowledge]);

  const patchMessageById = (id: string, patch: Partial<Message>) => {
    setChats((prev) =>
      prev.map((c) => ({
        ...c,
        messages: c.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      }))
    );
  };

  const appendAssistant = (
    content: string,
    chatId: string | null = activeChatId,
    extra: Partial<Message> = {}
  ) => {
    const id = makeId();
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              messages: [
                ...c.messages,
                { id, role: "assistant", content, at: Date.now(), ...extra },
              ],
              updatedAt: Date.now(),
            }
          : c
      )
    );
    return id;
  };

  // The reference RAG chatbot reveals answers one character at a time (30 ms).
  // Timer handles are tracked so they stop cleanly on unmount / new chat.
  const typingTimers = useRef<Record<string, ReturnType<typeof setInterval>>>({});
  const typeAssistantReply = (
    fullText: string,
    chatId: string | null,
    extra: Partial<Message> = {},
    onComplete?: () => void
  ) => {
    if (!fullText) {
      appendAssistant("", chatId, extra);
      onComplete?.();
      return;
    }
    const id = appendAssistant("", chatId, extra);
    let index = 0;
    typingTimers.current[id] = setInterval(() => {
      index += 1;
      const partial = fullText.slice(0, index);
      setChats((prev) =>
        prev.map((chat) =>
          chat.id === chatId
            ? {
                ...chat,
                messages: chat.messages.map((message) =>
                  message.id === id ? { ...message, content: partial } : message
                ),
                updatedAt: Date.now(),
              }
            : chat
        )
      );
      if (index >= fullText.length) {
        clearInterval(typingTimers.current[id]);
        delete typingTimers.current[id];
        onComplete?.();
      }
    }, 30);
    return id;
  };

  const sendMessage = async (text = message, selection?: AgentMatch) => {
    const content = text.trim();
    if (!content || isReplyPendingRef.current || isReplyPending) return;

    const approveIntent = /^(approve|confirm|yes|ok|okay|sure|fine|do it|go ahead|looks good|create it|proceed)$/i.test(content);
    const cancelIntent = /^(cancel|nevermind|never mind|forget it|abort|stop)$/i.test(content);
    if (approveIntent || cancelIntent) {
      const prior = chats.find((c) => c.id === activeChatId)?.messages ?? [];
      const latestProposalMsg = [...prior].reverse().find((m) => m.agentProposal);
      const proposalMsg = latestProposalMsg?.agentProposal?.status === "preview" ? latestProposalMsg : undefined;
      if (proposalMsg?.id) {
        isReplyPendingRef.current = true;
        setIsReplyPending(true);
        setChats((prev) =>
          prev.map((c) =>
            c.id === activeChatId
              ? { ...c, messages: [...c.messages, { role: "user", content, at: Date.now() }], updatedAt: Date.now() }
              : c
          )
        );
        setMessage("");
        try {
          if (approveIntent) {
            await confirmAgentProposal(proposalMsg.id, proposalMsg.agentProposal!, proposalMsg.agentProposal!.fields);
          } else {
            cancelAgentProposal(proposalMsg.id, proposalMsg.agentProposal!);
          }
        } finally {
          isReplyPendingRef.current = false;
          setIsReplyPending(false);
        }
        return;
      }
      // Do not send a stale confirmation token through RAG or leave the user
      // waiting for an answer when there is no plan to confirm or cancel.
      if (activeChatId && latestProposalMsg?.agentProposal?.status !== "collecting") {
        setChats((prev) =>
          prev.map((c) =>
            c.id === activeChatId
              ? { ...c, messages: [...c.messages, { role: "user", content, at: Date.now() }], updatedAt: Date.now() }
              : c
          )
        );
        setMessage("");
        appendAssistant(approveIntent ? "There is no pending action to approve." : "There is no pending action to cancel.", activeChatId);
        return;
      }
    }

    const now = Date.now();
    const userMessage: Message = { role: "user", content, at: now };
    let targetId = activeChatId;

    if (!activeChat || !targetId) {
      targetId = makeId();
      setChats((prev) => [
        {
          id: targetId!,
          title: titleFromMessage(content),
          messages: [userMessage],
          createdAt: now,
          updatedAt: now,
        },
        ...prev,
      ]);
      setActiveChatId(targetId);
    } else {
      setChats((prev) =>
        prev.map((c) =>
          c.id === targetId
            ? {
                ...c,
                title: c.messages.length === 0 ? titleFromMessage(content) : c.title,
                messages: [...c.messages, userMessage],
                updatedAt: now,
              }
            : c
        )
      );
    }

    setMessage("");
    isReplyPendingRef.current = true;
    setIsReplyPending(true);
    setIsThinking(true);

    const priorMessages = chats.find((c) => c.id === targetId)?.messages ?? [];
    const latestAgentProposal = [...priorMessages]
      .reverse()
      .find((m) => m.agentProposal)?.agentProposal;
    const activeProposal =
      latestAgentProposal && ["collecting", "preview"].includes(latestAgentProposal.status)
        ? latestAgentProposal
        : undefined;

    let isTypingReply = false;
    try {
      const { data } = await api.post("/ai/agent/chat", {
        messages: [...priorMessages, userMessage].map((m) => ({
          role: m.role,
          content: m.content,
        })),
        proposal: activeProposal,
        ...(selection ? { selection } : {}),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      }, { timeout: 240_000 });

      const extra: Partial<Message> = {
        agentProposal: data.proposal
          ? {
              ...data.proposal,
              status:
                data.proposal.status === "preview"
                  ? "preview"
                  : data.proposal.status === "cancelled"
                    ? "cancelled"
                    : "collecting",
            }
          : undefined,
        sources: Array.isArray(data.sources) ? data.sources : undefined,
      };
      // RAG answers type out like the reference chatbot; proposals appear
      // immediately so their approval card isn't delayed.
      if (data.proposal) appendAssistant(data.reply || "", targetId, extra);
      else {
        isTypingReply = true;
        typeAssistantReply(data.reply || data.answer || "", targetId, extra, () => {
          isReplyPendingRef.current = false;
          setIsReplyPending(false);
        });
      }
      setKnowledge((prev) => ({
        ...prev,
        status: data.provider ? { ...(prev.status as KnowledgeStatus), provider: data.provider } : prev.status,
      }));
    } catch (error: any) {
      isTypingReply = false;
      appendAssistant(
        error.response?.data?.message ||
          (error.response?.data?.detail
            ? `AI is unavailable right now: ${error.response.data.detail}`
            : "AI is unavailable right now. Make sure Ollama is running and try again."),
        targetId
      );
    } finally {
      setIsThinking(false);
      if (!isTypingReply) {
        isReplyPendingRef.current = false;
        setIsReplyPending(false);
      }
      textareaRef.current?.focus();
    }
  };

  const confirmAgentProposal = async (
    messageId: string,
    proposal: AgentProposal,
    fields: Record<string, string | boolean>
  ) => {
    setIsCreating(true);
    try {
      const { data } = await api.post("/ai/agent/execute", {
        toolId: proposal.toolId,
        fields,
        actions: proposal.actions,
        status: proposal.status,
      });
      patchMessageById(messageId, {
        agentProposal: { ...proposal, fields, status: "confirmed" },
      });
      appendAssistant(data.message || "Done.");
      loadKnowledge();
    } catch (error: any) {
      patchMessageById(messageId, { agentProposal: { ...proposal, status: "failed" } });
      appendAssistant(
        error.response?.data?.message || "I couldn't complete that action. Please try again."
      );
    } finally {
      setIsCreating(false);
    }
  };

  const cancelAgentProposal = (messageId: string, proposal: AgentProposal) => {
    patchMessageById(messageId, { agentProposal: { ...proposal, status: "cancelled" } });
    appendAssistant("No problem — I didn't change anything.");
  };

  const reindexWorkspace = async () => {
    setIsReindexing(true);
    setKnowledgeError("");
    try {
      const { data } = await api.post("/ai/ingest/reindex");
      appendAssistant(data.message || "Vector index rebuilt.");
      await loadKnowledge();
    } catch (error: any) {
      setKnowledgeError(
        error.response?.data?.message || "Could not rebuild the vector index."
      );
    } finally {
      setIsReindexing(false);
    }
  };

  const uploadKnowledgeFile = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingDoc(true);
    setKnowledgeError("");
    const form = new FormData();
    form.append("file", file);
    try {
      const { data } = await api.post("/ai/ingest/document", form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 600_000,
      });
      appendAssistant(data.message || `Indexed "${file.name}".`);
      await loadKnowledge();
    } catch (error: any) {
      setKnowledgeError(
        error.response?.data?.message || "Could not upload and index that document."
      );
    } finally {
      setIsUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeKnowledgeFile = async (refId: string) => {
    try {
      await api.delete(`/ai/ingest/document/file/${encodeURIComponent(refId)}`);
      await loadKnowledge();
    } catch (error: any) {
      setKnowledgeError(error.response?.data?.message || "Could not remove that document.");
    }
  };

  const pullModel = async () => {
    setIsPulling(true);
    setAiError("");
    try {
      await api.post("/ai/pull", {}, { timeout: 600_000 });
      await checkAiStatus();
    } catch (error: any) {
      setAiError(
        error.response?.data?.message || "Couldn't download the model. Is Ollama running?"
      );
    } finally {
      setIsPulling(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Recognition = getSpeechRecognition();
    if (!Recognition) {
      setVoiceError("Voice typing isn't supported in this browser.");
      return;
    }

    const recognition = new Recognition();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    // Anything already typed stays; speech is appended after it.
    spokenBaseRef.current = message.trimEnd();
    finalTranscriptRef.current = "";

    recognition.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) finalText += result[0].transcript;
        else interimText += result[0].transcript;
      }
      finalTranscriptRef.current += finalText;
      const spoken = `${finalTranscriptRef.current}${interimText}`.trim();
      setMessage(
        spokenBaseRef.current
          ? `${spokenBaseRef.current} ${spoken}`
          : spoken
      );
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error !== "no-speech" && event.error !== "aborted") {
        setVoiceError(`Microphone error: ${event.error}. Try again.`);
      }
    };

    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    setVoiceError("");
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError("Couldn't start listening. Try again.");
    }
  };

  const newChat = () => {
    setActiveChatId(null);
    setMessage("");
    if (isMobile) setIsSidebarOpen(false);
    textareaRef.current?.focus();
  };

  const openChat = (id: string) => {
    setActiveChatId(id);
    setMessage("");
    if (isMobile) setIsSidebarOpen(false);
    textareaRef.current?.focus();
  };

  const deleteChat = (id: string) => {
    setChats((prev) => prev.filter((c) => c.id !== id));
    if (activeChatId === id) setActiveChatId(null);
  };

  const commitRename = () => {
    const title = renameValue.trim();
    if (renamingId && title) {
      setChats((prev) =>
        prev.map((c) => (c.id === renamingId ? { ...c, title } : c))
      );
    }
    setRenamingId(null);
    setRenameValue("");
  };

  // Suggestions reflect what the user has worked on in previous chats.
  // const relevantTitles = useMemo(() => {
  //   const history = chats
  //     .flatMap((c) => c.messages.filter((m) => m.role === "user").map((m) => m.content))
  //     .join(" ");
  //   return new Set(
  //     suggestions.filter((s) => s.keyword.test(history)).map((s) => s.title)
  //   );
  // }, [chats]);

  // const orderedSuggestions = useMemo(
  //   () =>
  //     [...suggestions].sort(
  //       (a, b) =>
  //         Number(relevantTitles.has(b.title)) - Number(relevantTitles.has(a.title))
  //     ),
  //   [relevantTitles]
  // );

  const recentPrompts = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    [...chats]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .forEach((chat) => {
        const lastUser = [...chat.messages].reverse().find((m) => m.role === "user");
        if (lastUser && !seen.has(lastUser.content)) {
          seen.add(lastUser.content);
          result.push(lastUser.content);
        }
      });
    return result.slice(0, 3);
  }, [chats]);

  const filteredChats = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [chats, query]);

  const groupedChats = useMemo(() => {
    const groups: { label: string; chats: Chat[] }[] = [
      { label: "Today", chats: [] },
      { label: "Yesterday", chats: [] },
      { label: "Previous 7 days", chats: [] },
      { label: "Older", chats: [] },
    ];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const t = today.getTime();

    [...filteredChats]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .forEach((chat) => {
        const day = new Date(chat.updatedAt);
        day.setHours(0, 0, 0, 0);
        const d = day.getTime();
        if (d === t) groups[0].chats.push(chat);
        else if (d === t - 86_400_000) groups[1].chats.push(chat);
        else if (d >= t - 7 * 86_400_000) groups[2].chats.push(chat);
        else groups[3].chats.push(chat);
      });

    return groups.filter((g) => g.chats.length > 0);
  }, [filteredChats]);

  const lastAssistantMessageIndex = messages.reduce(
    (lastIndex, msg, index) => (msg.role === "assistant" ? index : lastIndex),
    -1
  );

  return (
  



    <div className="relative isolate flex h-full min-h-0 w-full bg-bg text-text">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          backgroundImage: `
            linear-gradient(to right, var(--color-border) 1px, transparent 1px),
            linear-gradient(to bottom, var(--color-border) 1px, transparent 1px)
          `,
          backgroundSize: "20px 30px",
          WebkitMaskImage:
            "radial-gradient(ellipse 70% 60% at 50% 100%, #000 60%, transparent 100%)",
          maskImage:
            "radial-gradient(ellipse 70% 60% at 50% 100%, #000 60%, transparent 100%)",
        }}
      />

      <main className="relative z-10 flex min-h-0 flex-1 flex-col">
        {!isSidebarOpen && (
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            aria-label={`Open chat history${chats.length ? `, ${chats.length} chats` : ""}`}
            aria-expanded={false}
            title="Open chat history"
            className="absolute right-4 top-3 z-10 flex min-h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text-secondary shadow-sm transition hover:border-border-hover hover:bg-surface-hover hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <PanelRightOpen size={16} />
            <span>Chat history</span>
            {chats.length > 0 && (
              <span className="rounded-full bg-surface-hover px-1.5 py-0.5 text-[10px] text-text-tertiary">
                {chats.length}
              </span>
            )}
          </button>
        )}

        {/* Conversation area */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col px-4 py-8 sm:px-6 lg:px-8">
            {messages.length === 0 ? (
              /* Welcome screen */
              <div className="my-auto flex flex-col items-start py-6 text-left">
                <div className="relative mb-7 group ">
                  <div className="absolute -inset-8 rounded-full bg-cyan-400/20 blur-2xl group-hover:bg-cyan-400/40 transition-all duration-250" />
                  <div className="absolute -inset-5 rounded-full bg-violet-500/20 blur-xl group-hover:bg-violet-500/40 transition-all duration-250" />
                  <img
                    src="/Orb.gif"
                    alt=""
                    className="animate-spin-slow relative h-20 w-20 rounded-full object-cover shadow-[0_10px_40px_rgba(34,211,238,0.25)] -rotate-45"
                  />
                </div>

                <h2 className="mt-5 text-[30px] font-semibold tracking-tight text-text md:text-[38px]">
                  What&apos;s the plan{" "}
                  <span className="bg-linear-to-r from-cyan-500 via-sky-500 to-violet-500 bg-clip-text text-transparent">
                    today?
                  </span>
                </h2>

                <p className="mt-3 max-w-lg text-sm leading-7 text-text-secondary">
                  I&apos;m your FlowDesk AI agent. Tell me what you want to
                  accomplish, or pick a suggestion below to get started.
                </p>

                {recentPrompts.length > 0 && (
                  <div className="mt-7 w-full max-w-[680px]">
                    <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                      <Clock3 size={13} />
                      Pick up where you left off
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recentPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => sendMessage(prompt)}
                          title={prompt}
                          className="max-w-full rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-text-secondary transition hover:border-border-hover hover:text-text"
                        >
                          <span className="block max-w-[240px] truncate">{prompt}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Suggestions */}
                {/* <div className="mt-9 w-full max-w-[680px]">
                  <div className="mb-4 flex items-center gap-4">
                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                      Suggested actions
                    </span>
                    <span className="h-px flex-1 bg-border" />
                  </div>

                  <div className="grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
                    {orderedSuggestions.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => sendMessage(item.prompt)}
                        className="group flex items-start gap-3.5 rounded-2xl border border-border bg-surface p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-border-hover hover:shadow-md"
                      >
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${item.tone}`}
                        >
                          <item.icon size={18} />
                        </span>

                        <span className="min-w-0 flex-1 ">
                          <span className="block text-[13px] font-semibold text-text text-left">
                            {item.title}
                            {relevantTitles.has(item.title) && (
                              <span className="ml-2 align-middle rounded-full bg-primary-light px-1.5 py-0.5 text-[9px] font-medium text-primary">
                                For you
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 block text-xs leading-5 text-text-tertiary text-left">
                            {item.description}
                          </span>
                        </span>

                        <ArrowUpRight
                          size={15}
                          className="mt-0.5 shrink-0 text-text-tertiary opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                        />
                      </button>
                    ))}
                  </div>
                </div> */}
              </div>
            ) : (
              /* Conversation */
              <div className="space-y-6 py-2">
                {messages.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex animate-fade-in gap-3 ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`flex min-w-0 flex-col gap-1 ${
                        msg.role === "user"
                          ? "max-w-[85%] items-end"
                          : "w-full max-w-[85%] items-start"
                      }`}
                    >
                      <div
                        className={`chat-bubble whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-7 ${
                          msg.role === "user"
                            ? "rounded-br-sm bg-primary text-white shadow-sm"
                            : "rounded-tl-sm border border-border bg-surface shadow-sm"
                        }`}
                      >
                        {msg.content}
                      </div>

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.sources.slice(0, 4).map((source, sourceIndex) => (
                            <span
                              key={`${source.refId}-${sourceIndex}`}
                              title={`${source.source} · match ${source.score}`}
                              className="rounded-full border border-border bg-surface-hover px-2 py-0.5 text-[10px] text-text-tertiary"
                            >
                              {source.source}: {source.title}
                            </span>
                          ))}
                        </div>
                      )}

                      {msg.agentProposal?.matches && msg.agentProposal.matches.length > 0 && (
                        <div className="mt-2 w-full space-y-1.5">
                          {msg.agentProposal.matches.map((match, matchIndex) => (
                            <button
                              key={`${match.id}-${matchIndex}`}
                              type="button"
                              disabled={isReplyPending}
                              onClick={() => sendMessage(`Use ${match.title}`, match)}
                              className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-left transition hover:border-border-hover hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-xs font-semibold text-text">
                                  {matchIndex + 1}. {match.title}
                                </span>
                                {(match.subtitle || match.status || match.updatedAt) && (
                                  <span className="mt-0.5 block truncate text-[10px] text-text-tertiary">
                                    {[match.subtitle, match.status, match.updatedAt ? `updated ${match.updatedAt}` : ""].filter(Boolean).join(" · ")}
                                  </span>
                                )}
                              </span>
                              <span className="shrink-0 text-[10px] font-medium text-primary">Select →</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.agentProposal?.summary && msg.agentProposal.summary.length > 0 && (
                        <div className="mt-2 w-full rounded-xl border border-border bg-surface-hover/60 p-3 text-[11px] leading-5 text-text-secondary">
                          <div className="mb-1 font-semibold text-primary">Record details</div>
                          {msg.agentProposal.summary.map((line, lineIndex) => (
                            <div key={`${lineIndex}-${line}`} className="pl-2 text-text">{line}</div>
                          ))}
                        </div>
                      )}

                      {msg.agentProposal?.status === "preview" && (
                        <div className="mt-2 w-full rounded-xl border border-border bg-surface-hover/60 p-3 text-[11px] leading-5 text-text-secondary">
                          <div className="mb-1 font-semibold text-primary">{msg.agentProposal.actions?.length ? (msg.agentProposal.toolId === "create_leads_and_schedule_visit" ? "Combined CRM plan" : "Combined action plan") : "Plan preview"}</div>
                          {msg.agentProposal.actions?.length ? msg.agentProposal.actions.map((action, actionIndex) => {
                            const tool = agentTools.find((candidate) => candidate.id === action.toolId);
                            return <div key={`${action.toolId}-${actionIndex}`} className="mt-2">
                              <div className="font-medium text-text">{tool?.label || action.toolId}</div>
                              {tool?.fields.filter((field) => String(action.fields[field.key] ?? "").trim()).map((field) => (
                                <div key={field.key} className="pl-2"><span className="font-medium text-text">{field.label}:</span>{" "}{String(action.fields[field.key])}</div>
                              ))}
                            </div>;
                          }) : agentTools
                            .find((tool) => tool.id === msg.agentProposal?.toolId)
                            ?.fields.filter((field) => String(msg.agentProposal?.fields[field.key] ?? "").trim())
                            .map((field) => (
                              <div key={field.key}>
                                <span className="font-medium text-text">{field.label}:</span>{" "}
                                {["target", "project", "board"].includes(field.key) && msg.agentProposal?.selected?.title
                                  ? msg.agentProposal.selected.title
                                  : String(msg.agentProposal!.fields[field.key])}
                              </div>
                            ))}
                          <div className="mt-3 flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isReplyPending}
                              onClick={() => sendMessage("approve")}
                              className="inline-flex items-center gap-1 rounded-lg bg-success px-3 py-1.5 text-[11px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Check size={12} /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={isReplyPending}
                              onClick={() => sendMessage("cancel")}
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-[11px] font-medium text-text-secondary transition hover:border-border-hover hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <X size={12} /> Cancel
                            </button>
                            <span className="text-[10px] text-text-tertiary">or type approve / cancel</span>
                          </div>
                        </div>
                      )}

                      {msg.agentProposal?.status === "confirmed" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success-light px-2 py-1 text-[10px] font-medium text-success">
                          <Check size={11} /> Action completed
                        </span>
                      )}
                      {msg.agentProposal?.status === "cancelled" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-hover px-2 py-1 text-[10px] font-medium text-text-tertiary">
                          <X size={11} /> Cancelled
                        </span>
                      )}
                      {msg.agentProposal?.status === "failed" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-danger-light px-2 py-1 text-[10px] font-medium text-danger">
                          <X size={11} /> Action failed
                        </span>
                      )}


                      <span className="px-1 text-[10px] text-text-tertiary">
                        {msg.role === "user" ? "You" : "FlowDesk AI"} ·{" "}
                        {formatTime(msg.at)}
                      </span>
                      {msg.role === "assistant" && index === lastAssistantMessageIndex && (
                        <img
                          src="/Orb.gif"
                          alt=""
                          aria-hidden="true"
                          className="mt-1 h-12 w-12 shrink-0 rounded-full object-cover -rotate-45"
                        />
                      )}
                    </div>
                  </div>
                ))}

                {isThinking && (
                  <div className="flex animate-fade-in justify-start">
                    <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-border bg-surface px-4 py-4">
                      {[0, 150, 300].map((delay) => (
                        <span
                          key={delay}
                          className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-tertiary"
                          style={{ animationDelay: `${delay}ms` }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </div>

        {/* Message composer */}
        <div className="">
          <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8">
            

                  
            <div className="rounded-2xl -inset-10 border border-border bg-surface shadow-[0_6px_30px_rgba(0,0,0,0.06)] transition-all focus-within:border-primary mb-5 shadow-4xl shadow-violet-400/20 ">
              <textarea
                ref={textareaRef}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask FlowDesk AI anything..."
                rows={2}
                className="max-h-40 min-h-[64px] w-full resize-none bg-transparent px-5 pt-4 text-sm leading-6 text-text outline-none placeholder:text-text-tertiary"
              />

              <div className="flex items-center justify-between gap-2 px-3 pb-3">
                <div className="flex items-center gap-1">
                  {/* <button
                    type="button"
                    onClick={toggleListening}
                    aria-pressed={isListening}
                    title={isListening ? "Stop listening" : "Speak to type"}
                    className={`rounded-lg p-2 transition ${
                      isListening
                        ? "animate-pulse bg-danger-light text-danger"
                        : "text-text-tertiary hover:bg-surface-hover hover:text-text"
                    }`}
                  >
                    <Mic size={17} />
                  </button> */}

                  {/* {!isListening && */}
                    <div className="ml-2 hidden items-center gap-1.5 text-[10px] text-text-tertiary md:flex">
                      <Command size={12} />
                      <span>Enter to send</span>
                      <span className="text-border">·</span>
                      <span>Shift + Enter for a new line</span>
                    </div>
                  {/* } */}
                  {/* {isListening ? (
                    <span className="ml-2 flex items-center gap-1.5 text-[10px] text-danger">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-danger" />
                      Listening... speak now
                    </span>
                  ) : (
                    <div className="ml-2 hidden items-center gap-1.5 text-[10px] text-text-tertiary md:flex">
                      <Command size={12} />
                      <span>Enter to send</span>
                      <span className="text-border">·</span>
                      <span>Shift + Enter for a new line</span>
                    </div>
                  )} */}
                </div>
                
                <div className="flex items-center gap-2">

                {isListening && 
                    <span className="ml-2 flex items-center gap-1.5 text-[10px] text-danger">
                      Listening
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-danger" />
                    </span>
                }
                <button
                    type="button"
                    onClick={toggleListening}
                    aria-pressed={isListening}
                    title={isListening ? "Stop listening" : "Speak to type"}
                    className={`rounded-lg p-2 transition ${
                      isListening
                        ? "animate-pulse bg-danger-light text-danger"
                        : "text-text-tertiary hover:bg-surface-hover hover:text-text"
                    }`}
                  >
                    <Mic size={18} />
                  </button>
                <button
                  type="button"
                  onClick={() => sendMessage()}
                  disabled={!message.trim() || isReplyPending || isListening}
                  title="Send message"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-sm transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-text-tertiary disabled:shadow-none"
                  >
                  <ArrowUp size={18} />
                </button>
                  </div>
              </div>
            </div>

            {voiceError && (
              <p className="mt-2 text-[11px] text-danger">{voiceError}</p>
            )}
          </div>
        </div>
      </main>

      {/* Right-side chat history rail */}
      {isSidebarOpen && (
        <>
          {isMobile && (
            <div
              className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm"
              onClick={() => setIsSidebarOpen(false)}
            />
          )}
          <aside
            className={`flex shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl ${
              isMobile
                ? "fixed bottom-3 right-3 top-3 z-[101] w-[min(320px,calc(88vw-24px))] shadow-2xl"
                : "relative z-10 my-3 mr-3 w-[300px]"
            }`}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-3.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">Your chats</span>
              </div>
              <button
                type="button"
                onClick={() => setIsSidebarOpen(false)}
                title="Hide chat history"
                className="rounded-lg p-1.5 text-text-tertiary transition hover:bg-surface-hover hover:text-text"
              >
                <PanelRightClose size={16} />
              </button>
            </div>

            <div className="shrink-0 px-3 pb-3 pt-3">
              <button
                type="button"
                onClick={newChat}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-primary-hover"
              >
                <Plus size={15} />
                New chat
              </button>
            </div>

            <div className="shrink-0 px-3 pb-3">
              <div className="flex items-center gap-2 rounded-xl border border-border bg-bg px-3 py-2 transition focus-within:border-primary">
                <Search size={14} className="shrink-0 text-text-tertiary" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search chats"
                  className="w-full bg-transparent text-xs text-text outline-none placeholder:text-text-tertiary"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
              {filteredChats.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-hover text-text-tertiary">
                    <Search size={17} />
                  </div>
                  <p className="text-xs font-medium text-text-secondary">
                    {chats.length ? "No chats found" : "No chats yet"}
                  </p>
                  <p className="text-[11px] leading-5 text-text-tertiary">
                    {chats.length
                      ? "Try a different search."
                      : "Start a new chat and it will show up here."}
                  </p>
                </div>
              ) : (
                groupedChats.map((group) => (
                  <div key={group.label} className="mb-4">
                    <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                      {group.label}
                    </p>
                    <div className="space-y-1">
                      {group.chats.map((chat) => {
                        const isActive = chat.id === activeChatId;
                        const lastMessage = chat.messages[chat.messages.length - 1];
                        return (
                          <div
                            key={chat.id}
                            className={`group rounded-xl px-2.5 py-2 transition ${
                              isActive ? "bg-primary-light" : "hover:bg-surface-hover"
                            }`}
                          >
                            {renamingId === chat.id ? (
                              <input
                                autoFocus
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onBlur={commitRename}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitRename();
                                  if (e.key === "Escape") {
                                    setRenamingId(null);
                                    setRenameValue("");
                                  }
                                }}
                                className="w-full rounded-md border border-primary bg-surface px-2 py-1 text-xs text-text outline-none"
                              />
                            ) : (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openChat(chat.id)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <span
                                    className={`block truncate text-xs font-medium ${
                                      isActive ? "text-primary" : "text-text"
                                    }`}
                                  >
                                    {chat.title}
                                  </span>
                                  <span className="mt-0.5 flex items-center gap-1 text-[10px] text-text-tertiary">
                                    <span className="truncate">
                                      {lastMessage?.content ?? "Empty chat"}
                                    </span>
                                    <span className="shrink-0">
                                      · {relativeTime(chat.updatedAt)}
                                    </span>
                                  </span>
                                </button>
                                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                                  <button
                                    type="button"
                                    title="Rename chat"
                                    onClick={() => {
                                      setRenamingId(chat.id);
                                      setRenameValue(chat.title);
                                    }}
                                    className="rounded-md p-1 text-text-tertiary transition hover:bg-surface hover:text-text"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    title="Delete chat"
                                    onClick={() => deleteChat(chat.id)}
                                    className="rounded-md p-1 text-text-tertiary transition hover:bg-danger-light hover:text-danger"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="shrink-0 border-t border-border px-4 py-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">
                  <FileText size={12} />
                  Knowledge base
                </span>
                <span className="truncate text-[10px] text-text-tertiary">
                  {knowledge.status
                    ? `${knowledge.status.count} chunks · ${knowledge.status.provider === "atlas" ? "Atlas" : "Local"}`
                    : "Not indexed yet"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={reindexWorkspace}
                  disabled={isReindexing}
                  className="flex-1 rounded-lg border border-border px-2 py-1.5 text-[10px] font-medium text-text-secondary transition hover:bg-surface-hover disabled:opacity-50"
                >
                  {isReindexing ? "Indexing..." : "Rebuild index"}
                </button>
                {/* <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingDoc}
                  className="flex-1 rounded-lg border border-border px-2 py-1.5 text-[10px] font-medium text-text-secondary transition hover:bg-surface-hover disabled:opacity-50"
                >
                  {isUploadingDoc ? "Uploading..." : "Add document"}
                </button> */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md,.json"
                  className="hidden"
                  onChange={(event) => uploadKnowledgeFile(event.target.files?.[0])}
                />
              </div>
              {knowledge.files.length > 0 && (
                <div className="mt-2 max-h-20 space-y-1 overflow-y-auto">
                  {knowledge.files.map((file) => (
                    <div
                      key={file.refId}
                      className="flex items-center gap-1 rounded-md bg-surface-hover px-2 py-1 text-[10px] text-text-tertiary"
                    >
                      <FileText size={11} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate" title={file.title}>
                        {file.title}
                      </span>
                      <span className="shrink-0">{file.chunks}</span>
                      <button
                        type="button"
                        title="Remove from index"
                        onClick={() => removeKnowledgeFile(file.refId)}
                        className="shrink-0 rounded p-0.5 hover:text-danger"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {knowledgeError && (
                <p className="mt-1 text-[10px] text-danger">{knowledgeError}</p>
              )}
            </div>

            <div className="shrink-0 border-t border-border px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-text-tertiary">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      aiStatus?.available && aiStatus.modelInstalled
                        ? "bg-success"
                        : "bg-danger"
                    }`}
                  />
                  <span className="truncate">
                    {aiStatus?.available
                      ? aiStatus.modelInstalled
                        ? `RAG ready · ${aiStatus.model}`
                        : "AI models need download"
                      : "Ollama offline"}
                  </span>
                </span>
                {aiStatus && (!aiStatus.available || !aiStatus.modelInstalled) && (
                  <button
                    type="button"
                    onClick={pullModel}
                    disabled={isPulling}
                    className="shrink-0 text-[10px] font-medium text-primary transition hover:underline disabled:opacity-50"
                  >
                    {isPulling ? "Downloading..." : "Setup"}
                  </button>
                )}
              </div>
              {aiError && <p className="mt-1 text-[10px] text-danger">{aiError}</p>}
            </div>
          </aside>
        </>
      )}
    </div>


  );
};

export default AiDashboard;
