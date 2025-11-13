from fastapi import FastAPI, HTTPException, Depends, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel
from passlib.context import CryptContext
from jose import JWTError, jwt
from datetime import datetime, timedelta
from typing import Optional
import sqlite3
import uvicorn
import uuid
import secrets

# Configuración
SECRET_KEY = "tu_clave_secreta_muy_segura_cambiala_en_produccion"  # Cambia esto en producción
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

# Inicializar FastAPI
app = FastAPI(title="API de Login", version="1.0.0")

# Configurar CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173", 
        "http://localhost:3000", 
        "http://127.0.0.1:5173", 
        "http://127.0.0.1:3000",
        "http://64.227.83.65",
        "http://64.227.83.65:80",
        "http://64.227.83.65:3000",
        "http://64.227.83.65:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuración de seguridad
security = HTTPBearer()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Configuración de base de datos
DATABASE_FILE = "users.db"


def get_db_connection():
    """Obtiene una conexión a la base de datos"""
    conn = sqlite3.connect(DATABASE_FILE)
    conn.row_factory = sqlite3.Row
    return conn


def init_database():
    """Inicializa la base de datos y crea las tablas necesarias"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Crear tabla de usuarios si no existe
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            cedula TEXT PRIMARY KEY,
            hashed_password TEXT NOT NULL,
            full_name TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pendiente',
            is_admin INTEGER NOT NULL DEFAULT 0,
            rol TEXT NOT NULL DEFAULT 'usuario',
            is_deleted INTEGER NOT NULL DEFAULT 0
        )
    """)
    
    # Crear tabla de solicitudes de ingreso
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS solicitudes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            cedula_solicitante TEXT NOT NULL,
            fecha_solicitud TEXT NOT NULL,
            estado TEXT NOT NULL DEFAULT 'pendiente',
            observaciones TEXT,
            cedula_validador TEXT,
            fecha_validacion TEXT,
            codigo_acceso TEXT UNIQUE,
            codigo_usado INTEGER NOT NULL DEFAULT 0,
            fecha_generacion_codigo TEXT,
            FOREIGN KEY (cedula_solicitante) REFERENCES users(cedula),
            FOREIGN KEY (cedula_validador) REFERENCES users(cedula)
        )
    """)
    
    # Verificar y agregar columnas si no existen (para migración)
    cursor.execute("PRAGMA table_info(solicitudes)")
    columns = [column[1] for column in cursor.fetchall()]
    
    if 'codigo_acceso' not in columns:
        cursor.execute("ALTER TABLE solicitudes ADD COLUMN codigo_acceso TEXT UNIQUE")
    
    if 'codigo_usado' not in columns:
        cursor.execute("ALTER TABLE solicitudes ADD COLUMN codigo_usado INTEGER DEFAULT 0")
        cursor.execute("UPDATE solicitudes SET codigo_usado = 0 WHERE codigo_usado IS NULL")
    
    if 'fecha_generacion_codigo' not in columns:
        cursor.execute("ALTER TABLE solicitudes ADD COLUMN fecha_generacion_codigo TEXT")
    
    # Verificar y agregar columnas si no existen (para migración de bases de datos existentes)
    cursor.execute("PRAGMA table_info(users)")
    columns = [column[1] for column in cursor.fetchall()]
    
    # Agregar columna status si no existe
    if 'status' not in columns:
        cursor.execute("ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'pendiente'")
        cursor.execute("UPDATE users SET status = 'aprobado' WHERE status IS NULL OR status = ''")
    
    # Agregar columna is_admin si no existe
    if 'is_admin' not in columns:
        cursor.execute("ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0")
        cursor.execute("UPDATE users SET is_admin = 1 WHERE cedula = '1234567890'")
    
    # Agregar columna rol si no existe
    if 'rol' not in columns:
        cursor.execute("ALTER TABLE users ADD COLUMN rol TEXT DEFAULT 'usuario'")
        # El admin debe tener rol = 'admin'
        cursor.execute("UPDATE users SET rol = 'admin' WHERE cedula = '1234567890'")
        # Otros usuarios tienen rol = 'usuario'
        cursor.execute("UPDATE users SET rol = 'usuario' WHERE rol IS NULL OR rol = ''")
    
    # Agregar columna is_deleted si no existe
    if 'is_deleted' not in columns:
        cursor.execute("ALTER TABLE users ADD COLUMN is_deleted INTEGER DEFAULT 0")
        cursor.execute("UPDATE users SET is_deleted = 0 WHERE is_deleted IS NULL")
    
    # Asegurar que usuarios existentes tengan valores correctos
    cursor.execute("UPDATE users SET status = 'aprobado' WHERE status IS NULL OR status = ''")
    cursor.execute("UPDATE users SET is_admin = 0 WHERE is_admin IS NULL")
    cursor.execute("UPDATE users SET rol = 'usuario' WHERE rol IS NULL OR rol = ''")
    cursor.execute("UPDATE users SET rol = 'admin' WHERE cedula = '1234567890'")
    cursor.execute("UPDATE users SET is_deleted = 0 WHERE is_deleted IS NULL")
    
    conn.commit()
    conn.close()


def get_user_by_cedula(cedula: str) -> Optional[dict]:
    """Obtiene un usuario por su cédula"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Verificar si las columnas existen
    cursor.execute("PRAGMA table_info(users)")
    columns = [column[1] for column in cursor.fetchall()]
    
    # Construir la consulta según las columnas disponibles, excluyendo usuarios eliminados
    deleted_clause = "AND (is_deleted = 0 OR is_deleted IS NULL)" if 'is_deleted' in columns else ""
    
    if 'status' in columns and 'is_admin' in columns and 'rol' in columns:
        cursor.execute(f"SELECT cedula, hashed_password, full_name, status, is_admin, rol FROM users WHERE cedula = ? {deleted_clause}", (cedula,))
    elif 'status' in columns and 'is_admin' in columns:
        cursor.execute(f"SELECT cedula, hashed_password, full_name, status, is_admin FROM users WHERE cedula = ? {deleted_clause}", (cedula,))
    elif 'status' in columns:
        cursor.execute(f"SELECT cedula, hashed_password, full_name, status FROM users WHERE cedula = ? {deleted_clause}", (cedula,))
    else:
        cursor.execute(f"SELECT cedula, hashed_password, full_name FROM users WHERE cedula = ? {deleted_clause}", (cedula,))
    
    row = cursor.fetchone()
    conn.close()
    
    if row:
        user_dict = {
            "cedula": row[0],
            "hashed_password": row[1],
            "full_name": row[2]
        }
        
        # Agregar status si existe, sino usar 'aprobado' por defecto
        if len(row) > 3 and 'status' in columns:
            user_dict["status"] = row[3] if row[3] else "aprobado"
        else:
            user_dict["status"] = "aprobado"
        
        # Agregar is_admin si existe
        if len(row) > 4 and 'is_admin' in columns:
            user_dict["is_admin"] = bool(row[4])
        else:
            user_dict["is_admin"] = (row[0] == "1234567890")
        
        # Agregar rol si existe
        if len(row) > 5 and 'rol' in columns:
            user_dict["rol"] = row[5] if row[5] else "usuario"
        else:
            user_dict["rol"] = "admin" if row[0] == "1234567890" else "usuario"
        
        return user_dict
    return None


