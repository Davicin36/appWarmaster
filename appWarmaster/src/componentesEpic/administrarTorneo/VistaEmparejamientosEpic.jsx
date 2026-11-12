import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';

import torneosEpicApi from '@/servicios/apiEpic';
import { generarEmparejamientosIndividuales } from '../funcionesEpic/emparejamientosIndividualesEpic';

import ModalRegistroPartidaEpic from '../ModalRegistroPartidaEpic';
import ModalEdicionEmparejamientos from '@/componente/ModalEdicionEmparejamientos';

import '@/estilos/vistasTorneos/vistaEmparejamientos.css';

function VistaEmparejamientosEpic({ torneoId: propTorneoId, esVistaPublica = false }) {
    const { torneoId: paramTorneoId } = useParams();
    const torneoId = propTorneoId || paramTorneoId;

    const [torneo, setTorneo] = useState(null);
    const [jugadores, setJugadores] = useState([]);
    const [emparejamientos, setEmparejamientos] = useState([]);
    const [todasLasPartidas, setTodasLasPartidas] = useState([]);
    const [rondasExpandidas, setRondasExpandidas] = useState({});

    const [loading, setLoading] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [cargandoPartidas, setCargandoPartidas] = useState(false);
    const [error, setError] = useState(null);

    const [modalAbierto, setModalAbierto] = useState(false);
    const [partidaSeleccionada, setPartidaSeleccionada] = useState(null);
    const [usuarioActual, setUsuarioActual] = useState(null);
    const [esOrganizador, setEsOrganizador] = useState(false);

    // Estados para edición de emparejamientos
    const [modoEdicion, setModoEdicion] = useState(false);
    const [emparejamientoEditando, setEmparejamientoEditando] = useState(null);
    const [modalEdicionAbierto, setModalEdicionAbierto] = useState(false);

    // ── Datos de cada jugador en la previsualización / edición de emparejamientos ──
    // Se buscan en la lista de inscritos (por usuario o por inscripción) y se completan con lo que traiga el emparejamiento
    const infoJugador = (obj, id) => {
        const clave = Number(id ?? obj?.jugador_id ?? obj?.id);
        const inscrito = jugadores.find(j => Number(j.jugador_id) === clave) ||
                         jugadores.find(j => Number(j.id) === clave) || null;
        if (!inscrito && !obj) return null;
        return { ...(obj || {}), ...(inscrito || {}) };
    };
    const nombreJugador = (j) => {
        if (!j) return '';
        const n = [j.jugador_nombre || j.nombre, j.jugador_apellidos || j.apellidos].filter(Boolean).join(' ');
        return j.nombre_alias ? `${n} "${j.nombre_alias}"` : n;
    };
    const valido = (v) => v && v !== '-';
    const FichaPreview = ({ jugador }) => (
        <div className="jugador">
            <div className="nombre">{nombreJugador(jugador)}</div>
            {valido(jugador?.ejercito) && <div className="faccion">⚔️ {jugador.ejercito}</div>}
            {valido(jugador?.bando) && <div className="faccion">🚩 {jugador.bando}</div>}
            {valido(jugador?.club) && <div className="faccion">🏛️ {jugador.club}</div>}
        </div>
    );

    useEffect(() => {
        const token = localStorage.getItem('token');
        if (token) {
            try {
                const payload = JSON.parse(atob(token.split('.')[1]));
                setUsuarioActual({
                    id: payload.userId,
                    nombre: payload.nombre
                });
            } catch (error) {
                console.error('Error al decodificar token:', error);
            }
        }
    }, []);

    useEffect(() => {
        if (torneo?.created_by && usuarioActual?.id) {
            setEsOrganizador(
                Number(torneo.created_by) === Number(usuarioActual.id) ||
                Number(torneo.es_coorganizador) === 1
            );
        }
    }, [torneo, usuarioActual]);

    useEffect(() => {
        if (torneoId) {
            cargarDatos();
        }
    }, [torneoId]);

    const cargarDatos = async () => {
        try {
            setLoading(true);
            setError(null);

            const responseTorneo = await torneosEpicApi.obtenerTorneo(torneoId);
            const dataTorneo = responseTorneo.data?.torneo || responseTorneo.torneo || responseTorneo;
            setTorneo(dataTorneo);

            const responseJugadores = await torneosEpicApi.obtenerJugadoresTorneo(torneoId);
            const dataJugadores = responseJugadores.data || responseJugadores || [];
            setJugadores(Array.isArray(dataJugadores) ? dataJugadores : []);

            // Una sola carga pública con todas las rondas (la ronda actual se saca de aquí)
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
            const response = await torneosEpicApi.obtenerPartidasTorneo(tId);
            const partidas = response?.data || response || [];
            setTodasLasPartidas(Array.isArray(partidas) ? partidas : []);
        } catch (err) {
            console.error('Error al cargar todas las partidas:', err);
            setTodasLasPartidas([]);
        } finally {
            setCargandoPartidas(false);
        }
    };

    // Se mantiene el nombre para no tocar el resto del componente:
    // la ronda actual ya se obtiene de todasLasPartidas (ruta pública)
    const cargarPartidasRonda = async (tId) => {
        await cargarTodasLasPartidas(tId ?? torneoId);
    };

    // Ronda actual: la del torneo o, si es mayor, la última que tenga partidas
    // (así un torneo finalizado siempre muestra su última ronda, también sin sesión)
    const ultimaRondaConPartidas = todasLasPartidas.reduce((max, p) => Math.max(max, Number(p.ronda) || 0), 0);
    const rondaActual = Math.max(Number(torneo?.ronda_actual) || 0, ultimaRondaConPartidas);

    // Partidas de la ronda actual (derivadas de todas las partidas)
    const partidasGuardadas = todasLasPartidas.filter(p => Number(p.ronda) === rondaActual);

    const partidasPorRonda = () => {
        const grupos = {};
        todasLasPartidas.forEach(partida => {
            if (!grupos[partida.ronda]) {
                grupos[partida.ronda] = [];
            }
            grupos[partida.ronda].push(partida);
        });
        return grupos;
    };

    const toggleRonda = (ronda) => {
        setRondasExpandidas(prev => ({
            ...prev,
            [ronda]: !prev[ronda]
        }));
    };

    const handleGenerarEmparejamientos = async () => {
        try {
            if (torneo.estado !== 'en_curso') {
                alert('⚠️ El torneo debe estar en estado "En Curso" para generar emparejamientos.\n\nInicia el torneo primero.');
                return;
            }

            if (!torneoId) {
                alert('⚠️ Error: No se encontró el ID del torneo');
                return;
            }

            if (jugadores.length < 2) {
                alert('⚠️ Se necesitan al menos 2 jugadores para generar emparejamientos');
                return;
            }

            const responseClasificacion = await torneosEpicApi.obtenerClasificacionIndividual(torneoId);
            const clasificacion = responseClasificacion.data || responseClasificacion || [];

            const participantes = jugadores.map(j => {
                const stats = clasificacion.find(c => c.jugador_id === j.jugador_id || c.jugador_id === j.id);
                return {
                    ...j,
                    puntos_victoria: stats?.puntos_victoria_totales || 0,
                    puntos_masacre: stats?.puntos_masacre_totales || 0,
                };
            });

            const nuevosEmparejamientos = await generarEmparejamientosIndividuales(
                torneoId,
                torneo.ronda_actual || 1,
                participantes
            );

            setEmparejamientos(Array.isArray(nuevosEmparejamientos) ? nuevosEmparejamientos : []);
            setModoEdicion(false);
            alert(`✅ ${nuevosEmparejamientos.length} emparejamientos generados correctamente`);

        } catch (error) {
            console.error('❌ Error al generar emparejamientos:', error);
            alert(`Error al generar emparejamientos: ${error.message}`);
            setEmparejamientos([]);
        }
    };

    // ==========================================
    // FUNCIONES EDICIÓN DE EMPAREJAMIENTOS
    // ==========================================

    const eliminarEmparejamiento = (index) => {
        if (window.confirm('¿Eliminar este emparejamiento?')) {
            const nuevosEmp = [...emparejamientos];
            nuevosEmp.splice(index, 1);
            nuevosEmp.forEach((emp, i) => { emp.mesa = i + 1; });
            setEmparejamientos(nuevosEmp);
            alert('✅ Emparejamiento eliminado');
        }
    };

    const abrirEdicion = (emparejamiento, index) => {
        setEmparejamientoEditando({ ...emparejamiento, index });
        setModalEdicionAbierto(true);
    };

    const guardarEdicion = (nuevosDatos) => {
        const nuevosEmp = [...emparejamientos];

        const jugador1 = jugadores.find(j => (j.jugador_id || j.id) === nuevosDatos.jugador1_id);
        const jugador2 = nuevosDatos.jugador2_id
            ? jugadores.find(j => (j.jugador_id || j.id) === nuevosDatos.jugador2_id)
            : null;

        nuevosEmp[emparejamientoEditando.index] = {
            ...nuevosEmp[emparejamientoEditando.index],
            ...nuevosDatos,
            jugador1: jugador1
                ? {
                    id: jugador1.id || jugador1.jugador_id,
                    jugador_id: jugador1.jugador_id || jugador1.id,
                    nombre: jugador1.jugador_nombre || jugador1.nombre,
                    jugador_nombre: jugador1.jugador_nombre || jugador1.nombre,
                    apellidos: jugador1.jugador_apellidos || jugador1.apellidos || '',
                    club: jugador1.club || '-',
                    ejercito: jugador1.ejercito || '-',
                    puntos_victoria: jugador1.puntos_victoria || 0,
                    puntos_masacre: jugador1.puntos_masacre || 0,
                }
                : nuevosEmp[emparejamientoEditando.index].jugador1,
            jugador2: jugador2
                ? {
                    id: jugador2.id || jugador2.jugador_id,
                    jugador_id: jugador2.jugador_id || jugador2.id,
                    nombre: jugador2.jugador_nombre || jugador2.nombre,
                    jugador_nombre: jugador2.jugador_nombre || jugador2.nombre,
                    apellidos: jugador2.jugador_apellidos || jugador2.apellidos || '',
                    club: jugador2.club || '-',
                    ejercito: jugador2.ejercito || '-',
                    puntos_victoria: jugador2.puntos_victoria || 0,
                    puntos_masacre: jugador2.puntos_masacre || 0,
                }
                : null
        };

        setEmparejamientos(nuevosEmp);
        setModalEdicionAbierto(false);
        setEmparejamientoEditando(null);
        alert('✅ Emparejamiento actualizado');
    };

    // ==========================================
    // GUARDAR EN BD
    // ==========================================

    const guardarResultados = async () => {
        if (!emparejamientos || emparejamientos.length === 0) {
            alert('⚠️ Primero debes generar los emparejamientos');
            return;
        }

        const confirmar = window.confirm(
            `¿Guardar ${emparejamientos.length} emparejamientos para la Ronda ${torneo.ronda_actual}?`
        );
        if (!confirmar) return;

        try {
            setGuardando(true);
            setError(null);

            const partidasAGuardar = [];
            let mesaCounter = 1;

            emparejamientos.forEach((emp) => {
                if (emp.partidas && Array.isArray(emp.partidas)) {
                    emp.partidas.forEach((partida) => {
                        partidasAGuardar.push({
                            mesa: mesaCounter++,
                            jugador1_id: partida.jugador1_id,
                            jugador2_id: partida.jugador2_id,
                            es_bye: partida.es_bye || 0,
                            ronda: torneo.ronda_actual,
                        });
                    });
                } else {
                    partidasAGuardar.push({
                        mesa: mesaCounter++,
                        jugador1_id: emp.jugador1_id,
                        jugador2_id: emp.jugador2_id,
                        es_bye: emp.es_bye || 0,
                        ronda: torneo.ronda_actual,
                    });
                }
            });

            const errores = [];
            partidasAGuardar.forEach((partida, index) => {
                if (!partida.jugador1_id) {
                    errores.push(`Mesa ${partida.mesa}: jugador 1 sin ID (partida ${index + 1})`);
                }
            });

            if (errores.length > 0) {
                console.error('Errores de validación:', errores);
                alert('Error: Faltan IDs:\n' + errores.join('\n'));
                return;
            }

            await torneosEpicApi.guardarEmparejamientosIndividuales(
                torneo.id,
                partidasAGuardar,
                torneo.ronda_actual
            );

            alert(`✅ ${emparejamientos.length} partidas creadas para la Ronda ${torneo.ronda_actual}`);

            setEmparejamientos([]);
            setModoEdicion(false);
            await cargarPartidasRonda(torneo.id, torneo.ronda_actual);
            await cargarTodasLasPartidas(torneo.id);

        } catch (err) {
            console.error('❌ Error completo al guardar:', err);
            setError(err.message || 'No se pudieron guardar los emparejamientos');
            alert(`❌ Error: ${err.message}`);
        } finally {
            setGuardando(false);
        }
    };

    const generarSiguienteRonda = async () => {
        try {
            if (!todasLasPartidasCompletas()) {
                alert('⚠️ Debes completar todas las partidas de la ronda actual antes de generar la siguiente ronda');
                return;
            }

            if (torneo.ronda_actual >= torneo.rondas_max) {
                alert('⚠️ Ya se han jugado todas las rondas del torneo');
                return;
            }

            const confirmar = window.confirm(
                `¿Generar emparejamientos para la Ronda ${torneo.ronda_actual + 1}?\n\n` +
                `Se calcularán los emparejamientos basados en los resultados actuales.`
            );
            if (!confirmar) return;

            await torneosEpicApi.actualizarTorneo(torneo.id, {
                ronda_actual: torneo.ronda_actual + 1
            });

            await cargarDatos();

        } catch (err) {
            console.error('Error:', err);
            alert(`❌ Error al generar siguiente ronda: ${err.message}`);
        }
    };

    const todasLasPartidasCompletas = () => {
        if (partidasGuardadas.length === 0) return false;
        return partidasGuardadas.every(partida =>
            partida.resultado_pe &&
            partida.resultado_pe !== 'pendiente' &&
            partida.resultado_pe !== null
        );
    };

    const puedeEditarPartidas = () => {
        return torneo?.estado === 'en_curso';
    };

    const esBye = (partida) => {
        return !partida.jugador2_nombre || !partida.jugador2_id || partida.es_bye;
    };

    const tieneDatos = (partida) => {
        if (esBye(partida)) return true;
        return (partida.puntos_masacre_j1 > 0 || partida.puntos_masacre_j2 > 0) &&
            partida.resultado_pe &&
            partida.resultado_pe !== 'pendiente';
    };


    // ¿El usuario conectado juega esta partida?
    // (jugadorN_usuario_id = id de usuario; jugadorN_id = id de inscripción)
    const esJugadorDeLaPartida = (partida) => {
        if (!usuarioActual?.id || !partida) return false;
        const yo = Number(usuarioActual.id);
        const inscritos = [
            ...(jugadores || [])
        ];
        return [1, 2, 3, 4].some(n => {
            const usuario = partida[`jugador${n}_usuario_id`];
            if (usuario !== null && usuario !== undefined) return Number(usuario) === yo;
            const inscripcion = partida[`jugador${n}_id`];
            if (inscripcion === null || inscripcion === undefined) return false;
            const inscrito = inscritos.find(j => Number(j.id) === Number(inscripcion));
            return !!inscrito && Number(inscrito.jugador_id) === yo;
        });
    };

    const puedeEditarEstaPartida = (partida) => {
        if (partida.resultado_confirmado) return false;
        if (esBye(partida)) return false;
        // Solo los jugadores de la partida (o un organizador)
        if (!esOrganizador && !esJugadorDeLaPartida(partida)) return false;
        return puedeEditarPartidas();
    };

    const abrirModalPartida = (partida) => {
        if (!puedeEditarPartidas()) {
            alert('⚠️ El torneo debe estar "En Curso" para poder introducir resultados.\n\nCambia el estado del torneo primero.');
            return;
        }
        if (!esOrganizador && !esJugadorDeLaPartida(partida)) {
            alert('⚠️ Solo los jugadores de esta partida pueden introducir el resultado.');
            return;
        }
        setPartidaSeleccionada(partida);
        setModalAbierto(true);
    };

    const confirmarPartida = async (partidaId, confirmar) => {
        try {
            await torneosEpicApi.confirmarResultado(torneo.id, partidaId, confirmar);
            alert(confirmar
                ? '✅ Resultado confirmado. Los puntos se han sumado a las clasificaciones.'
                : '⚠️ Resultado desconfirmado. Los puntos se han restado de las clasificaciones.'
            );
            await cargarPartidasRonda(torneo.id, torneo.ronda_actual);
            await cargarTodasLasPartidas(torneo.id);
        } catch (error) {
            console.error('Error al confirmar resultado:', error);
            alert(`❌ Error: ${error.message}`);
        }
    };

    const renderPartidaIndividual = (partida, index, esRondaActual) => {
        const estaConfirmado = partida.resultado_confirmado;
        const puedeEditar = esRondaActual && puedeEditarEstaPartida(partida) && !esBye(partida);

        // Normalizar campos: las partidas guardadas vienen planas, las de preview anidadas
        const j1Nombre   = partida.jugador1_nombre   || partida.jugador1?.nombre || partida.jugador1?.jugador_nombre || '—';
        const j1Alias    = partida.jugador1_alias     || partida.jugador1?.nombre_alias || null;
        const j1Ejercito = partida.jugador1_ejercito  || partida.jugador1?.ejercito || null;

        const j2Nombre   = partida.jugador2_nombre   || partida.jugador2?.nombre || partida.jugador2?.jugador_nombre || null;
        const j2Alias    = partida.jugador2_alias     || partida.jugador2?.nombre_alias || null;
        const j2Ejercito = partida.jugador2_ejercito  || partida.jugador2?.ejercito || null;

        return (
            <div
                key={partida.id}
                className={`emparejamiento-card ${puedeEditar ? 'editable' : ''}`}
                onClick={() => puedeEditar && abrirModalPartida(partida)}
                style={{
                    border: `2px solid ${estaConfirmado ? '#4caf50' : (tieneDatos(partida) ? '#2196f3' : '#ff9800')}`,
                    background: estaConfirmado ? '#e8f5e9' : (tieneDatos(partida) ? '#e3f2fd' : '#fff'),
                    cursor: puedeEditar ? 'pointer' : 'default'
                }}
            >
                {puedeEditar && (
                    <div className="etiqueta-editar">
                        👆 Click para editar
                    </div>
                )}

                {!esVistaPublica && esOrganizador && esRondaActual && (
                    <button
                        className={`boton-confirmar ${estaConfirmado ? 'confirmado' : (tieneDatos(partida) ? 'por-confirmar' : 'pendiente')}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(
                                estaConfirmado
                                    ? '¿Desconfirmar este resultado?\n\nLos puntos se restarán de la clasificación.'
                                    : (esBye(partida)
                                        ? '⭐ ¿Confirmar este BYE?\n\nSe sumarán 3 PV y 500 PM a la clasificación.'
                                        : '¿Confirmar este resultado?\n\nLos puntos se sumarán a la clasificación.')
                            )) {
                                confirmarPartida(partida.id, !estaConfirmado);
                            }
                        }}
                    >
                        {estaConfirmado ? '✅ CONFIRMADO' : (tieneDatos(partida) ? '🔵 POR CONFIRMAR' : '⏳ PENDIENTE')}
                    </button>
                )}

                <div className={`mesa-numero ${estaConfirmado ? 'confirmado' : (tieneDatos(partida) ? 'por-confirmar' : 'pendiente')} ${esOrganizador && esRondaActual ? 'con-margen' : ''}`}>
                    Mesa {partida.mesa || index + 1}
                    {esBye(partida) ? ' ⭐ BYE' : ''}
                    {esJugadorDeLaPartida(partida) && <span style={{ marginLeft: '0.5rem' }}>⭐ Tu partida</span>}
                </div>

                <div className="enfrentamiento">
                    <div className="jugador">
                        <div className="nombre">
                            {j1Nombre}
                            {j1Alias && ` "${j1Alias}"`}
                        </div>
                        {j1Ejercito && (
                            <div className="faccion">⚔️ {j1Ejercito}</div>
                        )}
                        <div className="stats">
                            PV: {parseFloat(partida.puntos_victoria_j1 || 0).toFixed(1)} |
                            PM: {parseFloat(partida.puntos_masacre_j1 || 0).toFixed(1)}
                        </div>
                    </div>

                    <div className="vs">VS</div>

                    {j2Nombre ? (
                        <div className="jugador">
                            <div className="nombre">
                                {j2Nombre}
                                {j2Alias && ` "${j2Alias}"`}
                            </div>
                            {j2Ejercito && (
                                <div className="faccion">⚔️ {j2Ejercito}</div>
                            )}
                            <div className="stats">
                                PV: {parseFloat(partida.puntos_victoria_j2 || 0).toFixed(1)} |
                                PM: {parseFloat(partida.puntos_masacre_j2 || 0).toFixed(1)}
                            </div>
                        </div>
                    ) : (
                        <div className="jugador bye">
                            <div>⭐ BYE</div>
                            <div>Victoria automática</div>
                            <div>3 PV | 500 PM</div>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const renderPartidas = (partidas, esRondaActual = false) => {
        return partidas.map((partida, index) =>
            renderPartidaIndividual(partida, index, esRondaActual)
        );
    };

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
                    <button onClick={cargarDatos} className="btn-secondary">
                        🔄 Reintentar
                    </button>
                </div>
            </div>
        );
    }

    const grupos = partidasPorRonda();
    const rondasAnteriores = Object.keys(grupos)
        .filter(r => parseInt(r) < rondaActual)
        .sort((a, b) => b - a);
    const minParticipantes = jugadores.length;

    return (
        <div className="vista-emparejamientos">
            <div className="section-header">
                <div>
                    <div>
                        <h2>🎲 Emparejamientos</h2>
                        <p>Ronda {rondaActual || torneo.ronda_actual} de {torneo.rondas_max}</p>
                        {torneo.estado === 'pendiente' && (
                            <p>⏳ Los emparejamientos se generarán cuando el torneo esté en curso</p>
                        )}
                    </div>

                    {!esVistaPublica && (
                        <div className="botones-grupo">
                            {/* BOTÓN GENERAR */}
                            <button
                                onClick={handleGenerarEmparejamientos}
                                className="btn-primary"
                                disabled={
                                    minParticipantes < 2 ||
                                    guardando ||
                                    partidasGuardadas.length > 0 ||
                                    modoEdicion ||
                                    torneo.estado !== 'en_curso'
                                }
                            >
                                🎲 Generar Emparejamientos
                            </button>

                            {/* BOTONES EDICIÓN / GUARDAR */}
                            {emparejamientos.length > 0 && partidasGuardadas.length === 0 && (
                                <>
                                    {!modoEdicion ? (
                                        <>
                                            <button
                                                onClick={() => setModoEdicion(true)}
                                                className="btn-warning"
                                            >
                                                ✏️ Editar Emparejamientos
                                            </button>

                                            <button
                                                onClick={guardarResultados}
                                                className="btn-success"
                                                disabled={guardando}
                                            >
                                                {guardando ? '⏳ Guardando...' : '💾 Guardar en BD'}
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            onClick={() => {
                                                setModoEdicion(false);
                                                alert('✅ Modo edición desactivado. Ahora puedes guardar los emparejamientos.');
                                            }}
                                            className="btn-success"
                                        >
                                            ✅ Finalizar Edición
                                        </button>
                                    )}
                                </>
                            )}

                            {/* BOTÓN SIGUIENTE RONDA */}
                            {partidasGuardadas.length > 0 && todasLasPartidasCompletas() && (
                                <button
                                    onClick={generarSiguienteRonda}
                                    disabled={torneo.ronda_actual >= torneo.rondas_max}
                                    className="btn-warning"
                                >
                                    ⏭️ Generar Ronda {torneo.ronda_actual + 1}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {torneo.estado === 'pendiente' && (
                <div className="alerta-estado">
                    <p>⚠️ El torneo debe estar en estado "En Curso" para generar emparejamientos</p>
                </div>
            )}

            {partidasGuardadas.length > 0 && !puedeEditarPartidas() && (
                <div className="alerta-estado">
                    <p>⚠️ El torneo debe estar en estado "En Curso" para introducir resultados</p>
                </div>
            )}

            {partidasGuardadas.length > 0 && (
                <div className={`info-partidas ${todasLasPartidasCompletas() ? 'completadas' : 'pendientes'}`}>
                    <p>
                        {todasLasPartidasCompletas() ? (
                            <>✅ Todas las partidas completadas ({partidasGuardadas.length}/{partidasGuardadas.length})</>
                        ) : (
                            <>⏳ Partidas completadas: {partidasGuardadas.filter(p => p.resultado_pe && p.resultado_pe !== 'pendiente').length}/{partidasGuardadas.length}</>
                        )}
                    </p>
                    {!todasLasPartidasCompletas() && puedeEditarPartidas() && (
                        <p>Haz clic en cualquier partida para registrar sus resultados</p>
                    )}
                </div>
            )}

            {error && (
                <div className="error-message">
                    <p>❌ {error}</p>
                </div>
            )}

            {cargandoPartidas && (
                <div className="loading-message">⏳ Cargando partidas...</div>
            )}

            {minParticipantes < 2 ? (
                <div className="empty-message">
                    <p>⚠️ Se necesitan al menos 2 jugadores para generar emparejamientos</p>
                </div>
            ) : (
                <>
                    {partidasGuardadas.length === 0 && emparejamientos.length === 0 ? (
                        <div className="empty-message">
                            <p>Haz clic en "Generar Emparejamientos" para crear los enfrentamientos de la ronda {torneo.ronda_actual}</p>
                        </div>
                    ) : (
                        <>
                            {emparejamientos.length > 0 && partidasGuardadas.length === 0 && (
                                <div className="info-box">
                                    <p>
                                        ℹ️ <strong>{emparejamientos.length} emparejamientos generados.</strong>
                                        {modoEdicion
                                            ? ' Modo edición activo: usa ✏️ para cambiar rivales y 🗑️ para eliminar mesas.'
                                            : ' Haz clic en "Guardar en BD" para crear las partidas en la base de datos.'
                                        }
                                    </p>
                                </div>
                            )}

                            <div className="emparejamientos-grid">
                                {partidasGuardadas.length > 0 ? (
                                    renderPartidas(partidasGuardadas, true)
                                ) : (
                                    emparejamientos.map((emp, index) => {
                                        const j1 = infoJugador(emp.jugador1, emp.jugador1_id);
                                        const esByePreview = Number(emp.es_bye) === 1 || (!emp.jugador2 && !emp.jugador2_id);
                                        const j2 = esByePreview ? null : infoJugador(emp.jugador2, emp.jugador2_id);

                                        return (
                                            <div key={index} className="emparejamiento-card">
                                                {/* BOTONES EDICIÓN */}
                                                {modoEdicion && (
                                                    <div className="botones-edicion">
                                                        <button
                                                            onClick={() => abrirEdicion(emp, index)}
                                                            className="btn-editar-small"
                                                            title="Editar emparejamiento"
                                                        >
                                                            ✏️
                                                        </button>
                                                        <button
                                                            onClick={() => eliminarEmparejamiento(index)}
                                                            className="btn-eliminar-small"
                                                            title="Eliminar emparejamiento"
                                                        >
                                                            🗑️
                                                        </button>
                                                    </div>
                                                )}

                                                <div className="mesa-numero preview">
                                                    Mesa {emp.mesa || index + 1}
                                                    {emp.es_bye === 1 && ' ⭐ BYE'}
                                                </div>
                                                <div className="enfrentamiento">
                                                    <FichaPreview jugador={j1} />
                                                    <div className="vs">VS</div>
                                                    {esByePreview ? (
                                                        <div className="jugador bye"><div>⭐ BYE</div><div>Victoria automática</div></div>
                                                    ) : (
                                                        <FichaPreview jugador={j2} />
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </>
                    )}

                    {rondasAnteriores.length > 0 && (
                        <div className="rondas-anteriores">
                            <h3>📜 Rondas Anteriores</h3>

                            {rondasAnteriores.map(ronda => {
                                const partidasRonda = grupos[ronda] || [];
                                const expandida = rondasExpandidas[ronda];

                                return (
                                    <div key={ronda} className="acordeon-ronda">
                                        <div
                                            className="acordeon-header"
                                            onClick={() => toggleRonda(ronda)}
                                        >
                                            <div className="titulo">
                                                <strong>Ronda {ronda}</strong>
                                                <span>{partidasRonda.length} partidas</span>
                                            </div>
                                            <div className="icono">
                                                {expandida ? '▼' : '▶'}
                                            </div>
                                        </div>

                                        {expandida && (
                                            <div className="acordeon-body">
                                                <div className="emparejamientos-grid">
                                                    {renderPartidas(partidasRonda, false)}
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
                <ModalRegistroPartidaEpic
                    partida={partidaSeleccionada}
                    esOrganizador={esOrganizador}
                    onClose={() => {
                        setModalAbierto(false);
                        setPartidaSeleccionada(null);
                    }}
                    onGuardar={() => {
                        cargarPartidasRonda(torneo.id, torneo.ronda_actual);
                        cargarTodasLasPartidas(torneo.id);
                        setModalAbierto(false);
                        setPartidaSeleccionada(null);
                    }}
                />
            )}

            {/* MODAL EDICIÓN EMPAREJAMIENTOS */}
            {modalEdicionAbierto && emparejamientoEditando && (
                <ModalEdicionEmparejamientos
                    emparejamiento={emparejamientoEditando}
                    jugadores={jugadores}
                    equipos={[]}
                    esTorneoEquipos={false}
                    campoIdJugador="jugador_id"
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

export default VistaEmparejamientosEpic;