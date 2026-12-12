import { views } from '../utils/gym.js'
import { useEffect, useState } from 'react'
import { getHealth } from '../api/client.js'

function Sidebar({ currentView, onNavigate }) {
  const [apiOnline, setApiOnline] = useState(false)

  useEffect(() => {
    let active = true
    getHealth()
      .then(() => { if (active) setApiOnline(true) })
      .catch(() => { if (active) setApiOnline(false) })
    return () => { active = false }
  }, [])

  return (
    <aside className="sidebar">
      <div className="brand-box">
        <div className="brand-logo">G</div>
        <div>
          <p className="brand-label">GYM</p>
          <h1>CoreFit</h1>
        </div>
      </div>

      <nav className="nav-menu" aria-label="Điều hướng chính">
        {Object.entries(views).map(([view, label]) => (
          <button
            className={`nav-item${currentView === view ? ' active' : ''}`}
            key={view}
            type="button"
            aria-current={currentView === view ? 'page' : undefined}
            onClick={() => onNavigate(view)}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="sidebar-card">
        <p className="mini-label">Trạng thái hệ thống</p>
        <div className="status-row">
          <span className={`status-dot ${apiOnline ? 'online' : ''}`} />
          <span>{apiOnline ? 'API sẵn sàng' : 'API chưa kết nối'}</span>
        </div>
        <small>{apiOnline ? 'Đã kết nối backend' : 'Kiểm tra backend hoặc cấu hình API'}</small>
      </div>
    </aside>
  )
}

export default Sidebar