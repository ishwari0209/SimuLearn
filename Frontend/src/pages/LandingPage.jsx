import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Lottie from "lottie-react";
import { ALERT_FADE, EASE_OUT, REVEAL, SPRING_SNAPPY } from "../lib/motion";
import {
  ArrowRight,
  BookOpen,
  Bot,
  CalendarCheck,
  Check,
  CheckCircle2,
  Compass,
  Download,
  History,
  Layers,
  Mail,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Video,
  WifiOff,
} from "lucide-react";
import { Navbar } from "../components/Navbar";
import { Tilt3D } from "../components/Tilt3D";
import { studyOrbitLottie } from "../assets/lottieAnimations";
import { contactApi } from "../lib/api";

const heroContainer = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.1 } },
};
const heroItem = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
};

const moreFeatures = [
  { icon: Layers, title: "Contextual follow-ups", description: "Say “explain simpler” or “quiz me” and the tutor remembers your session." },
  { icon: History, title: "Saved conversations", description: "Revisit old threads and copy formatted notes in one click." },
  { icon: Compass, title: "Student dashboard", description: "Track questions, subjects and weekly study momentum." },
  { icon: ShieldCheck, title: "Secure sign-in", description: "Email or Google login verified with Firebase." },
];

/* ---------- small 3D helpers ---------- */
const Slab = ({ z = -28, offset = 14 }) => (
  <div
    className="absolute inset-0 rounded-3xl bg-teal-900/90"
    style={{ transform: `translate3d(${offset}px, ${offset}px, ${z}px)` }}
  />
);

const Card = ({ z, className = "", children, float = 0, delay = 0 }) => (
  <motion.div
    style={{ z }}
    animate={float ? { y: [0, -float, 0] } : undefined}
    transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay }}
    className={`absolute rounded-2xl bg-white border border-stone-200 shadow-2xl shadow-stone-900/20 ${className}`}
  >
    {children}
  </motion.div>
);

