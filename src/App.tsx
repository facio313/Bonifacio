import { DotNav } from './components/Nav'
import { Profile } from './components/sections/Profile'
import { About } from './components/sections/About'
import { Works } from './components/sections/Works'
import { Blog } from './components/sections/Blog'
import { Contact } from './components/sections/Contact'
import { ContentEditorProvider, ContentEditorToolbar } from './components/ContentEditor'
import { useApplicationCatalog } from './components/ApplicationCatalog'
import { apps } from './apps.config'

export default function App() {
  const directory = useApplicationCatalog(apps)
  const role = directory.catalog?.role
  const editorEligible = role === 'admin' || role === 'chief-admin'

  return (
    <ContentEditorProvider eligible={editorEligible}>
      <a className="skip-to-services" href="#works">서비스 목록으로 바로가기</a>
      <ContentEditorToolbar />
      <DotNav />
      <main>
        <Profile directory={directory} />
        <About />
        <Works directory={directory} />
        <Blog />
        <Contact />
      </main>
    </ContentEditorProvider>
  )
}
