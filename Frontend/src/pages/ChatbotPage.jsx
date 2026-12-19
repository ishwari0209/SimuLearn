import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Lottie from "lottie-react";
import { ALERT_FADE, EASE_OUT } from "../lib/motion";
import {
  Bot,
  Check,
  Copy,
  Loader2,
  MessageSquarePlus,
  Search,
  Send,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { chatApi } from "../lib/api";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { studyOrbitLottie } from "../assets/lottieAnimations";

const SUBJECT_OPTIONS = [
  "Auto-Detect",
  "Mathematics",
  "Physics",
  "Computer Science",
  "Chemistry",
  "Biology",
  "History & Humanities",
];

const FOLLOWUP_CHIPS = [
  "Explain this simpler with an analogy",
  "Give me a worked example",
  "Quiz me with 2 practice questions",
];

const STARTER_PROMPTS = [
  "What is a derivative in calculus and how is the power rule used?",
  "Explain Newton's Second Law with a real-world example",
  "How does Binary Search achieve O(log n) time complexity?",
  "What happens during photosynthesis inside plant cells?",
];

export function ChatbotPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [activeSubject, setActiveSubject] = useState("Auto-Detect");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [error, setError] = useState("");

  const bottomRef = useRef(null);
  const initialHandledRef = useRef(false);

  const loadConversations = useCallback(async () => {
    const list = await chatApi.listConversations();
    setConversations(list);
    return list;
  }, []);

  const openConversation = useCallback(async (convId) => {
    setError("");
    const detail = await chatApi.getConversation(convId);
    setActiveConversationId(detail.id);
    setMessages(detail.messages);
  }, []);

  useEffect(() => {
    let active = true;
    loadConversations()
      .then(async (list) => {
        if (!active || initialHandledRef.current) return;
        initialHandledRef.current = true;

        const navConvId = location.state?.conversationId;
        const navPrompt = location.state?.initialPrompt;
        const queryTopic = searchParams.get("topic");
        const queryLang = searchParams.get("lang");
        const shouldPrefill = searchParams.get("prefill") === "1";

        if (navConvId) {
          await openConversation(navConvId);
        } else if (navPrompt) {
          setInput(navPrompt);
        } else if (shouldPrefill && queryTopic) {
          const langNote = queryLang && queryLang !== "en" ? ` (in ${queryLang})` : "";
          setInput(`Help me understand ${queryTopic}${langNote} step by step with an example.`);
        } else if (list.length > 0) {
          await openConversation(list[0].id);
        }
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [loadConversations, openConversation, location.state]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const startNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
    setError("");
  };

  const handleDeleteConversation = async (e, convId) => {
    e.stopPropagation();
    try {
      await chatApi.deleteConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) {
        startNewChat();
      }
    } catch {
      setError("Could not delete conversation.");
    }
  };

  const handleCopyResponse = async (msgId, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError("Clipboard access denied.");
    }
  };

  const sendMessage = async (overrideText) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    setError("");
    if (!overrideText) setInput("");
    setSending(true);

    const optimisticUserMsg = {
      id: `temp-${Date.now()}`,
      role: "user",
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const payload = {
        conversation_id: activeConversationId,
        message: text,
        subject: activeConversationId || activeSubject === "Auto-Detect" ? null : activeSubject,
      };
      const res = await chatApi.sendMessage(payload);

      setActiveConversationId(res.conversation_id);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUserMsg.id),
        res.user_message,
        res.assistant_message,
      ]);
      await loadConversations();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setError(err.response?.data?.detail || "Failed to get AI response. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const filteredConversations = conversations.filter(
    (c) =>
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.subject.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="h-[calc(100vh-7rem)] lg:h-[calc(100vh-4rem)] flex flex-col md:flex-row gap-4">
      {/* Left Panel: Conversation History */}
      <aside className="w-full md:w-72 shrink-0 bg-white rounded-2xl border border-stone-200 flex flex-col overflow-hidden max-h-56 md:max-h-full">
        <div className="p-3.5 border-b border-stone-100 space-y-2.5">
          <button
            type="button"
            onClick={startNewChat}
            className="btn-smooth w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
            New Study Chat
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {loadingHistory ? (
            <div className="space-y-2 p-1">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl border border-stone-100 bg-stone-50/70 space-y-2 animate-pulse"
                >
                  <div className="h-2.5 w-16 bg-stone-200 rounded" />
                  <div className="h-3.5 w-4/5 bg-stone-200 rounded" />
                  <div className="h-2.5 w-3/5 bg-stone-100 rounded" />
                </div>
              ))}
            </div>
          ) : filteredConversations.length === 0 ? (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2 }}
              className="text-xs text-stone-400 text-center py-6"
            >
              No saved chats yet. Ask a question to start!
            </motion.p>
          ) : (
            <AnimatePresence initial={false}>
              {filteredConversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                return (
                  <motion.div
                    key={conv.id}
                    layout="position"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    onClick={() => openConversation(conv.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && openConversation(conv.id)}
                    className={`group flex items-start justify-between gap-2 p-3 rounded-xl cursor-pointer transition-all duration-200 ${
                      isActive
                        ? "bg-teal-50 border border-teal-200 shadow-xs"
                        : "hover:bg-stone-50 hover:translate-x-0.5 border border-transparent"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wide text-teal-700 mb-0.5">
                        {conv.subject}
                      </span>
                      <p className="text-xs font-semibold text-stone-900 truncate">{conv.title}</p>
                      <p className="text-[11px] text-stone-500 truncate mt-0.5">
                        {conv.last_message_preview}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(e, conv.id)}
                      aria-label="Delete conversation"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-all duration-150"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>
      </aside>

      {/* Right Panel: Interactive Chat Area */}
      <section className="flex-1 bg-white rounded-2xl border border-stone-200 flex flex-col overflow-hidden min-h-0">
        {/* Chat Header */}
        <div className="px-5 py-3.5 border-b border-stone-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display font-bold text-sm sm:text-base text-stone-900">
                SimuLearn AI Academic Assistant
              </h1>
              <p className="text-[11px] text-stone-500">
                Contextual follow-ups • Clear structured explanations
              </p>
            </div>
          </div>

          {!activeConversationId && (
            <div className="flex items-center gap-2">
              <label htmlFor="subject-select" className="text-xs font-medium text-stone-500">
                Subject:
              </label>
              <select
                id="subject-select"
                value={activeSubject}
                onChange={(e) => setActiveSubject(e.target.value)}
                className="text-xs font-medium bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 text-stone-700 focus:outline-none focus:border-teal-600"
              >
                {SUBJECT_OPTIONS.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-stone-50/40">
          {messages.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-6"
            >
              <div className="w-24 h-24 mb-2">
                <Lottie animationData={studyOrbitLottie} loop className="w-24 h-24" />
              </div>
              <h2 className="font-display text-xl font-bold text-stone-900">
                What would you like to understand today?
              </h2>
              <p className="text-sm text-stone-500 mt-1.5 mb-6">
                Ask any academic question below, or choose a starter prompt to begin.
              </p>

              <div className="grid sm:grid-cols-2 gap-3 w-full">
                {STARTER_PROMPTS.map((prompt, index) => (
                  <motion.button
                    key={prompt}
                    type="button"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: index * 0.05 }}
                    onClick={() => sendMessage(prompt)}
                    className="btn-smooth card-interactive text-left p-3.5 rounded-xl bg-white border border-stone-200 hover:border-teal-300 hover:bg-teal-50/40 text-xs font-medium text-stone-700 shadow-sm cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-teal-600 mb-1.5" />
                    {prompt}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                  className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? "bg-teal-700 text-white rounded-tr-sm text-sm leading-relaxed"
                        : "bg-white border border-stone-200/90 shadow-sm rounded-tl-sm"
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <div className="space-y-3">
                        <MarkdownRenderer content={msg.content} />
                        <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-4">
                          <span className="text-[10px] font-medium text-stone-400 uppercase tracking-wider">
                            {msg.provider && msg.provider !== "demo-tutor" ? msg.provider : "SimuLearn AI"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyResponse(msg.id, msg.content)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-teal-700 transition-colors cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="text-emerald-600">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy response</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {isUser && (
                    <div className="w-8 h-8 rounded-xl bg-stone-200 text-stone-700 flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </motion.div>
              );
            })
          )}

          <AnimatePresence>
            {sending && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="flex gap-3 items-center"
              >
                <div className="w-8 h-8 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-4 py-3 text-xs text-stone-500 flex items-center gap-2 shadow-xs">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
                  Thinking through a clear explanation...
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div ref={bottomRef} />
        </div>

        {/* Follow-up Chips + Composer */}
        <div className="p-3.5 sm:p-4 bg-white border-t border-stone-100 space-y-2.5">
          <AnimatePresence>
            {error && (
              <motion.p
                {...ALERT_FADE}
                className="text-xs text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {messages.length > 0 && !sending && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="flex flex-wrap gap-1.5"
              >
                {FOLLOWUP_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => sendMessage(chip)}
                    className="text-[11px] font-medium px-3 py-1 rounded-full bg-stone-100 hover:bg-teal-50 text-stone-600 hover:text-teal-800 border border-transparent hover:border-teal-200 active:scale-[0.97] transition-all duration-150 cursor-pointer"
                  >
                    + {chip}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-end gap-2.5">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask an academic question or follow-up (Enter to send, Shift+Enter for new line)..."
              className="flex-1 resize-none px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600 max-h-32"
            />
            <button
              type="button"
              onClick={() => sendMessage()}
              disabled={!input.trim() || sending}
              aria-label="Send message"
              className="btn-smooth p-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white shadow-sm cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
