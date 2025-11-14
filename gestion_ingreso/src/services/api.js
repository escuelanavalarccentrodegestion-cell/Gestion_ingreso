const API_URL = 'http://64.227.83.65:8000';

export const api = {
  async login(cedula, password) {
    const response = await fetch(`${API_URL}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cedula, password }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || 'Error al iniciar sesión');
    }

    return await response.json();
  },

  async register(cedula, password, fullName, documentoFile) {
    try {
      const formData = new FormData();
      formData.append('cedula', cedula);
      formData.append('password', password);
      formData.append('full_name', fullName);
      formData.append('documento', documentoFile);

      const response = await fetch(`${API_URL}/register`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        let errorMessage = 'Error al registrar usuario';
        try {
          const error = await response.json();
          errorMessage = error.detail || errorMessage;
        } catch (e) {
          errorMessage = `Error ${response.status}: ${response.statusText}`;
        }
        throw new Error(errorMessage);
      }

      return await response.json();
    } catch (error) {
      // Si es un error de red, proporcionar un mensaje más claro
      if (error.message === 'Failed to fetch' || error.name === 'TypeError' || error.message.includes('fetch')) {
        throw new Error(`No se pudo conectar con el servidor en ${API_URL}. Verifica que el servidor esté corriendo y que la URL sea correcta.`);
      }
      throw error;
    }
  },

  async getCurrentUser(token) {
    const response = await fetch(`${API_URL}/me`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Error al obtener información del usuario');
    }

    return await response.json();
  },

  async getPendingUsers(token) {
    const response = await fetch(`${API_URL}/users/pending`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Error al obtener usuarios pendientes');
    }

    return await response.json();
  },

  async approveUser(token, cedula) {
    const response = await fetch(`${API_URL}/users/approve`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cedula }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || 'Error al aprobar usuario');
    }

    return await response.json();
  },

  async crearSolicitud(token, observaciones) {
    const response = await fetch(`${API_URL}/solicitudes`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ observaciones }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || 'Error al crear solicitud');
    }

    return await response.json();
  },

  async getMisSolicitudes(token) {
    const response = await fetch(`${API_URL}/solicitudes/mis-solicitudes`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Error al obtener solicitudes');
    }

    return await response.json();
  },

  async getSolicitudesPendientes(token) {
    const response = await fetch(`${API_URL}/solicitudes/pendientes`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Error al obtener solicitudes pendientes');
    }

    return await response.json();
  },

  async getTodasSolicitudes(token, filtros = {}) {
    const params = new URLSearchParams();
    if (filtros.nombre) params.append('nombre', filtros.nombre);
    if (filtros.cedula) params.append('cedula', filtros.cedula);
    if (filtros.estado) params.append('estado', filtros.estado);
    
    const url = `${API_URL}/solicitudes/todas${params.toString() ? '?' + params.toString() : ''}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Error al obtener solicitudes');
    }

    return await response.json();
  },

  async validarSolicitud(token, solicitudId, estado, observaciones) {
    const response = await fetch(`${API_URL}/solicitudes/validar`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ 
        solicitud_id: solicitudId,
        estado: estado,
        observaciones: observaciones 
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || 'Error al validar solicitud');
    }

    return await response.json();
  },

  async validarCodigo(token, codigo) {
    const response = await fetch(`${API_URL}/solicitudes/validar-codigo`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ codigo }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || 'Error al validar código');
    }

    return await response.json();
  },

  async updateUserRole(token, cedula, rol) {
    try {
      const response = await fetch(`${API_URL}/users/role`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ cedula, rol }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: `Error ${response.status}: ${response.statusText}` }));
        throw new Error(errorData.detail || `Error al actualizar rol: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      throw error;
    }
  },

  async deleteUser(token, cedula) {
    const url = `${API_URL}/users?cedula=${encodeURIComponent(cedula)}`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || 'Error al eliminar usuario');
    }

    return await response.json();
  },
};

export const authStorage = {
  getToken() {
    return localStorage.getItem('token');
  },

  setToken(token) {
    localStorage.setItem('token', token);
  },

  removeToken() {
    localStorage.removeItem('token');
  },

  isAuthenticated() {
    return !!this.getToken();
  },
};

