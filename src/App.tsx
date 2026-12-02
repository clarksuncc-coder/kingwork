import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './layout/AppShell'
import { ChatPage } from './pages/ChatPage'
import { EnterpriseConsolePage } from './pages/EnterpriseConsolePage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { SettingsPage } from './pages/SettingsPage'

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/work/new-task" replace />} />
        <Route path="work/new-task" element={<ChatPage />} />
        <Route path="work/:viewId" element={<PlaceholderPage />} />
        <Route path="manage/:viewId" element={<PlaceholderPage />} />
        <Route path="dev/:viewId" element={<PlaceholderPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route
          path="points"
          element={
            <PlaceholderPage title="点数用量" description="套餐与点数用量占位，业务未接入。" />
          }
        />
        <Route
          path="artifact"
          element={
            <PlaceholderPage
              title="知识库 / 成果管理"
              description="知识库与会话产物管理占位，业务未接入。"
            />
          }
        />
        <Route path="enterprise" element={<EnterpriseConsolePage />} />
        <Route path="*" element={<Navigate to="/work/new-task" replace />} />
      </Route>
    </Routes>
  )
}
