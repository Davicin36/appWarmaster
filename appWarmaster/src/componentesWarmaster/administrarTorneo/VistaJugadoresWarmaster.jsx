import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';

import torneosWarmasterApi from '@/servicios/apiWarmaster';
import AnadirParticipantesTorneos from '@/componente/vistasAdministrarTorneos/AnadirParticipantesTorneos';

import '@/estilos/vistasTorneos/vistaJugadores.css';

// El backend devuelve el texto en "mensaje" (antes en "message")
const textoRespuesta = (r) => r?.mensaje || r?.message || '';

const normalizarPago = (j) => ({
    ...j,
    pagado: j.pagado === 1 || j.pagado === '1' || j.pagado === true || j.pagado === 'pagado' ? 'pagado' : 'pendiente'
});

function VistaJugadoresWarmaster({ torneoId: propTorneoId, torneo, jugadores: propJugadores, onUpdate }) {
    const { torneoId: paramTorneoId } = useParams();
    const torneoId = propTorneoId || paramTorneoId;

    const [jugadores, setJugadores] = useState((propJugadores || []).map(normalizarPago));
    const [loading, setLoading] = useState(false);
    const [loadingPagosMasivo, setLoadingPagosMasivo] = useState(false);
    const [loadingPago, setLoadingPago] = useState({});
    const [loadingReenvioTodos, setLoadingReenvioTodos] = useState(false);
    const [loadingReenvio, setLoadingReenvio] = useState({});
    const [loadingLista, setLoadingLista] = useState({});
    const [mostrarModalAnadir, setMostrarModalAnadir] = useState(false);

    const esPendiente = torneo?.estado === 'pendiente';

    useEffect(() => {
        if (!propJugadores) {
            cargarDatos();
        }
    }, [torneoId]);

    useEffect(() => {
        if (propJugadores) {
            setJugadores(propJugadores.map(normalizarPago));
        }
    }, [propJugadores]);

    const cargarDatos = async () => {
        try {
            setLoading(true);
            const response = await torneosWarmasterApi.obtenerJugadoresTorneo(torneoId);
            const lista = Array.isArray(response) ? response : (response?.data || []);
            setJugadores(lista.map(normalizarPago));
        } catch (error) {
            console.error('Error al cargar datos:', error);
        } finally {
            setLoading(false);
        }
    };

    // jugadorId = usuarios.id (jugador_id)
    const verListaPDF = async (jugadorId, nombreJugador) => {
        try {
            setLoadingLista(prev => ({ ...prev, [jugadorId]: true }));
            await torneosWarmasterApi.verListaPDFJugador(torneoId, jugadorId);
        } catch (error) {
            console.error('Error al visualizar lista:', error);
            alert(`❌ Error al abrir la lista de ${nombreJugador}:\n${error.message}`);
        } finally {
            setLoadingLista(prev => ({ ...prev, [jugadorId]: false }));
        }
    };

    // inscripcionId = jugador_torneo_warmaster.id
    const cambiarEstadoPagoJugador = async (inscripcionId, estadoActual) => {
        const nuevoEstado = estadoActual === 'pagado' ? 'pendiente' : 'pagado';

        if (!window.confirm(`¿Cambiar estado de pago a "${nuevoEstado.toUpperCase()}"?`)) return;

        try {
            setLoadingPago(prev => ({ ...prev, [inscripcionId]: true }));

            await torneosWarmasterApi.actualizarPagoJugador(torneoId, inscripcionId, nuevoEstado);

            setJugadores(prev => prev.map(j =>
                j.id === inscripcionId ? { ...j, pagado: nuevoEstado } : j
            ));

            alert(`✅ Estado actualizado a: ${nuevoEstado.toUpperCase()}`);
            if (onUpdate) onUpdate();

        } catch (error) {
            console.error('Error:', error);
            alert(`❌ Error: ${error.message}`);
        } finally {
            setLoadingPago(prev => ({ ...prev, [inscripcionId]: false }));
        }
    };

    // jugadorId = usuarios.id (es lo que espera el backend)
    const eliminarJugador = async (jugadorId, nombre) => {
        if (!window.confirm(`¿Eliminar a ${nombre} del torneo?`)) return;

        try {
            await torneosWarmasterApi.eliminarJugadorTorneo(torneoId, jugadorId);
            alert('✅ Jugador eliminado');
            await cargarDatos();
            if (onUpdate) onUpdate();
        } catch (error) {
            console.error('Error:', error);
            alert(`❌ Error: ${error.message}`);
        }
    };

    const reenviarInvitacionTodosJugadores = async () => {
        if (jugadores.length === 0) {
            alert('❌ No hay jugadores para reenviar invitaciones');
            return;
        }

        const confirmar = window.confirm(
            `⚠️ REENVÍO MASIVO DE INVITACIONES ⚠️\n\n` +
            `Se reenviarán las invitaciones a TODOS los jugadores del torneo (${jugadores.length} jugadores).\n\n` +
            `Usuarios registrados recibirán notificación.\n` +
            `Usuarios pendientes de registro recibirán invitación.\n\n` +
            `¿Estás seguro de continuar?`
        );
        if (!confirmar) return;

        try {
            setLoadingReenvioTodos(true);

            const response = await torneosWarmasterApi.reenviarInscripcionTodosJugadores(torneoId);

            if (!response?.success) {
                alert(`❌ No se pudieron reenviar las invitaciones:\n${textoRespuesta(response)}`);
                return;
            }

            const totales = response.data?.totales || {};
            const resultadosPorJugador = response.data?.resultadosPorJugador || [];

            let mensaje = `✅ ${textoRespuesta(response)}\n\n`;
            mensaje += `📊 RESUMEN GENERAL\n`;
            mensaje += `• Emails enviados: ${totales.enviados ?? 0}\n`;
            mensaje += `• Fallidos: ${totales.fallidos ?? 0}\n`;
            mensaje += `• Pendientes de registro: ${totales.pendientesRegistro ?? 0}\n`;
            mensaje += `• Registrados: ${totales.registrados ?? 0}\n`;

            const fallidos = resultadosPorJugador.filter(j => !j.enviado);
            if (fallidos.length > 0) {
                mensaje += `\n⚠️ NO ENVIADOS\n`;
                fallidos.forEach(j => {
                    mensaje += `• ${j.nombre || j.jugador || '-'}: ${j.error || 'Error desconocido'}\n`;
                });
            }

            alert(mensaje);
        } catch (error) {
            console.error('Error al reenviar invitaciones a todos los jugadores:', error);
            alert(`❌ Error al reenviar invitaciones:\n${error.message}`);
        } finally {
            setLoadingReenvioTodos(false);
        }
    };

    // jugador.id = jugador_torneo_warmaster.id (es lo que espera el backend)
    const reenviarInvitacionIndividual = async (jugador) => {
        if (!jugador?.id) {
            alert('❌ Error: datos del jugador no disponibles');
            return;
        }

        const nombre = `${jugador.jugador_nombre || ''} ${jugador.jugador_apellidos || ''}`.trim();
        if (!window.confirm(`¿Reenviar la invitación a "${nombre}"?`)) return;

        try {
            setLoadingReenvio(prev => ({ ...prev, [jugador.id]: true }));

            const response = await torneosWarmasterApi.reenviarInscripcionJugador(torneoId, jugador.id);

            if (response?.success) {
                alert(`✅ Invitación reenviada correctamente a ${nombre}`);
            } else {
                alert(`❌ No se pudo reenviar la invitación:\n${textoRespuesta(response)}`);
            }
        } catch (error) {
            console.error('Error al reenviar invitación individual:', error);
            alert(`❌ Error al reenviar invitación:\n${error.message}`);
        } finally {
            setLoadingReenvio(prev => ({ ...prev, [jugador.id]: false }));
        }
    };

    const confirmarTodosLosPagos = async () => {
        const jugadoresPendientes = jugadores.filter(j => j.pagado !== 'pagado');

        if (jugadoresPendientes.length === 0) {
            alert('✅ Todos los jugadores ya tienen el pago confirmado');
            return;
        }

        if (!window.confirm(`¿Marcar como PAGADO a los ${jugadoresPendientes.length} jugadores pendientes?`)) return;

        try {
            setLoadingPagosMasivo(true);

            // Se marcan solo los que han ido bien
            const resultados = await Promise.allSettled(
                jugadoresPendientes.map(j =>
                    torneosWarmasterApi.actualizarPagoJugador(torneoId, j.id, 'pagado')
                )
            );

            const okIds = jugadoresPendientes
                .filter((_, i) => resultados[i].status === 'fulfilled')
                .map(j => j.id);
            const fallidos = jugadoresPendientes.length - okIds.length;

            setJugadores(prev => prev.map(j => okIds.includes(j.id) ? { ...j, pagado: 'pagado' } : j));
            if (onUpdate) onUpdate();

            alert(fallidos === 0
                ? `✅ ${okIds.length} pagos confirmados`
                : `⚠️ ${okIds.length} pagos confirmados, ${fallidos} con error`);
        } catch (error) {
            console.error('Error:', error);
            alert(`❌ Error: ${error.message}`);
        } finally {
            setLoadingPagosMasivo(false);
        }
    };

    if (loading) {
        return (
            <div className="vista-jugadores">
                <div className="empty-message">⏳ Cargando...</div>
            </div>
        );
    }

    return (
        <div className="vista-jugadores">
            <div className="header-jugadores-con-boton">
                <h2>👥 Jugadores Inscritos ({jugadores.length})</h2>

                {esPendiente && (
                    <button className="btn-primary" onClick={() => setMostrarModalAnadir(true)}>
                        ➕ Invitar Jugador
                    </button>
                )}

                {esPendiente && (
                    <>
                        <button
                            className="btn-secondary-small"
                            onClick={reenviarInvitacionTodosJugadores}
                            disabled={loadingReenvioTodos}
                        >
                            {loadingReenvioTodos ? '⏳ Enviando...' : '📧 Reenviar Invitaciones'}
                        </button>
                        <button
                            className="btn-secondary-small"
                            onClick={confirmarTodosLosPagos}
                            disabled={loadingPagosMasivo}
                        >
                            {loadingPagosMasivo ? '⏳ Procesando...' : '💰 Confirmar Todos los Pagos'}
                        </button>
                    </>
                )}
            </div>

            {jugadores.length === 0 ? (
                <div className="empty-message">
                    <p>📭 No hay jugadores inscritos todavía</p>
                    {esPendiente && (
                        <button className="btn-primary" onClick={() => setMostrarModalAnadir(true)}>
                            ➕ Invitar Primer Jugador
                        </button>
                    )}
                </div>
            ) : (
                <div className="tabla-jugadores-container">
                    <table className="tabla-jugadores-detalle">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Jugador</th>
                                <th>Alias</th>
                                <th>Club</th>
                                <th>Nombre Ejército</th>
                                <th>Facción</th>
                                <th>Lista</th>
                                <th>Pago</th>
                                {esPendiente && <th>Acciones</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {jugadores.map((jugador, index) => {
                                const nombre = `${jugador.jugador_nombre || ''} ${jugador.jugador_apellidos || ''}`.trim();
                                const isPagado = jugador.pagado === 'pagado';
                                const isLoadingPago = loadingPago[jugador.id];
                                const isLoadingReenvio = loadingReenvio[jugador.id];
                                // El backend ya no manda el PDF, solo si lo tiene
                                const tieneLista = Number(jugador.tiene_lista ?? jugador.lista_ejercito) === 1 || jugador.tiene_lista === true;
                                const isLoadingListaPDF = loadingLista[jugador.jugador_id];

                                return (
                                    <tr key={jugador.id}>
                                        <td>{index + 1}</td>
                                        <td className="nombre-jugador-completo">{nombre}</td>
                                        <td>{jugador.nombre_alias || '-'}</td>
                                        <td>{jugador.club || '-'}</td>
                                        <td>{jugador.nombre_ejercito || '-'}</td>
                                        <td>{jugador.ejercito || '-'}</td>
                                        <td>
                                            {tieneLista ? (
                                                <div className="lista-actions">
                                                    <span
                                                        className="badge-tiene-lista"
                                                        title={jugador.lista_nombre || 'PDF cargado'}
                                                    >
                                                        ✅ PDF {jugador.lista_tamaño ? `(${(jugador.lista_tamaño / 1024).toFixed(0)} KB)` : ''}
                                                    </span>
                                                    <button
                                                        className="btn-ver-lista"
                                                        onClick={() => verListaPDF(jugador.jugador_id, nombre)}
                                                        disabled={isLoadingListaPDF}
                                                        title="Ver lista en el navegador"
                                                    >
                                                        {isLoadingListaPDF ? '⏳' : '👁️'}
                                                    </button>
                                                </div>
                                            ) : (
                                                <span className="badge-sin-lista">❌ Sin lista</span>
                                            )}
                                        </td>
                                        <td>
                                            <button
                                                onClick={() => cambiarEstadoPagoJugador(jugador.id, jugador.pagado)}
                                                className={`btn-pago ${isPagado ? 'pagado' : 'pendiente'}`}
                                                disabled={isLoadingPago}
                                                title={isPagado ? 'Marcar como pendiente' : 'Marcar como pagado'}
                                            >
                                                {isLoadingPago ? '⏳' : (isPagado ? '✅ Pagado' : '⏰ Pendiente')}
                                            </button>
                                        </td>
                                        {esPendiente && (
                                            <td>
                                                <button
                                                    className="btn-secondary-small"
                                                    onClick={() => reenviarInvitacionIndividual(jugador)}
                                                    disabled={isLoadingReenvio || loadingReenvioTodos}
                                                    title="Reenviar invitación al jugador"
                                                    style={{ marginRight: '5px' }}
                                                >
                                                    {isLoadingReenvio ? '⏳' : '📧'}
                                                </button>
                                                <button
                                                    onClick={() => eliminarJugador(jugador.jugador_id, nombre)}
                                                    className="btn-danger-small"
                                                    title="Eliminar del torneo"
                                                >
                                                    🗑️
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* MODAL AÑADIR JUGADOR */}
            {mostrarModalAnadir && (
                <div className="modal-overlay" onClick={() => setMostrarModalAnadir(false)}>
                    <div className="modal-content-anadir" onClick={(e) => e.stopPropagation()}>
                        <AnadirParticipantesTorneos
                            torneoId={torneoId}
                            sistema="WARMASTER"
                            onClose={() => setMostrarModalAnadir(false)}
                            onSuccess={async () => {
                                setMostrarModalAnadir(false);
                                await cargarDatos();
                                if (onUpdate) onUpdate();
                            }}
                        />
                    </div>
                </div>
            )}

        </div>
    );
}

export default VistaJugadoresWarmaster;