def create_user(cedula: str, hashed_password: str, full_name: str, status: str = "pendiente", is_admin: bool = False, rol: str = "usuario"):
    """Crea un nuevo usuario en la base de datos"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Verificar si la columna rol existe
    cursor.execute("PRAGMA table_info(users)")
    columns = [column[1] for column in cursor.fetchall()]
    
    if 'rol' in columns:
        cursor.execute(
            "INSERT INTO users (cedula, hashed_password, full_name, status, is_admin, rol) VALUES (?, ?, ?, ?, ?, ?)",
            (cedula, hashed_password, full_name, status, 1 if is_admin else 0, rol)
        )
    else:
        cursor.execute(
            "INSERT INTO users (cedula, hashed_password, full_name, status, is_admin) VALUES (?, ?, ?, ?, ?)",
            (cedula, hashed_password, full_name, status, 1 if is_admin else 0)
        )
    
    conn.commit()
    conn.close()


def get_all_users() -> list:
    """Obtiene todos los usuarios"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Verificar si las columnas existen
    cursor.execute("PRAGMA table_info(users)")
    columns = [column[1] for column in cursor.fetchall()]
    
    # Construir la consulta según las columnas disponibles
    if 'status' in columns and 'is_admin' in columns and 'rol' in columns:
        cursor.execute("SELECT cedula, full_name, status, is_admin, rol FROM users")
    elif 'status' in columns and 'is_admin' in columns:
        cursor.execute("SELECT cedula, full_name, status, is_admin FROM users")
    elif 'status' in columns:
        cursor.execute("SELECT cedula, full_name, status FROM users")
    else:
        cursor.execute("SELECT cedula, full_name FROM users")
    
    rows = cursor.fetchall()
    conn.close()
    
    result = []
    for row in rows:
        user_dict = {
            "cedula": row[0],
            "full_name": row[1]
        }
        
        # Agregar status si existe
        if len(row) > 2 and 'status' in columns:
            user_dict["status"] = row[2] if row[2] else "aprobado"
        else:
            user_dict["status"] = "aprobado"
        
        # Agregar is_admin si existe
        if len(row) > 3 and 'is_admin' in columns:
            user_dict["is_admin"] = bool(row[3])
        else:
            user_dict["is_admin"] = (row[0] == "1234567890")
        
        # Agregar rol si existe
        if len(row) > 4 and 'rol' in columns:
            user_dict["rol"] = row[4] if row[4] else "usuario"
        else:
            user_dict["rol"] = "admin" if row[0] == "1234567890" else "usuario"
        
        result.append(user_dict)
    
    return result


