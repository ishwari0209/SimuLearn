import { Suspense, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpenCheck,
  Bot,
  GraduationCap,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { studyPlanNavItem } from "../features/study-plan";
import { EASE_OUT, PAGE_TRANSITION } from "../lib/motion";

const ICON_MAP = {
  BookOpenCheck,
};

const navItems = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard, end: true },
  {
    ...studyPlanNavItem,
    icon: ICON_MAP[studyPlanNavItem.icon] || BookOpenCheck,
    end: false,
  },
  { to: "/dashboard/chat", label: "AI Chatbot", icon: Bot, end: false },
  { to: "/dashboard/create-video", label: "AI Video", icon: Video, end: false },
  { to: "/dashboard/settings", label: "Profile & Settings", icon: Settings, end: false },
];

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  const initials = (user?.full_name || "S")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const renderSidebar = ({ isCollapsed = false, isMobile = false } = {}) => (
    <div
      className={`flex flex-col h-full bg-white border-r border-stone-200 transition-[width] duration-250 ease-out ${
        isCollapsed ? "w-[76px]" : "w-64"
      }`}
    >
      <div
        className={`h-16 flex items-center border-b border-stone-100 ${
          isCollapsed ? "px-3 justify-center" : "px-5 justify-between"
        }`}
      >
        <Link
          to="/dashboard"
          className="flex items-center gap-2.5 group min-w-0"
          title="SimuLearn Dashboard"
        >
          <motion.div
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.96 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-700 to-teal-900 flex items-center justify-center text-white shadow-sm shrink-0"
          >
            <GraduationCap className="w-5 h-5" />
          </motion.div>
          {!isCollapsed && (
            <span className="font-display font-bold text-lg text-stone-900 whitespace-nowrap overflow-hidden">
              Simu<span className="text-teal-700">Learn</span>
            </span>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 transition-colors"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          !isCollapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )
        )}
      </div>

      {!isMobile && isCollapsed && (
        <div className="pt-2.5 px-3 flex justify-center">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="p-2 rounded-lg text-stone-400 hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      <nav className={`flex-1 space-y-1.5 ${isCollapsed ? "p-3" : "p-4"}`}>
        {!isCollapsed && (
          <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
            Student Workspace
          </p>
        )}
        {navItems.map((item, idx) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              style={{ "--d": `${idx * 55}ms` }}
              to={item.to}
              end={item.end}
              title={isCollapsed ? item.label : undefined}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `anim-slide-in-left group relative flex items-center ${
                  isCollapsed ? "justify-center px-2.5 py-2.5" : "gap-3 px-3.5 py-2.5"
                } rounded-xl text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? "text-white"
                    : "text-stone-600 hover:translate-x-1 hover:bg-stone-100/90 hover:text-stone-900"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={isMobile ? "sidebar-active-pill-mobile" : "sidebar-active-pill"}
                      transition={{ duration: 0.24, ease: EASE_OUT }}
                      className="absolute inset-0 rounded-xl bg-teal-700 shadow-sm shadow-teal-200"
                    />
                  )}
                  <Icon className="relative z-10 w-4 h-4 shrink-0 transition-transform duration-300 group-hover:scale-125 group-hover:-rotate-6" />
                  {!isCollapsed && (
                    <span className="relative z-10 whitespace-nowrap overflow-hidden">
                      {item.label}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}

        <div className="pt-4 mt-4 border-t border-stone-100">
          <Link
            to="/"
            title={isCollapsed ? "Public Home" : undefined}
            className={`flex items-center ${
              isCollapsed ? "justify-center px-2.5 py-2.5" : "gap-3 px-3.5 py-2.5"
            } rounded-xl text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900 transition-colors duration-200`}
          >
            <Home className="w-4 h-4 shrink-0" />
            {!isCollapsed && <span className="whitespace-nowrap">Public Home</span>}
          </Link>
        </div>
      </nav>

      <div className={`border-t border-stone-100 space-y-3 ${isCollapsed ? "p-3" : "p-4"}`}>
        <div className={`flex items-center ${isCollapsed ? "justify-center" : "gap-3 px-2"}`}>
          <div
            className="w-9 h-9 rounded-full bg-teal-100 text-teal-800 font-display font-bold text-xs flex items-center justify-center shrink-0"
            title={isCollapsed ? user?.full_name || "Student" : undefined}
          >
            {initials}
          </div>
          {!isCollapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-stone-900 truncate">{user?.full_name}</p>
              <p className="text-[11px] text-stone-500 truncate">{user?.email}</p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleLogout}
          title={isCollapsed ? "Sign Out" : undefined}
          className={`w-full flex items-center justify-center gap-2 ${
            isCollapsed ? "px-2 py-2" : "px-3.5 py-2"
          } rounded-xl border border-stone-200 text-stone-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 active:scale-[0.98] text-xs font-semibold transition-all duration-200 cursor-pointer`}
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!isCollapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-stone-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">
        {renderSidebar({ isCollapsed: collapsed, isMobile: false })}
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.26, ease: EASE_OUT }}
              className="relative z-10 h-full"
            >
              {renderSidebar({ isCollapsed: false, isMobile: true })}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        <header className="lg:hidden h-14 px-4 bg-white border-b border-stone-200 flex items-center justify-between sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-lg text-stone-700 hover:bg-stone-100 transition-colors"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-bold text-base text-stone-900">
            Simu<span className="text-teal-700">Learn</span>
          </span>
          <Link
            to="/dashboard/chat"
            className="p-2 rounded-lg text-teal-700 hover:bg-teal-50 transition-colors"
            aria-label="Open AI Chatbot"
          >
            <Bot className="w-5 h-5" />
          </Link>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 w-full min-w-0">
          <Suspense
            fallback={
              <div className="min-h-[50vh] flex items-center justify-center">
                <div className="flex items-center gap-2.5 text-sm text-stone-500">
                  <Loader2 className="w-5 h-5 animate-spin text-teal-700" />
                  <span>Loading section...</span>
                </div>
              </div>
            }
          >
            <motion.div
              key={location.pathname}
              initial={PAGE_TRANSITION.initial}
              animate={PAGE_TRANSITION.animate}
              transition={PAGE_TRANSITION.transition}
            >
              <Outlet />
            </motion.div>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
