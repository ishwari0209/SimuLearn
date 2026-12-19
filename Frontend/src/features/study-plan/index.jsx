import { lazy } from "react";

// Public entry point for the study-plan feature.
// Other features must only import from this file.
//
// Exports:
//   studyPlanRoutes — route objects for src/app/routes.jsx
//   studyPlanNavItem — sidebar entry for DashboardLayout.jsx

const PlansListPage = lazy(() => import("./pages/PlansListPage"));
const CreatePlanWizard = lazy(() => import("./pages/CreatePlanWizard"));
const PlanDetailPage = lazy(() => import("./pages/PlanDetailPage"));
const QuizPage = lazy(() => import("./pages/QuizPage"));
const MistakesPage = lazy(() => import("./pages/MistakesPage"));

export const studyPlanRoutes = [
  { path: "/dashboard/study-plans", element: <PlansListPage /> },
  { path: "/dashboard/study-plans/new", element: <CreatePlanWizard /> },
  { path: "/dashboard/study-plans/:planId", element: <PlanDetailPage /> },
  { path: "/dashboard/study-plans/:planId/quiz/:attemptId", element: <QuizPage /> },
  { path: "/dashboard/study-plans/:planId/mistakes", element: <MistakesPage /> },
];

export const studyPlanNavItem = {
  to: "/dashboard/study-plans",
  label: "Create Study Plan",
  icon: "BookOpenCheck",
};
