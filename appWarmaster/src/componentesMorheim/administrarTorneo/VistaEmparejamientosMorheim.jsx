import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';

import torneosMorheimApi from '@/servicios/apiMorheim';
import { generarEmparejamientosIndividuales } from '../funcionesMorheim/emparejamientosIndividualesMorheim';

import ModalRegistroPartidaMorheim from '../ModalRegistroPartidaMorheim';
import ModalEdicionEmparejamientos from '@/componente/ModalEdicionEmparejamientos';

import '@/estilos/vistasTorneos/vistaEmparejamientos.css';

// ==========================================
// HELPERS
// ==========================================

const esBye = (partida) =>
    Number(partida.es_bye) === 1 || !partida.jugador2_id;

// Tiene resultado registrado (aunque no esté confirmado)
const tieneResultado = (partida) =>
    esBye(partida) || (!!partida.resultado_pm && partida.resultado_pm !== 'pendiente');

const textoResultado = (partida, j1Nombre, j2Nombre) => {
    switch (partida.resultado_pm) {
        case 'victoria_j1':   return `🏆 Gana ${j1Nombre}`;
        case 'victoria_j2':   return `🏆 Gana ${j2Nombre}`;
        case 'derrota_ambos': return '❌ Derrota de ambos';
        default:              return null;
    }
};

const nombreCompleto = (nombre, apellidos) =>
    `${nombre || ''} ${apellidos || ''}`.trim() || '—';