def get_pending_users() -> list:
    """Obtiene todos los usuarios pendientes de aprobación (no eliminados)"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Verificar qué columnas existen
    cursor.execute("PRAGMA table_info(users)")
    columns = [column[1] for column in cursor.fetchall()]
    
    # Construir la consulta dinámicamente, excluyendo usuarios eliminados
    deleted_clause = "AND (is_deleted = 0 OR is_deleted IS NULL)" if 'is_deleted' in columns else ""
    
    if 'rol' in columns:
        cursor.execute(f"SELECT cedula, full_name, rol FROM users WHERE status = 'pendiente' {deleted_clause}")
    else:
        cursor.execute(f"SELECT cedula, full_name FROM users WHERE status = 'pendiente' {deleted_clause}")
    
    rows = cursor.fetchall()
    conn.close()
    
    result = []
    for row in rows:
        user_dict = {
            "cedula": row[0],
            "full_name": row[1]
        }
        if len(row) > 2 and 'rol' in columns:
            user_dict["rol"] = row[2] if row[2] else "usuario"
        else:
            user_dict["rol"] = "usuario"
        result.append(user_dict)
    
    return result


def approve_user(cedula: str) -> bool:
    """Aprueba un usuario pendiente"""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("UPDATE users SET status = 'aprobado' WHERE cedula = ? AND status = 'pendiente'", (cedula,))
    rows_affected = cursor.rowcount
    conn.commit()
    conn.close()
    return rows_affected > 0


def delete_user_logical(cedula: str) -> bool:
    """Elimina lógicamente un usuario (marca como eliminado)"""
    # No permitir eliminar el admin principal
    if cedula == "1234567890":
        return False
    
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Verificar si el usuario existe y no está eliminado
    cursor.execute("SELECT cedula FROM users WHERE cedula = ? AND (is_deleted = 0 OR is_deleted IS NULL)", (cedula,))
    if not cursor.fetchone():
        conn.close()
        return False
    
    # Verificar si la columna is_deleted existe
    cursor.execute("PRAGMA table_info(users)")
    columns = [column[1] for column in cursor.fetchall()]
    
    if 'is_deleted' in columns:
        cursor.execute("UPDATE users SET is_deleted = 1 WHERE cedula = ?", (cedula,))
    else:
        # Si no existe la columna, crearla primero
        cursor.execute("ALTER TABLE users ADD COLUMN is_deleted INTEGER DEFAULT 0")
        cursor.execute("UPDATE users SET is_deleted = 1 WHERE cedula = ?", (cedula,))
    
    rows_affected = cursor.rowcount
    conn.commit()
    conn.close()
    return rows_affected > 0


def update_user_role(cedula: str, rol: str) -> bool:
    """Actualiza el rol de un usuario"""
    if rol not in ["admin", "validador", "usuario"]:
        print(f"Rol inválido: {rol}")
        return False
    
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Verificar si el usuario existe
    cursor.execute("SELECT cedula FROM users WHERE cedula = ?", (cedula,))
    if not cursor.fetchone():
        print(f"Usuario no encontrado: {cedula}")
        conn.close()
        return False
    
    # Verificar si la columna rol existe
    cursor.execute("PRAGMA table_info(users)")
    columns = [column[1] for column in cursor.fetchall()]
    
    if 'rol' in columns:
        # Si el rol es admin, también establecer is_admin = 1
        is_admin = 1 if rol == "admin" else 0
        cursor.execute("UPDATE users SET rol = ?, is_admin = ? WHERE cedula = ?", (rol, is_admin, cedula))
        print(f"Actualizado rol a {rol} e is_admin a {is_admin} para usuario {cedula}")
    else:
        # Si no existe la columna, solo actualizar is_admin
        is_admin = 1 if rol == "admin" else 0
        cursor.execute("UPDATE users SET is_admin = ? WHERE cedula = ?", (is_admin, cedula))
        print(f"Actualizado is_admin a {is_admin} para usuario {cedula} (columna rol no existe)")
    
    rows_affected = cursor.rowcount
    conn.commit()
    conn.close()
    print(f"Filas afectadas: {rows_affected}")
    return rows_affected > 0


def register_user(cedula: str, password: str, full_name: str, is_admin: bool = False, rol: str = "usuario"):
    """Función helper para registrar un usuario (usada tanto por register como por init_admin_user)"""
    existing_user = get_user_by_cedula(cedula)
    if existing_user:
        return False  # Usuario ya existe
    
    hashed_password = get_password_hash(password)
    # Los admins se crean aprobados, los usuarios regulares quedan pendientes
    status = "aprobado" if is_admin else "pendiente"
    create_user(cedula, hashed_password, full_name, status, is_admin, rol)
    return True


def init_admin_user():
    """Inicializa el usuario admin al arrancar la aplicación usando exactamente el mismo método que register"""
    register_user("1234567890", "admin123", "Administrador", is_admin=True, rol="admin")


# Funciones para solicitudes de ingreso
def create_solicitud(cedula_solicitante: str, observaciones: Optional[str] = None) -> int:
    """Crea una nueva solicitud de ingreso"""
    conn = get_db_connection()
    cursor = conn.cursor()
    fecha_actual = datetime.now().isoformat()
    cursor.execute(
        "INSERT INTO solicitudes (cedula_solicitante, fecha_solicitud, estado, observaciones) VALUES (?, ?, ?, ?)",
        (cedula_solicitante, fecha_actual, "pendiente", observaciones)
    )
    solicitud_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return solicitud_id


def get_solicitudes_pendientes() -> list:
    """Obtiene todas las solicitudes pendientes"""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT s.id, s.cedula_solicitante, u.full_name, s.fecha_solicitud, s.observaciones, s.estado, s.codigo_acceso, s.codigo_usado, s.fecha_generacion_codigo
        FROM solicitudes s
        JOIN users u ON s.cedula_solicitante = u.cedula
        WHERE s.estado = 'pendiente'
        ORDER BY s.fecha_solicitud DESC
    """)
    rows = cursor.fetchall()
    conn.close()
    
    result = []
    for row in rows:
        solicitud_dict = {
            "id": row[0],
            "cedula": row[1],
            "nombre": row[2],
            "fecha_solicitud": row[3],
            "observaciones": row[4],
            "estado": row[5]
        }
        if len(row) > 6:
            solicitud_dict["codigo_acceso"] = row[6]
        if len(row) > 7:
            solicitud_dict["codigo_usado"] = bool(row[7])
        if len(row) > 8:
            fecha_gen = row[8]
            solicitud_dict["fecha_generacion_codigo"] = fecha_gen
            if fecha_gen and solicitud_dict.get("codigo_acceso"):
                solicitud_dict["codigo_expirado"] = codigo_expirado(fecha_gen)
            else:
                solicitud_dict["codigo_expirado"] = False
        else:
            solicitud_dict["fecha_generacion_codigo"] = None
            solicitud_dict["codigo_expirado"] = False
        result.append(solicitud_dict)
    
    return result


