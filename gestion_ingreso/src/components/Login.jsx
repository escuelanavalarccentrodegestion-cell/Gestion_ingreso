import { useState } from 'react';
import { api, authStorage } from '../services/api';
import './Login.css';

function Login({ onLoginSuccess }) {
  const [isLogin, setIsLogin] = useState(true);
  const [cedula, setCedula] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [documento, setDocumento] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (isLogin) {
        const response = await api.login(cedula, password);
        authStorage.setToken(response.access_token);
        const user = await api.getCurrentUser(response.access_token);
        onLoginSuccess(user, response.access_token);
      } else {
        if (!documento) {
          setError('Por favor, sube una foto de tu documento');
          return;
        }
        const response = await api.register(cedula, password, fullName, documento);
        // Usuario registrado exitosamente, mostrar mensaje y cambiar a login
        setError('');
        setIsLogin(true);
        setCedula('');
        setPassword('');
        setFullName('');
        setDocumento(null);
        // Mostrar mensaje de éxito con información del estado
        if (response.status === 'pendiente') {
          setSuccess('✓ Registro exitoso. Tu cuenta está pendiente de aprobación por un administrador. Podrás iniciar sesión una vez que sea aprobada.');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <h2>{isLogin ? 'Iniciar Sesión' : 'Registrarse'}</h2>
        
        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}

        <form onSubmit={handleSubmit}>
          {!isLogin && (
            <>
              <div className="form-group">
                <label htmlFor="fullName">Nombre Completo</label>
                <input
                  id="fullName"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  placeholder="Ingresa tu nombre completo"
                />
              </div>
              <div className="form-group">
                <label htmlFor="documento">Foto del Documento</label>
                <input
                  id="documento"
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setDocumento(e.target.files[0])}
                  required
                />
                <small style={{display: 'block', marginTop: '5px', color: '#666'}}>
                  Formatos aceptados: JPG, PNG, PDF (máximo 5MB)
                </small>
              </div>
            </>
          )}

          <div className="form-group">
            <label htmlFor="cedula">Cédula</label>
            <input
              id="cedula"
              type="text"
              value={cedula}
              onChange={(e) => setCedula(e.target.value)}
              required
              placeholder="1234567890"
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Contraseña</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              placeholder="Ingresa tu contraseña"
              minLength={6}
            />
          </div>

          <button type="submit" disabled={loading} className="submit-button">
            {loading ? 'Cargando...' : isLogin ? 'Iniciar Sesión' : 'Registrarse'}
          </button>
        </form>

        <div className="toggle-form">
          <p>
            {isLogin ? '¿No tienes cuenta? ' : '¿Ya tienes cuenta? '}
            <button
              type="button"
              onClick={() => {
                setIsLogin(!isLogin);
                setError('');
                setSuccess('');
              }}
              className="link-button"
            >
              {isLogin ? 'Regístrate' : 'Inicia sesión'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}

export default Login;

