import { useState, useEffect } from 'react'
import Login from './components/Login'
import Dashboard from './components/Dashboard'
import { api, authStorage } from './services/api'
import './App.css'

function App() {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Verificar si hay un token guardado al cargar la app
    const savedToken = authStorage.getToken()
    if (savedToken) {
      loadUser(savedToken)
    } else {
      setLoading(false)
    }
  }, [])

  const loadUser = async (userToken) => {
    try {
      const userData = await api.getCurrentUser(userToken)
      setUser(userData)
      setToken(userToken)
    } catch (error) {
      // Si el token es inválido, limpiar
      authStorage.removeToken()
    } finally {
      setLoading(false)
    }
  }

  const handleLoginSuccess = (userData, userToken) => {
    setUser(userData)
    setToken(userToken)
  }

  const handleLogout = () => {
    setUser(null)
    setToken(null)
  }

  if (loading) {
    return (
      <div className="loading-container">
        <div className="loading-spinner">Cargando...</div>
      </div>
    )
  }

  return (
    <>
      {user && token ? (
        <Dashboard user={user} token={token} onLogout={handleLogout} />
      ) : (
        <Login onLoginSuccess={handleLoginSuccess} />
      )}
    </>
  )
}

export default App
