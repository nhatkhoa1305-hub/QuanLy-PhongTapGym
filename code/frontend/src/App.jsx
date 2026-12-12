import ClassesPage from './pages/ClassesPage.jsx'
import Dashboard from './pages/Dashboard.jsx'
import EntityDialog from './components/EntityDialog.jsx'
import HistoryPage from './pages/HistoryPage.jsx'
import MembersPage from './pages/MembersPage.jsx'
import PackagesPage from './pages/PackagesPage.jsx'
import RegistrationsPage from './pages/RegistrationsPage.jsx'
import ReportsPage from './pages/ReportsPage.jsx'
import RoomsPage from './pages/RoomsPage.jsx'
import Sidebar from './components/Sidebar.jsx'
import SubscriptionsPage from './pages/SubscriptionsPage.jsx'
import Toast from './components/Toast.jsx'
import Topbar from './components/Topbar.jsx'
import TrainersPage from './pages/TrainersPage.jsx'
import UsersPage from './pages/UsersPage.jsx'
import LoginPage from './components/LoginPage.jsx'
import useAuth from './hooks/useAuth.js'
import useGymState from './hooks/useGymState.js'
import './App.css'

function App() {
  const auth = useAuth()
  const role = auth.user?.role === 'MANAGER' ? 'Quản lý'
    : auth.user?.role === 'RECEPTIONIST' ? 'Lễ tân'
      : auth.user?.role === 'TRAINER' ? 'Huấn luyện viên'
        : auth.user?.role === 'MEMBER' ? 'Hội viên'
          : ''
  const gym = useGymState(role)

  if (!auth.user) {
    return <LoginPage loading={auth.loading} error={auth.error} onSubmit={auth.login} />
  }

  const onCreate = () => gym.handleAction({ action: 'create' })
  let page

  switch (gym.currentView) {
    case 'members':
      page = <MembersPage data={gym.data} searchTerm={gym.searchTerm} canManage={gym.canManage()} onAction={gym.handleAction} />
      break
    case 'packages':
      page = <PackagesPage data={gym.data} searchTerm={gym.searchTerm} canManage={gym.canManage()} onAction={gym.handleAction} />
      break
    case 'subscriptions':
      page = <SubscriptionsPage data={gym.data} searchTerm={gym.searchTerm} canManage={gym.canManage()} onAction={gym.handleAction} />
      break
    case 'classes':
      page = <ClassesPage data={gym.data} searchTerm={gym.searchTerm} canManage={gym.canManage()} rosterClassId={gym.rosterClassId} onAction={gym.handleAction} />
      break
    case 'trainers':
      page = <TrainersPage data={gym.data} searchTerm={gym.searchTerm} canManage={gym.canManage()} onAction={gym.handleAction} />
      break
    case 'rooms':
      page = <RoomsPage data={gym.data} searchTerm={gym.searchTerm} canManage={gym.canManage()} onAction={gym.handleAction} />
      break
    case 'registrations':
      page = <RegistrationsPage data={gym.data} searchTerm={gym.searchTerm} canManage={gym.canManage()} onAction={gym.handleAction} />
      break
    case 'history':
      page = <HistoryPage data={gym.data} searchTerm={gym.searchTerm} selectedMemberId={gym.historyMemberId} onSelectMember={gym.selectHistoryMember} />
      break
    case 'reports':
      page = <ReportsPage data={gym.data} onAction={gym.handleAction} />
      break
    case 'users':
      page = <UsersPage data={gym.data} searchTerm={gym.searchTerm} role={gym.role} canManage={gym.canManage()} onAction={gym.handleAction} />
      break
    default:
      page = <Dashboard data={gym.data} onAction={gym.handleAction} />
  }

  return (
    <div className="app-shell">
      <Sidebar currentView={gym.currentView} onNavigate={gym.navigate} />
      <main className="content">
        <Topbar
          currentView={gym.currentView}
          searchTerm={gym.searchTerm}
          onSearch={gym.setSearchTerm}
          role={gym.role}
          onLogout={auth.logout}
          onCreate={onCreate}
        />
        <p className="api-notice">Hội viên, gói, huấn luyện viên, phòng và lớp được tải từ API. Đăng ký gói, đăng ký lớp và tài khoản vẫn chỉ tồn tại trong phiên trình duyệt.</p>
        <section id="appView" aria-live="polite">{page}</section>
      </main>
      <EntityDialog dialog={gym.dialog} fields={gym.formFields} onClose={gym.closeDialog} onSubmit={gym.submitForm} />
      <Toast toast={gym.toast} onDismiss={gym.setToast} />
    </div>
  )
}

export default App