def get_all_solicitudes(filtro_nombre: Optional[str] = None, filtro_cedula: Optional[str] = None, filtro_estado: Optional[str] = None) -> list:
    """Obtiene todas las solicitudes con filtros opcionales"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Construir la consulta con filtros
    query = """
        SELECT s.id, s.cedula_solicitante, u.full_name, s.fecha_solicitud, s.observaciones, 
               s.estado, s.cedula_validador, s.fecha_validacion, s.codigo_acceso, s.codigo_usado, s.fecha_generacion_codigo
        FROM solicitudes s
        JOIN users u ON s.cedula_solicitante = u.cedula
        WHERE 1=1
    """
    params = []
    
    if filtro_nombre:
        query += " AND u.full_name LIKE ?"
        params.append(f"%{filtro_nombre}%")
    
    if filtro_cedula:
        query += " AND s.cedula_solicitante LIKE ?"
        params.append(f"%{filtro_cedula}%")
    
    if filtro_estado:
        query += " AND s.estado = ?"
        params.append(filtro_estado)
    
    query += " ORDER BY s.fecha_solicitud DESC"
    
    cursor.execute(query, params)
    rows = cursor.fetchall()
    conn.close()
    
    result = []
    for row in rows:
        solicitud_dict = {
            "id": row[0],
            "cedula": row[1],
            "nombre": row[2],
            "fecha_solicitud": row[3],
            "observaciones": row[4],
            "estado": row[5],
            "cedula_validador": row[6],
            "fecha_validacion": row[7]
        }
        # Agregar código de acceso y estado de uso si existen
        if len(row) > 8:
            solicitud_dict["codigo_acceso"] = row[8]
        if len(row) > 9:
            solicitud_dict["codigo_usado"] = bool(row[9])
        result.append(solicitud_dict)
    
    return result


def codigo_expirado(fecha_generacion: Optional[str]) -> bool:
    """Verifica si un código ha expirado (30 horas desde su generación)"""
    if not fecha_generacion:
        return False
    
    try:
        fecha_gen = datetime.fromisoformat(fecha_generacion)
        ahora = datetime.now()
        diferencia = ahora - fecha_gen
        horas_transcurridas = diferencia.total_seconds() / 3600
        return horas_transcurridas >= 30
    except:
        return False


def get_solicitudes_by_user(cedula: str) -> list:
    """Obtiene las solicitudes de un usuario específico"""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id, fecha_solicitud, estado, observaciones, cedula_validador, fecha_validacion, codigo_acceso, codigo_usado, fecha_generacion_codigo
        FROM solicitudes
        WHERE cedula_solicitante = ?
        ORDER BY fecha_solicitud DESC
    """, (cedula,))
    rows = cursor.fetchall()
    conn.close()
    
    result = []
    for row in rows:
        solicitud_dict = {
            "id": row[0],
            "fecha_solicitud": row[1],
            "estado": row[2],
            "observaciones": row[3],
            "cedula_validador": row[4],
            "fecha_validacion": row[5]
        }
        # Agregar código de acceso y estado de uso si existen
        if len(row) > 6 and row[6] is not None:
            solicitud_dict["codigo_acceso"] = row[6]
        else:
            solicitud_dict["codigo_acceso"] = None
        if len(row) > 7:
            solicitud_dict["codigo_usado"] = bool(row[7]) if row[7] is not None else False
        else:
            solicitud_dict["codigo_usado"] = False
        if len(row) > 8:
            fecha_gen = row[8]
            solicitud_dict["fecha_generacion_codigo"] = fecha_gen
            # Verificar si el código ha expirado
            if fecha_gen and solicitud_dict["codigo_acceso"]:
                solicitud_dict["codigo_expirado"] = codigo_expirado(fecha_gen)
            else:
                solicitud_dict["codigo_expirado"] = False
        else:
            solicitud_dict["fecha_generacion_codigo"] = None
            solicitud_dict["codigo_expirado"] = False
        result.append(solicitud_dict)
    
    return result