/* ---------- mockups ---------- */
function PlanMock({ compact = false }) {
  const rows = [
    ["Mon", "Limits & continuity", true],
    ["Tue", "Derivative rules", true],
    ["Wed", "Chain rule practice", false],
    ["Thu", "Practice quiz (20 min)", false],
  ];
  return (
    <div className="p-4 text-xs">
      <div className="flex items-center justify-between mb-3">
        <p className="font-display font-bold text-stone-900 text-sm">Calculus · Week 1</p>
        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-700 font-semibold">62%</span>
      </div>
      <div className="h-1.5 rounded-full bg-stone-100 mb-3 overflow-hidden">
        <div className="h-full w-[62%] rounded-full bg-teal-700" />
      </div>
      <div className="space-y-1.5">
        {(compact ? rows.slice(0, 3) : rows).map(([d, t, done]) => (
          <div key={d} className="flex items-center gap-2.5 rounded-lg bg-stone-50 border border-stone-100 px-2.5 py-2">
            <span className={`w-4 h-4 rounded-md flex items-center justify-center ${done ? "bg-teal-700 text-white" : "border border-stone-300 bg-white"}`}>
              {done && <Check className="w-3 h-3" />}
            </span>
            <span className="w-8 font-semibold text-stone-500">{d}</span>
            <span className={done ? "text-stone-400 line-through" : "text-stone-700"}>{t}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChatMock() {
  return (
    <div className="p-4 text-xs space-y-2.5">
      <div className="flex items-center gap-2 pb-2.5 border-b border-stone-100">
        <div className="w-8 h-8 rounded-xl bg-teal-50 overflow-hidden">
          <Lottie animationData={studyOrbitLottie} loop className="w-8 h-8" />
        </div>
        <div>
          <p className="font-display font-bold text-stone-900 text-[13px]">AI Tutor</p>
          <p className="text-[10px] text-teal-700 font-medium">Online · Physics</p>
        </div>
      </div>
      <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-teal-700 text-white px-3 py-2">
        Why don’t heavier objects fall faster in a vacuum?
      </div>
      <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-stone-50 border border-stone-200 p-3 text-stone-700 space-y-1">
        <p className="font-semibold text-stone-900">Two effects cancel out</p>
        <p>
          Force grows with mass (<code className="font-mono text-teal-800">F = mg</code>) but so does inertia,
          so <code className="font-mono text-teal-800">a = g</code> for every object.
        </p>
      </div>
      <div className="flex gap-1.5 pt-1">
        {["Explain simpler", "Quiz me"].map((c) => (
          <span key={c} className="px-2.5 py-1 rounded-full border border-stone-200 text-stone-600 bg-white">{c}</span>
        ))}
      </div>
    </div>
  );
}

function VideoMock({ small = false }) {
  return (
    <div className="p-2.5">
      <div className="relative rounded-xl overflow-hidden bg-teal-900 aspect-video">
        <div className="absolute inset-0 bg-grid-dark opacity-60" />
        <svg viewBox="0 0 320 180" className="absolute inset-0 w-full h-full">
          <path className="draw" d="M30 140 Q 110 10 200 140" fill="none" stroke="#fcd34d" strokeWidth="3" strokeLinecap="round" />
          <path className="draw draw-delay" d="M30 150 H 290" fill="none" stroke="#99f6e4" strokeWidth="2" strokeLinecap="round" />
          {!small && (
            <text x="205" y="60" fill="#ccfbf1" fontSize="13" fontFamily="monospace">y = v·t − ½gt²</text>
          )}
        </svg>
        <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-white/95 pl-1 pr-2.5 py-1 text-[10px] font-semibold text-stone-800">
          <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-[9px]">T</span>
          Step 2: the arc of motion
        </div>
        <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-amber-400 text-teal-950 px-1.5 py-0.5 text-[9px] font-bold">
          <WifiOff className="w-2.5 h-2.5" /> OFFLINE
        </span>
      </div>
      <div className="flex items-center gap-2 pt-2 px-1">
        <span className="w-6 h-6 rounded-full bg-teal-700 text-white flex items-center justify-center"><Play className="w-3 h-3 fill-current" /></span>
        <div className="flex-1 h-1.5 rounded-full bg-stone-200 overflow-hidden"><div className="scrub h-full rounded-full bg-teal-700" /></div>
        <span className="text-[10px] text-stone-500 font-medium">2:14</span>
      </div>
    </div>
  );
}

function FeatureRow({ reverse, icon: Icon, eyebrow, title, desc, bullets, children }) {
  return (
    <div className="grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
      <motion.div
        initial={{ opacity: 0, x: reverse ? 40 : -40, y: 16 }}
        whileInView={{ opacity: 1, x: 0, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.7, ease: EASE_OUT }}
        className={`space-y-5 ${reverse ? "lg:order-2" : ""}`}
      >
        <span className="group inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700">
          <span className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110"><Icon className="w-4 h-4" /></span>
          {eyebrow}
        </span>
        <h3 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">{title}</h3>
        <p className="text-stone-600 leading-relaxed">{desc}</p>
        <ul className="space-y-2.5">
          {bullets.map((b, bi) => (
            <motion.li
              key={b}
              initial={{ opacity: 0, x: reverse ? 18 : -18 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.8 }}
              transition={{ duration: 0.5, delay: 0.25 + bi * 0.12, ease: EASE_OUT }}
              className="flex items-start gap-2.5 text-sm text-stone-700"
            >
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-teal-700 shrink-0" />
              {b}
            </motion.li>
          ))}
        </ul>
      </motion.div>

      <Tilt3D max={8} revealX={reverse ? -50 : 50} className={`${reverse ? "lg:order-1" : ""} max-w-md w-full mx-auto`}>
        <div className="relative preserve-3d" style={{ transform: "rotateX(4deg) rotateY(-8deg)" }}>
          <Slab />
          <div className="relative rounded-3xl bg-white border border-stone-200 shadow-xl" style={{ transform: "translateZ(10px)" }}>
            {children}
          </div>
        </div>
      </Tilt3D>
    </div>
  );
}

export function LandingPage() {
  const [contactForm, setContactForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [contactStatus, setContactStatus] = useState({ type: "", text: "" });
  const [submittingContact, setSubmittingContact] = useState(false);

  const handleContactSubmit = async (e) => {
    e.preventDefault();
    setContactStatus({ type: "", text: "" });

    if (contactForm.message.trim().length < 10) {
      setContactStatus({
        type: "error",
        text: "Please enter at least 10 characters in your message.",
      });
      return;
    }

    setSubmittingContact(true);
    try {
      const res = await contactApi.submit(contactForm);
      setContactStatus({ type: "success", text: res.message });
      setContactForm({ name: "", email: "", subject: "", message: "" });
    } catch (err) {
      setContactStatus({
        type: "error",
        text: err.response?.data?.detail || "Could not send message right now. Please try again.",
      });
    } finally {
      setSubmittingContact(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-stone-50">
      <Navbar />

      {/* Hero */}
      <section id="home" className="relative overflow-hidden bg-grid-pattern border-b border-stone-200/70">
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid lg:grid-cols-12 gap-10 items-center">
          <motion.div variants={heroContainer} initial="hidden" animate="show" className="lg:col-span-6 space-y-6">
            <motion.div variants={heroItem} className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-stone-200 shadow-sm text-xs font-semibold text-teal-800">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              Study planner · AI tutor · Video classroom
            </motion.div>
            <motion.h1 variants={heroItem} className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-extrabold tracking-tight text-stone-900 leading-[1.08]">
              Your whole classroom,{" "}
              <span className="text-teal-700 underline decoration-amber-400 decoration-4 underline-offset-[6px]">in one place.</span>
            </motion.h1>
            <motion.p variants={heroItem} className="text-base sm:text-lg text-stone-600 max-w-xl leading-relaxed">
              SimuLearn builds your study plan, answers every doubt in chat, and turns any topic into an
              animated lesson you can watch offline.
            </motion.p>
            <motion.div variants={heroItem} className="flex flex-wrap items-center gap-4 pt-2">
              <Link to="/signup" className="btn-smooth inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-semibold">
                Get Started Free <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/login" className="btn-smooth inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white hover:bg-stone-50 text-stone-800 font-semibold border border-stone-300 shadow-[0_4px_0_0_#d6d3d1]">
                Login to Dashboard
              </Link>
            </motion.div>
            <motion.div variants={heroItem} className="pt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-stone-500">
              {["Personal study plans", "Step-by-step answers", "Offline video lessons"].map((t) => (
                <span key={t} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-700" /> {t}
                </span>
              ))}
            </motion.div>
          </motion.div>

          {/* 3D scene */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="lg:col-span-6 hidden md:block"
          >
            <Tilt3D max={10} className="relative h-[470px] w-full max-w-[560px] mx-auto">
              <div className="preserve-3d absolute inset-0" style={{ transform: "rotateX(12deg) rotateY(-18deg)" }}>
                {[-26, -18, -10].map((z, i) => (
                  <div key={z} className={`absolute inset-x-0 inset-y-6 rounded-[2rem] ${i === 2 ? "bg-teal-800 bg-grid-dark" : "bg-teal-900"}`} style={{ transform: `translateZ(${z}px)` }} />
                ))}
                <Card z={70} float={6} className="left-4 top-10 w-[270px]"><ChatMock /></Card>
                <Card z={120} float={8} delay={0.8} className="right-2 top-28 w-[235px]"><PlanMock compact /></Card>
                <Card z={170} float={6} delay={1.6} className="left-10 bottom-8 w-[290px]"><VideoMock small /></Card>
                <motion.div
                  style={{ z: 210 }}
                  animate={{ y: [0, -6, 0] }}
                  transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute right-6 bottom-16 inline-flex items-center gap-2 rounded-xl bg-amber-400 text-teal-950 px-3.5 py-2 text-xs font-bold shadow-xl"
                >
                  <Download className="w-3.5 h-3.5" /> Saved for offline
                </motion.div>
              </div>
            </Tilt3D>
          </motion.div>
        </div>
      </section>

      {/* About / Platform Overview */}
      <section id="about" className="py-20 bg-white border-b border-stone-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-2 gap-12 items-center">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
            className="space-y-5"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-700">
              <BookOpen className="w-4 h-4" />
              About SimuLearn
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-stone-900 tracking-tight">
              Designed around how students actually build intuition.
            </h2>
            <p className="text-stone-600 leading-relaxed">
              Generic search results give walls of jargon. SimuLearn adapts explanations to your academic
              level, learning goal, and preferred study style—whether you want a step-by-step derivation,
              an intuitive analogy, or a quick practice check.
            </p>
            <div className="grid grid-cols-3 gap-4 pt-2">
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-100 transition-all duration-300 hover:-translate-y-1 hover:border-teal-200 hover:bg-white hover:shadow-md">
                <p className="font-display text-2xl font-bold text-teal-700">24/7</p>
                <p className="text-xs text-stone-500 mt-1">Study assistance</p>
              </div>
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-100 transition-all duration-300 hover:-translate-y-1 hover:border-teal-200 hover:bg-white hover:shadow-md">
                <p className="font-display text-2xl font-bold text-teal-700">Multi</p>
                <p className="text-xs text-stone-500 mt-1">Turn context memory</p>
              </div>
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-100 transition-all duration-300 hover:-translate-y-1 hover:border-teal-200 hover:bg-white hover:shadow-md">
                <p className="font-display text-2xl font-bold text-teal-700">1-Click</p>
                <p className="text-xs text-stone-500 mt-1">Copy & review notes</p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
            className="bg-gradient-to-br from-teal-50 via-white to-amber-50 border border-teal-100 rounded-3xl p-8 space-y-5"
          >
            <h3 className="font-display text-lg font-bold text-stone-900">Your 3-Step Learning Flow</h3>
            {[
              {
                step: "01",
                title: "Create your student profile",
                desc: "Sign up with Email or Google and set your academic major and preferred explanation style.",
              },
              {
                step: "02",
                title: "Ask & explore with follow-ups",
                desc: "Start a topic thread, ask follow-up questions, and request simpler analogies or practice checks.",
              },
              {
                step: "03",
                title: "Track your study activity",
                desc: "Review past conversations and recent learning milestones from your private dashboard.",
              },
            ].map((item, si) => (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, x: 30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 0.55, delay: 0.2 + si * 0.15, ease: EASE_OUT }}
                whileHover={{ x: 6, transition: SPRING_SNAPPY }}
                className="group flex gap-4 items-start bg-white/90 p-4 rounded-2xl border border-stone-100 shadow-sm hover:border-teal-200 hover:shadow-md"
              >
                <span className="font-display font-bold text-xs px-2.5 py-1 rounded-lg bg-teal-700 text-white shrink-0 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
                  {item.step}
                </span>
                <div>
                  <p className="font-semibold text-stone-900 text-sm">{item.title}</p>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">{item.desc}</p>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20 bg-stone-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...REVEAL} className="text-center max-w-2xl mx-auto mb-16 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-700">Platform Features</span>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-stone-900 tracking-tight">
              Plan it. Ask it. Watch it.
            </h2>
            <p className="text-stone-600 text-sm sm:text-base">
              Three tools that cover the full study loop, from deciding what to learn to actually understanding it.
            </p>
          </motion.div>

          <div className="space-y-24">
            <FeatureRow
              icon={CalendarCheck}
              eyebrow="Study Plan"
              title="Create a study plan that fits your exam date"
              desc="Tell SimuLearn your subject, syllabus and deadline. It breaks the material into daily tasks and adjusts as you go."
              bullets={["Day-by-day topics with revision slots", "Tick off tasks and track weekly progress", "Re-plans automatically when you fall behind"]}
            >
              <PlanMock />
            </FeatureRow>

            <FeatureRow
              reverse
              icon={Bot}
              eyebrow="AI Chatbot"
              title="A tutor that explains until it clicks"
              desc="Ask anything and get step-by-step breakdowns, worked examples and key takeaways, with follow-ups that remember the conversation."
              bullets={["“Explain simpler” and “Quiz me” follow-ups", "Formatted answers you can copy as notes", "All chats saved for later revision"]}
            >
              <ChatMock />
            </FeatureRow>

            <FeatureRow
              icon={Video}
              eyebrow="Animated Video Lessons"
              title="An offline classroom, generated for any topic"
              desc="Turn a chapter into an animated board-and-teacher video, like sitting in a real class. Download it and learn without internet."
              bullets={["Whiteboard-style animation with narration", "Download lessons and watch fully offline", "Pause, rewind and replay any step"]}
            >
              <VideoMock />
            </FeatureRow>
          </div>

          <div className="mt-24 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {moreFeatures.map((f, fi) => {
              const Icon = f.icon;
              return (
                <motion.div
                  key={f.title}
                  initial={{ opacity: 0, y: 40, scale: 0.94 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.6, delay: fi * 0.1, ease: EASE_OUT }}
                  whileHover={{ y: -8, transition: SPRING_SNAPPY }}
                  whileTap={{ scale: 0.97 }}
                  className="group rounded-2xl bg-white border border-stone-200 p-5 shadow-[0_4px_0_0_#e7e5e4] hover:border-teal-300 hover:shadow-[0_8px_0_0_#99f6e4]"
                >
                  <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-3 transition-all duration-300 group-hover:bg-teal-700 group-hover:text-white group-hover:rotate-6 group-hover:scale-110">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h4 className="font-display font-bold text-stone-900 mb-1">{f.title}</h4>
                  <p className="text-sm text-stone-600 leading-relaxed">{f.description}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="py-20 bg-white border-t border-stone-200/70">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...REVEAL} className="bg-stone-50 rounded-3xl border border-stone-200 p-8 sm:p-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-700">
                  <Mail className="w-4 h-4" />
                  Contact Us
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
                  Have questions about SimuLearn?
                </h2>
                <p className="text-sm text-stone-600 mt-1">
                  Reach out for student onboarding, feedback, or classroom support.
                </p>
              </div>
            </div>

            <form onSubmit={handleContactSubmit} className="stagger space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    placeholder="Alex Rivera"
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={contactForm.email}
                    onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                    placeholder="alex@university.edu"
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">Subject</label>
                <input
                  type="text"
                  required
                  value={contactForm.subject}
                  onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                  placeholder="Study group onboarding"
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">Message</label>
                <textarea
                  rows={4}
                  required
                  value={contactForm.message}
                  onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                  placeholder="Tell us how we can support your learning goals..."
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 resize-none"
                />
              </div>

              <AnimatePresence>
                {contactStatus.text && (
                  <motion.div
                    {...ALERT_FADE}
                    className={`text-sm px-4 py-3 rounded-xl border ${
                      contactStatus.type === "success"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-rose-50 border-rose-200 text-rose-700"
                    }`}
                  >
                    {contactStatus.text}
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="submit"
                disabled={submittingContact}
                className="group btn-smooth inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                <Send className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1" />
                {submittingContact ? "Sending..." : "Send Message"}
              </button>
            </form>
          </motion.div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-stone-900 text-stone-400 py-8 border-t border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm">
          <p className="text-stone-300 font-medium">
            © {new Date().getFullYear()} SimuLearn — AI-Powered Learning Platform.
          </p>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-white transition-colors">
              Login
            </Link>
            <Link to="/signup" className="hover:text-white transition-colors">
              Get Started
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
