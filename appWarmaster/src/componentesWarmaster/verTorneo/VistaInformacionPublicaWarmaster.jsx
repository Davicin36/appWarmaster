import React, { useState } from 'react';

import torneosWarmasterApi from '@/servicios/apiWarmaster';

function VistaInformacionWarmaster({ inscritos = [], estadoTorneo, torneoId, listasOcultas }) {
    const [loadingPdf, setLoadingPdf] = useState(null);
    const [error, setError] = useState('');

    // Con el torneo empezado las listas son públicas sí o sí.
    // Antes de empezar, solo si el organizador las ha hecho visibles (o si eres organizador):
    // VerTorneo manda listasOcultas = false en ese caso.
    const torneoEmpezado = estadoTorneo === 'en_curso' || estadoTorneo === 'finalizado';
    const mostrarPDF = torneoEmpezado || listasOcultas === false;

    // El backend manda tiene_lista (ya no manda el PDF)
    const tieneLista = (j) => Number(j.tiene_lista ?? j.lista_ejercito) === 1 || j.tiene_lista === true || !!j.lista_nombre;

    const handleVerLista = async (jugador) => {
        if (!tieneLista(jugador)) {
            alert('⚠️ Este jugador no ha subido su lista de ejército');
            return;
        }

        try {
            setLoadingPdf(jugador.jugador_id);
            setError('');
            await torneosWarmasterApi.verListaPDFJugador(torneoId, jugador.jugador_id);
        } catch (err) {
            console.error('❌ Error al ver lista:', err);
            setError(err.message || 'Error al abrir la lista de ejército');
            setTimeout(() => setError(''), 4000);
        } finally {
            setLoadingPdf(null);
        }
    };

    const handleDescargarLista = async (jugador) => {
        if (!tieneLista(jugador)) {
            alert('⚠️ Este jugador no ha subido su lista de ejército');
            return;
        }

        try {
            setLoadingPdf(jugador.jugador_id);
            setError('');
            await torneosWarmasterApi.descargarListaEjercito(torneoId, jugador.jugador_id);
        } catch (err) {
            console.error('❌ Error al descargar lista:', err);
            setError(err.message || 'Error al descargar la lista de ejército');
            setTimeout(() => setError(''), 4000);
        } finally {
            setLoadingPdf(null);
        }
    };

    // Warmaster solo tiene torneos individuales
    return (
            <div className="vista-inscritos">
                {error && (
                    <div className="error-message">
                        ⚠️ {error}
                    </div>
                )}

                <h2>👤 Jugadores Inscritos ({inscritos.length})</h2>
                {!mostrarPDF && inscritos.length > 0 && (
                    <p className="pdf-no-disponible" style={{ margin: '0 0 1rem' }}>
                        🔒 Las listas se podrán ver cuando empiece el torneo.
                    </p>
                )}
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
                                        {(inscrito.localidad || inscrito.ciudad) && <p className="ubicacion">📍 {inscrito.localidad || inscrito.ciudad}</p>}
                                    </div>

                                    <div className="banda-info">
                                        <p><strong>Nombre Ejército:</strong> {inscrito.nombre_ejercito || "Sin definir"}</p>
                                        <p><strong>Facción:</strong> {inscrito.ejercito || "Sin definir"}</p>
                                    </div>

                                    {/* BOTONES PARA VER/DESCARGAR PDF */}
                                    {mostrarPDF && (
                                        <div className="lista-documento">
                                            {tieneLista(inscrito) ? (
                                                <>
                                                    <p className="pdf-disponible">
                                                        📄 <strong>{inscrito.lista_nombre || 'Lista de ejército'}</strong>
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

export default VistaInformacionWarmaster;