def generar_codigo_acceso() -> str:
    """Genera un código único de acceso"""
    # Generar un código alfanumérico de 8 caracteres
    return secrets.token_urlsafe(6).upper().replace('-', '').replace('_', '')[:8]


def validar_solicitud(solicitud_id: int, cedula_validador: str, estado: str, observaciones: Optional[str] = None) -> Optional[str]:
    """Valida una solicitud (aprobada o rechazada). Retorna el código de acceso si se aprueba."""
    if estado not in ["aprobada", "rechazada"]:
        return None
    
    conn = get_db_connection()
    cursor = conn.cursor()
    fecha_validacion = datetime.now().isoformat()
    
    codigo_acceso = None
    if estado == "aprobada":
        # Generar código único
        codigo_acceso = generar_codigo_acceso()
        # Verificar que el código no exista (muy poco probable pero por seguridad)
        while True:
            cursor.execute("SELECT id FROM solicitudes WHERE codigo_acceso = ?", (codigo_acceso,))
            if not cursor.fetchone():
                break
            codigo_acceso = generar_codigo_acceso()
        
        fecha_generacion_codigo = datetime.now().isoformat()
        cursor.execute("""
            UPDATE solicitudes 
            SET estado = ?, cedula_validador = ?, fecha_validacion = ?, observaciones = ?, codigo_acceso = ?, fecha_generacion_codigo = ?
            WHERE id = ? AND estado = 'pendiente'
        """, (estado, cedula_validador, fecha_validacion, observaciones, codigo_acceso, fecha_generacion_codigo, solicitud_id))
        # Debug: verificar que se actualizó correctamente
        cursor.execute("SELECT codigo_acceso FROM solicitudes WHERE id = ?", (solicitud_id,))
        codigo_verificado = cursor.fetchone()
        print(f"=== CÓDIGO GENERADO PARA SOLICITUD {solicitud_id} ===")
        print(f"Código guardado en BD: {codigo_verificado[0] if codigo_verificado else 'None'}")
        print(f"Fecha de generación: {fecha_generacion_codigo}")
    else:
        cursor.execute("""
            UPDATE solicitudes 
            SET estado = ?, cedula_validador = ?, fecha_validacion = ?, observaciones = ?
            WHERE id = ? AND estado = 'pendiente'
        """, (estado, cedula_validador, fecha_validacion, observaciones, solicitud_id))
    
    rows_affected = cursor.rowcount
    conn.commit()
    conn.close()
    
    if rows_affected > 0:
        return codigo_acceso
    return None


