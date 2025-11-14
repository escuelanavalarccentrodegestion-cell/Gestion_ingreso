import { useState, useEffect } from 'react';
import { api, authStorage } from '../services/api';
import './Dashboard.css';

const API_URL = 'http://64.227.83.65:8000';

function Dashboard({ user, token, onLogout }) {
  const [users, setUsers] = useState([]);
  const [pendingUsers, setPendingUsers] = useState([]);
  const [solicitudes, setSolicitudes] = useState([]);
  const [solicitudesPendientes, setSolicitudesPendientes] = useState([]);
  const [todasSolicitudes, setTodasSolicitudes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [rol, setRol] = useState(user.rol || 'usuario');
  const [isAdmin, setIsAdmin] = useState(user.is_admin || false);
  const [filtroNombre, setFiltroNombre] = useState('');
  const [filtroCedula, setFiltroCedula] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [codigoIngreso, setCodigoIngreso] = useState('');
  const [showCodigoForm, setShowCodigoForm] = useState(false);
  const [documentoUrls, setDocumentoUrls] = useState({});
  const [selectedUser, setSelectedUser] = useState(null);
  const [showUserDetail, setShowUserDetail] = useState(false);
  const [userDetailDocumentoUrl, setUserDetailDocumentoUrl] = useState(null);

  useEffect(() => {
    checkUserRole();
  }, []);

  // Limpiar mensajes de éxito y error después de 5 segundos
  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => {
        setSuccess('');
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => {
        setError('');
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  // Actualizar datos periódicamente y cuando la ventana recupera el foco
  useEffect(() => {
    if (!rol) return; // Esperar a que se determine el rol

    const updateData = () => {
      if (rol === 'admin') {
        loadUsers();
        loadPendingUsers();
        loadSolicitudesPendientes();
        loadTodasSolicitudes();
      } else if (rol === 'validador') {
        loadSolicitudesPendientes();
        loadTodasSolicitudes();
      } else if (rol === 'usuario') {
        loadMisSolicitudes();
      }
    };

    // Actualizar cada 5 segundos
    const interval = setInterval(updateData, 5000);

    // Actualizar cuando la ventana recupera el foco
    const handleFocus = () => {
      updateData();
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [rol]);

  const checkUserRole = async () => {
    const userRol = user.rol || 'usuario';
    setRol(userRol);
    setIsAdmin(user.is_admin || false);

    if (userRol === 'admin') {
      loadUsers();
      loadPendingUsers();
      loadSolicitudesPendientes();
      loadTodasSolicitudes();
    } else if (userRol === 'validador') {
      loadSolicitudesPendientes();
      loadTodasSolicitudes();
    } else if (userRol === 'usuario') {
      loadMisSolicitudes();
    }
  };

  const loadUsers = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('http://64.227.83.65:8000/users', {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Error al cargar usuarios');
      }

      const data = await response.json();
      // Mostrar todos los usuarios aprobados (incluyendo eliminados para ver su estado)
      // Normalizar is_deleted a booleano para asegurar consistencia
      const usersNormalized = data.users.map(u => ({
        ...u,
        is_deleted: u.is_deleted === true || u.is_deleted === 1 || u.is_deleted === "1" || u.is_deleted === "true"
      }));
      // Debug: verificar documento_path
      console.log('Usuarios cargados con documento_path:', usersNormalized.map(u => ({
        cedula: u.cedula,
        nombre: u.full_name,
        documento_path: u.documento_path
      })));
      setUsers(usersNormalized.filter(u => u.status === 'aprobado'));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadPendingUsers = async () => {
    try {
      const data = await api.getPendingUsers(token);
      setPendingUsers(data.users);
      
      // Cargar URLs de documentos para usuarios con documento_path
      const urls = {};
      for (const user of data.users) {
        if (user.documento_path) {
          try {
            const response = await fetch(`${API_URL}/users/documento/${user.cedula}`, {
              headers: {
                'Authorization': `Bearer ${token}`,
              },
            });
            if (response.ok) {
              const blob = await response.blob();
              urls[user.cedula] = URL.createObjectURL(blob);
            }
          } catch (err) {
            // Error silencioso al cargar documento
          }
        }
      }
      setDocumentoUrls(urls);
    } catch (err) {
      setError('Error al cargar usuarios pendientes');
    }
  };

  const handleApprove = async (cedula) => {
    try {
      await api.approveUser(token, cedula);
      setPendingUsers(pendingUsers.filter(u => u.cedula !== cedula));
      loadUsers(); // Recargar usuarios aprobados
      setSuccess('Usuario aprobado exitosamente');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdateRole = async (cedula, nuevoRol) => {
    try {
      setError('');
      setSuccess('');
      await api.updateUserRole(token, cedula, nuevoRol);
      setSuccess(`Rol actualizado a ${nuevoRol} exitosamente`);
      setTimeout(() => setSuccess(''), 3000);
      loadUsers(); // Recargar usuarios para reflejar el cambio
    } catch (err) {
      setError(err.message || 'Error al actualizar el rol');
      setTimeout(() => setError(''), 5000);
    }
  };

  const handleDeleteUser = async (cedula) => {
    if (!window.confirm('¿Está seguro de que desea eliminar este usuario? Esta acción no se puede deshacer.')) {
      return;
    }

    try {
      setError('');
      setSuccess('');
      await api.deleteUser(token, cedula);
      setSuccess('Usuario eliminado exitosamente');
      setTimeout(() => setSuccess(''), 3000);
      loadUsers(); // Recargar usuarios para reflejar el cambio
    } catch (err) {
      setError(err.message || 'Error al eliminar el usuario');
      setTimeout(() => setError(''), 5000);
    }
  };

  const handleShowUserDetail = async (user) => {
    setSelectedUser(user);
    setShowUserDetail(true);
    setUserDetailDocumentoUrl(null);
    
    // Cargar documento si existe
    if (user.documento_path) {
      try {
        const response = await fetch(`${API_URL}/users/documento/${user.cedula}`, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });
        if (response.ok) {
          const blob = await response.blob();
          setUserDetailDocumentoUrl(URL.createObjectURL(blob));
        }
      } catch (err) {
        console.error('Error al cargar documento:', err);
      }
    }
  };

  const handleCloseUserDetail = () => {
    setShowUserDetail(false);
    setSelectedUser(null);
    if (userDetailDocumentoUrl) {
      URL.revokeObjectURL(userDetailDocumentoUrl);
      setUserDetailDocumentoUrl(null);
    }
  };

  const loadMisSolicitudes = async () => {
    try {
      const data = await api.getMisSolicitudes(token);
      const solicitudesData = data.solicitudes || [];
      setSolicitudes(solicitudesData);
      return data;
    } catch (err) {
      setError(err.message);
      return null;
    }
  };

  const loadSolicitudesPendientes = async () => {
    try {
      const data = await api.getSolicitudesPendientes(token);
      setSolicitudesPendientes(data.solicitudes);
      return data;
    } catch (err) {
      setError(err.message);
      return null;
    }
  };

  const loadTodasSolicitudes = async () => {
    try {
      const filtros = {};
      if (filtroNombre) filtros.nombre = filtroNombre;
      if (filtroCedula) filtros.cedula = filtroCedula;
      if (filtroEstado) filtros.estado = filtroEstado;
      
      const data = await api.getTodasSolicitudes(token, filtros);
      setTodasSolicitudes(data.solicitudes);
      return data;
    } catch (err) {
      setError(err.message);
      return null;
    }
  };

  useEffect(() => {
    if (rol === 'admin' || rol === 'validador') {
      const timer = setTimeout(() => {
        loadTodasSolicitudes();
      }, 300); // Debounce de 300ms para evitar demasiadas llamadas
      
      return () => clearTimeout(timer);
    }
  }, [filtroNombre, filtroCedula, filtroEstado, rol]);

  const handleCrearSolicitud = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    
    try {
      await api.crearSolicitud(token, observaciones);
      setSuccess('Solicitud creada exitosamente');
      setObservaciones('');
      setShowForm(false);
      // Recargar inmediatamente
      await loadMisSolicitudes();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleValidarSolicitud = async (solicitudId, estado, observacionesValidacion = '') => {
    try {
      const result = await api.validarSolicitud(token, solicitudId, estado, observacionesValidacion);
      if (estado === 'aprobada') {
        setSuccess(`Solicitud ${estado} exitosamente. El código de acceso ha sido generado y está disponible para el usuario.`);
      } else {
        setSuccess(`Solicitud ${estado} exitosamente`);
      }
      // Recargar inmediatamente todas las listas relevantes
      await Promise.all([
        loadSolicitudesPendientes(),
        loadTodasSolicitudes()
      ]);
      if (rol === 'admin') {
        await loadSolicitudesPendientes();
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleValidarCodigo = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    
    try {
      const result = await api.validarCodigo(token, codigoIngreso);
      setSuccess(`Código validado exitosamente. Solicitud: ${result.solicitud.nombre} (${result.solicitud.cedula})`);
      setCodigoIngreso('');
      setShowCodigoForm(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleLogout = () => {
    authStorage.removeToken();
    onLogout();
  };

  const getEstadoBadge = (estado) => {
    const badges = {
      'pendiente': 'status-pending',
      'aprobada': 'status-approved',
      'rechazada': 'status-rejected'
    };
    return badges[estado] || 'status-pending';
  };

  const formatFecha = (fecha) => {
    if (!fecha) return '';
    const date = new Date(fecha);
    return date.toLocaleDateString('es-ES', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="dashboard-container">
      <div className="dashboard-header">
        <div>
          <h1>Bienvenido, {user.full_name}</h1>
          <p className="user-cedula">Cédula: {user.cedula}</p>
          {rol === 'admin' && <p className="admin-badge">Administrador</p>}
          {rol === 'validador' && <p className="validador-badge">Validador</p>}
          {rol === 'usuario' && <p className="usuario-badge">Usuario</p>}
        </div>
        <button onClick={handleLogout} className="logout-button">
          Cerrar Sesión
        </button>
      </div>

      <div className="dashboard-content">
        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}

        {rol === 'admin' && (
          <>
            <div className="users-section">
              <div className="section-header">
                <h2>Validar Código de Acceso</h2>
                <button
                  onClick={() => setShowCodigoForm(!showCodigoForm)}
                  className="create-button"
                >
                  {showCodigoForm ? 'Ocultar' : 'Validar Código'}
                </button>
              </div>
              {showCodigoForm && (
                <form onSubmit={handleValidarCodigo} className="solicitud-form">
                  <div className="form-group">
                    <label htmlFor="codigo-ingreso">Código de Acceso:</label>
                    <input
                      id="codigo-ingreso"
                      type="text"
                      value={codigoIngreso}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, ''); // Solo números
                        if (value.length <= 4) {
                          setCodigoIngreso(value);
                        }
                      }}
                      placeholder="Ingrese código de 4 dígitos"
                      className="filtro-input"
                      required
                      maxLength={4}
                      pattern="[0-9]{4}"
                      style={{fontFamily: 'Courier New, monospace', letterSpacing: '0.2em', textAlign: 'center', fontSize: '1.2rem', fontWeight: 'bold'}}
                    />
                  </div>
                  <button type="submit" className="approve-button">
                    Validar Código
                  </button>
                </form>
              )}
            </div>

            <div className="users-section">
              <h2>Usuarios Pendientes de Aprobación</h2>
              {pendingUsers.length === 0 ? (
                <p className="no-users">No hay usuarios pendientes</p>
              ) : (
                <div className="users-list">
                  {pendingUsers.map((u, index) => (
                    <div key={index} className="user-card pending-card">
                      <div className="user-avatar">
                        {u.full_name.charAt(0).toUpperCase()}
                      </div>
                      <div className="user-info" style={{flex: 1}}>
                        <h3>{u.full_name}</h3>
                        <p>Cédula: {u.cedula}</p>
                        {u.rol && <p className="user-role"><strong>Rol:</strong> {u.rol}</p>}
                        {u.documento_path ? (
                          <div className="documento-preview" style={{
                            marginTop: '15px',
                            padding: '10px',
                            backgroundColor: '#f8f9fa',
                            borderRadius: '8px',
                            border: '2px solid #007bff'
                          }}>
                            <p style={{margin: '0 0 10px 0', fontWeight: 'bold', color: '#213547', fontSize: '14px', textAlign: 'center'}}>
                              📄 Documento de Identidad:
                            </p>
                            <div style={{display: 'flex', flexDirection: 'column', gap: '10px'}}>
                              {documentoUrls[u.cedula] ? (
                                <>
                                  <div style={{
                                    display: 'flex',
                                    justifyContent: 'center',
                                    alignItems: 'center',
                                    backgroundColor: 'white',
                                    padding: '8px',
                                    borderRadius: '6px',
                                    border: '2px solid #007bff',
                                    width: '150px',
                                    height: '150px',
                                    margin: '0 auto'
                                  }}>
                                    <img 
                                      src={documentoUrls[u.cedula]}
                                      alt={`Documento de ${u.full_name}`}
                                      style={{
                                        width: '100%',
                                        height: '100%',
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        objectFit: 'contain',
                                        boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
                                      }}
                                      onClick={() => window.open(documentoUrls[u.cedula], '_blank')}
                                      onError={(e) => {
                                        // Si es PDF o hay error, mostrar mensaje
                                        e.target.style.display = 'none';
                                        const parent = e.target.parentElement;
                                        if (parent && !parent.querySelector('.pdf-message')) {
                                          const pdfDiv = document.createElement('div');
                                          pdfDiv.className = 'pdf-message';
                                          pdfDiv.style.cssText = 'text-align: center; padding: 10px; display: flex; flex-direction: column; justify-content: center; align-items: center; height: 100%;';
                                          pdfDiv.innerHTML = `
                                            <p style="font-size: 32px; margin: 0;">📄</p>
                                            <p style="margin: 5px 0 0 0; color: #666; font-weight: bold; font-size: 12px;">PDF</p>
                                          `;
                                          parent.appendChild(pdfDiv);
                                        }
                                      }}
                                    />
                                  </div>
                                  <div style={{display: 'flex', gap: '10px', justifyContent: 'center', flexDirection: 'column', alignItems: 'center'}}>
                                    <a 
                                      href={documentoUrls[u.cedula]}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{
                                        padding: '10px 20px',
                                        backgroundColor: '#007bff',
                                        color: 'white',
                                        textDecoration: 'none',
                                        borderRadius: '6px',
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        display: 'inline-block',
                                        transition: 'all 0.2s',
                                        boxShadow: '0 2px 4px rgba(0,123,255,0.3)',
                                        marginBottom: '10px'
                                      }}
                                      onMouseOver={(e) => {
                                        e.target.style.backgroundColor = '#0056b3';
                                        e.target.style.transform = 'translateY(-2px)';
                                        e.target.style.boxShadow = '0 4px 8px rgba(0,123,255,0.4)';
                                      }}
                                      onMouseOut={(e) => {
                                        e.target.style.backgroundColor = '#007bff';
                                        e.target.style.transform = 'translateY(0)';
                                        e.target.style.boxShadow = '0 2px 4px rgba(0,123,255,0.3)';
                                      }}
                                    >
                                      👁️ Ver Documento Completo
                                    </a>
                                    <div style={{display: 'flex', gap: '10px', justifyContent: 'center', width: '100%'}}>
                                      <button
                                        onClick={() => handleApprove(u.cedula)}
                                        className="approve-button"
                                        style={{flex: 1}}
                                      >
                                        Aprobar
                                      </button>
                                    </div>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div style={{
                                    textAlign: 'center',
                                    padding: '20px',
                                    color: '#666',
                                    backgroundColor: 'white',
                                    borderRadius: '6px',
                                    border: '1px dashed #ccc',
                                    width: '150px',
                                    height: '150px',
                                    margin: '0 auto',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    justifyContent: 'center',
                                    alignItems: 'center'
                                  }}>
                                    <p style={{margin: 0, fontSize: '12px'}}>⏳ Cargando...</p>
                                  </div>
                                  <div style={{display: 'flex', gap: '10px', justifyContent: 'center', width: '100%', marginTop: '10px'}}>
                                    <button
                                      onClick={() => handleApprove(u.cedula)}
                                      className="approve-button"
                                      style={{flex: 1}}
                                    >
                                      Aprobar
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div style={{
                            marginTop: '15px',
                            padding: '10px',
                            backgroundColor: '#fff3cd',
                            borderRadius: '8px',
                            border: '1px solid #ffc107',
                            color: '#856404',
                            fontSize: '14px'
                          }}>
                            ⚠️ Este usuario no ha subido documento
                            <div style={{display: 'flex', gap: '10px', justifyContent: 'center', width: '100%', marginTop: '10px'}}>
                              <button
                                onClick={() => handleApprove(u.cedula)}
                                className="approve-button"
                                style={{flex: 1}}
                              >
                                Aprobar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="users-section">
              <h2>Solicitudes Pendientes de Validación</h2>
              {solicitudesPendientes.length === 0 ? (
                <p className="no-users">No hay solicitudes pendientes</p>
              ) : (
                <div className="solicitudes-list">
                  {solicitudesPendientes.map((s) => (
                    <div key={s.id} className="solicitud-card">
                      <div className="solicitud-header">
                        <h3>{s.nombre}</h3>
                        <span className={`status-badge ${getEstadoBadge(s.estado)}`}>
                          {s.estado}
                        </span>
                      </div>
                      <p><strong>Cédula:</strong> {s.cedula}</p>
                      <p><strong>Fecha:</strong> {formatFecha(s.fecha_solicitud)}</p>
                      {s.observaciones && <p><strong>Observaciones:</strong> {s.observaciones}</p>}
                      <div className="solicitud-actions">
                        <button
                          onClick={() => handleValidarSolicitud(s.id, 'aprobada')}
                          className="approve-button"
                        >
                          Aprobar
                        </button>
                        <button
                          onClick={() => handleValidarSolicitud(s.id, 'rechazada')}
                          className="reject-button"
                        >
                          Rechazar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="users-section">
              <h2>Todas las Solicitudes</h2>
              <div className="filtros-section">
                <div className="filtros-grid">
                  <div className="filtro-item">
                    <label htmlFor="filtro-nombre">Filtrar por nombre:</label>
                    <input
                      id="filtro-nombre"
                      type="text"
                      value={filtroNombre}
                      onChange={(e) => setFiltroNombre(e.target.value)}
                      placeholder="Buscar por nombre..."
                      className="filtro-input"
                    />
                  </div>
                  <div className="filtro-item">
                    <label htmlFor="filtro-cedula">Filtrar por cédula:</label>
                    <input
                      id="filtro-cedula"
                      type="text"
                      value={filtroCedula}
                      onChange={(e) => setFiltroCedula(e.target.value)}
                      placeholder="Buscar por cédula..."
                      className="filtro-input"
                    />
                  </div>
                  <div className="filtro-item">
                    <label htmlFor="filtro-estado">Filtrar por estado:</label>
                    <select
                      id="filtro-estado"
                      value={filtroEstado}
                      onChange={(e) => setFiltroEstado(e.target.value)}
                      className="filtro-select"
                    >
                      <option value="">Todos</option>
                      <option value="pendiente">Pendiente</option>
                      <option value="aprobada">Aprobada</option>
                      <option value="rechazada">Rechazada</option>
                    </select>
                  </div>
                </div>
              </div>
              {todasSolicitudes.length === 0 ? (
                <p className="no-users">No hay solicitudes que coincidan con los filtros</p>
              ) : (
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Nombre</th>
                        <th>Cédula</th>
                        <th>Fecha Solicitud</th>
                        <th>Estado</th>
                        <th>Fecha Validación</th>
                        <th>Observaciones</th>
                        <th>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {todasSolicitudes.map((s) => (
                        <tr key={s.id}>
                          <td>{s.id}</td>
                          <td>{s.nombre}</td>
                          <td>{s.cedula}</td>
                          <td>{formatFecha(s.fecha_solicitud)}</td>
                          <td>
                            <span className={`status-badge ${getEstadoBadge(s.estado)}`}>
                              {s.estado}
                            </span>
                          </td>
                          <td>{s.fecha_validacion ? formatFecha(s.fecha_validacion) : '-'}</td>
                          <td className="observaciones-cell">
                            {s.observaciones || '-'}
                          </td>
                          <td>
                            {s.estado === 'aprobada' && s.codigo_acceso ? (
                              <div className="codigo-info">
                                <span className="codigo-display" title={s.codigo_usado ? 'Código ya utilizado' : 'Código disponible'}>
                                  {s.codigo_acceso}
                                  {s.codigo_usado && <span className="codigo-usado-badge">✓</span>}
                                </span>
                              </div>
                            ) : '-'}
                          </td>
                          <td>
                            {s.estado === 'pendiente' && (
                              <div className="table-actions">
                                <button
                                  onClick={() => handleValidarSolicitud(s.id, 'aprobada')}
                                  className="approve-button-small"
                                  title="Aprobar"
                                >
                                  ✓
                                </button>
                                <button
                                  onClick={() => handleValidarSolicitud(s.id, 'rechazada')}
                                  className="reject-button-small"
                                  title="Rechazar"
                                >
                                  ✗
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="users-section">
              <h2>Usuarios Aprobados</h2>
              {loading ? (
                <div className="loading">Cargando usuarios...</div>
              ) : (
                <div className="table-container">
                  {users.length === 0 ? (
                    <p className="no-users">No hay usuarios aprobados</p>
                  ) : (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Nombre</th>
                          <th>Cédula</th>
                          <th>Rol</th>
                          <th>Estado</th>
                          <th>Activo</th>
                          <th>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((u, index) => (
                          <tr key={index}>
                            <td>{u.full_name}</td>
                            <td>{u.cedula}</td>
                            <td>
                              <span className={`role-badge role-${u.rol || 'usuario'}`}>
                                {u.rol || 'usuario'}
                              </span>
                            </td>
                            <td>
                              <span className="status-badge status-approved">Aprobado</span>
                            </td>
                            <td>
                              {(u.is_deleted === true || u.is_deleted === 1 || u.is_deleted === "1" || u.is_deleted === "true") ? (
                                <span className="status-badge status-rejected">Eliminado</span>
                              ) : (
                                <span className="status-badge status-approved">Activo</span>
                              )}
                            </td>
                            <td>
                              <div className="table-actions">
                                <button
                                  onClick={() => handleShowUserDetail(u)}
                                  className="detail-button-small"
                                  title="Ver detalle"
                                  style={{
                                    padding: '5px 10px',
                                    marginRight: '5px',
                                    backgroundColor: '#007bff',
                                    color: 'white',
                                    border: 'none',
                                    borderRadius: '4px',
                                    cursor: 'pointer',
                                    fontSize: '12px'
                                  }}
                                >
                                  👁️ Detalle
                                </button>
                                <select
                                  value={u.rol || 'usuario'}
                                  onChange={(e) => handleUpdateRole(u.cedula, e.target.value)}
                                  className="role-select-table"
                                  disabled={u.is_deleted}
                                >
                                  <option value="usuario">Usuario</option>
                                  <option value="validador">Validador</option>
                                  <option value="admin">Admin</option>
                                </select>
                                {u.cedula !== '1234567890' && !u.is_deleted && (
                                  <button
                                    onClick={() => handleDeleteUser(u.cedula)}
                                    className="delete-button-small"
                                    title="Eliminar usuario"
                                  >
                                    🗑️
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>

            <div className="users-section">
              <h2>Últimas 5 Solicitudes</h2>
              {todasSolicitudes.slice(0, 5).length === 0 ? (
                <p className="no-users">No hay solicitudes recientes</p>
              ) : (
                <div className="solicitudes-list">
                  {todasSolicitudes.slice(0, 5).map((s) => (
                    <div key={s.id} className="solicitud-card">
                      <div className="solicitud-header">
                        <h3>{s.nombre}</h3>
                        <span className={`status-badge ${getEstadoBadge(s.estado)}`}>
                          {s.estado}
                        </span>
                      </div>
                      <p><strong>Cédula:</strong> {s.cedula}</p>
                      <p><strong>Fecha:</strong> {formatFecha(s.fecha_solicitud)}</p>
                      {s.observaciones && <p><strong>Observaciones:</strong> {s.observaciones}</p>}
                      {s.fecha_validacion && (
                        <p><strong>Fecha de validación:</strong> {formatFecha(s.fecha_validacion)}</p>
                      )}
                      {s.estado === 'pendiente' && (
                        <div className="solicitud-actions">
                          <button
                            onClick={() => handleValidarSolicitud(s.id, 'aprobada')}
                            className="approve-button"
                          >
                            Aprobar
                          </button>
                          <button
                            onClick={() => handleValidarSolicitud(s.id, 'rechazada')}
                            className="reject-button"
                          >
                            Rechazar
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {rol === 'validador' && (
          <>
            <div className="users-section">
              <div className="section-header">
                <h2>Validar Código de Acceso</h2>
                <button
                  onClick={() => setShowCodigoForm(!showCodigoForm)}
                  className="create-button"
                >
                  {showCodigoForm ? 'Ocultar' : 'Validar Código'}
                </button>
              </div>
              {showCodigoForm && (
                <form onSubmit={handleValidarCodigo} className="solicitud-form">
                  <div className="form-group">
                    <label htmlFor="codigo-ingreso-val">Código de Acceso:</label>
                    <input
                      id="codigo-ingreso-val"
                      type="text"
                      value={codigoIngreso}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, ''); // Solo números
                        if (value.length <= 4) {
                          setCodigoIngreso(value);
                        }
                      }}
                      placeholder="Ingrese código de 4 dígitos"
                      className="filtro-input"
                      required
                      maxLength={4}
                      pattern="[0-9]{4}"
                      style={{fontFamily: 'Courier New, monospace', letterSpacing: '0.2em', textAlign: 'center', fontSize: '1.2rem', fontWeight: 'bold'}}
                    />
                  </div>
                  <button type="submit" className="approve-button">
                    Validar Código
                  </button>
                </form>
              )}
            </div>

            <div className="users-section">
              <h2>Solicitudes Pendientes de Validación</h2>
              {solicitudesPendientes.length === 0 ? (
                <p className="no-users">No hay solicitudes pendientes</p>
              ) : (
                <div className="solicitudes-list">
                  {solicitudesPendientes.map((s) => (
                    <div key={s.id} className="solicitud-card">
                      <div className="solicitud-header">
                        <h3>{s.nombre}</h3>
                        <span className={`status-badge ${getEstadoBadge('pendiente')}`}>
                          Pendiente
                        </span>
                      </div>
                      <p><strong>Cédula:</strong> {s.cedula}</p>
                      <p><strong>Fecha:</strong> {formatFecha(s.fecha_solicitud)}</p>
                      {s.observaciones && <p><strong>Observaciones:</strong> {s.observaciones}</p>}
                      <div className="solicitud-actions">
                        <button
                          onClick={() => handleValidarSolicitud(s.id, 'aprobada')}
                          className="approve-button"
                        >
                          Aprobar
                        </button>
                        <button
                          onClick={() => handleValidarSolicitud(s.id, 'rechazada')}
                          className="reject-button"
                        >
                          Rechazar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="users-section">
              <h2>Todas las Solicitudes</h2>
              <div className="filtros-section">
                <div className="filtros-grid">
                  <div className="filtro-item">
                    <label htmlFor="filtro-nombre-val">Filtrar por nombre:</label>
                    <input
                      id="filtro-nombre-val"
                      type="text"
                      value={filtroNombre}
                      onChange={(e) => setFiltroNombre(e.target.value)}
                      placeholder="Buscar por nombre..."
                      className="filtro-input"
                    />
                  </div>
                  <div className="filtro-item">
                    <label htmlFor="filtro-cedula-val">Filtrar por cédula:</label>
                    <input
                      id="filtro-cedula-val"
                      type="text"
                      value={filtroCedula}
                      onChange={(e) => setFiltroCedula(e.target.value)}
                      placeholder="Buscar por cédula..."
                      className="filtro-input"
                    />
                  </div>
                  <div className="filtro-item">
                    <label htmlFor="filtro-estado-val">Filtrar por estado:</label>
                    <select
                      id="filtro-estado-val"
                      value={filtroEstado}
                      onChange={(e) => setFiltroEstado(e.target.value)}
                      className="filtro-select"
                    >
                      <option value="">Todos</option>
                      <option value="pendiente">Pendiente</option>
                      <option value="aprobada">Aprobada</option>
                      <option value="rechazada">Rechazada</option>
                    </select>
                  </div>
                </div>
              </div>
              {todasSolicitudes.length === 0 ? (
                <p className="no-users">No hay solicitudes que coincidan con los filtros</p>
              ) : (
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Nombre</th>
                        <th>Cédula</th>
                        <th>Fecha Solicitud</th>
                        <th>Estado</th>
                        <th>Fecha Validación</th>
                        <th>Observaciones</th>
                        <th>Código Acceso</th>
                        <th>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {todasSolicitudes.map((s) => (
                        <tr key={s.id}>
                          <td>{s.id}</td>
                          <td>{s.nombre}</td>
                          <td>{s.cedula}</td>
                          <td>{formatFecha(s.fecha_solicitud)}</td>
                          <td>
                            <span className={`status-badge ${getEstadoBadge(s.estado)}`}>
                              {s.estado}
                            </span>
                          </td>
                          <td>{s.fecha_validacion ? formatFecha(s.fecha_validacion) : '-'}</td>
                          <td className="observaciones-cell">
                            {s.observaciones || '-'}
                          </td>
                          <td>
                            {s.estado === 'aprobada' && s.codigo_acceso ? (
                              <div className="codigo-info">
                                <span className="codigo-display" title={s.codigo_usado ? 'Código ya utilizado' : 'Código disponible'}>
                                  {s.codigo_acceso}
                                  {s.codigo_usado && <span className="codigo-usado-badge">✓</span>}
                                </span>
                              </div>
                            ) : '-'}
                          </td>
                          <td>
                            {s.estado === 'pendiente' && (
                              <div className="table-actions">
                                <button
                                  onClick={() => handleValidarSolicitud(s.id, 'aprobada')}
                                  className="approve-button-small"
                                  title="Aprobar"
                                >
                                  ✓
                                </button>
                                <button
                                  onClick={() => handleValidarSolicitud(s.id, 'rechazada')}
                                  className="reject-button-small"
                                  title="Rechazar"
                                >
                                  ✗
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="users-section">
              <h2>Últimas 5 Solicitudes</h2>
              {todasSolicitudes.slice(0, 5).length === 0 ? (
                <p className="no-users">No hay solicitudes recientes</p>
              ) : (
                <div className="solicitudes-list">
                  {todasSolicitudes.slice(0, 5).map((s) => (
                    <div key={s.id} className="solicitud-card">
                      <div className="solicitud-header">
                        <h3>{s.nombre}</h3>
                        <span className={`status-badge ${getEstadoBadge(s.estado)}`}>
                          {s.estado}
                        </span>
                      </div>
                      <p><strong>Cédula:</strong> {s.cedula}</p>
                      <p><strong>Fecha:</strong> {formatFecha(s.fecha_solicitud)}</p>
                      {s.observaciones && <p><strong>Observaciones:</strong> {s.observaciones}</p>}
                      {s.fecha_validacion && (
                        <p><strong>Fecha de validación:</strong> {formatFecha(s.fecha_validacion)}</p>
                      )}
                      {s.estado === 'pendiente' && (
                        <div className="solicitud-actions">
                          <button
                            onClick={() => handleValidarSolicitud(s.id, 'aprobada')}
                            className="approve-button"
                          >
                            Aprobar
                          </button>
                          <button
                            onClick={() => handleValidarSolicitud(s.id, 'rechazada')}
                            className="reject-button"
                          >
                            Rechazar
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {rol === 'usuario' && (
          <>
            <div className="user-info-section">
              <div className="user-profile-card">
                <div className="user-avatar-large">
                  {user.full_name.charAt(0).toUpperCase()}
                </div>
                <div className="user-details">
                  <h2>Mi Perfil</h2>
                  <div className="profile-info">
                    <p><strong>Nombre:</strong> {user.full_name}</p>
                    <p><strong>Cédula:</strong> {user.cedula}</p>
                    <p><strong>Estado:</strong> <span className="status-approved">Aprobado</span></p>
                    {(() => {
                      if (!solicitudes || solicitudes.length === 0) {
                        return null;
                      }
                      
                      // Buscar el último código disponible (no usado y no expirado) de las solicitudes aprobadas
                      // Ordenar por fecha de solicitud descendente para obtener la más reciente primero
                      const solicitudConCodigoDisponible = solicitudes
                        .slice()
                        .sort((a, b) => {
                          // Ordenar por fecha de solicitud descendente (más reciente primero)
                          const fechaA = new Date(a.fecha_solicitud);
                          const fechaB = new Date(b.fecha_solicitud);
                          return fechaB - fechaA;
                        })
                        .find(s => {
                          // Verificar que tenga estado aprobada, código válido, que NO haya sido usado y que NO esté expirado
                          const tieneEstado = s.estado === 'aprobada';
                          const tieneCodigo = s.codigo_acceso !== null && 
                                             s.codigo_acceso !== undefined && 
                                             s.codigo_acceso !== '' &&
                                             String(s.codigo_acceso).trim() !== '';
                          const codigoNoUsado = !(s.codigo_usado === true || s.codigo_usado === 1);
                          const codigoNoExpirado = !(s.codigo_expirado === true || s.codigo_expirado === 1);
                          return tieneEstado && tieneCodigo && codigoNoUsado && codigoNoExpirado;
                        });
                      
                      if (solicitudConCodigoDisponible && solicitudConCodigoDisponible.codigo_acceso) {
                        const codigo = String(solicitudConCodigoDisponible.codigo_acceso).trim();
                        const fechaGen = solicitudConCodigoDisponible.fecha_generacion_codigo;
                        let tiempoRestante = '';
                        
                        if (fechaGen) {
                          try {
                            const fechaGeneracion = new Date(fechaGen);
                            const ahora = new Date();
                            const diferenciaMs = ahora - fechaGeneracion;
                            const horasTranscurridas = diferenciaMs / (1000 * 60 * 60);
                            const horasRestantes = 30 - horasTranscurridas;
                            
                            if (horasRestantes > 0) {
                              const horas = Math.floor(horasRestantes);
                              const minutos = Math.floor((horasRestantes - horas) * 60);
                              tiempoRestante = ` (Expira en ${horas}h ${minutos}m)`;
                            }
                          } catch (e) {
                            // Ignorar errores de fecha
                          }
                        }
                        
                        return (
                          <div className="codigo-perfil-section">
                            <p><strong>Código de Validación:</strong></p>
                            <div className="codigo-display-perfil">
                              <span className="codigo-texto-perfil" onClick={() => {
                                navigator.clipboard.writeText(codigo);
                                alert('Código copiado al portapapeles');
                              }} style={{cursor: 'pointer'}} title="Haz clic para copiar">
                                {codigo}
                              </span>
                            </div>
                            <p className="codigo-instrucciones-perfil">
                              Presenta este código al administrador o validador para tu ingreso. Haz clic en el código para copiarlo.{tiempoRestante && <span style={{fontWeight: 'bold', color: '#ffc107'}}>{tiempoRestante}</span>}
                            </p>
                          </div>
                        );
                      }
                      
                      return null;
                    })()}
                  </div>
                </div>
              </div>
            </div>

            <div className="users-section">
              <div className="section-header">
                <h2>Solicitudes de Ingreso</h2>
                <button
                  onClick={() => setShowForm(!showForm)}
                  className="create-button"
                >
                  {showForm ? 'Cancelar' : '+ Nueva Solicitud'}
                </button>
              </div>

              {showForm && (
                <form onSubmit={handleCrearSolicitud} className="solicitud-form">
                  <div className="form-group">
                    <label htmlFor="observaciones">Observaciones (opcional)</label>
                    <textarea
                      id="observaciones"
                      value={observaciones}
                      onChange={(e) => setObservaciones(e.target.value)}
                      placeholder="Ingresa cualquier información adicional sobre tu solicitud..."
                      rows="4"
                    />
                  </div>
                  <button type="submit" className="submit-button">
                    Enviar Solicitud
                  </button>
                </form>
              )}

              <h3>Mis Solicitudes</h3>
              {solicitudes.length === 0 ? (
                <p className="no-users">No has creado ninguna solicitud</p>
              ) : (
                <div className="solicitudes-list">
                  {solicitudes.map((s) => (
                    <div key={s.id} className="solicitud-card">
                      <div className="solicitud-header">
                        <h4>Solicitud #{s.id}</h4>
                        <span className={`status-badge ${getEstadoBadge(s.estado)}`}>
                          {s.estado}
                        </span>
                      </div>
                      <p><strong>Fecha:</strong> {formatFecha(s.fecha_solicitud)}</p>
                      {s.observaciones && <p><strong>Observaciones:</strong> {s.observaciones}</p>}
                      {s.fecha_validacion && (
                        <p><strong>Fecha de validación:</strong> {formatFecha(s.fecha_validacion)}</p>
                      )}
                      {s.estado === 'aprobada' && s.codigo_acceso && s.codigo_acceso !== null && s.codigo_acceso !== undefined && String(s.codigo_acceso).trim() !== '' && (
                        <div className="codigo-section-usuario">
                          <p><strong>Código de Validación:</strong></p>
                          <div className="codigo-display-usuario">
                            <span 
                              className={`codigo-texto ${(s.codigo_expirado === true || s.codigo_expirado === 1) ? 'codigo-expirado' : ''}`}
                              onClick={() => {
                                if (s.codigo_expirado === true || s.codigo_expirado === 1) {
                                  alert('Este código ha expirado y no puede ser usado');
                                  return;
                                }
                                const codigo = String(s.codigo_acceso).trim();
                                navigator.clipboard.writeText(codigo);
                                alert('Código copiado al portapapeles');
                              }}
                              style={{cursor: (s.codigo_expirado === true || s.codigo_expirado === 1) ? 'not-allowed' : 'pointer'}}
                              title={(s.codigo_expirado === true || s.codigo_expirado === 1) ? 'Código expirado' : 'Haz clic para copiar'}
                            >
                              {String(s.codigo_acceso).trim()}
                            </span>
                            {(s.codigo_usado === true || s.codigo_usado === 1) && (
                              <span className="codigo-usado-mensaje">✓ Ya utilizado</span>
                            )}
                            {(s.codigo_expirado === true || s.codigo_expirado === 1) && (
                              <span className="codigo-expirado-mensaje">⚠ Expirado</span>
                            )}
                          </div>
                          <p className="codigo-instrucciones">
                            {(s.codigo_usado === true || s.codigo_usado === 1)
                              ? 'Este código ya fue utilizado y no puede usarse nuevamente.'
                              : (s.codigo_expirado === true || s.codigo_expirado === 1)
                              ? 'Este código ha expirado (30 horas desde su generación) y no puede ser usado.'
                              : 'Presenta este código al administrador o validador para tu ingreso. Haz clic en el código para copiarlo. El código expira en 30 horas.'}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Modal de Detalle de Usuario */}
      {showUserDetail && selectedUser && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000
        }} onClick={handleCloseUserDetail}>
          <div style={{
            backgroundColor: 'white',
            borderRadius: '12px',
            padding: '30px',
            maxWidth: '600px',
            width: '90%',
            maxHeight: '90vh',
            overflow: 'auto',
            boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)'
          }} onClick={(e) => e.stopPropagation()}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '20px',
              borderBottom: '2px solid #007bff',
              paddingBottom: '15px'
            }}>
              <h2 style={{margin: 0, color: '#213547'}}>Detalle del Usuario</h2>
              <button
                onClick={handleCloseUserDetail}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '24px',
                  cursor: 'pointer',
                  color: '#666',
                  padding: '0',
                  width: '30px',
                  height: '30px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                ×
              </button>
            </div>

            <div style={{marginBottom: '20px'}}>
              <h3 style={{margin: '0 0 10px 0', color: '#213547'}}>Información Personal</h3>
              <div style={{
                backgroundColor: '#f8f9fa',
                padding: '15px',
                borderRadius: '8px',
                marginBottom: '15px'
              }}>
                <p style={{margin: '8px 0'}}><strong>Nombre:</strong> {selectedUser.full_name}</p>
                <p style={{margin: '8px 0'}}><strong>Cédula:</strong> {selectedUser.cedula}</p>
                <p style={{margin: '8px 0'}}>
                  <strong>Rol:</strong>{' '}
                  <span className={`role-badge role-${selectedUser.rol || 'usuario'}`}>
                    {selectedUser.rol || 'usuario'}
                  </span>
                </p>
                <p style={{margin: '8px 0'}}>
                  <strong>Estado:</strong>{' '}
                  <span className="status-badge status-approved">Aprobado</span>
                </p>
                <p style={{margin: '8px 0'}}>
                  <strong>Activo:</strong>{' '}
                  {(selectedUser.is_deleted === true || selectedUser.is_deleted === 1 || selectedUser.is_deleted === "1" || selectedUser.is_deleted === "true") ? (
                    <span className="status-badge status-rejected">Eliminado</span>
                  ) : (
                    <span className="status-badge status-approved">Activo</span>
                  )}
                </p>
              </div>
            </div>

            <div>
              <h3 style={{margin: '0 0 10px 0', color: '#213547'}}>Documento de Identidad</h3>
              {selectedUser.documento_path ? (
                <div style={{
                  backgroundColor: '#f8f9fa',
                  padding: '15px',
                  borderRadius: '8px',
                  border: '2px solid #007bff'
                }}>
                  {userDetailDocumentoUrl ? (
                    <>
                      <div style={{
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        backgroundColor: 'white',
                        padding: '15px',
                        borderRadius: '6px',
                        border: '2px solid #007bff',
                        marginBottom: '15px',
                        minHeight: '300px'
                      }}>
                        <img
                          src={userDetailDocumentoUrl}
                          alt={`Documento de ${selectedUser.full_name}`}
                          style={{
                            maxWidth: '100%',
                            maxHeight: '400px',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            objectFit: 'contain',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
                          }}
                          onClick={() => window.open(userDetailDocumentoUrl, '_blank')}
                          onError={(e) => {
                            e.target.style.display = 'none';
                            const parent = e.target.parentElement;
                            if (parent && !parent.querySelector('.pdf-message')) {
                              const pdfDiv = document.createElement('div');
                              pdfDiv.className = 'pdf-message';
                              pdfDiv.style.cssText = 'text-align: center; padding: 20px; display: flex; flex-direction: column; justify-content: center; align-items: center; height: 100%;';
                              pdfDiv.innerHTML = `
                                <p style="font-size: 48px; margin: 0;">📄</p>
                                <p style="margin: 10px 0 0 0; color: #666; font-weight: bold;">Documento PDF</p>
                                <p style="margin: 5px 0 0 0; color: #999; font-size: 12px;">Haz clic en el botón para ver</p>
                              `;
                              parent.appendChild(pdfDiv);
                            }
                          }}
                        />
                      </div>
                      <div style={{display: 'flex', justifyContent: 'center'}}>
                        <a
                          href={userDetailDocumentoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            padding: '10px 20px',
                            backgroundColor: '#007bff',
                            color: 'white',
                            textDecoration: 'none',
                            borderRadius: '6px',
                            fontSize: '14px',
                            fontWeight: '600',
                            display: 'inline-block'
                          }}
                        >
                          👁️ Ver Documento Completo
                        </a>
                      </div>
                    </>
                  ) : (
                    <div style={{
                      textAlign: 'center',
                      padding: '30px',
                      color: '#666'
                    }}>
                      <p>⏳ Cargando documento...</p>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{
                  backgroundColor: '#fff3cd',
                  padding: '15px',
                  borderRadius: '8px',
                  border: '1px solid #ffc107',
                  color: '#856404',
                  textAlign: 'center'
                }}>
                  ⚠️ Este usuario no ha subido documento
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;

