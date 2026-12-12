import { useState } from 'react'

function LoginPage({ loading, error, onSubmit }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  function handleSubmit(event) {
    event.preventDefault()
    onSubmit({ username, password })
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <p className="eyebrow">COREfit · QUẢN LÝ PHÒNG TẬP</p>
        <h1>Đăng nhập</h1>
        <p className="page-description">Sử dụng tài khoản được cấp bởi người quản lý.</p>
        <label className="form-field">
          <span>Tên đăng nhập</span>
          <input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required />
        </label>
        <label className="form-field">
          <span>Mật khẩu</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="primary-btn" type="submit" disabled={loading}>
          {loading ? 'Đang xác thực…' : 'Đăng nhập'}
        </button>
      </form>
    </main>
  )
}

export default LoginPage
