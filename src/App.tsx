import { useRef, type MouseEvent } from 'react'
import { DotNav } from './components/Nav'
import { Profile } from './components/sections/Profile'
import { About } from './components/sections/About'
import { Works, type WorksHandle } from './components/sections/Works'
import { Blog } from './components/sections/Blog'
import { Contact } from './components/sections/Contact'
import { ContentEditorProvider, ContentEditorToolbar } from './components/ContentEditor'
import { useApplicationCatalog } from './components/ApplicationCatalog'
import { apps } from './apps.config'

export default function App() {
  const directory = useApplicationCatalog(apps)
  const portfolio = directory.status === 'portfolio'
  const role = directory.catalog?.role
  const editorEligible = role === 'admin' || role === 'chief-admin'
  const works = useRef<WorksHandle>(null)
  const showAll = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    works.current?.showAll()
  }

  return (
    <ContentEditorProvider eligible={editorEligible}>
      <a className="skip-to-services" href="#works" tabIndex={0}>{portfolio ? '프로젝트로' : '서비스 목록으로'} 바로가기</a>
      <ContentEditorToolbar />
      <DotNav portfolio={portfolio} />
      <main>
        <Profile directory={directory} onViewAll={showAll} />
        <About />
        <Works directory={directory} ref={works} />
        <Blog />
        <Contact portfolio={portfolio} />
      </main>
    </ContentEditorProvider>
  )
}
