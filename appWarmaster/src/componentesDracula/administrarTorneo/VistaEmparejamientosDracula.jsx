import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';

import torneosDraculaApi from '@/servicios/apiDracula';
import { generarEmparejamientosIndividuales } from '../funcionesDracula/emparejamientosIndividualesDracula';

import ModalRegistroPartidaDracula from '../ModalRegistroPartidaDracula';
import ModalEdicionEmparejamientos from '@/componente/ModalEdicionEmparejamientos';

import '@/estilos/vistasTorneos/vistaEmparejamientos.css';

function VistaEmparejamientosDracula({ torneoId: propTorneoId, esVistaPublica = false }) {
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
            {valido(jugador?.banda) && <div className="faccion">⚔️ {jugador.banda}</div>}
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

    // Organizador = creador o coorganizador (es_coorganizador viene del backend)
    useEffect(() => {
        if (!torneo || !usuarioActual?.id) {
            setEsOrganizador(false);
            return;
        }
        setEsOrganizador(
            Number(torneo.created_by) === Number(usuarioActual.id) ||
            Number(torneo.es_coorganizador) === 1
        );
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

            const responseTorneo = await torneosDraculaApi.obtenerTorneo(torneoId);
            const dataTorneo = responseTorneo.data?.torneo || responseTorneo.torneo || responseTorneo;
            setTorneo(dataTorneo);

            const responseJugadores = await torneosDraculaApi.obtenerJugadoresTorneo(torneoId);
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
            const response = await torneosDraculaApi.obtenerPartidasTorneo(tId);
            const partidas = response?.data || response || [];
            setTodasLasPartidas(Array.isArray(partidas) ? partidas : []);
        } catch (err) {
            console.error('Error al cargar todas las partidas:', err);
            setTodasLasPartidas([]);
        } finally {
            setCargandoPartidas(false);
        }
    };

    // Ronda actual: la del torneo o, si es mayor, la última que tenga partidas
    // (así un torneo finalizado muestra su última ronda, también sin sesión)
    const ultimaRondaConPartidas = todasLasPartidas.reduce((max, p) => Math.max(max, Number(p.ronda) || 0), 0);
    const rondaActual = Math.max(Number(torneo?.ronda_actual) || 0, ultimaRondaConPartidas);
    const rondaObjetivo = Math.max(rondaActual, 1);
    const rondasMax = Number(torneo?.rondas_max) || 0;

    // Partidas de la ronda actual (derivadas de todas las partidas, ruta pública)
    const partidasGuardadas = todasLasPartidas.filter(p => Number(p.ronda) === rondaActual);

    const estaConfirmada = (p) => !!Number(p.resultado_confirmado);

    // Mesas de hasta 4 jugadores: se generan 1 vs 1 y el organizador las agranda al editar
    const MAX_JUGADORES_MESA = 4;

    // Jugadores de una mesa generada (preview): 2, 3 o 4
    const jugadoresDeMesa = (emp) => [1, 2, 3, 4]
        .map(n => ({ obj: emp[`jugador${n}`], id: emp[`jugador${n}_id`] }))
        .filter(x => x.id || x.obj)
        .map(x => infoJugador(x.obj, x.id));

    // Jugadores de una partida guardada (lista "jugadores" del backend)
    const jugadoresDePartida = (p) => Array.isArray(p.jugadores) && p.jugadores.length > 0
        ? p.jugadores
        : [1, 2].filter(n => p[`jugador${n}_nombre`]).map(n => ({
            posicion: n, nombre: p[`jugador${n}_nombre`], alias: p[`jugador${n}_alias`],
            banda: p[`jugador${n}_banda`] || p[`jugador${n}`]?.banda
        }));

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

            const responseClasificacion = await torneosDraculaApi.obtenerClasificacionIndividual(torneoId);
            const clasificacion = responseClasificacion.data || responseClasificacion || [];
            const listaClasificacion = Array.isArray(clasificacion) ? clasificacion : [];

            const participantes = jugadores.map(j => {
                // clasificacion.jugador_id = usuarios.id = jugadores.jugador_id
                const stats = listaClasificacion.find(c => Number(c.jugador_id) === Number(j.jugador_id));
                return {
                    ...j,
                    puntos_ronda: Number(stats?.puntos_ronda_totales) || 0,
                    puntos_victoria: Number(stats?.puntos_victoria_totales) || 0,
                };
            });

            const nuevosEmparejamientos = await generarEmparejamientosIndividuales(
                torneoId,
                rondaObjetivo,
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

        // ── Mesa de 2 a 4 jugadores ──
        // Si un jugador elegido estaba en otra mesa, sale de ella; las mesas que se quedan vacías desaparecen
        {
            const indice = emparejamientoEditando.index;
            const elegidos = [1, 2, 3, 4].map(n => nuevosDatos[`jugador${n}_id`]).filter(Boolean).map(Number);

            const montarMesa = (base, ids) => {
                const mesa = { ...base };
                const miembros = [];
                [1, 2, 3, 4].forEach((n, i) => {
                    const id = ids[i] ?? null;
                    const j = id ? jugadores.find(x => Number(x.jugador_id) === Number(id)) : null;
                    mesa[`jugador${n}_id`] = j ? j.jugador_id : null;
                    mesa[`jugador${n}`] = j ? { ...j, id: j.jugador_id, nombre: j.jugador_nombre } : null;
                    if (j) miembros.push(mesa[`jugador${n}`]);
                });
                mesa.jugadores = miembros;
                mesa.es_bye = miembros.length === 1 ? 1 : 0;
                return mesa;
            };

            const resultado = nuevosEmp.map((emp, i) => {
                if (i === indice) return montarMesa(emp, elegidos);
                const resto = [1, 2, 3, 4]
                    .map(n => emp[`jugador${n}_id`])
                    .filter(Boolean)
                    .map(Number)
                    .filter(id => !elegidos.includes(id));
                return montarMesa(emp, resto);
            })
                .filter(emp => emp.jugadores.length > 0)
                .map((emp, i) => ({ ...emp, mesa: i + 1 }));

            const movidos = resultado.length < nuevosEmp.length;
            setEmparejamientos(resultado);
            setModalEdicionAbierto(false);
            setEmparejamientoEditando(null);
            alert(`✅ Mesa actualizada${movidos ? '\n\nAlguna mesa se ha quedado vacía y se ha eliminado.' : ''}`);
            return;
        }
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
            `¿Guardar ${emparejamientos.length} emparejamientos para la Ronda ${rondaObjetivo}?`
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
                            ronda: rondaObjetivo,
                        });
                    });
                } else {
                    partidasAGuardar.push({
                        mesa: mesaCounter++,
                        jugador1_id: emp.jugador1_id,
                        jugador2_id: emp.jugador2_id,
                        jugador3_id: emp.jugador3_id || null,
                        jugador4_id: emp.jugador4_id || null,
                        es_bye: emp.es_bye || 0,
                        ronda: rondaObjetivo,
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

            await torneosDraculaApi.guardarEmparejamientosIndividuales(
                torneo.id,
                partidasAGuardar,
                rondaObjetivo
            );

            alert(`✅ ${emparejamientos.length} partidas creadas para la Ronda ${rondaObjetivo}`);

            setEmparejamientos([]);
            setModoEdicion(false);
            // El backend actualiza ronda_actual al guardar → recargar torneo y partidas
            await cargarDatos();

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

            // La clasificación solo cuenta partidas confirmadas
            if (!partidasGuardadas.every(estaConfirmada)) {
                alert('⚠️ Confirma todos los resultados de la ronda actual (incluido el BYE) antes de generar la siguiente ronda');
                return;
            }

            if (rondaActual >= rondasMax) {
                alert('⚠️ Ya se han jugado todas las rondas del torneo');
                return;
            }

            const confirmar = window.confirm(
                `¿Generar emparejamientos para la Ronda ${rondaActual + 1}?\n\n` +
                `Se calcularán los emparejamientos basados en los resultados actuales.`
            );
            if (!confirmar) return;

            await torneosDraculaApi.actualizarTorneo(torneo.id, {
                ronda_actual: rondaActual + 1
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
            partida.resultado_pd &&
            partida.resultado_pd !== 'pendiente' &&
            partida.resultado_pd !== null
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
        return [1, 2, 3, 4].some(n => Number(partida[`puntos_victoria_j${n}`]) > 0) &&
            partida.resultado_pd &&
            partida.resultado_pd !== 'pendiente';
    };


    // ¿El usuario conectado juega esta partida?
    // (jugadorN_usuario_id = id de usuario; jugadorN_id = id de inscripción)
    const esJugadorDeLaPartida = (partida) => {
        if (!usuarioActual?.id || !partida) return false;
        const yo = Number(usuarioActual.id);
        const inscritos = [
            ...(jugadores || []),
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
        if (estaConfirmada(partida)) return false;
        if (esBye(partida)) return false;
        // Solo los jugadores de la mesa (o un organizador)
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
            await torneosDraculaApi.confirmarResultado(torneo.id, partidaId, confirmar);
            alert(confirmar
                ? '✅ Resultado confirmado. Los puntos se han sumado a las clasificaciones.'
                : '⚠️ Resultado desconfirmado. Los puntos se han restado de las clasificaciones.'
            );
            await cargarTodasLasPartidas(torneo.id);
        } catch (error) {
            console.error('Error al confirmar resultado:', error);
            alert(`❌ Error: ${error.message}`);
        }
    };

    const renderPartidaIndividual = (partida, index, esRondaActual) => {
        const estaConfirmado = estaConfirmada(partida);
        const puedeEditar = esRondaActual && puedeEditarEstaPartida(partida) && !esBye(partida);

        // Normalizar campos: las partidas guardadas vienen planas, las de preview anidadas
        const j1Nombre   = partida.jugador1_nombre   || partida.jugador1?.nombre || partida.jugador1?.jugador_nombre || '—';
        const j1Alias    = partida.jugador1_alias     || partida.jugador1?.nombre_alias || null;
        const j1Banda = partida.jugador1_banda  || partida.jugador1?.banda || null;

        const j2Nombre   = partida.jugador2_nombre   || partida.jugador2?.nombre || partida.jugador2?.jugador_nombre || null;
        const j2Alias    = partida.jugador2_alias     || partida.jugador2?.nombre_alias || null;
        const j2Banda = partida.jugador2_banda  || partida.jugador2?.banda || null;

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
                                        ? `⭐ ¿Confirmar este BYE?\n\nSe sumarán ${Number(partida.puntos_victoria_j1) || 0} PV y ${Number(partida.puntos_ronda_j1) || 0} PR a la clasificación.`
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
                </div>
                    {esJugadorDeLaPartida(partida) && <span style={{ marginLeft: '0.5rem' }}>⭐ Tu partida</span>}

                {jugadoresDePartida(partida).length > 2 ? (
                    <div className="enfrentamiento" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                        {jugadoresDePartida(partida).map((j, i) => (
                            <React.Fragment key={j.posicion}>
                                {i > 0 && <div className="vs">VS</div>}
                                <div className="jugador">
                                    <div className="nombre">{j.nombre}{j.alias && ` "${j.alias}"`}</div>
                                    {j.banda && <div className="faccion">⚔️ {j.banda}</div>}
                                    <div className="stats">
                                        PV: {Number(j.puntos_victoria) || 0} | PR: {Number(j.puntos_ronda) || 0}
                                    </div>
                                </div>
                            </React.Fragment>
                        ))}
                    </div>
                ) : (
                <div className="enfrentamiento">
                    <div className="jugador">
                        <div className="nombre">
                            {j1Nombre}
                            {j1Alias && ` "${j1Alias}"`}
                        </div>
                        {j1Banda && (
                            <div className="faccion">⚔️ {j1Banda}</div>
                        )}
                        <div className="stats">
                            PV: {parseFloat(partida.puntos_victoria_j1 || 0).toFixed(1)} |
                            PR: {parseFloat(partida.puntos_ronda_j1 || 0).toFixed(1)}
                        </div>
                    </div>

                    <div className="vs">VS</div>

                    {j2Nombre ? (
                        <div className="jugador">
                            <div className="nombre">
                                {j2Nombre}
                                {j2Alias && ` "${j2Alias}"`}
                            </div>
                            {j2Banda && (
                                <div className="faccion">⚔️ {j2Banda}</div>
                            )}
                            <div className="stats">
                                PV: {parseFloat(partida.puntos_victoria_j2 || 0).toFixed(1)} |
                                PR: {parseFloat(partida.puntos_ronda_j2 || 0).toFixed(1)}
                            </div>
                        </div>
                    ) : (
                        <div className="jugador bye">
                            <div>⭐ BYE</div>
                            <div>Victoria automática</div>
                            <div>{Number(partida.puntos_victoria_j1) || 0} PV | {Number(partida.puntos_ronda_j1) || 0} PR</div>
                        </div>
                    )}
                </div>
                )}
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
                        <p>Ronda {rondaObjetivo} de {torneo.rondas_max}</p>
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
                                🎲 Generar Ronda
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
                            {esOrganizador && partidasGuardadas.length > 0 && todasLasPartidasCompletas() && rondaActual < rondasMax && torneo.estado === 'en_curso' && (
                                <button
                                    onClick={generarSiguienteRonda}
                                    className="btn-warning"
                                    title={partidasGuardadas.every(estaConfirmada) ? '' : 'Confirma todos los resultados primero'}
                                >
                                    ⏭️ Generar Ronda {rondaActual + 1}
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
                            <>⏳ Partidas completadas: {partidasGuardadas.filter(p => p.resultado_pd && p.resultado_pd !== 'pendiente').length}/{partidasGuardadas.length}</>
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
                            <p>
                                {esVistaPublica
                                    ? `Los emparejamientos de la ronda ${rondaObjetivo} aún no están publicados`
                                    : `Haz clic en "Generar Emparejamientos" para crear los enfrentamientos de la ronda ${rondaObjetivo}`}
                            </p>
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
                                        const esByePreview = !!Number(emp.es_bye) || (!emp.jugador2 && !emp.jugador2_id);
                                        const j1 = infoJugador(emp.jugador1, emp.jugador1_id);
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
                                                    {!!Number(emp.es_bye) && ' ⭐ BYE'}
                                                </div>
                                                {jugadoresDeMesa(emp).length > 2 ? (
                                                    <div className="enfrentamiento" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                                                        {jugadoresDeMesa(emp).map((j, i) => (
                                                            <React.Fragment key={j?.jugador_id || i}>
                                                                {i > 0 && <div className="vs">VS</div>}
                                                                <FichaPreview jugador={j} />
                                                            </React.Fragment>
                                                        ))}
                                                    </div>
                                                ) : (
                                                <div className="enfrentamiento">
                                                    <FichaPreview jugador={j1} />
                                                    <div className="vs">VS</div>
                                                    {esByePreview ? (
                                                        <div className="jugador bye"><div>⭐ BYE</div><div>Victoria automática</div></div>
                                                    ) : (
                                                        <FichaPreview jugador={j2} />
                                                    )}
                                                </div>
                                                )}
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
                <ModalRegistroPartidaDracula
                    partida={partidaSeleccionada}
                    esOrganizador={esOrganizador}
                    onClose={() => {
                        setModalAbierto(false);
                        setPartidaSeleccionada(null);
                    }}
                    onGuardar={() => {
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
                    maxJugadores={MAX_JUGADORES_MESA}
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

export default VistaEmparejamientosDracula;