def validar_codigo_acceso(codigo: str) -> Optional[dict]:
    """Valida y usa un código de acceso. Retorna información de la solicitud si es válido."""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    cursor.execute("""
        SELECT s.id, s.cedula_solicitante, u.full_name, s.estado, s.codigo_usado, s.fecha_generacion_codigo
        FROM solicitudes s
        JOIN users u ON s.cedula_solicitante = u.cedula
        WHERE s.codigo_acceso = ? AND s.estado = 'aprobada'
    """, (codigo,))
    
    row = cursor.fetchone()
    
    if not row:
        conn.close()
        return None
    
    solicitud_id, cedula, nombre, estado_solicitud, codigo_usado, fecha_generacion = row
    
    # Verificar si el código ya fue usado
    if codigo_usado == 1:
        conn.close()
        return {"error": "El código ya fue utilizado"}
    
    # Verificar si el código ha expirado
    if fecha_generacion and codigo_expirado(fecha_generacion):
        conn.close()
        return {"error": "El código ha expirado"}
    
    # Marcar el código como usado
    cursor.execute("UPDATE solicitudes SET codigo_usado = 1 WHERE id = ?", (solicitud_id,))
    conn.commit()
    conn.close()
    
    return {
        "solicitud_id": solicitud_id,
        "cedula": cedula,
        "nombre": nombre,
        "estado": estado_solicitud
    }


# Modelos Pydantic
class UserRegister(BaseModel):
    cedula: str
    password: str
    full_name: str


class UserLogin(BaseModel):
    cedula: str
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str


class UserResponse(BaseModel):
    cedula: str
    full_name: str
    status: Optional[str] = None
    rol: Optional[str] = None


class ApproveUser(BaseModel):
    cedula: str


class SolicitudIngreso(BaseModel):
    observaciones: Optional[str] = None


class ValidarSolicitud(BaseModel):
    solicitud_id: int
    estado: str  # "aprobada" o "rechazada"
    observaciones: Optional[str] = None


class ValidarCodigo(BaseModel):
    codigo: str


class UpdateUserRole(BaseModel):
    cedula: str
    rol: str  # "admin", "validador", "usuario"


class DeleteUser(BaseModel):
    cedula: str


class FiltroSolicitudes(BaseModel):
    nombre: Optional[str] = None
    cedula: Optional[str] = None
    estado: Optional[str] = None  # "pendiente", "aprobada", "rechazada"


