# Study Plan — frontend dependencies

Feature-specific npm packages (versions match the scaffold's package.json):

```bash
npm install @dnd-kit/core@6.3.1 @dnd-kit/sortable@8.0.0 @dnd-kit/utilities@3.2.2 \
  recharts@2.15.0 react-markdown@9.0.3 sonner@1.7.1 lucide-react@0.469.0
```

Host-provided (do NOT install for this feature — the host app owns them):
`react`, `react-dom`, `react-router-dom`, `react-i18next`, `i18next`,
`axios` (via `src/lib/apiClient.js`), Tailwind CSS.

Peer expectations:
- `src/lib/apiClient.js` exporting `apiClient` (+ `setAuthTokenGetter`)
- `src/lib/utils.js` exporting `cn()`
- i18next resources merged per `docs/study-plan.md` → "How to integrate"
- No shadcn/ui components required — the feature ships its own primitives in
  `components/ui/` (Badge, Button, Card, Field).
