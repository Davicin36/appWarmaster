import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../servicios/AuthContext';

import torneosMorheimApi from '@/servicios/apiMorheim';

import logoMorheim from '../assets/logoMorheim.webp'

import '../estilos/principal.css';

function PrincipalMorheim({ onOpenLogin }) {
    const navigate = useNavigate();
    const { isAuthenticated, user} = useAuth();

    const userId = user?.id || null;
    const [torneosMorheim, setTorneosMorheim] = useState([])

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
 
    
    const obtenerTorneosMorheim = async () => {
        try {
            setLoading(true);
            setError('');

           const token = localStorage.getItem('token');
            const headers = {
                'Content-Type': 'application/json'
            };
            
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            const data = await torneosMorheimApi.obtenerTorneos()
            
            if (data.data && data.data.torneosMorheim) {
                setTorneosMorheim(data.data.torneosMorheim);
            } else {
                console.warn('⚠️ Estructura de respuesta inesperada:', data);
                setTorneosMorheim([]);
            }

        } catch (err) {
            console.error('❌ Error al obtener torneos:', err);
            setError(err.message || 'Error al cargar torneos');
        } finally {
            setLoading(false);
        }
    };


    useEffect(() => {
        obtenerTorneosMorheim();
    }, []);

    const formatearFecha = (fecha) => {
        if (!fecha) return 'N/A';
        const date = new Date(fecha);
        return date.toLocaleDateString('es-ES', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
    };

    const apuntarseATorneo = (torneoId) => {
        if (!isAuthenticated) {
            alert('Debes iniciar sesión para apuntarte a un torneo');
            onOpenLogin()
            return;
        }
        navigate(`/inscripcion/${torneoId}`);
    };

    return (
        <div>     
            {error && (
                <div className="error-message">
                    ⚠️ {error}
                    <button 
                        onClick={obtenerTorneosMorheim} 
                        className="btn-secondary"
                    >
                        🔄 Reintentar
                    </button>
                </div>
            )}

            <section>
                <img src={logoMorheim} alt="logo de MORHEIM"  />
                <p>Consulta los torneos de MORDHEIM en la Península.</p>
                
                {loading ? (
                    <p className="loading-message">⏳ Cargando torneos...</p>
                ) : torneosMorheim.length === 0 ? (
                    <p className="no-data-message">
                        No hay torneos registrados todavía. ¡Sé el primero en crear uno!
                    </p>
                ) : (
                    <div className="tabla-container">
                        <table className="tabla-torneos">
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Nombre del torneo</th>
                                    <th>Tipo torneo</th>
                                    <th>Puntos de las Bandas</th>
                                    <th>Fecha Inicio</th>
                                    <th>Ubicación</th>
                                    <th>Organizador</th>
                                    <th>Participantes</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {torneosMorheim.map((torneo, index) => (
                                    <tr key={torneo.id}>
                                        <td data-label="#">{index + 1}</td>
                                        <td data-label="Torneo">
                                            <strong>{torneo.nombre_torneo}</strong>
                                        </td>
                                        <td data-label="Tipo">
                                            <strong>{torneo.tipo_torneo}</strong>
                                            <small className="torneo-info-extra">
                                                ({torneo.participantes_max} participantes)  
                                            </small>
                                        </td>
                                        <td data-label="Puntos de las Bandas">
                                            {torneo.puntos_ejercito}
                                        </td>
                                        <td data-label="Fecha Inicio">{formatearFecha(torneo.fecha_inicio)}</td>
                                        <td data-label="Ubicación">{torneo.ubicacion || 'Por determinar'}</td>
                                        <td>
                                            {torneo.creador_nombre && torneo.creador_apellidos 
                                                ? `${torneo.creador_nombre} ${torneo.creador_apellidos}`
                                                : 'N/A'
                                            }
                                            {torneo.creador_club && (
                                                <small className="club-info">
                                                    📍 {torneo.creador_club}
                                                </small>
                                            )}
                                        </td>
                                        <td data-label="Participantes">
                                            <span className="participantes-badge">
                                                {torneo.total_participantes || 0}/{torneo.participantes_max}
                                            </span>
                                        </td>
                                        <td data-label="Estado">{torneo.estado}</td>
                                        <td className="acciones-cell">
                                            {(Number(torneo.created_by) === Number(userId) || Number(torneo.es_coorganizador) === 1) && (
                                                <button
                                                    className="btn-administrar"
                                                    onClick={() => navigate(`/administrarTorneo/${torneo.id}`)}
                                                >
                                                    🔧 Administrar
                                                </button>
                                            )}
                                            
                                            {torneo.estado === 'pendiente' && (
                                                <button 
                                                    className={torneo.usuario_inscrito ? "btn-inscrito" : "btn-apuntarse"}
                                                    onClick={() => {
                                                        if (torneo.usuario_inscrito) {
                                                            navigate(`/torneosMorheim/${torneo.id}/editar-inscripcion`);
                                                        } else {
                                                            apuntarseATorneo(torneo.id);
                                                        }
                                                    }}
                                                >
                                                    {torneo.usuario_inscrito ? '✏️ Administrar Inscripción' : '✅ Inscribirse'}
                                                </button>
                                            )}

                                            <button 
                                                className="btn-ver-detalles"
                                                onClick={() => navigate(`/torneosMorheim/${torneo.id}/detalles`)}
                                            >   
                                                👁️ Ver Detalles
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}

export default PrincipalMorheim;