# Funciones auxiliares
def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifica si la contraseña es correcta"""
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    """Genera el hash de la contraseña"""
    return pwd_context.hash(password)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    """Crea un token JWT"""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    """Obtiene el usuario actual desde el token JWT"""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="No se pudieron validar las credenciales",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        token = credentials.credentials
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        cedula: str = payload.get("sub")
        if cedula is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    
    user = get_user_by_cedula(cedula)
    if user is None:
        raise credentials_exception
    return user


def get_current_admin(current_user: dict = Depends(get_current_user)):
    """Verifica que el usuario actual sea administrador"""
    user_rol = current_user.get("rol", "usuario")
    if not current_user.get("is_admin", False) and user_rol != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permisos de administrador"
        )
    return current_user


def get_current_validador(current_user: dict = Depends(get_current_user)):
    """Verifica que el usuario actual sea validador o admin"""
    user_rol = current_user.get("rol", "usuario")
    if user_rol != "validador" and user_rol != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permisos de validador"
        )
    return current_user


# Evento de startup
@app.on_event("startup")
async def startup_event():
    """Inicializa la base de datos y el usuario admin al arrancar"""
    init_database()
    init_admin_user()


# Endpoints
@app.get("/")
def read_root():
    """Endpoint raíz"""
    return {"message": "API de Login funcionando correctamente"}


@app.options("/register")
@app.options("/login")
async def options_handler():
    """Maneja las peticiones OPTIONS para CORS"""
    return Response(status_code=200)


@app.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(user: UserRegister):
    """Registra un nuevo usuario (queda pendiente hasta aprobación del admin)"""
    if not register_user(user.cedula, user.password, user.full_name, is_admin=False):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La cédula ya está registrada"
        )
    
    return UserResponse(cedula=user.cedula, full_name=user.full_name, status="pendiente")


@app.post("/login", response_model=Token)
def login(user_credentials: UserLogin):
    """Autentica un usuario y devuelve un token JWT (solo usuarios aprobados)"""
    user = get_user_by_cedula(user_credentials.cedula)
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Cédula o contraseña incorrectos",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    if not verify_password(user_credentials.password, user["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Cédula o contraseña incorrectos",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    # Verificar que el usuario esté aprobado
    user_status = user.get("status", "aprobado")
    if user_status != "aprobado":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tu cuenta está pendiente de aprobación por un administrador"
        )
    
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user["cedula"]}, expires_delta=access_token_expires
    )
    
    return {"access_token": access_token, "token_type": "bearer"}


@app.get("/me")
def read_users_me(current_user: dict = Depends(get_current_user)):
    """Obtiene la información del usuario autenticado"""
    return {
        "cedula": current_user["cedula"],
        "full_name": current_user["full_name"],
        "status": current_user.get("status", "aprobado"),
        "is_admin": current_user.get("is_admin", False),
        "rol": current_user.get("rol", "usuario")
    }


@app.options("/users/role")
def options_users_role():
    """Maneja las peticiones OPTIONS para /users/role"""
    return Response(
        status_code=200,
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "PUT, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        }
    )


@app.put("/users/role", response_model=UserResponse)
def update_user_role_endpoint(role_data: UpdateUserRole, admin: dict = Depends(get_current_admin)):
    """Actualiza el rol de un usuario (solo admin)"""
    print(f"Actualizando rol: cedula={role_data.cedula}, rol={role_data.rol}")
    
    if role_data.rol not in ["admin", "validador", "usuario"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El rol debe ser 'admin', 'validador' o 'usuario'"
        )
    
    # No permitir cambiar el rol del admin principal
    if role_data.cedula == "1234567890" and role_data.rol != "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No se puede cambiar el rol del administrador principal"
        )
    
    result = update_user_role(role_data.cedula, role_data.rol)
    print(f"Resultado de update_user_role: {result}")
    
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado o error al actualizar"
        )
    
    user = get_user_by_cedula(role_data.cedula)
    print(f"Usuario obtenido: {user}")
    
    return UserResponse(
        cedula=user["cedula"], 
        full_name=user["full_name"], 
        status=user.get("status", "aprobado"),
        rol=user.get("rol", "usuario")
    )


@app.get("/users")
def list_users(current_user: dict = Depends(get_current_user)):
    """Lista todos los usuarios (requiere autenticación)"""
    users = get_all_users()
    return {"users": users}


@app.get("/users/pending")
def list_pending_users(admin: dict = Depends(get_current_admin)):
    """Lista todos los usuarios pendientes de aprobación (solo admin)"""
    pending_users = get_pending_users()
    return {"users": pending_users}


@app.post("/users/approve", response_model=UserResponse)
def approve_user_endpoint(approve_data: ApproveUser, admin: dict = Depends(get_current_admin)):
    """Aprueba un usuario pendiente (solo admin)"""
    if not approve_user(approve_data.cedula):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado o ya está aprobado"
        )
    
    user = get_user_by_cedula(approve_data.cedula)
    return UserResponse(cedula=user["cedula"], full_name=user["full_name"], status=user["status"])


@app.delete("/users", response_model=UserResponse)
def delete_user_endpoint(delete_data: DeleteUser, admin: dict = Depends(get_current_admin)):
    """Elimina lógicamente un usuario (solo admin)"""
    # No permitir eliminar el admin principal
    if delete_data.cedula == "1234567890":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No se puede eliminar el administrador principal"
        )
    
    user = get_user_by_cedula(delete_data.cedula)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado"
        )
    
    if not delete_user_logical(delete_data.cedula):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Error al eliminar el usuario"
        )
    
    return UserResponse(
        cedula=user["cedula"], 
        full_name=user["full_name"], 
        status=user.get("status", "aprobado")
    )


# Endpoints para solicitudes de ingreso
@app.post("/solicitudes")
def crear_solicitud(solicitud: SolicitudIngreso, current_user: dict = Depends(get_current_user)):
    """Crea una nueva solicitud de ingreso a la escuela naval (usuarios regulares)"""
    user_rol = current_user.get("rol", "usuario")
    if user_rol != "usuario":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo los usuarios regulares pueden crear solicitudes"
        )
    
    solicitud_id = create_solicitud(current_user["cedula"], solicitud.observaciones)
    return {"id": solicitud_id, "message": "Solicitud creada exitosamente"}


@app.get("/solicitudes/mis-solicitudes")
def mis_solicitudes(current_user: dict = Depends(get_current_user)):
    """Obtiene las solicitudes del usuario actual"""
    solicitudes = get_solicitudes_by_user(current_user["cedula"])
    # Debug: imprimir las solicitudes para verificar
    print(f"=== SOLICITUDES DEL USUARIO {current_user['cedula']} ===")
    for s in solicitudes:
        print(f"Solicitud {s.get('id')}: estado={s.get('estado')}, codigo_acceso={s.get('codigo_acceso')}, codigo_usado={s.get('codigo_usado')}")
    return {"solicitudes": solicitudes}


@app.options("/solicitudes/todas")
def options_solicitudes_todas():
    """Maneja las peticiones OPTIONS para /solicitudes/todas"""
    return Response(
        status_code=200,
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        }
    )


@app.get("/solicitudes/todas")
def listar_todas_solicitudes(
    nombre: Optional[str] = None,
    cedula: Optional[str] = None,
    estado: Optional[str] = None,
    validador: dict = Depends(get_current_validador)
):
    """Lista todas las solicitudes con filtros opcionales (solo validador o admin)"""
    solicitudes = get_all_solicitudes(
        filtro_nombre=nombre,
        filtro_cedula=cedula,
        filtro_estado=estado
    )
    return {"solicitudes": solicitudes}


@app.get("/solicitudes/pendientes")
def listar_solicitudes_pendientes(validador: dict = Depends(get_current_validador)):
    """Lista todas las solicitudes pendientes (solo validador o admin)"""
    solicitudes = get_solicitudes_pendientes()
    return {"solicitudes": solicitudes}


@app.post("/solicitudes/validar")
def validar_solicitud_endpoint(validacion: ValidarSolicitud, validador: dict = Depends(get_current_validador)):
    """Valida una solicitud (aprobada o rechazada) - solo validador o admin"""
    if validacion.estado not in ["aprobada", "rechazada"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El estado debe ser 'aprobada' o 'rechazada'"
        )
    
    codigo_acceso = validar_solicitud(validacion.solicitud_id, validador["cedula"], validacion.estado, validacion.observaciones)
    
    if codigo_acceso is None and validacion.estado == "aprobada":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Solicitud no encontrada o ya fue validada"
        )
    
    if validacion.estado == "aprobada":
        return {
            "message": f"Solicitud {validacion.estado} exitosamente",
            "codigo_acceso": codigo_acceso
        }
    else:
        return {"message": f"Solicitud {validacion.estado} exitosamente"}


@app.post("/solicitudes/validar-codigo")
def validar_codigo_endpoint(validacion_codigo: ValidarCodigo, current_user: dict = Depends(get_current_user)):
    """Valida un código de acceso de una solicitud aprobada"""
    resultado = validar_codigo_acceso(validacion_codigo.codigo)
    
    if resultado is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Código de acceso no válido"
        )
    
    if "error" in resultado:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=resultado["error"]
        )
    
    return {
        "message": "Código validado exitosamente",
        "solicitud": resultado
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)

