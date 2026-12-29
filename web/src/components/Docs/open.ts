/** The docs shown in the app: the repo's own files, taken along when it is built (docs/). In the order of the list. */
export const DOCS = {
  'getting-started': { name: 'Getting started', load: () => import('../../../../docs/getting-started.md?raw') },
  connect: { name: 'Connect an agent', load: () => import('../../../../docs/connect.md?raw') },
  agents: { name: 'What agents can do', load: () => import('../../../../docs/agents.md?raw') },
  imports: { name: 'Import and export', load: () => import('../../../../docs/imports.md?raw') },
  'claude-usage': { name: 'Claude usage', load: () => import('../../../../docs/claude-usage.md?raw') },
  'self-hosting': { name: 'Hosting it yourself', load: () => import('../../../../docs/self-hosting.md?raw') },
}
export type DocId = keyof typeof DOCS
/** Which one opens next, and a key just made on its way there from Settings. In memory only; the page takes both when it opens, and the key goes when it closes. */
export const next: { doc: DocId; key: string | null } = { doc: 'getting-started', key: null }
