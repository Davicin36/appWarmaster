import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';

import torneosMorheimApi from '@/servicios/apiMorheim';

import '@/estilos/vistasTorneos/vistaClasificacion.css';

function VistaClasificacionMorheim({ torneoId: propTorneoId }) {
    const { torneoId: paramTorneoId } = useParams();
    const torneoId = propTorneoId || paramTorneoId;

    const [clasificacionIndividual, setClasificacionIndividual] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        if (torneoId) {
            cargarDatos();
        }
    }, [torneoId]);

    const cargarDatos = async () => {
        try {
            setLoading(true);
            setError('');
            
            // Cargar clasificación individual
            await cargarClasificacionIndividual();
            
        } catch (err) {
            console.error('Error al cargar datos:', err);
            setError('No se pudieron cargar los datos');
        } finally {
            setLoading(false);
        }
    };

    const cargarClasificacionIndividual = async () => {
        try {
            const response = await torneosMorheimApi.obtenerClasificacionIndividual(torneoId);
            
            let dataClasificacion = [];
            if (Array.isArray(response)) {
                dataClasificacion = response;
            } else if (response.data && Array.isArray(response.data)) {
                dataClasificacion = response.data;
            }
            
            // Mismo criterio que el backend:
            //  1º Más puntos de victoria (ya incluyen los puntos de partida)
            //  2º A igualdad de PV, MÁS valor de banda más arriba
            //  3º A igualdad de valor de banda, MENOS minis más arriba (0 = sin dato → detrás)
            const n = (v) => Number(v) || 0;
            const minisParaOrden = (j) => (n(j.cantidad_minis) > 0 ? n(j.cantidad_minis) : Infinity);

            const clasificacionOrdenada = [...dataClasificacion].sort((a, b) =>
                (n(b.puntos_victoria_totales) - n(a.puntos_victoria_totales)) ||
                (n(b.valor_banda) - n(a.valor_banda)) ||
                (minisParaOrden(a) - minisParaOrden(b) || 0)
            );
            
            setClasificacionIndividual(clasificacionOrdenada);
            
        } catch (err) {
            console.error('Error al cargar clasificación individual:', err);
            setClasificacionIndividual([]);
        }
    };

   const renderClasificacionIndividual = () => {
    if (clasificacionIndividual.length === 0) {
        return (
            <div className="empty-message">
                <p>📊 No hay clasificación individual disponible todavía</p>
            </div>
        );
    }

    return (
        <table className="tabla-clasificacion">
            <thead>
                <tr>
                    <th>Pos</th>
                    <th>Jugador</th>
                    <th>Club</th>
                    <th>Banda</th>
                    <th>Nombre Banda</th>
                    <th>PJ</th>
                    <th>PG</th>
                     <th>PP</th>
                     <th>Valor Banda</th>
                     <th>Nº Minis</th>
                    <th>Pts Victoria</th>
                </tr>
            </thead>
            <tbody>
                {clasificacionIndividual.map((jugador, index) => (
                    <tr key={`jugador-${jugador.jugador_id || index}-${jugador.torneo_id || torneoId}`} className={index < 3 ? `top-${index + 1}` : ''}>
                        <td className="posicion">
                            {index === 0 && '🥇'}
                            {index === 1 && '🥈'}
                            {index === 2 && '🥉'}
                            {index > 2 && index + 1}
                        </td>
                        <td className="nombre-jugador">
                            {jugador.jugador_nombre || jugador.nombre}
                            {jugador.jugador_apellidos && ` ${jugador.jugador_apellidos}`}
                        </td>
                        <td>{jugador.club || '-'}</td>
                        <td>{jugador.banda || '-'}</td>
                        <td>{jugador.nombre_ejercito || '-'}</td>
                        <td>{jugador.partidas_jugadas || 0}</td>
                         <td>{jugador.partidas_ganadas || 0}</td>
                        <td>{jugador.partidas_perdidas || 0}</td>
                        <td>{jugador.valor_banda || 0}</td>
                        <td>{jugador.cantidad_minis || 0}</td>
                        <td  className="puntos-destacado">{jugador.puntos_victoria_totales || 0}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
};

    if (loading) {
        return (
            <div className="vista-clasificacion">
                <div className="loading-message">
                    ⏳ Cargando clasificación...
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="vista-clasificacion">
                <div className="error-message">
                    ⚠️ {error}
                    <button onClick={cargarDatos} className="btn-secondary">
                        🔄 Reintentar
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="vista-clasificacion">
            <div className="clasificacion-header">
                <h2>🏆 Clasificación del Torneo</h2>
                <button 
                    onClick={cargarDatos}
                    className="btn-actualizar-clasificacion"
                    disabled={loading}
                >
                   {loading ? '⏳ Cargando...' : '🔄 Actualizar'}
                </button>
            </div>
            <div className="clasificacion-contenido">
                {renderClasificacionIndividual()}
            </div>
        </div>
    );
}

export default VistaClasificacionMorheim;