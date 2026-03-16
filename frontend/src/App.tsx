import { useState } from 'react'
import { Toaster } from 'sonner'
import { WorkspacePage } from './pages/WorkspacePage'
import { DSLEditorPage } from './pages/DSLEditorPage'

type Page = 'workspace' | 'dsl-editor'

function App() {
  const [page, setPage] = useState<Page>('workspace')

  return (
    <>
      {page === 'workspace'
        ? <WorkspacePage onOpenDSLEditor={() => setPage('dsl-editor')} />
        : <DSLEditorPage onBack={() => setPage('workspace')} />}
      <Toaster
        theme="dark"
        position="top-right"
        toastOptions={{
          style: {
            background: 'var(--color-surface-elevated)',
            border: '1px solid var(--color-border-default)',
            color: 'var(--color-text-primary)',
          },
        }}
      />
    </>
  )
}

export default App
