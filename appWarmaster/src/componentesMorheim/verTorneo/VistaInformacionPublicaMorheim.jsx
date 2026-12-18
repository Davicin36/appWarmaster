import React, { useState, useEffect } from 'react';

import torneosMorheimApi from '@/servicios/apiMorheim';

function VistaInformacionMorheim({ inscritos, tipoTorneo, estadoTorneo, torneoId }) {
    const [loadingPdf, setLoadingPdf] = useState(null);
    const [error, setError] = useState('');

    // ── Visibilidad de las listas (el botón para cambiarla está en la cabecera del torneo) ──
    const [listasVisibles, setListasVisibles] = useState(true);
    const [esOrganizador, setEsOrganizador] = useState(false);

    useEffect(() => {
        if (!torneoId) return;
        let activo = true;
        (async () => {
            try {
                const resp = await torneosMorheimApi.obtenerTorneo(torneoId);
                const torneo = resp?.data?.torneo || resp?.torneo || resp;
                if (!activo || !torneo) return;

                // listas_ocultas_saga: 1 = ocultas, 0 = visibles
                setListasVisibles(torneo.listas_visibles !== undefined
                    ? Number(torneo.listas_visibles) === 1
                    : Number(torneo.listas_ocultas_saga ?? 1) === 0);

                let usuarioId = null;
                const token = localStorage.getItem('token');
                if (token) {
                    try { usuarioId = JSON.parse(atob(token.split('.')[1])).userId; } catch { usuarioId = null; }
                }
                setEsOrganizador(
                    !!usuarioId && (Number(torneo.created_by) === Number(usuarioId) || Number(torneo.es_coorganizador) === 1)
                );
            } catch (err) {
                console.error('❌ Error al cargar el torneo:', err);
            }
        })();
        return () => { activo = false; };
    }, [torneoId]);

    const torneoEmpezado = estadoTorneo === 'en_curso' || estadoTorneo === 'finalizado';
    // Con el torneo empezado, siempre; antes, solo organizadores o si el organizador las ha mostrado
    const mostrarPDF = esOrganizador || torneoEmpezado || listasVisibles;

    const handleVerLista = async (jugador) => {
        if (!jugador.lista_nombre) {
            alert('⚠️ Este jugador no ha subido su lista de ejército');
            return;
        }

        try {
            setLoadingPdf(jugador.jugador_id);
            setError('');
            await torneosMorheimApi.verListaPDFJugador(torneoId, jugador.jugador_id);
        } catch (err) {
            console.error('❌ Error al ver lista:', err);
            setError(err.message || 'Error al abrir la lista de ejército');
            setTimeout(() => setError(''), 4000);
        } finally {
            setLoadingPdf(null);
        }
    };

    const handleDescargarLista = async (jugador) => {
        if (!jugador.lista_nombre) {
            alert('⚠️ Este jugador no ha subido su lista de ejército');
            return;
        }

        try {
            setLoadingPdf(jugador.jugador_id);
            setError('');
            await torneosMorheimApi.descargarListaEjercito(torneoId, jugador.jugador_id);
        } catch (err) {
            console.error('❌ Error al descargar lista:', err);
            setError(err.message || 'Error al descargar la lista de ejército');
            setTimeout(() => setError(''), 4000);
        } finally {
            setLoadingPdf(null);
        }
    };

    if (tipoTorneo === 'Individual') {
        return (
            <div className="vista-inscritos">
                {error && (
                    <div className="error-message">
                        ⚠️ {error}
                    </div>
                )}

                <h2>👤 Jugadores Inscritos ({inscritos.length})</h2>
                {inscritos.length === 0 ? (
                    <div className="empty-message">
                        <p>📭 Aún no hay jugadores inscritos en este torneo.</p>
                    </div>
                ) : (
                    <div className="grid-inscritos">
                        {inscritos.map((inscrito) => {
                            return (
                                <div key={inscrito.id} className="card-inscrito">
                                    <div className="jugador-info">
                                        <h3>
                                            👤 {inscrito.jugador_nombre || 'Sin nombre'} {inscrito.jugador_apellidos || ''}
                                        </h3>
                                        {inscrito.club && <p className="club">🏛️ {inscrito.club}</p>}
                                        {inscrito.ciudad && <p className="ubicacion">📍 {inscrito.ciudad}</p>}
                                    </div>

                                    <div className="banda-info">
                                        <p><strong>Nombre Banda:</strong> {inscrito.nombre_banda  || inscrito.nombre_ejercito || "Sin definir"}</p>
                                        <p><strong>Banda:</strong> {inscrito.banda || "Sin definir"}</p>
                                    </div>

                                    {/* BOTONES PARA VER/DESCARGAR PDF */}
                                    {mostrarPDF && (
                                        <div className="lista-documento">
                                            {inscrito.lista_nombre ? (
                                                <>
                                                    <p className="pdf-disponible">
                                                        📄 <strong>{inscrito.lista_nombre}</strong>
                                                    </p>
                                                    <div className="botones-pdf">
                                                        <button
                                                            onClick={() => handleVerLista(inscrito)}
                                                            disabled={loadingPdf === inscrito.jugador_id}
                                                            className="btn-ver-pdf"
                                                            title="Ver lista en nueva pestaña"
                                                        >
                                                            {loadingPdf === inscrito.jugador_id ? '⏳' : '👁️'} Ver Lista
                                                        </button>
                                                        <button
                                                            onClick={() => handleDescargarLista(inscrito)}
                                                            disabled={loadingPdf === inscrito.jugador_id}
                                                            className="btn-descargar-pdf"
                                                            title="Descargar lista PDF"
                                                        >
                                                            {loadingPdf === inscrito.jugador_id ? '⏳' : '📥'} Descargar
                                                        </button>
                                                    </div>
                                                </>
                                            ) : (
                                                <p className="pdf-no-disponible">
                                                    ⚠️ Sin lista de ejército
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        );
    }
}

export default VistaInformacionMorheim;