function VistaEmparejamientosMorheim({ torneoId: propTorneoId, esVistaPublica = false }) {
    const { torneoId: paramTorneoId } = useParams();
    const torneoId = propTorneoId || paramTorneoId;

    const [torneo, setTorneo] = useState(null);
    const [jugadores, setJugadores] = useState([]);
    const [emparejamientos, setEmparejamientos] = useState([]);   // preview sin guardar
    const [todasLasPartidas, setTodasLasPartidas] = useState([]);
    const [rondasExpandidas, setRondasExpandidas] = useState({});

    const [loading, setLoading] = useState(true);
    const [generando, setGenerando] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [cargandoPartidas, setCargandoPartidas] = useState(false);
    const [error, setError] = useState(null);

    const [modalAbierto, setModalAbierto] = useState(false);
    const [partidaSeleccionada, setPartidaSeleccionada] = useState(null);
    const [usuarioActual, setUsuarioActual] = useState(null);
    const [esOrganizador, setEsOrganizador] = useState(false);

    // Edición de emparejamientos (antes de guardar)
    const [modoEdicion, setModoEdicion] = useState(false);
    const [emparejamientoEditando, setEmparejamientoEditando] = useState(null);
    const [modalEdicionAbierto, setModalEdicionAbierto] = useState(false);

    // ==========================================
    // USUARIO Y PERMISOS
    // ==========================================

    useEffect(() => {
        const token = localStorage.getItem('token');
        if (token) {
            try {
                const payload = JSON.parse(atob(token.split('.')[1]));
                setUsuarioActual({ id: payload.userId, nombre: payload.nombre });
            } catch (err) {
                console.error('Error al decodificar token:', err);
            }
        }
    }, []);

    // Creador o coorganizador
    useEffect(() => {
        if (torneo && usuarioActual?.id) {
            setEsOrganizador(
                Number(torneo.created_by) === Number(usuarioActual.id) ||
                Number(torneo.es_coorganizador) === 1
            );
        }
    }, [torneo, usuarioActual]);

    // ==========================================
    // CARGA DE DATOS
    // ==========================================

    useEffect(() => {
        if (torneoId) cargarDatos();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [torneoId]);

    const cargarDatos = async () => {
        try {
            setLoading(true);
            setError(null);

            const responseTorneo = await torneosMorheimApi.obtenerTorneo(torneoId);
            const dataTorneo = responseTorneo.data?.torneo || responseTorneo.torneo || responseTorneo;
            setTorneo(dataTorneo);

            const responseJugadores = await torneosMorheimApi.obtenerJugadoresTorneo(torneoId);
            const dataJugadores = responseJugadores.data || responseJugadores || [];
            setJugadores(Array.isArray(dataJugadores) ? dataJugadores : []);

            // Una sola carga pública con todas las rondas (sirve también a visitantes sin sesión)
            await cargarTodasLasPartidas(dataTorneo.id);
        } catch (err) {
            console.error('Error al cargar datos:', err);
            setError('No se pudieron cargar los datos del torneo');
        } finally {
            setLoading(false);
        }
    };

    const cargarTodasLasPartidas = async (tId = torneoId) => {
        try {
            setCargandoPartidas(true);
            const response = await torneosMorheimApi.obtenerPartidasTorneo(tId);
            const partidas = response?.data || response || [];
            setTodasLasPartidas(Array.isArray(partidas) ? partidas : []);
        } catch (err) {
            console.error('Error al cargar todas las partidas:', err);
            setTodasLasPartidas([]);
        } finally {
            setCargandoPartidas(false);
        }
    };

    const recargarPartidas = async () => {
        await cargarTodasLasPartidas(torneo.id);
    };

    // ==========================================
    // ESTADO DE LA RONDA
    // ==========================================

    // Ronda actual: la del torneo o, si es mayor, la última que tenga partidas
    // (así un torneo finalizado siempre muestra su última ronda)
    const ultimaRondaConPartidas = todasLasPartidas.reduce((max, p) => Math.max(max, Number(p.ronda) || 0), 0);
    const rondaActual = Math.max(Number(torneo?.ronda_actual) || 0, ultimaRondaConPartidas);
    const rondasMax = Number(torneo?.rondas_max) || 0;

    // Partidas de la ronda actual (derivadas de todas las partidas)
    const partidasGuardadas = todasLasPartidas.filter(p => Number(p.ronda) === rondaActual);

    // Todas las partidas de la ronda actual confirmadas (el backend lo exige para la siguiente)
    const rondaActualCerrada =
        partidasGuardadas.length > 0 &&
        partidasGuardadas.every(p => p.resultado_confirmado);

    // Qué ronda toca generar: la actual si aún no tiene partidas, si no la siguiente
    const rondaAGenerar = partidasGuardadas.length === 0
        ? Math.max(rondaActual, 1)
        : rondaActual + 1;

    // Las misiones no se muestran hasta que el torneo empieza
    const torneoIniciado = torneo?.estado === 'en_curso' || torneo?.estado === 'finalizado';
    const escenarioDeRonda = (ronda) => (torneoIniciado ? torneo?.[`partida_ronda_${ronda}`] || null : null);

    const puedeGenerar =
        !esVistaPublica &&
        esOrganizador &&
        torneo?.estado === 'en_curso' &&
        jugadores.length >= 2 &&
        emparejamientos.length === 0 &&
        rondaAGenerar <= rondasMax &&
        (partidasGuardadas.length === 0 || rondaActualCerrada);

    const partidasConResultado = partidasGuardadas.filter(tieneResultado).length;
    const partidasConfirmadas = partidasGuardadas.filter(p => p.resultado_confirmado).length;

    // ==========================================
    // GENERAR / EDITAR / GUARDAR EMPAREJAMIENTOS
    // ==========================================

    const handleGenerarEmparejamientos = async () => {
        if (torneo.estado !== 'en_curso') {
            alert('⚠️ El torneo debe estar "En Curso" para generar emparejamientos.');
            return;
        }

        if (partidasGuardadas.length > 0 && !rondaActualCerrada) {
            alert(`⚠️ Confirma todas las partidas de la Ronda ${rondaActual} antes de generar la siguiente.`);
            return;
        }

        if (rondaAGenerar > rondasMax) {
            alert('⚠️ Ya se han jugado todas las rondas del torneo');
            return;
        }

        try {
            setGenerando(true);
            const nuevos = await generarEmparejamientosIndividuales(torneoId, rondaAGenerar, jugadores);

            // El escenario de la ronda viaja con cada mesa
            const escenario = escenarioDeRonda(rondaAGenerar);
            const conEscenario = nuevos.map(e => ({ ...e, nombre_partida: escenario || `Ronda ${rondaAGenerar}` }));

            setEmparejamientos(conEscenario);
            setModoEdicion(false);
        } catch (err) {
            console.error('❌ Error al generar emparejamientos:', err);
            alert(`❌ Error al generar emparejamientos: ${err.message}`);
            setEmparejamientos([]);
        } finally {
            setGenerando(false);
        }
    };

    const descartarEmparejamientos = () => {
        if (window.confirm('¿Descartar los emparejamientos generados?')) {
            setEmparejamientos([]);
            setModoEdicion(false);
        }
    };

    const eliminarEmparejamiento = (index) => {
        if (!window.confirm('¿Eliminar esta mesa?')) return;
        const nuevos = emparejamientos
            .filter((_, i) => i !== index)
            .map((emp, i) => ({ ...emp, mesa: i + 1 }));
        setEmparejamientos(nuevos);
    };

    const abrirEdicion = (emparejamiento, index) => {
        setEmparejamientoEditando({ ...emparejamiento, index });
        setModalEdicionAbierto(true);
    };

    const buscarJugador = (id) =>
        jugadores.find(j => Number(j.jugador_id ?? j.id) === Number(id));

    const formatearJugador = (j) => j ? {
        id: j.jugador_id ?? j.id,
        jugador_id: j.jugador_id ?? j.id,
        nombre: j.jugador_nombre || j.nombre,
        jugador_nombre: j.jugador_nombre || j.nombre,
        apellidos: j.jugador_apellidos || j.apellidos || '',
        club: j.club || '-',
        banda: j.banda || '-',
        ejercito: j.nombre_ejercito || '-'
    } : null;

    const guardarEdicion = (nuevosDatos) => {
        const nuevos = [...emparejamientos];
        const idx = emparejamientoEditando.index;
        const jugador1 = buscarJugador(nuevosDatos.jugador1_id);
        const jugador2 = nuevosDatos.jugador2_id ? buscarJugador(nuevosDatos.jugador2_id) : null;

        nuevos[idx] = {
            ...nuevos[idx],
            ...nuevosDatos,
            es_bye: jugador2 ? 0 : 1,
            jugador1: formatearJugador(jugador1) || nuevos[idx].jugador1,
            jugador2: formatearJugador(jugador2)
        };

        setEmparejamientos(nuevos);
        setModalEdicionAbierto(false);
        setEmparejamientoEditando(null);
    };

    // Comprobaciones antes de guardar (el backend también las hace)
    const validarEmparejamientos = () => {
        const errores = [];
        const usados = new Set();
        let byes = 0;

        emparejamientos.forEach((emp, i) => {
            const mesa = emp.mesa || i + 1;
            if (!emp.jugador1_id) errores.push(`Mesa ${mesa}: falta el jugador 1`);
            if (!emp.jugador2_id) byes++;

            [emp.jugador1_id, emp.jugador2_id].filter(Boolean).forEach(id => {
                if (usados.has(Number(id))) errores.push(`Mesa ${mesa}: un jugador está repetido en otra mesa`);
                usados.add(Number(id));
            });
        });

        if (byes > 1) errores.push(`Hay ${byes} BYEs: solo puede haber uno`);

        const sinMesa = jugadores.filter(j => !usados.has(Number(j.jugador_id)));
        if (sinMesa.length > 0) {
            errores.push(`Sin mesa: ${sinMesa.map(j => j.jugador_nombre || j.nombre).join(', ')}`);
        }

        return errores;
    };

    const guardarEmparejamientos = async () => {
        if (emparejamientos.length === 0) {
            alert('⚠️ Primero debes generar los emparejamientos');
            return;
        }

        const errores = validarEmparejamientos();
        if (errores.length > 0) {
            alert('❌ No se pueden guardar:\n\n' + errores.join('\n'));
            return;
        }

        if (!window.confirm(`¿Guardar ${emparejamientos.length} mesas para la Ronda ${rondaAGenerar}?`)) return;

        try {
            setGuardando(true);
            setError(null);

            const partidasAGuardar = emparejamientos.map((emp, i) => ({
                mesa: i + 1,
                jugador1_id: emp.jugador1_id,
                jugador2_id: emp.jugador2_id || null,
                es_bye: emp.jugador2_id ? 0 : 1,
                nombre_partida: emp.nombre_partida,
                ronda: rondaAGenerar
            }));

            // El backend guarda las partidas y actualiza ronda_actual
            await torneosMorheimApi.guardarEmparejamientosIndividuales(torneo.id, partidasAGuardar, rondaAGenerar);

            alert(`✅ Ronda ${rondaAGenerar} creada con ${partidasAGuardar.length} mesas`);

            setEmparejamientos([]);
            setModoEdicion(false);
            await cargarDatos();

        } catch (err) {
            console.error('❌ Error al guardar emparejamientos:', err);
            setError(err.message || 'No se pudieron guardar los emparejamientos');
            alert(`❌ Error: ${err.message}`);
        } finally {
            setGuardando(false);
        }
    };

    // ==========================================
    // RESULTADOS
    // ==========================================

    const esJugadorDeLaPartida = (partida) =>
        usuarioActual?.id != null && [partida.jugador1_usuario_id, partida.jugador2_usuario_id]
            .map(Number)
            .includes(Number(usuarioActual.id));

    // Los jugadores meten su resultado desde la vista pública (detalles del torneo),
    // así que esVistaPublica solo limita a los organizadores, no a los jugadores de la mesa
    const puedeEditarEstaPartida = (partida) =>
        torneo?.estado === 'en_curso' &&
        !Number(partida.resultado_confirmado) &&
        !esBye(partida) &&
        (esJugadorDeLaPartida(partida) || (esOrganizador && !esVistaPublica));

    const abrirModalPartida = (partida) => {
        setPartidaSeleccionada(partida);
        setModalAbierto(true);
    };

    const confirmarPartida = async (partida) => {
        const confirmar = !partida.resultado_confirmado;

        if (confirmar && !tieneResultado(partida)) {
            alert('⚠️ Esta partida aún no tiene resultado registrado');
            return;
        }

        const mensaje = confirmar
            ? '¿Confirmar este resultado?\n\nLos puntos contarán en la clasificación.'
            : (esBye(partida)
                ? '¿Desconfirmar este BYE?\n\nEl jugador perderá los 3 PV del BYE.'
                : '¿Desconfirmar este resultado?\n\nLos puntos dejarán de contar y se podrá corregir.');

        if (!window.confirm(mensaje)) return;

        try {
            await torneosMorheimApi.confirmarResultado(torneo.id, partida.id, confirmar);
            await recargarPartidas();
        } catch (err) {
            console.error('Error al confirmar resultado:', err);
            alert(`❌ Error: ${err.message}`);
        }
    };

    const confirmarTodas = async () => {
        const pendientes = partidasGuardadas.filter(p => !p.resultado_confirmado && tieneResultado(p));
        if (pendientes.length === 0) return;
        if (!window.confirm(`¿Confirmar ${pendientes.length} resultado(s)?`)) return;

        try {
            for (const p of pendientes) {
                await torneosMorheimApi.confirmarResultado(torneo.id, p.id, true);
            }
        } catch (err) {
            alert(`❌ Error al confirmar: ${err.message}`);
        } finally {
            await recargarPartidas();
        }
    };

    // ==========================================
    // RENDER DE UNA PARTIDA GUARDADA
    // ==========================================

    const renderPartidaIndividual = (partida, index, esRondaActual) => {
        const confirmado = !!partida.resultado_confirmado;
        const conResultado = tieneResultado(partida);
        const bye = esBye(partida);
        const puedeEditar = esRondaActual && puedeEditarEstaPartida(partida);

        const j1Nombre = nombreCompleto(partida.jugador1_nombre, partida.jugador1_apellidos);
        const j2Nombre = nombreCompleto(partida.jugador2_nombre, partida.jugador2_apellidos);
        const j1Banda = partida.jugador1_banda || partida.jugador1?.banda;
        const j2Banda = partida.jugador2_banda || partida.jugador2?.banda;

        const ganaJ1 = partida.resultado_pm === 'victoria_j1';
        const ganaJ2 = partida.resultado_pm === 'victoria_j2';

        const estadoClase = confirmado ? 'confirmado' : (conResultado ? 'por-confirmar' : 'pendiente');
        const resultadoTexto = !bye && conResultado ? textoResultado(partida, j1Nombre, j2Nombre) : null;

        const renderStats = (n) => (
            <div className="stats">
                PV: {partida[`puntos_victoria_j${n}`] ?? 0}
                {conResultado && !bye && (
                    <>
                        {' | '}Pts partida: {partida[`puntos_partida_j${n}`] ?? 0}
                        <br />
                        Valor banda: {partida[`valor_banda_j${n}`] ?? 0}
                        {' | '}Minis: {partida[`cantidad_minis_j${n}`] ?? 0}
                    </>
                )}
            </div>
        );

        return (
            <div
                key={partida.id}
                className={`emparejamiento-card ${puedeEditar ? 'editable' : ''}`}
                onClick={() => puedeEditar && abrirModalPartida(partida)}
                style={{
                    border: `2px solid ${confirmado ? '#4caf50' : (conResultado ? '#2196f3' : '#ff9800')}`,
                    background: confirmado ? '#e8f5e9' : (conResultado ? '#e3f2fd' : '#fff'),
                    cursor: puedeEditar ? 'pointer' : 'default'
                }}
            >
                {esRondaActual && esJugadorDeLaPartida(partida) && (
                    <div className="etiqueta-editar" style={{ background: '#fff3cd', color: '#856404' }}>
                        ⭐ Tu partida
                    </div>
                )}

                {puedeEditar && (
                    <div className="etiqueta-editar">
                        👆 {conResultado ? 'Click para corregir' : 'Click para meter resultado'}
                    </div>
                )}

                {!esVistaPublica && esOrganizador && esRondaActual && (
                    <button
                        className={`boton-confirmar ${estadoClase}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            confirmarPartida(partida);
                        }}
                        disabled={!confirmado && !conResultado}
                    >
                        {confirmado ? '✅ CONFIRMADO' : (conResultado ? '🔵 POR CONFIRMAR' : '⏳ PENDIENTE')}
                    </button>
                )}

                <div className={`mesa-numero ${estadoClase} ${esOrganizador && esRondaActual ? 'con-margen' : ''}`}>
                    Mesa {partida.mesa || index + 1}
                    {bye ? ' ⭐ BYE' : ''}
                </div>

                {torneoIniciado && partida.nombre_partida && (
                    <div className="faccion" style={{ textAlign: 'center', marginBottom: 6 }}>
                        🗺️ {partida.nombre_partida}
                    </div>
                )}

                <div className="enfrentamiento">
                    <div className="jugador" style={ganaJ1 ? { fontWeight: 'bold' } : undefined}>
                        <div className="nombre">
                            {ganaJ1 && '🏆 '}{j1Nombre}
                            {partida.jugador1_alias && ` "${partida.jugador1_alias}"`}
                        </div>
                        {j1Banda && <div className="faccion">⚔️ {j1Banda}</div>}
                        {renderStats(1)}
                    </div>

                    <div className="vs">VS</div>

                    {!bye ? (
                        <div className="jugador" style={ganaJ2 ? { fontWeight: 'bold' } : undefined}>
                            <div className="nombre">
                                {ganaJ2 && '🏆 '}{j2Nombre}
                                {partida.jugador2_alias && ` "${partida.jugador2_alias}"`}
                            </div>
                            {j2Banda && <div className="faccion">⚔️ {j2Banda}</div>}
                            {renderStats(2)}
                        </div>
                    ) : (
                        <div className="jugador bye">
                            <div>⭐ BYE</div>
                            <div>Victoria automática</div>
                            <div>3 PV</div>
                        </div>
                    )}
                </div>

                {resultadoTexto && (
                    <div className="resultado-partida" style={{ textAlign: 'center', marginTop: 8, fontWeight: 'bold' }}>
                        {resultadoTexto}
                    </div>
                )}
            </div>
        );
    };

    // ==========================================
    // RENDER DE UNA MESA EN PREVIEW (SIN GUARDAR)
    // ==========================================

    const renderPreview = (emp, index) => {
        const bye = !emp.jugador2_id;
        const mismoClub =
            !bye &&
            emp.jugador1?.club && emp.jugador1.club !== '-' &&
            emp.jugador1.club.trim().toLowerCase() === emp.jugador2?.club?.trim().toLowerCase();

        return (
            <div
                key={`${emp.jugador1_id}-${emp.jugador2_id ?? 'bye'}`}
                className="emparejamiento-card"
                style={mismoClub ? { border: '2px solid #f44336' } : undefined}
            >
                {modoEdicion && (
                    <div className="botones-edicion">
                        <button onClick={() => abrirEdicion(emp, index)} className="btn-editar-small" title="Cambiar rivales">✏️</button>
                        <button onClick={() => eliminarEmparejamiento(index)} className="btn-eliminar-small" title="Eliminar mesa">🗑️</button>
                    </div>
                )}

                <div className="mesa-numero preview">
                    Mesa {index + 1}{bye && ' ⭐ BYE'}
                </div>

                {mismoClub && (
                    <div style={{ color: '#f44336', textAlign: 'center', fontSize: '0.85em' }}>
                        ⚠️ Mismo club
                    </div>
                )}

                <div className="enfrentamiento">
                    <div className="jugador">
                        <div className="nombre">{emp.jugador1?.nombre || emp.jugador1?.jugador_nombre}</div>
                        {emp.jugador1?.banda && emp.jugador1.banda !== '-' && <div className="faccion">⚔️ {emp.jugador1.banda}</div>}
                        <div className="stats">
                            🏠 {emp.jugador1?.club || '-'} | PV: {emp.jugador1?.puntos_victoria ?? 0}
                        </div>
                    </div>

                    <div className="vs">VS</div>

                    <div className="jugador">
                        {bye ? (
                            <>
                                <div className="nombre">⭐ BYE</div>
                                <div className="stats">Victoria automática (3 PV)</div>
                            </>
                        ) : (
                            <>
                                <div className="nombre">{emp.jugador2?.nombre || emp.jugador2?.jugador_nombre}</div>
                                {emp.jugador2?.banda && emp.jugador2.banda !== '-' && <div className="faccion">⚔️ {emp.jugador2.banda}</div>}
                                <div className="stats">
                                    🏠 {emp.jugador2?.club || '-'} | PV: {emp.jugador2?.puntos_victoria ?? 0}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    // ==========================================
    // RENDER PRINCIPAL
    // ==========================================

    if (loading) {
        return (
            <div className="vista-emparejamientos">
                <div className="loading-message">⏳ Cargando emparejamientos...</div>
            </div>
        );
    }

    if (error && !torneo) {
        return (
            <div className="vista-emparejamientos">
                <div className="error-message">
                    ⚠️ {error}
                    <button onClick={cargarDatos} className="btn-secondary">🔄 Reintentar</button>
                </div>
            </div>
        );
    }

    const grupos = todasLasPartidas.reduce((acc, p) => {
        (acc[p.ronda] = acc[p.ronda] || []).push(p);
        return acc;
    }, {});

    const rondasAnteriores = Object.keys(grupos)
        .filter(r => Number(r) < rondaActual)
        .sort((a, b) => b - a);

    // El modal compara por "id", y los emparejamientos usan usuarios.id (jugador_id).
    // jugador_torneo_morheim.id no coincide → se unifica para que el modal encuentre a los de la mesa
    const jugadoresParaModal = jugadores.map(j => ({
        ...j,
        id: j.jugador_id,
        participacion_id: j.id,
        nombre: j.jugador_nombre || j.nombre,
        apellidos: j.jugador_apellidos || j.apellidos || ''
    }));

    const hayPreview = emparejamientos.length > 0;
    const rondaMostrada = hayPreview ? rondaAGenerar : rondaActual;
    const escenarioMostrado = escenarioDeRonda(rondaMostrada || 1);

    return (
        <div className="vista-emparejamientos">
            <div className="section-header">
                <div>
                    <div>
                        <h2>🎲 Emparejamientos</h2>
                        <p>
                            Ronda {rondaMostrada || '-'} de {rondasMax}
                            {escenarioMostrado && <> · 🗺️ {escenarioMostrado}</>}
                        </p>
                        {torneo.estado === 'pendiente' && (
                            <p>⏳ Los emparejamientos se generarán cuando el torneo esté en curso</p>
                        )}
                    </div>

                    {!esVistaPublica && esOrganizador && (
                        <div className="botones-grupo">
                            {puedeGenerar && (
                                <button
                                    onClick={handleGenerarEmparejamientos}
                                    className={partidasGuardadas.length === 0 ? 'btn-primary' : 'btn-warning'}
                                    disabled={generando}
                                >
                                    {generando
                                        ? '⏳ Generando...'
                                        : partidasGuardadas.length === 0
                                            ? `🎲 Generar Ronda ${rondaAGenerar}`
                                            : `⏭️ Generar Ronda ${rondaAGenerar}`}
                                </button>
                            )}

                            {hayPreview && (
                                <>
                                    {!modoEdicion ? (
                                        <>
                                            <button onClick={() => setModoEdicion(true)} className="btn-warning">
                                                ✏️ Editar
                                            </button>
                                            <button onClick={guardarEmparejamientos} className="btn-success" disabled={guardando}>
                                                {guardando ? '⏳ Guardando...' : '💾 Guardar ronda'}
                                            </button>
                                            <button onClick={descartarEmparejamientos} className="btn-secondary" disabled={guardando}>
                                                🔄 Descartar
                                            </button>
                                        </>
                                    ) : (
                                        <button onClick={() => setModoEdicion(false)} className="btn-success">
                                            ✅ Terminar edición
                                        </button>
                                    )}
                                </>
                            )}

                            {!hayPreview && partidasGuardadas.length > 0 && partidasConfirmadas < partidasConResultado && (
                                <button onClick={confirmarTodas} className="btn-success">
                                    ✅ Confirmar resultados registrados
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {torneo.estado === 'pendiente' && (
                <div className="alerta-estado">
                    <p>⚠️ El torneo debe estar "En Curso" para generar emparejamientos</p>
                </div>
            )}

            {torneo.estado === 'finalizado' && (
                <div className="alerta-estado">
                    <p>🏁 Torneo finalizado</p>
                </div>
            )}

            {!hayPreview && partidasGuardadas.length > 0 && (
                <div className={`info-partidas ${rondaActualCerrada ? 'completadas' : 'pendientes'}`}>
                    {rondaActualCerrada ? (
                        <p>
                            ✅ Ronda {rondaActual} cerrada ({partidasConfirmadas}/{partidasGuardadas.length} confirmadas)
                            {rondaActual >= rondasMax && ' · Era la última ronda: ya puedes finalizar el torneo'}
                        </p>
                    ) : (
                        <>
                            <p>
                                📝 Con resultado: {partidasConResultado}/{partidasGuardadas.length}
                                {' · '}✅ Confirmadas: {partidasConfirmadas}/{partidasGuardadas.length}
                            </p>
                            {torneo.estado === 'en_curso' && (
                                <p>
                                    {usuarioActual
                                        ? 'Haz clic en tu partida para meter el resultado. El organizador debe confirmarlo.'
                                        : 'Inicia sesión para meter el resultado de tu partida.'}
                                </p>
                            )}
                        </>
                    )}
                </div>
            )}

            {error && (
                <div className="error-message"><p>❌ {error}</p></div>
            )}

            {cargandoPartidas && (
                <div className="loading-message">⏳ Cargando partidas...</div>
            )}

            {jugadores.length < 2 ? (
                <div className="empty-message">
                    <p>⚠️ Se necesitan al menos 2 jugadores para generar emparejamientos</p>
                </div>
            ) : (
                <>
                    {!hayPreview && partidasGuardadas.length === 0 ? (
                        <div className="empty-message">
                            <p>
                                {esOrganizador && !esVistaPublica
                                    ? `Haz clic en "Generar Ronda ${rondaAGenerar}" para crear los enfrentamientos`
                                    : 'Todavía no hay emparejamientos para esta ronda'}
                            </p>
                        </div>
                    ) : (
                        <>
                            {hayPreview && (
                                <div className="info-box">
                                    <p>
                                        ℹ️ <strong>Ronda {rondaAGenerar}: {emparejamientos.length} mesas generadas (sin guardar).</strong>
                                        {modoEdicion
                                            ? ' Usa ✏️ para cambiar rivales y 🗑️ para eliminar mesas.'
                                            : ' Revísalas y pulsa "Guardar ronda".'}
                                    </p>
                                </div>
                            )}

                            <div className="emparejamientos-grid">
                                {hayPreview
                                    ? emparejamientos.map(renderPreview)
                                    : partidasGuardadas.map((p, i) => renderPartidaIndividual(p, i, true))}
                            </div>
                        </>
                    )}

                    {rondasAnteriores.length > 0 && (
                        <div className="rondas-anteriores">
                            <h3>📜 Rondas Anteriores</h3>

                            {rondasAnteriores.map(ronda => {
                                const partidasRonda = grupos[ronda] || [];
                                const expandida = rondasExpandidas[ronda];
                                const escenario = escenarioDeRonda(ronda);

                                return (
                                    <div key={ronda} className="acordeon-ronda">
                                        <div
                                            className="acordeon-header"
                                            onClick={() => setRondasExpandidas(prev => ({ ...prev, [ronda]: !prev[ronda] }))}
                                        >
                                            <div className="titulo">
                                                <strong>Ronda {ronda}</strong>
                                                {escenario && <span> · 🗺️ {escenario}</span>}
                                                <span> · {partidasRonda.length} partidas</span>
                                            </div>
                                            <div className="icono">{expandida ? '▼' : '▶'}</div>
                                        </div>

                                        {expandida && (
                                            <div className="acordeon-body">
                                                <div className="emparejamientos-grid">
                                                    {partidasRonda.map((p, i) => renderPartidaIndividual(p, i, false))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </>
            )}

            {/* MODAL REGISTRO PARTIDA */}
            {modalAbierto && partidaSeleccionada && (
                <ModalRegistroPartidaMorheim
                    partida={partidaSeleccionada}
                    torneoId={torneo.id}
                    esOrganizador={esOrganizador}
                    onClose={() => {
                        setModalAbierto(false);
                        setPartidaSeleccionada(null);
                    }}
                    onGuardar={async () => {
                        setModalAbierto(false);
                        setPartidaSeleccionada(null);
                        await recargarPartidas();
                    }}
                />
            )}

            {/* MODAL EDICIÓN EMPAREJAMIENTOS */}
            {modalEdicionAbierto && emparejamientoEditando && (
                <ModalEdicionEmparejamientos
                    emparejamiento={emparejamientoEditando}
                    jugadores={jugadoresParaModal}
                    campoIdJugador="jugador_id"
                    equipos={[]}
                    esTorneoEquipos={false}
                    onClose={() => {
                        setModalEdicionAbierto(false);
                        setEmparejamientoEditando(null);
                    }}
                    onGuardar={guardarEdicion}
                />
            )}
        </div>
    );
}

export default VistaEmparejamientosMorheim;